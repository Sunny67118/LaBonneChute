/**
 * Référentiels matières initiaux (chantier K10). Ils sont copiés UNE FOIS en base, puis administrables
 * (page admin « Référentiels matières ») : rien n'est lu ici à l'exécution, la base fait foi.
 * Toutes les lignes sont au statut « à valider ». Aucune valeur normative n'est saisie de mémoire :
 * les compositions renseignées ont été recoupées sur plusieurs sources (citées), les autres restent vides.
 */
import type { Bound, FieldDef, FieldLevel, FieldType, SpecSection } from "@/lib/specs";

type Opt = [string, string];
type Def = Omit<FieldDef, "family" | "ord" | "options" | "input_units" | "validation" | "help_fr" | "unit" | "show_in_card" | "filterable" | "sensitive"> & {
  help_fr?: string | null;
  unit?: string | null;
  input_units?: string[];
  options?: Opt[];
  validation?: FieldDef["validation"];
  show_in_card?: boolean;
  filterable?: boolean;
  sensitive?: boolean;
};

const f = (key: string, label_fr: string, type: FieldType, level: FieldLevel, section: SpecSection, extra: Partial<Def> = {}): Def => ({ key, label_fr, type, level, section, ...extra });
const LEN = { unit: "mm", input_units: ["mm", "cm", "m"] };
const MPA = { unit: "MPa", input_units: ["MPa", "N/mm²", "GPa"] };
const SRC_HELP = "Indiquez la source de la valeur (certificat, analyse, marquage, déclaration).";

const CONDITIONNEMENT: Opt[] = [["palette", "Palette"], ["big_bag", "Big bag"], ["caisse", "Caisse"], ["bac", "Bac"], ["vrac", "Vrac / benne"], ["botte", "Botte / fagot"], ["rouleau", "Rouleau / bobine"]];
const USAGES: Opt[] = [
  ["usinage", "Usinage"], ["soudage", "Soudage"], ["decoupe", "Découpe"], ["pliage", "Pliage / formage"], ["emboutissage", "Emboutissage"],
  ["structure", "Petite structure / chaudronnerie"], ["menuiserie", "Menuiserie / agencement"], ["emballage", "Calage / emballage"],
  ["prototypage", "Prototypage / pièces unitaires"], ["injection", "Injection / extrusion"], ["refonte", "Refonte / recyclage matière"], ["pedagogie", "Formation / atelier pédagogique"],
];

const COMMUN: Def[] = [
  f("designation_commerciale", "Désignation commerciale", "text", "recommended", "identification", { help_fr: "Le nom usuel du produit d'origine, ex. « tôle laminée à chaud », « profilé de menuiserie ».", show_in_card: false }),
  f("norme_reference", "Norme ou référence de la désignation", "text", "recommended", "identification", { help_fr: "Ex. EN 10025-2, EN 573-3, ISO 1043, ou la référence du fabricant." }),
  f("procede_origine", "Procédé d'origine de la chute", "enum", "recommended", "identification", {
    help_fr: "Le procédé qui a produit la chute : il renseigne sur l'état des bords (zone affectée thermiquement, bavures).",
    options: [["decoupe_laser", "Découpe laser"], ["plasma", "Plasma"], ["oxycoupage", "Oxycoupage"], ["cisaillage", "Cisaillage"], ["poinconnage", "Poinçonnage"], ["sciage", "Sciage"], ["fraisage", "Fraisage"], ["usinage", "Usinage"], ["injection", "Injection"], ["extrusion", "Extrusion"], ["autre", "Autre"]],
  }),
  f("homogeneite", "Homogénéité du lot", "enum", "required", "identification", {
    help_fr: "Un lot homogène (une seule référence) est beaucoup plus facile à réemployer.",
    options: [["homogene", "Monolot homogène"], ["plusieurs_references", "Plusieurs références identifiées"], ["melange", "Mélange"]],
    show_in_card: true, filterable: true,
  }),
  f("nombre_pieces", "Nombre de pièces", "number", "optional", "dimensions", { validation: { min: 1, max: 1_000_000 }, help_fr: "Approximatif si besoin. Sert au contrôle poids / volume." }),
  f("poids_unitaire", "Poids unitaire", "number", "optional", "dimensions", { unit: "kg", input_units: ["g", "kg", "t"], validation: { min: 0, max: 100_000 } }),
  f("conditionnement", "Conditionnement", "enum", "required", "dimensions", { options: CONDITIONNEMENT }),
  f("stockage", "Stockage", "enum", "required", "dimensions", { options: [["interieur", "Intérieur, abrité"], ["exterieur", "Extérieur"]], help_fr: "Un stockage extérieur peut entraîner oxydation ou reprise d'humidité." }),
  f("anciennete_stock", "Ancienneté du stock", "enum", "optional", "dimensions", { options: [["moins_1_mois", "Moins d'un mois"], ["1_6_mois", "1 à 6 mois"], ["6_12_mois", "6 à 12 mois"], ["plus_1_an", "Plus d'un an"]] }),
  f("etat_surface", "État de surface", "multi", "required", "dimensions", {
    options: [["propre", "Propre"], ["huile", "Huilé"], ["peint", "Peint"], ["oxyde", "Oxydé"], ["humide", "Humide"], ["souille", "Souillé"]],
    show_in_card: true, filterable: true,
  }),
  f("souillures", "Nature des souillures", "text", "optional", "dimensions", { help_fr: "Ex. huile de coupe, poussière, colle. Les lots souillés par des substances dangereuses sont refusés." }),
  f("disponibilite", "Disponibilité", "enum", "required", "identification", {
    options: [["ponctuelle", "Ponctuelle"], ["recurrente", "Récurrente"]],
    help_fr: "Récurrente : vous produisez régulièrement cette chute (suivi des flux pour les acheteurs).", filterable: true,
  }),
  f("frequence", "Fréquence habituelle", "enum", "optional", "identification", {
    options: [["hebdomadaire", "Chaque semaine"], ["bimensuelle", "Toutes les deux semaines"], ["mensuelle", "Chaque mois"], ["trimestrielle", "Chaque trimestre"], ["irreguliere", "Irrégulière"]],
    validation: { requiredWhen: { key: "disponibilite", in: ["recurrente"] } },
  }),
  f("volume_habituel", "Volume habituel par dépôt", "number", "optional", "identification", { unit: "kg", input_units: ["kg", "t"], validation: { min: 0, max: 1_000_000 } }),
  f("certificat_disponible", "Certificat ou rapport disponible", "enum", "required", "tracabilite", {
    options: [["non", "Aucun"], ["certificat_3_1", "Certificat 3.1 (EN 10204)"], ["certificat_2_2", "Relevé de contrôle 2.2 (EN 10204)"], ["rapport_analyse", "Rapport d'analyse"], ["fiche_technique", "Fiche technique fabricant"], ["autre", "Autre document"]],
    help_fr: "Joignez le document à l'étape « Documents » : il fait passer les valeurs justifiées en « Certificat joint ».", filterable: true,
  }),
  f("numero_lot", "Numéro de lot / coulée / commande", "text", "optional", "tracabilite"),
  f("fds_jointe", "Fiche technique ou FDS jointe", "boolean", "optional", "tracabilite"),
  f("substances_reglementees", "Substances réglementées éventuelles", "multi", "optional", "conformite", {
    options: [["aucune_connue", "Aucune connue"], ["reach", "Substance REACH (liste candidate)"], ["rohs", "Restriction RoHS"], ["plomb", "Plomb"], ["chrome_vi", "Chrome VI"], ["formaldehyde", "Formaldéhyde"]],
    help_fr: "À indiquer quand c'est pertinent (ex. laiton au plomb, panneaux collés). Une information honnête évite les litiges.",
  }),
  f("enlevement", "Conditions d'enlèvement", "multi", "required", "conformite", {
    options: [["quai", "Quai de chargement"], ["chariot", "Chariot élévateur sur place"], ["pont_roulant", "Pont roulant"], ["manuel", "Chargement à la main"], ["hayon", "Camion à hayon nécessaire"]],
  }),
  f("poids_max_manutention", "Poids maximum manutentionnable", "number", "optional", "conformite", { unit: "kg", input_units: ["kg", "t"], validation: { min: 0, max: 100_000 } }),
  f("usages_conseilles", "Usages pour lesquels la matière convient", "multi", "recommended", "compatibilite", { options: USAGES, help_fr: "Sous la responsabilité du vendeur. Aide l'acheteur à se projeter." }),
  f("usages_deconseilles", "Usages déconseillés", "multi", "optional", "compatibilite", { options: USAGES }),
  f("usage_commentaire", "Commentaire d'usage", "text", "optional", "compatibilite", { validation: { maxLength: 300 } }),
];

// Acier et inox : socle ferreux commun, puis spécificités.
const ferreux = (inox: boolean): Def[] => [
  ...(inox
    ? []
    : [f("famille_precise", "Famille précise", "enum", "required", "identification", {
        options: [["construction_non_allie", "Acier de construction non allié"], ["allie", "Acier allié"], ["galvanise_revetu", "Acier galvanisé ou revêtu"], ["outils", "Acier à outils"], ["fonte", "Fonte"]],
        help_fr: "Pour l'acier inoxydable, choisissez la matière « Inox ».", filterable: true,
      })]),
  f("nuance", "Désignation / nuance normalisée", "autocomplete", "required", "identification", {
    help_fr: inox ? "Ex. 1.4307 (304L), 1.4404 (316L). Lue sur le marquage ou le certificat." : "Ex. S235JR, S355J2, DC01, C45. Lue sur le marquage ou le certificat.",
    sensitive: true, show_in_card: true, filterable: true,
  }),
  f("numero_matiere", "Numéro matière", "text", "optional", "identification", { help_fr: "Ex. 1.0038, 1.4307." }),
  f("composition", "Composition chimique (% massique)", "composition", inox ? "required" : "recommended", "composition", {
    help_fr: `Éléments principaux (C, Mn, Si, P, S, Cr, Ni, Mo, Cu, N…), en valeur ou en fourchette. ${SRC_HELP}`, sensitive: true,
  }),
  f("limite_elastique", "Limite d'élasticité", "range", "recommended", "proprietes", { ...MPA, sensitive: true, validation: { min: 0, max: 3000 } }),
  f("resistance_traction", "Résistance à la traction", "range", "recommended", "proprietes", { ...MPA, sensitive: true, validation: { min: 0, max: 3500 } }),
  f("allongement", "Allongement à la rupture", "percent", "recommended", "proprietes", { sensitive: true }),
  f("durete", "Dureté", "text", "optional", "proprietes", { help_fr: "Avec l'échelle : ex. « 160 HB », « 35 HRC ».", sensitive: true }),
  f("resilience", "Résilience", "text", "optional", "proprietes", { help_fr: "Ex. « 27 J à 0 °C ».", sensitive: true }),
  f("etat_livraison", "État de livraison", "enum", "recommended", "proprietes", {
    options: [["lamine_chaud", "Laminé à chaud"], ["lamine_froid", "Laminé à froid"], ["recuit", "Recuit"], ["normalise", "Normalisé"], ["trempe_revenu", "Trempé-revenu"], ["ecroui", "Écroui"], ["autre", "Autre"]],
  }),
  f("forme_detail", "Forme", "enum", "required", "dimensions", {
    options: [["tole", "Tôle"], ["plaque", "Plaque"], ["barre", "Barre"], ["rond", "Rond"], ["plat", "Plat"], ["profile", "Profilé"], ["tube", "Tube"], ["bobine", "Bobine / feuillard"], ["copeaux", "Copeaux"], ["autre", "Autre"]],
    show_in_card: true, filterable: true,
  }),
  f("profil_type", "Type de profilé", "enum", "optional", "dimensions", {
    options: [["IPE", "IPE"], ["HEA", "HEA"], ["HEB", "HEB"], ["UPN", "UPN"], ["corniere", "Cornière"], ["tube_carre", "Tube carré"], ["tube_rect", "Tube rectangulaire"], ["tube_rond", "Tube rond"], ["autre", "Autre"]],
  }),
  f("epaisseur", "Épaisseur", "range", "required", "dimensions", { ...LEN, validation: { min: 0.01, max: 2000 }, show_in_card: true, filterable: true, help_fr: "Minimum et maximum si les chutes varient." }),
  f("largeur", "Largeur", "range", "recommended", "dimensions", { ...LEN, validation: { min: 0.1, max: 20000 }, filterable: true }),
  f("longueur", "Longueur", "range", "recommended", "dimensions", { ...LEN, validation: { min: 0.1, max: 50000 }, filterable: true }),
  f("diametre", "Diamètre", "range", "optional", "dimensions", { ...LEN, validation: { min: 0.1, max: 5000 } }),
  f("tolerances", "Tolérances", "text", "optional", "dimensions"),
  f("planeite", "Planéité", "text", "optional", "dimensions"),
  f("surface", "Surface", "enum", "recommended", "dimensions", {
    options: inox
      ? [["brut", "Brut"], ["decape", "Décapé"], ["film", "Sous film protecteur"], ["peint", "Peint"]]
      : [["brut", "Brut"], ["calamine", "Calaminé"], ["decape", "Décapé"], ["huile", "Huilé"], ["galvanise", "Galvanisé"], ["prelaque", "Prélaqué"], ["peint", "Peint"]],
    filterable: true,
  }),
  ...(inox
    ? [
        f("finition_inox", "Finition", "enum", "recommended", "dimensions", { options: [["1D", "1D (laminé à chaud, décapé)"], ["2B", "2B"], ["BA", "BA (recuit brillant)"], ["brosse", "Brossé"], ["poli", "Poli"], ["autre", "Autre"]], filterable: true }),
        f("film_protecteur", "Film protecteur", "boolean", "optional", "dimensions"),
      ]
    : [
        f("epaisseur_zinc", "Épaisseur de zinc", "number", "optional", "dimensions", { unit: "µm", validation: { min: 0, max: 300 } }),
        f("degre_rouille", "Degré de rouille", "enum", "recommended", "dimensions", { options: [["aucun", "Aucun"], ["leger", "Léger"], ["marque", "Marqué"]], filterable: true }),
      ]),
  f("magnetique", "Magnétique", "boolean", "optional", "proprietes", { help_fr: "Test à l'aimant : utile pour distinguer certaines familles d'inox." }),
  f("procede_coupe", "Procédé de coupe", "enum", "recommended", "dimensions", {
    options: [["laser", "Laser"], ["plasma", "Plasma"], ["oxycoupage", "Oxycoupage"], ["cisaille", "Cisaille"], ["scie", "Scie"], ["poincon", "Poinçon"]],
    help_fr: "La zone affectée thermiquement et les bords durcis comptent pour l'usinage et le soudage.",
  }),
  f("soudabilite", "Soudabilité déclarée", "text", "optional", "proprietes"),
  f("numero_coulee", "Numéro de coulée", "text", "optional", "tracabilite"),
];

const ALUMINIUM: Def[] = [
  f("alliage", "Alliage normalisé", "autocomplete", "required", "identification", { help_fr: "Désignation à 4 chiffres : ex. 6060, 6082, 5754, 1050A.", sensitive: true, show_in_card: true, filterable: true }),
  f("etat_metallurgique", "État métallurgique", "autocomplete", "required", "identification", {
    options: [["F", "F"], ["O", "O"], ["H111", "H111"], ["H12", "H12"], ["H14", "H14"], ["H22", "H22"], ["H24", "H24"], ["T4", "T4"], ["T5", "T5"], ["T6", "T6"], ["T66", "T66"]],
    help_fr: "Ex. T5, T6, H111. Indiqué sur le certificat ou le marquage.", sensitive: true, show_in_card: true, filterable: true,
  }),
  f("composition", "Composition (% massique)", "composition", "recommended", "composition", { help_fr: `Mg, Si, Cu, Mn, Zn, Fe, Cr, Ti… ${SRC_HELP}`, sensitive: true }),
  f("limite_elastique", "Limite d'élasticité", "range", "optional", "proprietes", { ...MPA, sensitive: true, validation: { min: 0, max: 800 } }),
  f("resistance_traction", "Résistance à la traction", "range", "optional", "proprietes", { ...MPA, sensitive: true, validation: { min: 0, max: 800 } }),
  f("procede", "Procédé", "enum", "recommended", "identification", { options: [["extrude", "Extrudé"], ["lamine", "Laminé"], ["file", "Filé"], ["moule", "Moulé"], ["usine", "Usiné"]] }),
  f("reference_profil", "Référence de matrice / profilé", "text", "optional", "identification"),
  f("forme_detail", "Forme", "enum", "required", "dimensions", { options: [["profile", "Profilé"], ["tole", "Tôle"], ["plaque", "Plaque"], ["barre", "Barre"], ["tube", "Tube"], ["copeaux", "Copeaux"], ["autre", "Autre"]], show_in_card: true, filterable: true }),
  f("epaisseur", "Épaisseur", "range", "required", "dimensions", { ...LEN, validation: { min: 0.01, max: 1000 }, show_in_card: true, filterable: true }),
  f("largeur", "Largeur", "range", "recommended", "dimensions", { ...LEN, validation: { min: 0.1, max: 10000 }, filterable: true }),
  f("longueur", "Longueur", "range", "recommended", "dimensions", { ...LEN, validation: { min: 0.1, max: 30000 }, filterable: true }),
  f("traitement_surface", "Traitement de surface", "enum", "recommended", "dimensions", { options: [["brut", "Brut"], ["anodise", "Anodisé"], ["laque", "Laqué"], ["film", "Sous film"]], filterable: true }),
  f("classe_anodisation", "Anodisation : classe / épaisseur", "text", "optional", "dimensions"),
  f("ral", "Laquage : RAL / épaisseur", "text", "optional", "dimensions"),
  f("numero_lot_presse", "Numéro de lot de presse", "text", "optional", "tracabilite"),
];

const CUIVRE: Def[] = [
  f("designation", "Désignation normalisée", "autocomplete", "required", "identification", { help_fr: "Ex. Cu-ETP, CuZn37, CuZn39Pb3, CuSn8, zinc, titane.", sensitive: true, show_in_card: true, filterable: true }),
  f("composition", "Composition principale (% massique)", "composition", "recommended", "composition", { help_fr: SRC_HELP, sensitive: true }),
  f("purete", "Pureté ou teneur principale", "percent", "recommended", "composition", { sensitive: true }),
  f("forme_detail", "Forme", "enum", "required", "dimensions", { options: [["barre", "Barre"], ["tole", "Tôle"], ["tube", "Tube"], ["fil", "Fil"], ["profile", "Profilé"], ["copeaux", "Copeaux"], ["autre", "Autre"]], show_in_card: true, filterable: true }),
  f("epaisseur", "Épaisseur", "range", "recommended", "dimensions", { ...LEN, validation: { min: 0.01, max: 1000 }, filterable: true }),
  f("diametre", "Diamètre", "range", "optional", "dimensions", { ...LEN, validation: { min: 0.01, max: 2000 } }),
  f("longueur", "Longueur", "range", "recommended", "dimensions", { ...LEN, validation: { min: 0.1, max: 20000 }, filterable: true }),
  f("surface", "État de surface", "enum", "recommended", "dimensions", { options: [["brut", "Brut"], ["decape", "Décapé"], ["oxyde", "Oxydé"], ["etame", "Étamé"], ["verni", "Verni"]] }),
];

const BOIS: Def[] = [
  f("type_bois", "Type", "enum", "required", "identification", {
    options: [["massif", "Bois massif"], ["lamelle_colle", "Lamellé-collé"], ["contreplaque", "Contreplaqué"], ["particules", "Panneau de particules"], ["mdf", "MDF"], ["osb", "OSB"], ["alveolaire_stratifie", "Panneau alvéolé / stratifié"], ["palette", "Palette"], ["chutes_sciage", "Chutes de sciage, copeaux, sciure"]],
    show_in_card: true, filterable: true,
  }),
  f("essence", "Essence", "autocomplete", "optional", "identification", {
    options: [["chene", "Chêne"], ["hetre", "Hêtre"], ["epicea", "Épicéa"], ["sapin", "Sapin"], ["pin", "Pin"], ["douglas", "Douglas"], ["frene", "Frêne"], ["meleze", "Mélèze"], ["peuplier", "Peuplier"], ["noyer", "Noyer"]],
    help_fr: "Obligatoire pour le bois massif et le lamellé-collé.", sensitive: true, show_in_card: true, filterable: true,
    validation: { requiredWhen: { key: "type_bois", in: ["massif", "lamelle_colle"] } },
  }),
  f("nom_botanique", "Nom botanique", "text", "optional", "identification"),
  f("certification", "Gestion durable (FSC / PEFC)", "enum", "recommended", "tracabilite", { options: [["fsc", "FSC"], ["pefc", "PEFC"], ["aucune", "Aucune"], ["inconnue", "Inconnue"]], filterable: true }),
  f("humidite", "Taux d'humidité", "percent", "recommended", "proprietes", {
    help_fr: "Mesuré avec un humidimètre, en % de la masse sèche. Obligatoire pour le bois massif.", sensitive: true, filterable: true, show_in_card: true,
    validation: { requiredWhen: { key: "type_bois", in: ["massif", "lamelle_colle"] } },
  }),
  f("mode_sechage", "Mode de séchage", "enum", "recommended", "proprietes", { options: [["vert", "Vert (non séché)"], ["air", "Séché à l'air"], ["sechoir", "Séché en séchoir"]] }),
  f("date_mesure_humidite", "Date de la mesure d'humidité", "date", "optional", "proprietes"),
  f("qualite_aspect", "Qualité / aspect", "text", "recommended", "proprietes", { help_fr: "Nœuds, fentes, aubier, gauchissement…" }),
  f("classe_resistance", "Classe de résistance", "text", "optional", "proprietes", { help_fr: "Si connue (marquage de structure).", sensitive: true }),
  f("densite", "Masse volumique", "number", "optional", "proprietes", { unit: "kg/m³", validation: { min: 50, max: 1500 }, sensitive: true }),
  f("traitement", "Traitement / finition", "enum", "required", "conformite", {
    options: [["non_traite", "Non traité"], ["traite", "Traité"], ["peint", "Peint"], ["verni", "Verni"], ["lasure", "Lasuré"], ["melamine_plaque", "Mélaminé ou plaqué"]], filterable: true,
  }),
  f("traitement_detail", "Détail du traitement", "enum", "optional", "conformite", { options: [["autoclave", "Autoclave (classe d'emploi)"], ["thermique", "Traitement thermique"], ["ignifuge", "Ignifugé"], ["autre", "Autre"]] }),
  f("colle_liant", "Colle / liant (dérivés)", "text", "optional", "conformite"),
  f("classe_formaldehyde", "Classe d'émission de formaldéhyde", "enum", "recommended", "conformite", { options: [["E1", "E1"], ["E2", "E2"], ["autre", "Autre"], ["inconnue", "Inconnue"]] }),
  f("marquage_palette", "Marquage phytosanitaire (palettes)", "text", "optional", "conformite", { help_fr: "Ex. marque de traitement thermique NIMP 15 / ISPM 15." }),
  f("epaisseur", "Épaisseur (ou section)", "range", "required", "dimensions", { ...LEN, validation: { min: 0.1, max: 1000 }, show_in_card: true, filterable: true }),
  f("largeur", "Largeur", "range", "recommended", "dimensions", { ...LEN, validation: { min: 1, max: 5000 }, filterable: true }),
  f("longueur", "Longueur", "range", "required", "dimensions", { ...LEN, validation: { min: 1, max: 30000 }, filterable: true }),
  f("pieces_metalliques", "Présence de pièces métalliques", "boolean", "required", "dimensions", { help_fr: "Clous, agrafes, ferrures : important pour l'usinage (risque pour les outils)." }),
  f("contamination", "Contamination", "text", "optional", "dimensions", { help_fr: "Huile, peinture (ancienne peinture au plomb ?), colle…" }),
];

const PLASTIQUE: Def[] = [
  f("polymere", "Polymère", "enum", "required", "identification", {
    options: [["PP", "PP"], ["PE-HD", "PE-HD"], ["PE-LD", "PE-LD / LLD"], ["PVC", "PVC"], ["PET", "PET"], ["PS", "PS"], ["ABS", "ABS"], ["PA6", "PA 6"], ["PA66", "PA 66"], ["PC", "PC"], ["PMMA", "PMMA"], ["POM", "POM"], ["PTFE", "PTFE"], ["TPU", "TPU"], ["caoutchouc", "Caoutchouc"], ["composite", "Composite"], ["autre", "Autre"]],
    sensitive: true, show_in_card: true, filterable: true,
  }),
  f("grade_fabricant", "Grade / référence fabricant", "text", "recommended", "identification", { sensitive: true }),
  f("mfi", "Indice de fluidité (MFI / MFR)", "text", "recommended", "proprietes", { help_fr: "Avec les conditions de mesure : ex. « 12 g/10 min (230 °C / 2,16 kg) ».", sensitive: true }),
  f("densite", "Densité", "number", "optional", "proprietes", { validation: { min: 0.01, max: 3 }, sensitive: true }),
  f("temperature_mise_en_oeuvre", "Température de mise en œuvre", "range", "optional", "proprietes", { unit: "°C", validation: { min: -50, max: 500 } }),
  f("charges", "Charges et additifs", "multi", "recommended", "composition", {
    options: [["aucune", "Aucune"], ["fibre_verre", "Fibre de verre"], ["fibre_carbone", "Fibre de carbone"], ["talc", "Talc / minéral"], ["ignifugeant", "Ignifugeant"], ["stabilisant", "Stabilisants"], ["colorant", "Colorant / mélange-maître"]],
    filterable: true,
  }),
  f("taux_charge", "Taux de charge", "percent", "optional", "composition", { sensitive: true, filterable: true }),
  f("classe_feu", "Résistance au feu", "text", "optional", "proprietes", { help_fr: "Ex. classe UL94 si connue." }),
  f("origine_matiere", "Origine de la matière", "enum", "required", "identification", { options: [["vierge", "Vierge"], ["regeneree", "Régénérée"], ["recyclee", "Recyclée"]], filterable: true }),
  f("taux_recycle", "Taux de matière recyclée", "percent", "recommended", "composition", { filterable: true }),
  f("melange_polymeres", "Mélange de polymères", "boolean", "recommended", "composition"),
  f("couleur", "Couleur", "enum", "required", "identification", { options: [["naturel", "Naturel"], ["noir", "Noir"], ["blanc", "Blanc"], ["couleur", "Couleur"], ["melange", "Mélange de couleurs"]], show_in_card: true, filterable: true }),
  f("ral_pantone", "RAL / Pantone", "text", "optional", "identification"),
  f("forme_detail", "Forme", "enum", "required", "dimensions", {
    options: [["granules", "Granulés"], ["plaques", "Plaques"], ["profiles", "Profilés"], ["films", "Films"], ["tubes", "Tubes"], ["pieces_rebutees", "Pièces injectées rebutées"], ["carottes", "Carottes / canaux d'alimentation"], ["broye", "Broyé"], ["blocs", "Blocs"], ["mousses", "Mousses"]],
    show_in_card: true, filterable: true,
  }),
  f("granulometrie", "Granulométrie (broyé)", "text", "optional", "dimensions"),
  f("epaisseur", "Épaisseur", "range", "optional", "dimensions", { ...LEN, validation: { min: 0.001, max: 1000 }, filterable: true }),
  f("proprete", "Propreté", "enum", "required", "dimensions", { options: [["propre", "Propre"], ["legerement_souille", "Légèrement souillé"], ["souille", "Souillé"]], filterable: true }),
  f("humidite", "Humidité", "percent", "optional", "proprietes", { sensitive: true }),
  f("sechage_necessaire", "Séchage nécessaire avant transformation", "boolean", "optional", "proprietes"),
  f("contact_alimentaire", "Contact alimentaire / médical", "boolean", "optional", "conformite", { help_fr: "Seulement avec un justificatif joint (déclaration de conformité)." }),
];

const SURSTOCK: Def[] = [
  f("reference_fabricant", "Référence fabricant", "text", "required", "identification", { sensitive: true, filterable: true }),
  f("marque", "Marque", "text", "recommended", "identification"),
  f("emballage_origine", "Emballage d'origine", "enum", "required", "identification", { options: [["intact", "Intact"], ["ouvert", "Ouvert"], ["abime", "Abîmé"], ["absent", "Absent"]] }),
  f("date_fabrication", "Date de fabrication", "date", "recommended", "tracabilite"),
  f("date_peremption", "Date de péremption", "date", "optional", "tracabilite"),
  f("quantite_par_conditionnement", "Quantité par conditionnement", "text", "optional", "dimensions"),
  f("certificat_conformite", "Certificat de conformité", "boolean", "recommended", "tracabilite"),
  f("raison_surstock", "Raison du surstock", "text", "optional", "identification"),
];

const AUTRE: Def[] = [
  f("matiere_dominante", "Matière dominante", "text", "required", "identification", { show_in_card: true }),
  f("forme_libre", "Forme", "text", "required", "dimensions"),
  f("dimensions_principales", "Dimensions principales", "text", "recommended", "dimensions"),
  f("etat_libre", "État", "text", "required", "dimensions"),
];

const toRows = (family: string, defs: Def[]): FieldDef[] =>
  defs.map((d, i) => ({
    family,
    key: d.key,
    label_fr: d.label_fr,
    help_fr: d.help_fr ?? null,
    type: d.type,
    unit: d.unit ?? null,
    input_units: d.input_units ?? [],
    level: d.level,
    options: (d.options ?? []).map(([value, label]) => ({ value, label })),
    validation: d.validation ?? {},
    section: d.section,
    show_in_card: d.show_in_card ?? false,
    filterable: d.filterable ?? false,
    sensitive: d.sensitive ?? false,
    ord: (i + 1) * 10,
  }));

export const INITIAL_FIELD_DEFINITIONS: FieldDef[] = [
  ...toRows("commun", COMMUN),
  ...toRows("acier", ferreux(false)),
  ...toRows("inox", ferreux(true)),
  ...toRows("aluminium", ALUMINIUM),
  ...toRows("cuivre_laiton", CUIVRE),
  ...toRows("bois", BOIS),
  ...toRows("plastique", PLASTIQUE),
  ...toRows("surstock", SURSTOCK),
  ...toRows("autre", AUTRE),
];

interface GradeSeed {
  family: string;
  designation: string;
  aliases?: string[];
  standard?: string;
  number?: string;
  composition?: Record<string, Bound>;
  properties?: Record<string, Bound>;
  source?: string;
  note?: string;
}

/**
 * Nuances : désignation et norme pour l'autocomplétion. Compositions SEULEMENT quand elles ont été recoupées
 * (sources citées, consultées le 10/12/2026) ; à faire valider sur le texte de la norme en vigueur.
 */
export const INITIAL_GRADES: GradeSeed[] = [
  {
    family: "acier", designation: "S235JR", aliases: ["S235"], standard: "EN 10025-2", number: "1.0038",
    composition: { C: { max: 0.17 }, Mn: { max: 1.4 }, P: { max: 0.035 }, S: { max: 0.035 }, Cu: { max: 0.55 }, N: { max: 0.012 } },
    properties: { limite_elastique: { min: 235 } },
    source: "Salzgitter Flachstahl (analyse de coulée), Metinvest, Thyssenkrupp : fiches producteurs selon EN 10025-2",
    note: "C ≤ 0,17 % jusqu'à 40 mm d'épaisseur (≤ 0,20 % au-delà). Limite d'élasticité minimale = valeur de la désignation, pour les plus faibles épaisseurs. Une source secondaire indique P et S ≤ 0,040 % : à vérifier sur la norme.",
  },
  { family: "acier", designation: "S275JR", standard: "EN 10025-2" },
  { family: "acier", designation: "S355JR", aliases: ["S355"], standard: "EN 10025-2" },
  { family: "acier", designation: "S355J2", standard: "EN 10025-2" },
  { family: "acier", designation: "DC01", standard: "EN 10130" },
  { family: "acier", designation: "DC04", standard: "EN 10130" },
  { family: "acier", designation: "DX51D", aliases: ["DX51D+Z", "DX51D galvanisé"], standard: "EN 10346" },
  { family: "acier", designation: "C45", standard: "EN ISO 683-1" },
  { family: "acier", designation: "42CrMo4", standard: "EN ISO 683-2" },
  {
    family: "inox", designation: "1.4307", aliases: ["304L", "AISI 304L", "X2CrNi18-9", "X2CrNi18 9"], standard: "EN 10088-2 / EN 10088-3", number: "1.4307",
    composition: { C: { max: 0.03 }, Cr: { min: 17.5, max: 19.5 }, Ni: { min: 8, max: 10.5 }, Si: { max: 1 }, Mn: { max: 2 }, P: { max: 0.045 }, S: { max: 0.015 }, N: { max: 0.1 } },
    source: "Lucefin (fiche 1.4307, EN 10088-3), Heyco, Alfa Laval, Moris",
    note: "Limite en soufre variable selon le produit et la source (0,015 à 0,030 %). EN 10088-2:2024 a remplacé l'édition 2014 : vérifier les limites en vigueur.",
  },
  { family: "inox", designation: "1.4301", aliases: ["304", "AISI 304", "X5CrNi18-10"], standard: "EN 10088-2" },
  {
    family: "inox", designation: "1.4404", aliases: ["316L", "AISI 316L", "X2CrNiMo17-12-2"], standard: "EN 10088-2 / EN 10088-3", number: "1.4404",
    composition: { C: { max: 0.03 }, Cr: { min: 16.5, max: 18.5 }, Ni: { min: 10, max: 13 }, Mo: { min: 2, max: 2.5 }, Si: { max: 1 }, Mn: { max: 2 }, P: { max: 0.045 }, S: { max: 0.03 }, N: { max: 0.1 } },
    source: "Torqbolt (tableau EN 10088-3), Kipp, makeitfrom",
    note: "Une fiche producteur (Swiss Steel) indique Cr 16–18 %, Mo 2–3 %, Ni 10–14 % selon un autre référentiel : à vérifier.",
  },
  { family: "inox", designation: "1.4016", aliases: ["430", "AISI 430"], standard: "EN 10088-2" },
  {
    family: "aluminium", designation: "6060", aliases: ["EN AW-6060", "AW-6060", "AlMgSi"], standard: "EN 573-3",
    composition: { Si: { min: 0.3, max: 0.6 }, Fe: { min: 0.1, max: 0.3 }, Cu: { max: 0.1 }, Mn: { max: 0.1 }, Mg: { min: 0.35, max: 0.6 } },
    source: "Bikar (fiches EN AW-6060), makeitfrom, Hydro (EN 573-3:2013)",
    note: "Autres éléments (Cr, Zn, Ti) non recoupés : laissés vides. EN 573-3 a été révisée en 2026 : vérifier.",
  },
  { family: "aluminium", designation: "6063", aliases: ["EN AW-6063"], standard: "EN 573-3" },
  { family: "aluminium", designation: "6082", aliases: ["EN AW-6082"], standard: "EN 573-3" },
  { family: "aluminium", designation: "5754", aliases: ["EN AW-5754"], standard: "EN 573-3" },
  { family: "aluminium", designation: "1050A", aliases: ["EN AW-1050A"], standard: "EN 573-3" },
  { family: "aluminium", designation: "7075", aliases: ["EN AW-7075"], standard: "EN 573-3" },
  { family: "cuivre_laiton", designation: "Cu-ETP", aliases: ["CW004A"], standard: "EN 1652 / EN 13601" },
  { family: "cuivre_laiton", designation: "CuZn37", aliases: ["CW508L"], standard: "EN 12163" },
  { family: "cuivre_laiton", designation: "CuZn39Pb3", aliases: ["CW614N"], standard: "EN 12164" },
  { family: "cuivre_laiton", designation: "CuSn8", aliases: ["CW453K"], standard: "EN 1652" },
];

/** Plages plausibles (garde-fous non bloquants) : ordres de grandeur physiques, à valider. */
export const INITIAL_RANGES: { family: string; key: string; min: number | null; max: number | null; unit: string; message: string }[] = [
  { family: "bois", key: "humidite", min: 0, max: 200, unit: "%", message: "Humidité du bois hors de la plage plausible (0 à 200 % de la masse sèche) : vérifiez la mesure." },
  { family: "plastique", key: "humidite", min: 0, max: 10, unit: "%", message: "Humidité d'un plastique supérieure à 10 % : vérifiez la valeur." },
  { family: "acier", key: "densite", min: 7700, max: 8100, unit: "kg/m³", message: "" },
  { family: "inox", key: "densite", min: 7700, max: 8100, unit: "kg/m³", message: "" },
  { family: "aluminium", key: "densite", min: 2600, max: 2900, unit: "kg/m³", message: "" },
  { family: "cuivre_laiton", key: "densite", min: 8300, max: 9000, unit: "kg/m³", message: "" },
  { family: "bois", key: "densite", min: 300, max: 1100, unit: "kg/m³", message: "" },
  { family: "plastique", key: "densite", min: 850, max: 2200, unit: "kg/m³", message: "" },
];

export const INITIAL_HAZARD_QUESTIONS: { code: string; family: string | null; question: string }[] = [
  { code: "huiles_solvants", family: null, question: "Le lot contient-il des huiles, solvants ou autres liquides en quantité (au-delà d'un simple film d'huile de coupe) ?" },
  { code: "amiante", family: null, question: "Le lot contient-il de l'amiante, ou a-t-il pu être en contact avec de l'amiante ?" },
  { code: "plomb_revetement", family: null, question: "Le lot porte-t-il des peintures ou revêtements au plomb ?" },
  { code: "produits_chimiques", family: null, question: "Le lot contient-il des produits chimiques, ou des emballages ayant contenu des produits dangereux ?" },
  { code: "pcb", family: null, question: "Le lot provient-il d'équipements pouvant contenir des PCB (anciens transformateurs ou condensateurs) ?" },
  { code: "souillure_dangereuse", family: null, question: "Les pièces sont-elles souillées par des substances dangereuses (graisses contaminées, résines non durcies, peintures liquides) ?" },
  { code: "bois_classe_c", family: "bois", question: "Le bois est-il traité à la créosote ou au CCA (cuivre-chrome-arsenic), ou s'agit-il de bois de classe C ?" },
];

export const INITIAL_USAGE_TAGS = USAGES.map(([code, label], i) => ({ family: "commun", code, label, ord: i }));
