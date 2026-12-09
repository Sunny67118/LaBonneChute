#!/usr/bin/env node
/**
 * Génère les dérivés du logo officiel (public/brand/*, fournis par l'équipe) — à relancer si le logo change :
 *   node scripts/brand-assets.mjs
 * Aucune déformation ni recoloration arbitraire :
 *  - version blanche = inverse monochrome strict, identique à la bannière noire officielle (logo blanc sur noir) ;
 *  - icônes = tuile officielle logo_la_bonne_chute_black.svg (logo évidé sur carré noir), marge de protection ≥ 10 % ;
 *  - image de partage = bannière officielle centrée sur fond de même couleur.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const B = "public/brand";
const svg = readFileSync(`${B}/logo_la_bonne_chute.svg`, "utf8");

// 1. Version blanche (thème sombre) : seul le remplissage noir devient blanc.
writeFileSync(`${B}/logo_la_bonne_chute_white.svg`, svg.replace(/fill="#000000"/g, 'fill="#ffffff"'));

// 2. Tuile d'icône : logo officiel évidé sur carré noir ; l'évidement laisse voir un fond blanc.
async function iconPng(size, padRatio) {
  const inner = Math.round(size * (1 - 2 * padRatio));
  // Marque officielle passée en blanc (même tracé, aucune déformation) sur fond noir : pas de liseré d'anticrénelage.
  const white = svg.replace(/fill="#000000"/g, 'fill="#ffffff"');
  const mark = await sharp(Buffer.from(white)).resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: "#000000" } })
    .composite([{ input: mark, gravity: "center" }])
    .png()
    .toBuffer();
}

mkdirSync("public/icons", { recursive: true });
writeFileSync("public/icons/icon-192.png", await iconPng(192, 0.04));
writeFileSync("public/icons/icon-512.png", await iconPng(512, 0.04));
// « maskable » : zone de sécurité de 80 % → marge de 10 % minimum de chaque côté.
writeFileSync("public/icons/maskable-512.png", await iconPng(512, 0.12));
writeFileSync("src/app/apple-icon.png", await iconPng(180, 0.06));
writeFileSync("src/app/icon.png", await iconPng(64, 0.03));

// 3. Image de partage Open Graph / Twitter (1200 × 630) : bannière noire officielle.
const banner = await sharp(`${B}/banniere_la_bonne_chute_black.png`).resize(1040, 470, { fit: "contain", background: "#000000" }).toBuffer();
writeFileSync(
  "src/app/opengraph-image.png",
  await sharp({ create: { width: 1200, height: 630, channels: 4, background: "#000000" } }).composite([{ input: banner, gravity: "center" }]).png().toBuffer(),
);
writeFileSync("src/app/twitter-image.png", readFileSync("src/app/opengraph-image.png"));

// 4. E-mails : bannière blanche (fond blanc des e-mails), 480 px de large, PNG (les SVG ne passent pas partout).
writeFileSync(`${B}/email-banner.png`, await sharp(`${B}/banniere_la_bonne_chute_white.png`).resize({ width: 480 }).png({ compressionLevel: 9 }).toBuffer());

// 5. PDF : logo noir sur fond blanc, embarqué dans le code serveur (pas de lecture disque en serverless).
const pdfLogo = await sharp(`${B}/logo_la_bonne_chute.png`).resize({ width: 240 }).flatten({ background: "#ffffff" }).png({ compressionLevel: 9 }).toBuffer();
writeFileSync(
  "src/server/brand-logo.ts",
  `// Généré par scripts/brand-assets.mjs à partir de public/brand/logo_la_bonne_chute.png — ne pas modifier à la main.\nexport const BRAND_LOGO_PNG_BASE64 = "${pdfLogo.toString("base64")}";\nexport const BRAND_LOGO_RATIO = ${(1762 / 1882).toFixed(4)};\n`,
);
console.log("Dérivés du logo générés.");
