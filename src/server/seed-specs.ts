import "server-only";
import type { Queryable } from "./db";
import { INITIAL_GRADES } from "./specs-data";
import { saveLotSpecs } from "./specs";
import { putFile } from "./storage";
import { PdfBuilder } from "./pdf";
import type { Bound, Provenance, Specs } from "@/lib/specs";

/**
 * Fiches techniques de démonstration (K9) : chaque lot du jeu d'essai reçoit une fiche réaliste, avec plusieurs
 * niveaux de complétude et de provenance. Les valeurs normatives ne viennent que du référentiel (sourcé) et sont
 * marquées « valeur normative, non mesurée ». Un lot reçoit un certificat PDF FICTIF, étiqueté comme tel.
 * Idempotent : ne touche que les lots dont la fiche est vide. Version suivie dans `settings`.
 */
const MARKER = "seed_specs_version";
const VERSION = 1;

function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export interface LotLite {
  id: string;
  material: string;
  form: string | null;
  grade: string | null;
  condition: string;
  status: string;
  seller_org_id: string;
  estimated_weight_kg: string;
}

const normGrade = (family: string, grade: string | null) => {
  const g = (grade ?? "").toLowerCase();
  const fams = family === "inox" ? ["inox"] : [family];
  const hit = INITIAL_GRADES.find((x) => fams.includes(x.family) && [x.designation, ...(x.aliases ?? [])].some((a) => g.includes(a.toLowerCase())));
  return hit ?? null;
};

const range = (min: number, max: number): Bound => ({ min, max });

/** Fiche de démonstration pour un lot. Niveau : 0 = fiche de base, 1 = complète, 2 = très complète. */
export function demoSpecs(lot: LotLite, level: 0 | 1 | 2, r: () => number): { specs: Specs; provenance: Record<string, Provenance> } {
  const s: Specs = {};
  const p: Record<string, Provenance> = {};
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const form = (lot.form ?? "").toLowerCase();
  // Champs communs obligatoires
  s.homogeneite = level === 0 && r() < 0.4 ? "plusieurs_references" : "homogene";
  s.conditionnement = form.includes("granul") ? "big_bag" : form.includes("rouleau") ? "rouleau" : form.includes("copeaux") || form.includes("vrac") ? "bac" : pick(["palette", "palette", "caisse", "botte"]);
  s.stockage = r() < 0.8 ? "interieur" : "exterieur";
  s.etat_surface = lot.condition === "legerement_oxyde" ? ["oxyde"] : lot.condition === "souille" ? ["souille"] : r() < 0.25 ? ["huile"] : ["propre"];
  s.disponibilite = r() < 0.35 ? "recurrente" : "ponctuelle";
  if (s.disponibilite === "recurrente") s.frequence = pick(["hebdomadaire", "bimensuelle", "mensuelle"]);
  s.certificat_disponible = level === 2 && ["acier", "inox", "aluminium"].includes(lot.material) ? "certificat_3_1" : level >= 1 && r() < 0.3 ? "fiche_technique" : "non";
  s.enlevement = r() < 0.6 ? ["quai", "chariot"] : ["chariot"];
  if (level >= 1) {
    s.procede_origine = ["acier", "inox"].includes(lot.material) ? pick(["decoupe_laser", "cisaillage", "sciage", "plasma"]) : lot.material === "bois" ? "sciage" : lot.material === "plastique" ? pick(["injection", "extrusion", "usinage"]) : pick(["sciage", "usinage", "extrusion"]);
    s.usages_conseilles = lot.material === "bois" ? ["menuiserie", "prototypage"] : lot.material === "plastique" ? ["prototypage", "injection"] : ["usinage", "soudage", "prototypage"].slice(0, 2 + Math.floor(r() * 2));
    s.anciennete_stock = pick(["moins_1_mois", "1_6_mois"]);
  }
  if (level === 2) {
    s.nombre_pieces = 10 + Math.floor(r() * 60);
    s.substances_reglementees = ["aucune_connue"];
  }
  if (lot.condition === "neuf_non_utilise") {
    s.reference_fabricant = `REF-DEMO-${Math.floor(1000 + r() * 8999)}`;
    s.emballage_origine = pick(["intact", "intact", "ouvert"]);
    p.reference_fabricant = "marquage";
  }
  const g = normGrade(lot.material, lot.grade);
  const designation = g?.designation ?? (lot.grade || "Non identifiée");
  const compositionFromNorm = () => {
    if (g?.composition && Object.keys(g.composition).length) return g.composition;
    return null;
  };
  switch (lot.material) {
    case "acier":
    case "inox": {
      if (lot.material === "acier") s.famille_precise = /dx51|galva/i.test(lot.grade ?? "") ? "galvanise_revetu" : /42crmo|c45/i.test(lot.grade ?? "") ? "allie" : "construction_non_allie";
      s.nuance = designation;
      p.nuance = level === 2 ? "certificat" : r() < 0.5 ? "marquage" : "declare";
      s.forme_detail = form.includes("prof") ? "profile" : form.includes("tôle") || form.includes("tole") ? "tole" : form.includes("tube") ? "tube" : form.includes("barre") ? "barre" : form.includes("rouleau") || form.includes("surstock") ? "bobine" : form.includes("copeaux") ? "copeaux" : form.includes("plaque") ? "plaque" : "autre";
      const t = s.forme_detail === "tole" ? pick([[1.5, 3], [3, 6], [6, 12], [8, 15]]) : s.forme_detail === "plaque" ? [15, 40] : s.forme_detail === "bobine" ? [0.8, 1.5] : s.forme_detail === "tube" ? [2, 4] : s.forme_detail === "copeaux" ? [0.2, 1] : [5, 10];
      s.epaisseur = range(t[0], t[1]);
      if (level >= 1) {
        s.longueur = range(500, pick([1500, 2000, 3000]));
        if (["tole", "plaque", "bobine"].includes(String(s.forme_detail))) s.largeur = range(200, pick([800, 1000, 1250]));
        s.etat_livraison = /dc0|dx5/i.test(designation) ? "lamine_froid" : "lamine_chaud";
        s.surface = lot.material === "inox" ? pick(["brut", "film"]) : /galva|dx51/i.test(lot.grade ?? "") ? "galvanise" : lot.condition === "legerement_oxyde" ? "calamine" : pick(["brut", "decape", "huile"]);
        s.procede_coupe = pick(["laser", "cisaille", "scie"]);
        if (lot.material === "acier") s.degre_rouille = lot.condition === "legerement_oxyde" ? "leger" : "aucun";
        if (lot.material === "inox") s.finition_inox = pick(["2B", "brosse"]);
      }
      const comp = compositionFromNorm();
      if (comp && (level >= 1 || lot.material === "inox")) {
        s.composition = comp;
        p.composition = level === 2 ? "certificat" : "normatif";
      } else if (lot.material === "inox") {
        // Inox : composition obligatoire. Sans plage sourcée, seule une valeur déclarée minimale (Cr / Ni) est indiquée.
        s.composition = { Cr: { min: 16, max: 19 }, Ni: { min: 8, max: 12 } };
        p.composition = "declare";
      }
      if (level === 2 && g?.properties?.limite_elastique) {
        s.limite_elastique = { min: 250 + Math.round(r() * 60), max: null };
        p.limite_elastique = "certificat";
      }
      if (level === 2) s.numero_coulee = `DEMO-${Math.floor(100000 + r() * 899999)}`;
      break;
    }
    case "aluminium": {
      s.alliage = g?.designation ?? (lot.grade?.match(/\d{4}/)?.[0] ?? "6060");
      p.alliage = level === 2 ? "certificat" : "marquage";
      s.etat_metallurgique = /50|57|1050/.test(String(s.alliage)) ? "H111" : pick(["T5", "T6"]);
      p.etat_metallurgique = "declare";
      s.forme_detail = form.includes("prof") ? "profile" : form.includes("plaque") ? "plaque" : form.includes("tube") ? "tube" : "tole";
      s.epaisseur = s.forme_detail === "plaque" ? range(10, 40) : s.forme_detail === "profile" ? range(1.4, 2.5) : range(2, 6);
      if (level >= 1) {
        s.longueur = range(500, 2500);
        s.procede = s.forme_detail === "profile" || s.forme_detail === "tube" ? "extrude" : "lamine";
        s.traitement_surface = /laqu/i.test(lot.grade ?? "") ? "laque" : pick(["brut", "brut", "anodise"]);
      }
      const comp = compositionFromNorm();
      if (comp && level >= 1) {
        s.composition = comp;
        p.composition = "normatif";
      }
      break;
    }
    case "cuivre_laiton": {
      s.designation = designation;
      p.designation = level === 2 ? "certificat" : "marquage";
      s.forme_detail = form.includes("tube") ? "tube" : form.includes("plaque") ? "tole" : "barre";
      if (level >= 1) {
        s.longueur = range(200, 1000);
        s.surface = "brut";
        if (s.forme_detail === "tole") s.epaisseur = range(1, 5);
        else s.diametre = range(8, 40);
      }
      break;
    }
    case "bois": {
      const gr = (lot.grade ?? "").toLowerCase();
      s.type_bois = gr.includes("contreplaqu") ? "contreplaque" : gr.includes("mdf") ? "mdf" : gr.includes("osb") ? "osb" : form.includes("palette") && !gr.includes("rabot") ? "palette" : "massif";
      const ess = gr.includes("chêne") || gr.includes("chene") ? "chene" : gr.includes("hêtre") || gr.includes("hetre") ? "hetre" : gr.includes("épicéa") || gr.includes("epicea") ? "epicea" : gr.includes("bouleau") ? null : null;
      if (s.type_bois === "massif" || ess) {
        s.essence = ess ?? "epicea";
        p.essence = "declare";
      }
      if (s.type_bois === "massif" || s.type_bois === "lamelle_colle" || level >= 1) {
        s.humidite = s.type_bois === "massif" ? 10 + Math.round(r() * 8) : 8;
        p.humidite = level === 2 ? "analyse" : "declare";
        s.mode_sechage = "sechoir";
      }
      s.traitement = ["mdf", "osb", "contreplaque"].includes(String(s.type_bois)) ? "non_traite" : pick(["non_traite", "non_traite", "verni"]);
      s.epaisseur = ["mdf", "osb", "contreplaque"].includes(String(s.type_bois)) ? range(12, 22) : range(27, 63);
      s.longueur = range(300, 1800);
      s.pieces_metalliques = s.type_bois === "palette";
      if (level >= 1) {
        s.certification = pick(["pefc", "fsc", "inconnue"]);
        if (["mdf", "osb", "contreplaque", "particules"].includes(String(s.type_bois))) s.classe_formaldehyde = "E1";
        s.largeur = range(100, 600);
      }
      break;
    }
    case "plastique": {
      const gr = (lot.grade ?? "").toUpperCase();
      s.polymere = gr.includes("PEHD") || gr.includes("PE-HD") ? "PE-HD" : gr.includes("PEBD") || gr.includes("FILM PE") ? "PE-LD" : gr.includes("PMMA") ? "PMMA" : gr.includes("POLYCARB") || gr === "PC" ? "PC" : gr.includes("PVC") ? "PVC" : gr.includes("PP") ? "PP" : "autre";
      p.polymere = level === 2 ? "certificat" : "declare";
      s.origine_matiere = lot.condition === "neuf_non_utilise" ? "vierge" : pick(["vierge", "vierge", "regeneree"]);
      s.couleur = gr.includes("PMMA") || gr.includes("POLYCARB") ? "naturel" : pick(["naturel", "noir", "blanc"]);
      s.forme_detail = form.includes("granul") ? "granules" : form.includes("tube") ? "tubes" : form.includes("rouleau") ? "films" : "plaques";
      s.proprete = "propre";
      if (s.forme_detail === "plaques") s.epaisseur = range(3, 10);
      if (level >= 1) {
        s.charges = ["aucune"];
        s.melange_polymeres = false;
      }
      if (level === 2) {
        s.mfi = "Voir fiche technique fabricant";
        p.mfi = "declare";
      }
      break;
    }
    default: {
      s.matiere_dominante = lot.grade || "Matière non précisée";
      s.forme_libre = lot.form || "Divers";
      s.etat_libre = "Propre";
    }
  }
  return { specs: s, provenance: p };
}

export async function demoCertificatePdf(designation: string, coulee: string) {
  const b = await PdfBuilder.create("DOCUMENT DE DÉMONSTRATION — aucune valeur contractuelle — La Bonne Chute (projet étudiant)");
  b.title("Certificat de réception 3.1 (EN 10204) — DOCUMENT DE DÉMONSTRATION");
  b.box("Ce document est FICTIF. Il illustre l'affichage d'un certificat matière joint à un lot dans l'application. Il ne provient d'aucun producteur et n'atteste d'aucune mesure.");
  b.kv([
    ["Nuance", designation],
    ["Numéro de coulée", coulee],
    ["Producteur", "Aciérie fictive (démonstration)"],
  ]);
  b.text("Composition et propriétés : voir la fiche du lot. Valeurs de démonstration.");
  return Buffer.from(await b.doc.save());
}

/** Remplit les fiches vides des lots de démonstration. Retourne le nombre de lots complétés. */
export async function seedDemoSpecsIfMissing(q: Queryable): Promise<number> {
  const done = await q.one<{ value: unknown }>("select value from settings where key = $1", [MARKER]);
  if (done && Number(done.value) >= VERSION) return 0;
  const lots = await q.query<LotLite>(
    "select id, material, form, grade, condition, status, seller_org_id, estimated_weight_kg from lots where specs = '{}'::jsonb order by created_at",
  );
  let certified = false;
  for (const [i, lot] of lots.entries()) {
    const r = rng(lot.id);
    const level = (i % 5 === 0 ? 2 : i % 5 === 1 || i % 5 === 3 ? 1 : 0) as 0 | 1 | 2;
    const { specs, provenance } = demoSpecs(lot, level, r);
    // Un lot d'acier S235 reçoit le certificat fictif (premier rencontré, lot en ligne).
    if (!certified && level === 2 && lot.material === "acier" && lot.status === "publie" && String(specs.nuance) === "S235JR") {
      const key = await putFile(`docs/${lot.seller_org_id}`, await demoCertificatePdf("S235JR", String(specs.numero_coulee ?? "DEMO")), "pdf", "application/pdf", q);
      await q.query(
        `insert into lot_documents(lot_id, organization_id, kind, storage_path, filename, mime, size_bytes, justifies, confirmed, demo)
         values ($1,$2,'certificat_3_1',$3,'certificat-3-1-DEMONSTRATION.pdf','application/pdf',0,$4,true,true)`,
        [lot.id, lot.seller_org_id, key, ["nuance", "composition", "limite_elastique"]],
      );
      certified = true;
    } else if (level === 2) {
      // Sans document, « Certificat joint » n'est pas permis : la provenance redescend (cleanProvenance).
    }
    await saveLotSpecs(lot.id, { specs, provenance }, { enforceRequired: false }, q);
    if (lot.status !== "brouillon") await q.query("update lots set hazard_declared_at = coalesce(hazard_declared_at, created_at) where id = $1", [lot.id]);
  }
  await q.query(
    `insert into settings(key, value, description) values ($1, $2, 'Version des fiches techniques de démonstration')
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [MARKER, JSON.stringify(VERSION)],
  );
  return lots.length;
}
