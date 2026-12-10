/**
 * Régression quantile par arbres boostés (gradient boosting, perte « pinball »), sans dépendance.
 * Même principe que GradientBoostingRegressor(loss="quantile") de scikit-learn :
 *  - prédiction initiale = quantile τ de la cible ;
 *  - chaque arbre (profondeur limitée, découpes sur histogrammes de 32 classes) est ajusté au gradient
 *    τ − 1{y < F} ; la valeur d'une feuille est le quantile τ des résidus qu'elle contient ;
 *  - sous-échantillonnage des lignes (graine fixe) et taux d'apprentissage.
 * Le modèle sérialisé (tableaux plats) tient dans quelques centaines de Ko de JSON.
 */
import { Rng, quantile } from "./rng";

export interface GbmParams {
  nTrees: number;
  depth: number;
  lr: number;
  minLeaf: number;
  subsample: number;
  bins: number;
  seed: number;
}
export const DEFAULT_GBM: GbmParams = { nTrees: 120, depth: 3, lr: 0.08, minLeaf: 25, subsample: 0.7, bins: 32, seed: 7 };

/** Arbre plat : feature = −1 pour une feuille. */
export interface Tree {
  f: number[];
  t: number[];
  l: number[];
  r: number[];
  v: number[];
}

export interface QuantileModel {
  tau: number;
  init: number;
  lr: number;
  trees: Tree[];
}

function binEdges(col: number[], bins: number): number[] {
  const s = [...col].sort((a, b) => a - b);
  const edges = new Set<number>();
  for (let i = 1; i < bins; i++) edges.add(quantile(s, i / bins));
  return [...edges].sort((a, b) => a - b);
}

function binIndex(edges: number[], x: number): number {
  let lo = 0;
  let hi = edges.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (x <= edges[mid]) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

export function trainQuantile(X: number[][], y: number[], tau: number, p: GbmParams = DEFAULT_GBM): QuantileModel {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const edges = Array.from({ length: d }, (_, j) => binEdges(X.map((r) => r[j]), p.bins));
  const B: Uint8Array[] = Array.from({ length: d }, (_, j) => Uint8Array.from(X.map((r) => binIndex(edges[j], r[j]))));
  const init = quantile([...y].sort((a, b) => a - b), tau);
  const F = new Float64Array(n).fill(init);
  const rng = new Rng(p.seed + Math.round(tau * 1000));
  const trees: Tree[] = [];
  for (let k = 0; k < p.nTrees; k++) {
    const rows: number[] = [];
    for (let i = 0; i < n; i++) if (rng.next() < p.subsample) rows.push(i);
    const g = new Float64Array(n);
    for (const i of rows) g[i] = y[i] < F[i] ? tau - 1 : tau;
    const tree: Tree = { f: [], t: [], l: [], r: [], v: [] };
    const grow = (idx: number[], depth: number): number => {
      const node = tree.f.length;
      tree.f.push(-1);
      tree.t.push(0);
      tree.l.push(-1);
      tree.r.push(-1);
      tree.v.push(0);
      let best: { j: number; b: number; gain: number } | null = null;
      if (depth < p.depth && idx.length >= 2 * p.minLeaf) {
        let tot = 0;
        for (const i of idx) tot += g[i];
        const n0 = idx.length;
        for (let j = 0; j < d; j++) {
          const nb = edges[j].length + 1;
          const sum = new Float64Array(nb);
          const cnt = new Uint32Array(nb);
          const bj = B[j];
          for (const i of idx) {
            sum[bj[i]] += g[i];
            cnt[bj[i]]++;
          }
          let sl = 0;
          let cl = 0;
          for (let b = 0; b < nb - 1; b++) {
            sl += sum[b];
            cl += cnt[b];
            const cr = n0 - cl;
            if (cl < p.minLeaf || cr < p.minLeaf) continue;
            const sr = tot - sl;
            const gain = (sl * sl) / cl + (sr * sr) / cr - (tot * tot) / n0;
            if (!best || gain > best.gain) best = { j, b, gain };
          }
        }
      }
      if (best && best.gain > 1e-9) {
        const L: number[] = [];
        const R: number[] = [];
        for (const i of idx) (B[best.j][i] <= best.b ? L : R).push(i);
        tree.f[node] = best.j;
        tree.t[node] = edges[best.j][best.b];
        const l = grow(L, depth + 1);
        const r = grow(R, depth + 1);
        tree.l[node] = l;
        tree.r[node] = r;
      } else {
        const res = idx.map((i) => y[i] - F[i]).sort((a, b) => a - b);
        tree.v[node] = res.length ? quantile(res, tau) : 0;
      }
      return node;
    };
    grow(rows, 0);
    for (let i = 0; i < n; i++) F[i] += p.lr * predictTree(tree, X[i]);
    trees.push(tree);
  }
  return { tau, init, lr: p.lr, trees };
}

export function predictTree(t: Tree, x: number[]): number {
  let n = 0;
  while (t.f[n] !== -1) n = x[t.f[n]] <= t.t[n] ? t.l[n] : t.r[n];
  return t.v[n];
}

export function predictQuantile(m: QuantileModel, x: number[]): number {
  let s = m.init;
  for (const t of m.trees) s += m.lr * predictTree(t, x);
  return s;
}

/** Perte « pinball » moyenne d'un quantile τ. */
export function pinball(y: number[], q: number[], tau: number): number {
  let s = 0;
  for (let i = 0; i < y.length; i++) {
    const e = y[i] - q[i];
    s += e >= 0 ? tau * e : (tau - 1) * e;
  }
  return y.length ? s / y.length : 0;
}
