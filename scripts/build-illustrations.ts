/**
 * Génère /public/illustrations/<slug>.svg à partir des composants (src/components/illustrations) :
 * mêmes dessins, couleurs par variables CSS avec valeur de repli (thème sombre). Vérifie le budget de 40 Ko.
 * Usage : npm run illustrations:build
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ILLUSTRATIONS } from "../src/components/illustrations";

mkdirSync("public/illustrations", { recursive: true });
let over = 0;
for (const { slug, title, Component } of ILLUSTRATIONS) {
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n${renderToStaticMarkup(createElement(Component, { title }))}\n`;
  writeFileSync(`public/illustrations/${slug}.svg`, svg);
  const kb = Buffer.byteLength(svg) / 1024;
  if (kb > 40) over++;
  console.log(`${slug}.svg ${kb.toFixed(1)} Ko${kb > 40 ? "  ← dépasse 40 Ko" : ""}`);
}
if (over) process.exit(1);
