/**
 * Recherche intelligente : texte indexé pour chaque lot et lexique d'usages.
 * Le modèle d'embeddings ne connaît pas le jargon des nuances (« CuZn39Pb3 », « 5083 ») ni les usages
 * d'atelier : on ajoute au texte du lot des synonymes et des usages courants, puis on combine le score
 * du modèle avec un score de mots-clés (recherche hybride).
 */
import { materialLabel } from "./format";

const MATERIAL_USES: Record<string, string> = {
  acier: "acier, métal ferreux, fer, serrurerie, métallerie, soudure, structure, châssis, construction métallique",
  inox: "inox, acier inoxydable, inoxydable, alimentaire, cuisine professionnelle, extérieur, marine, hygiène, non rouillé",
  aluminium: "aluminium, alu, métal léger, non ferreux, usinage, menuiserie alu, cadre léger",
  cuivre_laiton: "cuivre, laiton, bronze, métal jaune, non ferreux, décolletage, robinetterie, plomberie, raccords, électricité, connectique",
  bois: "bois, menuiserie, mobilier, meuble, étagère, agencement, ébénisterie, bricolage, aménagement",
  plastique: "plastique, polymère, matière synthétique",
  autre: "divers",
};

const METALS = new Set(["acier", "inox", "aluminium", "cuivre_laiton"]);
/** Usages structurels : seulement pour les métaux (un tube PVC ne fait pas un châssis). */
const METAL_FORM_USES: Record<string, string> = {
  profilé: "cornière, fer plat, poutrelle, ossature métallique, cadre, structure",
  tôle: "découpe laser, pliage, habillage, carrosserie, bardage, soudure",
  barre: "axe, tournage, usinage, pièce mécanique",
  tube: "châssis, cadre, garde-corps, rambarde, structure, remorque, portail",
};
const FORM_USES: Record<string, string> = {
  profilé: "profilé",
  tôle: "tôle, feuille",
  barre: "barre, rond, plat",
  plaque: "plaque, panneau, découpe, gabarit, protection",
  tube: "tube, tuyau",
  copeaux: "copeaux, ferraille, recyclage, refonte, déchet métallique, à refondre",
  palette: "chevrons, tasseaux, bois de palette, débit",
  rouleau: "rouleau, bobine, feuillard",
  panneau: "panneau, étagère, plateau, caisse, aménagement de véhicule, cloison",
  granulés: "granulés, matière première, injection, moulage, extrusion",
  vrac: "vrac, chutes en vrac, petites pièces",
  surstock: "surstock, neuf, fin de série, stock dormant",
};

/** Nuances et désignations courantes → usages (cherchés dans le grade, le titre et la description). */
const GRADE_USES: [RegExp, string][] = [
  [/pmma|plexi/i, "plexiglas, verre acrylique, transparent, vitrine, présentoir, protection, signalétique"],
  [/polycarbonate|\bpc\b/i, "polycarbonate, transparent, incassable, toiture de serre, abri, protection"],
  [/pvc expans/i, "PVC expansé, forex, panneau léger, signalétique, enseigne, impression"],
  [/\bpvc\b/i, "PVC, évacuation, gaine, canalisation"],
  [/pehd|pebd|\bpe\b|film pe/i, "polyéthylène, emballage, film, bâche, cuve"],
  [/\bpp\b/i, "polypropylène, injection, bac, caisse"],
  [/mousse/i, "mousse, calage, emballage, protection, isolation"],
  [/ch[eê]ne/i, "chêne, bois noble, bois massif, feuillu, table, plateau, parquet"],
  [/h[eê]tre/i, "hêtre, bois dur, feuillu, tasseaux"],
  [/contreplaqu/i, "contreplaqué, multiplis, étagère, caisse, aménagement de véhicule"],
  [/\bmdf\b/i, "MDF, médium, panneau de fibres, mobilier, peinture"],
  [/\bosb\b/i, "OSB, panneau de construction, cloison, plancher"],
  [/[eé]pic[eé]a|sapin|r[eé]sineux/i, "résineux, sapin, épicéa, charpente, ossature bois"],
  [/galva/i, "galvanisé, zingué, anticorrosion, extérieur"],
  [/ipe|hea|heb|upn/i, "poutre, poutrelle, charpente métallique, structure, portique"],
  [/42crmo4|c45|allié/i, "acier allié, traitement thermique, arbre, axe, engrenage, usinage"],
  [/dc0\d/i, "tôle fine, emboutissage, pliage"],
  [/s235|s355/i, "acier de construction"],
  [/316|304/i, "inox alimentaire, marine, cuisine professionnelle"],
  [/5083|5754/i, "alu marine, aluminium épais, gabarit, usinage, bateau"],
  [/606\d/i, "profilé alu, menuiserie, cadre, vitrage"],
  [/cuzn|laiton/i, "laiton, décolletage, robinetterie, raccords"],
  [/cu-dhp|cuivre/i, "tube cuivre, plomberie, chauffage, climatisation, frigoriste"],
  [/copeau/i, "ferraille, recyclage, refonte"],
];

export interface SearchableLot {
  title: string;
  material: string;
  form?: string | null;
  grade?: string | null;
  dimensions?: string | null;
  packaging?: string | null;
  description?: string | null;
}

/** Texte indexé pour un lot : contenu de l'annonce + usages et synonymes. */
export function lotSearchText(l: SearchableLot): string {
  const base = [l.title, l.grade, l.dimensions, l.packaging, l.description].filter(Boolean).join(". ");
  const hay = `${l.title} ${l.grade ?? ""} ${l.description ?? ""}`;
  const uses = [
    MATERIAL_USES[l.material] ?? materialLabel(l.material),
    l.form ? FORM_USES[l.form] : null,
    l.form && METALS.has(l.material) ? METAL_FORM_USES[l.form] : null,
    ...GRADE_USES.filter(([re]) => re.test(hay)).map(([, u]) => u),
  ].filter(Boolean);
  return `${base}. Usages et synonymes : ${uses.join(", ")}`.slice(0, 1200);
}

const STOP = new Set(
  "les des une un pour avec sans dans sur par aux du de la le et ou en au est pas plus moins chez quoi faire fabriquer cherche recherche besoin veux voudrais trouver matière matiere chute chutes lot lots".split(" "),
);

/** Minuscules, sans accents, ponctuation → espaces. */
export const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const SUFFIXES = ["ement", "ation", "euse", "ure", "age", "eur", "ees", "es", "er", "ee", "s", "x", "e"];
/** Racinisation minimale : retire le suffixe courant le plus long puis garde 5 lettres (« soudure » ~ « souder »). */
export const stem = (w: string) => {
  for (const suf of SUFFIXES) if (w.length - suf.length >= 3 && w.endsWith(suf)) return w.slice(0, -suf.length).slice(0, 5);
  return w.slice(0, 5);
};

export const queryTerms = (q: string) => [...new Set(fold(q).split(" ").filter((w) => w.length >= 3 && !STOP.has(w)))];

/**
 * Part des termes de la requête présents dans le texte (comparaison des racines,
 * pour tolérer pluriels et variantes : « raccords » ~ « raccord », « souder » ~ « soudure »).
 */
export function keywordScore(query: string, text: string): number {
  const terms = queryTerms(query);
  if (terms.length === 0) return 0;
  const words = new Set(fold(text).split(" ").map(stem));
  const hit = terms.filter((t) => words.has(stem(t))).length;
  return hit / terms.length;
}
