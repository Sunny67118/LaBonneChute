/**
 * Chuti — génération du composant à partir du SVG officiel (public/brand/mascotte/chuti.svg).
 *
 *   npm run chuti:build            → écrit src/components/chuti/chuti-art.generated.tsx
 *   npm run chuti:build -- --check → échoue si le fichier généré n'est plus à jour
 *
 * Règles (complément n° 5, § Q1.2) : AUCUNE forme, couleur ou proportion n'est modifiée. Le script :
 *  - préfixe tous les identifiants (dégradés, filtres) par « chuti- » + un suffixe unique par instance ;
 *  - regroupe les éléments de premier niveau dans des groupes nommés (yeux, tête, ailes, puce IA, casque, bec,
 *    corps, pattes, ombre) pour les animer par transformations, sans toucher à leurs tracés ;
 *  - n'optimise que les espaces (pas de SVGO : il fusionne ou renomme les groupes, ce qui casserait l'animation) ;
 *  - permet une version « allégée » (sans filtres d'ombre) pour les petites tailles.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SRC = path.join(ROOT, "public/brand/mascotte/chuti.svg");

export interface Node {
  tag: string;
  attrs: [string, string][];
  children: Node[];
  text?: string;
}

/** Analyseur XML minimal (le fichier est un SVG simple : ni CDATA, ni entités, ni commentaires utiles). */
export function parseSvg(src: string): Node {
  const clean = src.replace(/<!--[\s\S]*?-->/g, "").replace(/<\?xml[^>]*>/, "");
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+\s*=\s*"[^"]*")*)\s*(\/?)>|([^<]+)/g;
  const root: Node = { tag: "#root", attrs: [], children: [] };
  const stack: Node[] = [root];
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean))) {
    const [, close, tag, rawAttrs, selfClose, text] = m;
    const top = stack[stack.length - 1]!;
    if (text !== undefined) {
      const t = text.replace(/\s+/g, " ").trim();
      if (t) top.children.push({ tag: "#text", attrs: [], children: [], text: t });
      continue;
    }
    if (close) {
      const popped = stack.pop();
      if (!popped || popped.tag !== tag) throw new Error(`SVG mal formé près de </${tag}>`);
      continue;
    }
    const attrs: [string, string][] = [];
    for (const a of (rawAttrs ?? "").matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) attrs.push([a[1]!, a[2]!.replace(/\s+/g, " ").trim()]);
    const node: Node = { tag: tag!, attrs, children: [] };
    top.children.push(node);
    if (!selfClose) stack.push(node);
  }
  if (stack.length !== 1) throw new Error("SVG mal formé : balise non fermée");
  const svg = root.children.find((c) => c.tag === "svg");
  if (!svg) throw new Error("Pas d'élément <svg>");
  return svg;
}

/** Correspondance des éléments de premier niveau (hors <defs>) avec les parties animables. */
export const PART_OF_INDEX = [
  "ombre", // 0 ellipse au sol
  "pattes", // 1
  "corps", // 2 queue
  "corps", // 3 ventre
  "aile-droite", // 4
  "corps", // 5 tee-shirt + badge
  "aile-gauche", // 6 aile + pouce levé
  "cou", // 7
  "cou", // 8
  "tete", // 9 visage
  "yeux", // 10
  "bec", // 11
  "casque", // 12 (contient la puce IA)
] as const;

const camel = (k: string) => (k.startsWith("data-") || k.startsWith("aria-") ? k : k.replace(/[-:]([a-z])/g, (_, c: string) => c.toUpperCase()));

function attrJsx(name: string, value: string, ids: Set<string>): string {
  const key = camel(name);
  if (name === "id") return `id={\`chuti-${value}-\${uid}\`}`;
  if (name === "filter") return `filter={lite ? undefined : \`${value.replace(/url\(#([\w-]+)\)/g, "url(#chuti-$1-${uid})")}\`}`;
  if (/url\(#/.test(value)) {
    for (const ref of value.matchAll(/url\(#([\w-]+)\)/g)) if (!ids.has(ref[1]!)) throw new Error(`Référence inconnue #${ref[1]}`);
    return `${key}={\`${value.replace(/url\(#([\w-]+)\)/g, "url(#chuti-$1-${uid})")}\`}`;
  }
  return `${key}=${JSON.stringify(value)}`;
}

function emit(n: Node, ids: Set<string>, indent: string, extra = ""): string {
  if (n.tag === "#text") return `${indent}{${JSON.stringify(n.text)}}`;
  const attrs = n.attrs.map(([k, v]) => attrJsx(k, v, ids));
  const open = `<${n.tag}${extra}${attrs.length ? " " + attrs.join(" ") : ""}`;
  if (!n.children.length) return `${indent}${open} />`;
  const inner = n.children.map((c) => emit(c, ids, indent + "  ")).join("\n");
  return `${indent}${open}>\n${inner}\n${indent}</${n.tag}>`;
}

function collectIds(n: Node, out = new Set<string>()) {
  for (const [k, v] of n.attrs) if (k === "id") out.add(v);
  n.children.forEach((c) => collectIds(c, out));
  return out;
}

/** Tous les tracés et formes du fichier source (pour vérifier qu'aucun n'a été modifié). */
export function geometry(n: Node, out: string[] = []): string[] {
  const keys = ["d", "cx", "cy", "rx", "ry", "r", "x", "y", "width", "height", "transform", "fill", "stroke", "stop-color", "offset"];
  const sig = n.attrs.filter(([k]) => keys.includes(k)).map(([k, v]) => `${k}=${v}`).join(";");
  if (sig) out.push(`${n.tag}:${sig}`);
  n.children.forEach((c) => geometry(c, out));
  return out;
}

export function build(src: string): { head: string; body: string } {
  const svg = parseSvg(src);
  const viewBox = svg.attrs.find(([k]) => k === "viewBox")?.[1] ?? "0 0 420 460";
  const defs = svg.children.find((c) => c.tag === "defs");
  if (!defs) throw new Error("Le SVG n'a pas de <defs>");
  const ids = collectIds(svg);
  const body = svg.children.filter((c) => c !== defs);
  if (body.length !== PART_OF_INDEX.length)
    throw new Error(`Le SVG a ${body.length} éléments de premier niveau, ${PART_OF_INDEX.length} attendus : mettre à jour PART_OF_INDEX sans modifier le dessin.`);

  const by = (part: string) => body.filter((_, i) => PART_OF_INDEX[i] === part);
  const I = "      ";
  const emitAll = (nodes: Node[], indent: string) => nodes.map((n) => emit(n, ids, indent)).join("\n");
  // Puce IA : le groupe translate(213, 73) du casque reçoit un nom dédié (pulsation « Réfléchit »).
  const casque = by("casque")[0]!;
  const casqueOut = emit(casque, ids, I + "    ").replace(/<g transform="translate\(213, 73\)"/, '<g className="chuti-puce-ia" data-part="puce-ia" id={`chuti-puce-ia-${uid}`} transform="translate(213, 73)"');
  if (!casqueOut.includes("chuti-puce-ia")) throw new Error("Puce IA introuvable dans le casque");

  const group = (part: string, inner: string, indent = I) =>
    `${indent}<g className="chuti-${part}" data-part="${part}" id={\`chuti-${part}-\${uid}\`}>\n${inner}\n${indent}</g>`;
  const defsOut = defs.children
    .map((d) => (d.tag === "filter" ? `${I}{!lite && (\n${emit(d, ids, I + "  ")}\n${I})}` : emit(d, ids, I)))
    .join("\n");

  const header = `// FICHIER GÉNÉRÉ par scripts/chuti-build.ts à partir de public/brand/mascotte/chuti.svg — NE PAS MODIFIER À LA MAIN.
// Le dessin officiel de Chuti est utilisé tel quel : seuls les identifiants sont préfixés et les éléments regroupés.
`;
  const head = `${header}// Partie « tête » (avatar, bouton flottant) : seule partie chargée sur toutes les pages.
export const CHUTI_VIEWBOX = ${JSON.stringify(viewBox)};
/** Cadrage « tête et casque » (avatar) : haut du personnage, sans le badge texte. */
export const CHUTI_HEAD_VIEWBOX = "66 34 236 236";

export function ChutiDefs({ uid, lite = false }: { uid: string; lite?: boolean }) {
  return (
    <defs>
${defsOut}
    </defs>
  );
}

export function ChutiHead({ uid, lite = false }: { uid: string; lite?: boolean }) {
  return (
    <>
${group("cou", emitAll(by("cou"), I + "  "))}
${group("tete", emitAll(by("tete"), I + "  ") + "\n" + group("yeux", emitAll(by("yeux"), I + "    "), I + "  ") + "\n" + group("bec", emitAll(by("bec"), I + "    "), I + "  ") + "\n" + `${I}  <g className="chuti-casque" data-part="casque" id={\`chuti-casque-\${uid}\`}>\n${casqueOut}\n${I}  </g>`)}
    </>
  );
}
`;
  const bodyOut = `${header}// Partie « corps » (pleine taille) : chargée seulement avec le panneau ou les pages qui affichent Chuti en entier.
export function ChutiBody({ uid, lite = false }: { uid: string; lite?: boolean }) {
  return (
    <>
${group("ombre", emitAll(by("ombre"), I + "  "))}
${group("pattes", emitAll(by("pattes"), I + "  "))}
${group("corps", emitAll(by("corps").slice(0, 2), I + "  ") + "\n" + group("aile-droite", emitAll(by("aile-droite"), I + "    "), I + "  ") + "\n" + emitAll(by("corps").slice(2), I + "  "))}
${group("aile-gauche", emitAll(by("aile-gauche"), I + "  "))}
    </>
  );
}
`;
  return { head, body: bodyOut };
}

const OUT_HEAD = path.join(ROOT, "src/components/chuti/chuti-head.generated.tsx");
const OUT_BODY = path.join(ROOT, "src/components/chuti/chuti-body.generated.tsx");

if (process.argv[1] && /chuti-build/.test(process.argv[1])) {
  if (!existsSync(SRC)) {
    console.error(`Fichier officiel introuvable : ${path.relative(ROOT, SRC)}. Déposez le SVG fourni par l'équipe (aucun personnage de remplacement n'est dessiné).`);
    process.exit(1);
  }
  const out = build(readFileSync(SRC, "utf8"));
  const files: [string, string][] = [
    [OUT_HEAD, out.head],
    [OUT_BODY, out.body],
  ];
  if (process.argv.includes("--check")) {
    for (const [f, c] of files) {
      if (!existsSync(f) || readFileSync(f, "utf8") !== c) {
        console.error(`${path.relative(ROOT, f)} n'est pas à jour : lancez npm run chuti:build`);
        process.exit(1);
      }
    }
    console.log("Chuti : composant à jour.");
  } else {
    for (const [f, c] of files) writeFileSync(f, c);
    console.log("Chuti : composants tête et corps écrits.");
  }
}
