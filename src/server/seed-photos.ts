import "server-only";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { processPhoto } from "./images";
import { newKeyBase, putFileAt } from "./storage";
import type { Queryable } from "./db";

/**
 * Photos de démonstration du jeu d'essai (données fictives).
 * 1. Si `seed/photos/<matiere>[-<forme>]-*.{jpg,png,webp}` existe (photos CC0 listées dans seed/photos/CREDITS.md), on l'utilise.
 * 2. Sinon : illustration générée (procédurale, sans aucune ressource externe) passée par la même chaîne de
 *    traitement que les vraies photos — les cartes affichent donc toujours un vrai <img> responsive.
 * Jamais de lien direct vers une image hébergée ailleurs.
 */

export interface SeedPhoto {
  storage_path: string;
  base_key: string;
  width: number;
  height: number;
  blur: string;
  content_hash: string;
  hints: unknown;
}

const DIR = path.join(process.cwd(), "seed", "photos");

function findFile(material: string, form: string): string | null {
  if (!existsSync(DIR)) return null;
  const files = readdirSync(DIR).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
  const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_");
  return (files.find((f) => f.startsWith(`${slug(material)}-${slug(form)}-`)) ?? files.find((f) => f.startsWith(`${slug(material)}-`))) ?? null;
}

function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PALETTE: Record<string, { bg: [string, string]; part: [string, string, string] }> = {
  acier: { bg: ["#3b4148", "#1e2226"], part: ["#8b939b", "#5d656d", "#b7bec5"] },
  inox: { bg: ["#4a5058", "#23272c"], part: ["#c9ced3", "#9aa2aa", "#eef1f3"] },
  aluminium: { bg: ["#50565d", "#2a2e33"], part: ["#d5d9dd", "#aeb4ba", "#f4f6f7"] },
  cuivre_laiton: { bg: ["#3d3530", "#1f1a17"], part: ["#c8873f", "#9a5f28", "#e7b26b"] },
  bois: { bg: ["#4a4038", "#221d19"], part: ["#c19363", "#8e6640", "#dcb689"] },
  plastique: { bg: ["#39424a", "#1c2126"], part: ["#3d7fc1", "#2a5c8f", "#7fb3e6"] },
};

/** Scène « benne / palette » : sol, palette, pièces empilées en perspective, lumière latérale. */
export function illustrationSvg(material: string, form: string, seed: number, W = 1200, H = 900): string {
  const r = mulberry(seed);
  const p = PALETTE[material] ?? PALETTE.acier;
  const parts: string[] = [];
  const granular = /granul|copeau|vrac/i.test(form);
  const flat = /tôle|plaque|panneau/i.test(form);
  const round = /tube|barre|bobine|surstock/i.test(form);
  const baseY = H * 0.78;
  if (granular) {
    for (let i = 0; i < 1500; i++) {
      const x = W * 0.18 + r() * W * 0.64;
      const y = baseY - Math.pow(r(), 0.6) * H * 0.55 * (1 - Math.abs(x / W - 0.5) * 1.5);
      parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(5 + r() * 6).toFixed(1)}" fill="${p.part[Math.floor(r() * 3)]}"/>`);
    }
  } else {
    const n = flat ? 14 : 24;
    for (let i = 0; i < n; i++) {
      const layer = Math.floor(i / (flat ? 2 : 4));
      const h = flat ? 30 + r() * 14 : round ? 52 : 46 + r() * 18;
      const y = baseY - 40 - layer * (h + 6) - r() * 6;
      const len = W * (0.5 + r() * 0.32);
      const x = W * 0.12 + r() * (W * 0.82 - len);
      const skew = (r() - 0.5) * 6;
      const [c1, c2, c3] = p.part;
      const id = `g${i}`;
      parts.push(
        `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c3}"/><stop offset=".45" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>`,
        round
          ? `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${len.toFixed(0)}" height="${h}" rx="${h / 2}" fill="url(#${id})" transform="rotate(${skew.toFixed(2)} ${x} ${y})"/>`
          : `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${len.toFixed(0)}" height="${h.toFixed(0)}" rx="3" fill="url(#${id})" transform="rotate(${skew.toFixed(2)} ${x} ${y})"/>`,
      );
      if (material === "bois") for (let k = 0; k < 4; k++) parts.push(`<path d="M${x + 10} ${y + 4 + k * (h / 5)} q ${len / 3} ${(r() - 0.5) * 8} ${len - 20} 0" stroke="${c2}" stroke-width="1.5" fill="none" opacity=".55" transform="rotate(${skew.toFixed(2)} ${x} ${y})"/>`);
    }
  }
  // Bruit de capteur léger (aspect photo) : points aléatoires.
  const grain: string[] = [];
  for (let i = 0; i < 1400; i++) grain.push(`<rect x="${(r() * W).toFixed(0)}" y="${(r() * H).toFixed(0)}" width="2" height="2" fill="${r() > 0.5 ? "#fff" : "#000"}" opacity="${(0.04 + r() * 0.05).toFixed(2)}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.bg[0]}"/><stop offset="1" stop-color="${p.bg[1]}"/></linearGradient>
  <radialGradient id="light" cx=".25" cy=".2" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect y="${baseY}" width="${W}" height="${H - baseY}" fill="#2b2a28"/>
  <g fill="#8a6a45"><rect x="${W * 0.1}" y="${baseY - 18}" width="${W * 0.8}" height="16"/><rect x="${W * 0.12}" y="${baseY - 2}" width="60" height="30"/><rect x="${W * 0.47}" y="${baseY - 2}" width="60" height="30"/><rect x="${W * 0.82}" y="${baseY - 2}" width="60" height="30"/></g>
  ${parts.join("")}
  <rect width="${W}" height="${H}" fill="url(#light)"/>
  ${grain.join("")}
</svg>`;
}

type Processed = Awaited<ReturnType<typeof processPhoto>>;
const processed = new Map<string, Processed>();
// Cache disque (jeu d'essai uniquement) : évite de retraiter les mêmes images à chaque réinitialisation / test.
const CACHE = path.join(tmpdir(), "lbc-seed-photos-v3");

function readCache(k: string): Processed | null {
  try {
    const f = path.join(CACHE, `${k.replace(/[^a-z0-9|_-]/gi, "_").replace(/\|/g, "~")}.json`);
    if (!existsSync(f)) return null;
    const j = JSON.parse(readFileSync(f, "utf8")) as Omit<Processed, "files"> & { files: { suffix: string; b64: string; contentType: string }[] };
    return { ...j, files: j.files.map((x) => ({ suffix: x.suffix, contentType: x.contentType, buf: Buffer.from(x.b64, "base64") })) };
  } catch {
    return null;
  }
}
function writeCache(k: string, p: Processed) {
  try {
    mkdirSync(CACHE, { recursive: true });
    const f = path.join(CACHE, `${k.replace(/[^a-z0-9|_-]/gi, "_").replace(/\|/g, "~")}.json`);
    writeFileSync(f, JSON.stringify({ ...p, files: p.files.map((x) => ({ suffix: x.suffix, contentType: x.contentType, b64: x.buf.toString("base64") })) }));
  } catch {
    /* cache facultatif */
  }
}

/**
 * Fabrique de photos de démonstration pour UN peuplement de base : chaque image est traitée une fois par
 * processus et stockée une seule fois (clé partagée `lot-photos/demo/...` entre les lots qui l'utilisent ;
 * la suppression vérifie qu'aucune autre ligne ne référence le fichier).
 */
export function seedPhotoFactory(q: Queryable) {
  const stored = new Map<string, SeedPhoto>();
  return async function seedPhoto(material: string, form: string, variant: number): Promise<SeedPhoto> {
    const k = `${material}|${form}|${variant}`;
    const hit = stored.get(k);
    if (hit) return hit;
    let out = processed.get(k) ?? (findFile(material, form) ? null : readCache(k));
    if (!out) {
      const file = findFile(material, form);
      const src = file
        ? readFileSync(path.join(DIR, file))
        : await (await import("sharp")).default(Buffer.from(illustrationSvg(material, form, 1000 + variant * 7 + material.length * 31 + form.length))).jpeg({ quality: 88 }).toBuffer();
      out = await processPhoto(src);
      if (!file) writeCache(k, out);
    }
    processed.set(k, out);
    const base = newKeyBase("lot-photos/demo");
    for (const f of out.files) await putFileAt(`${base}-${f.suffix}`, f.buf, f.contentType, q);
    const photo = { storage_path: `${base}-800.webp`, base_key: base, width: out.width, height: out.height, blur: out.blur, content_hash: out.hash, hints: out.hints };
    stored.set(k, photo);
    return photo;
  };
}
