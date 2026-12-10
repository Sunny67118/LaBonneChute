/**
 * Illustrations de La Bonne Chute (Prompt 5, P1) — dessinées pour le projet, thémables (variables CSS),
 * sans logo de tiers, sans visage, sans emoji. Version statique de chacune : /public/illustrations/<slug>.svg
 * (générée par `npm run illustrations:build`). Galerie : /design/illustrations.
 */
import type { ComponentType, ReactNode } from "react";
import { Arrow, C, Check, ForecastChart, Frame, GaugeArc, Hub, Pallet, Phone, Pin, Server, Sheet, Truck, Workshop, type IllusProps } from "./primitives";

export type { IllusProps };

const label = (x: number, y: number, t: string, o: { size?: number; color?: string; anchor?: "start" | "middle" | "end"; weight?: number } = {}) => (
  <text x={x} y={y} textAnchor={o.anchor ?? "middle"} fontSize={o.size ?? 10} fontWeight={o.weight ?? 600} fill={o.color ?? C.muted} fontFamily="inherit">{t}</text>
);

/**
 * Héros animé (10 s en boucle) : une chute sort de l'atelier, est photographiée, part en camion vers l'atelier voisin,
 * puis est réemployée. Animation CSS interne ; immobile (image finale) si l'utilisateur réduit les animations.
 */
export function HeroLoop(p: IllusProps) {
  return (
    <Frame w={360} h={220} {...p}>
      <style>{`
        .hl-pal{animation:hl-pal 10s ease-in-out infinite}
        .hl-phone{animation:hl-phone 10s ease-in-out infinite;transform-origin:120px 70px}
        .hl-truck{animation:hl-truck 10s ease-in-out infinite}
        .hl-ok{animation:hl-ok 10s ease-in-out infinite;transform-origin:300px 70px}
        .hl-road{animation:hl-road 10s linear infinite}
        @keyframes hl-pal{0%,8%{transform:translate(0,0);opacity:1}20%,30%{transform:translate(52px,0)}38%{transform:translate(52px,0);opacity:0}100%{opacity:0}}
        @keyframes hl-phone{0%,18%{opacity:0;transform:scale(.8)}24%,32%{opacity:1;transform:scale(1)}38%,100%{opacity:0}}
        @keyframes hl-truck{0%,36%{transform:translate(0,0)}70%,100%{transform:translate(150px,0)}}
        @keyframes hl-ok{0%,72%{opacity:0;transform:scale(.4)}80%,94%{opacity:1;transform:scale(1)}100%{opacity:0}}
        @keyframes hl-road{to{stroke-dashoffset:-40}}
        @media (prefers-reduced-motion: reduce){.hl-pal,.hl-phone,.hl-truck,.hl-ok,.hl-road{animation:none}.hl-phone{opacity:0}.hl-pal{opacity:0}.hl-truck{transform:translate(150px,0)}}
      `}</style>
      <rect x="0" y="0" width="360" height="220" rx="18" fill={C.bg1} />
      <path d="M20 170H340" stroke={C.line} strokeWidth="2" />
      <path className="hl-road" d="M20 186H340" stroke={C.strong} strokeWidth="2" strokeDasharray="12 8" />
      <Workshop x={20} y={98} tone={C.sell} />
      <Workshop x={262} y={98} tone={C.buy} />
      {label(62, 206, "Atelier vendeur")}
      {label(300, 206, "Atelier acheteur")}
      <g className="hl-pal"><Pallet x={64} y={140} /></g>
      <g className="hl-phone"><Phone x={104} y={50} s={0.75} /><Check x={124} y={44} s={0.6} tone={C.sell} /></g>
      <g className="hl-truck"><Truck x={92} y={140} /></g>
      <g className="hl-ok"><Check x={290} y={60} s={1.1} /></g>
      <Pin x={172} y={20} s={1} tone={C.sell} />
      {label(180, 56, "moins de 50 km", { size: 9, color: C.faint })}
    </Frame>
  );
}

/** Pilier 1 : publier en photo. */
export function PillarPhoto(p: IllusProps) {
  return (
    <Frame w={200} h={130} {...p}>
      <rect width="200" height="130" rx="14" fill={C.bg1} />
      <Pallet x={22} y={78} s={1.2} />
      <Phone x={112} y={24} s={1.25} />
      <Arrow d="M84 82 C96 70 100 66 110 62" />
      <Check x={150} y={18} s={0.8} tone={C.sell} />
    </Frame>
  );
}

/** Pilier 2 : acheter près de chez soi. */
export function PillarLocal(p: IllusProps) {
  return (
    <Frame w={200} h={130} {...p}>
      <rect width="200" height="130" rx="14" fill={C.bg1} />
      <circle cx="100" cy="66" r="50" fill={C.buy} opacity="0.08" stroke={C.buy} strokeDasharray="4 4" />
      <Pin x={92} y={46} s={1.2} tone={C.buy} />
      <Pin x={52} y={40} s={0.9} />
      <Pin x={136} y={70} s={0.9} />
      <Pin x={70} y={86} s={0.9} />
      {label(100, 124, "rayon de 50 km", { size: 9, color: C.faint })}
    </Frame>
  );
}

/** Pilier 3 : anticiper son approvisionnement (Connecté). */
export function PillarForecast(p: IllusProps) {
  return (
    <Frame w={200} h={130} {...p}>
      <rect width="200" height="130" rx="14" fill={C.bg1} />
      <ForecastChart x={18} y={30} s={1.3} />
      <GaugeArc x={136} y={52} s={1.1} value={0.85} />
      {label(160, 96, "couvert", { size: 9, color: C.buy })}
    </Frame>
  );
}

/** Carte de l'écosystème : schéma (pas une carte géographique), cercle de 50 km, vendeurs et acheteurs. */
export function EcosystemMap(p: IllusProps) {
  const sellers: [number, number][] = [[120, 70], [210, 60], [90, 150], [250, 150], [170, 200], [300, 110]];
  const buyers: [number, number][] = [[150, 120], [230, 110], [130, 180], [200, 160], [270, 190]];
  return (
    <Frame w={400} h={260} {...p}>
      <rect width="400" height="260" rx="18" fill={C.bg1} />
      <path d="M60 30 C140 10 240 20 330 40 C360 90 350 170 320 230 C230 250 130 245 70 220 C40 160 40 90 60 30Z" fill={C.bg3} stroke={C.line} strokeWidth="1.5" />
      <circle cx="190" cy="130" r="110" fill={C.sell} opacity="0.05" stroke={C.sell} strokeWidth="1.5" strokeDasharray="6 5" />
      {label(190, 30, "50 km autour de votre atelier", { size: 10, color: C.sell })}
      {sellers.map(([x, y], i) => <Pin key={`s${i}`} x={x - 7} y={y - 20} s={0.9} tone={C.sell} />)}
      {buyers.map(([x, y], i) => <Pin key={`b${i}`} x={x - 7} y={y - 20} s={0.9} tone={C.buy} />)}
      <Arrow d="M120 72 Q135 95 148 112" tone={C.faint} />
      <Arrow d="M250 150 Q240 130 232 114" tone={C.faint} />
      <g transform="translate(20 228)">
        <circle cx="6" cy="6" r="5" fill={C.sell} />{label(16, 10, "entreprises qui vendent des chutes", { anchor: "start", size: 9 })}
        <circle cx="206" cy="6" r="5" fill={C.buy} />{label(216, 10, "entreprises qui achètent", { anchor: "start", size: 9 })}
      </g>
    </Frame>
  );
}

/** Matrice de positionnement 2 × 2 (catégories d'acteurs, aucun nom de concurrent). */
export function PositioningMatrix(p: IllusProps) {
  return (
    <Frame w={400} h={300} {...p}>
      <rect width="400" height="300" rx="18" fill={C.bg1} />
      <path d="M200 30V270M40 150H360" stroke={C.strong} strokeWidth="1.5" />
      {label(200, 22, "Matière réemployée telle quelle", { size: 9 })}
      {label(200, 286, "Matière refondue (recyclage)", { size: 9 })}
      {label(44, 146, "Local", { anchor: "start", size: 9 })}
      {label(356, 146, "National / en ligne", { anchor: "end", size: 9 })}
      <rect x="56" y="44" width="132" height="92" rx="12" fill={C.sell} opacity="0.14" stroke={C.sell} strokeWidth="2" />
      {label(122, 84, "La Bonne Chute", { size: 12, color: C.ink, weight: 700 })}
      {label(122, 102, "chutes propres, voisins,", { size: 9 })}
      {label(122, 114, "prix et documents inclus", { size: 9 })}
      <rect x="212" y="44" width="132" height="92" rx="12" fill={C.bg3} />
      {label(278, 88, "Places de marché", { size: 10, color: C.ink })}
      {label(278, 102, "de surplus nationales", { size: 10, color: C.ink })}
      <rect x="56" y="164" width="132" height="92" rx="12" fill={C.bg3} />
      {label(122, 208, "Ferrailleurs et", { size: 10, color: C.ink })}
      {label(122, 222, "collecteurs locaux", { size: 10, color: C.ink })}
      <rect x="212" y="164" width="132" height="92" rx="12" fill={C.bg3} />
      {label(278, 208, "Négoce et recyclage", { size: 10, color: C.ink })}
      {label(278, 222, "industriels", { size: 10, color: C.ink })}
    </Frame>
  );
}

/** Architecture du connecteur ERP en 4 blocs (noms génériques, aucun logo). */
export function ErpArchitecture(p: IllusProps) {
  return (
    <Frame w={440} h={170} {...p}>
      <rect width="440" height="170" rx="18" fill={C.bg1} />
      <Server x={22} y={40} label="Votre ERP" />
      <rect x="110" y="52" width="80" height="44" rx="8" fill={C.bg3} stroke={C.strong} strokeWidth="1.5" />
      {label(150, 72, "Connecteur", { color: C.ink })}
      {label(150, 86, "(export)", { size: 9 })}
      <Hub x={232} y={54} label="API La Bonne Chute" />
      <Workshop x={344} y={46} s={0.85} tone={C.buy} />
      {label(378, 108, "Acheteurs", { size: 9 })}
      <Arrow d="M72 74H106" />
      <Arrow d="M194 74H228" />
      <Arrow d="M292 74H340" />
      {label(220, 150, "Chutes déclarées dans l'ERP → lots publiés automatiquement → acheteurs prévenus", { size: 9, color: C.faint })}
    </Frame>
  );
}

const step = (children: ReactNode, p: IllusProps) => (
  <Frame w={160} h={110} {...p}>
    <rect width="160" height="110" rx="12" fill={C.bg1} />
    {children}
  </Frame>
);

// --- Tutoriel A : publier en photo
export const TutoPhoto1 = (p: IllusProps) => step(<><Pallet x={30} y={64} s={1.3} /><Phone x={104} y={22} s={1} /></>, p);
export const TutoPhoto2 = (p: IllusProps) => step(<><Phone x={20} y={22} s={1} /><Sheet x={70} y={30} s={1.1} rows={3} highlight={0} /></>, p);
export const TutoPhoto3 = (p: IllusProps) => step(<><Workshop x={40} y={34} s={1} /><Check x={112} y={20} s={1.2} /></>, p);
// --- Tutoriel B : fichier CSV / Excel
export const TutoCsv1 = (p: IllusProps) => step(<><Sheet x={30} y={24} s={1.6} rows={4} highlight={-1} /></>, p);
export const TutoCsv2 = (p: IllusProps) => step(<><Sheet x={14} y={30} s={1.1} /><Arrow d="M90 56H110" /><Hub x={112} y={38} s={0.7} /></>, p);
export const TutoCsv3 = (p: IllusProps) => step(<><Sheet x={20} y={26} s={1.1} rows={4} highlight={2} /><Check x={104} y={40} s={1.3} /></>, p);
// --- Tutoriel C : connecteur ERP
export const TutoErp1 = (p: IllusProps) => step(<><Server x={56} y={18} s={1} label="ERP" /></>, p);
export const TutoErp2 = (p: IllusProps) => step(<><Server x={14} y={24} s={0.9} /><Arrow d="M64 50H92" /><Hub x={96} y={32} s={0.9} /></>, p);
export const TutoErp3 = (p: IllusProps) => step(<><Hub x={24} y={34} s={0.9} /><Arrow d="M80 52H100" /><Truck x={98} y={42} s={0.8} /></>, p);
// --- Tutoriel D : prévisions
export const TutoForecast1 = (p: IllusProps) => step(<><Sheet x={22} y={28} s={1.0} rows={3} highlight={0} />{label(110, 60, "Mon besoin", { size: 10, color: C.ink })}</>, p);
export const TutoForecast2 = (p: IllusProps) => step(<><ForecastChart x={20} y={24} s={1.5} /></>, p);
export const TutoForecast3 = (p: IllusProps) => step(<><GaugeArc x={46} y={30} s={1.5} value={0.85} /><Check x={104} y={64} s={1} /></>, p);

/** État vide : aucun besoin pour l'instant. */
export function EmptyNeeds(p: IllusProps) {
  return (
    <Frame w={200} h={120} {...p}>
      <rect width="200" height="120" rx="14" fill={C.bg1} />
      <Sheet x={30} y={30} s={1} rows={3} highlight={-1} />
      <circle cx="140" cy="58" r="26" fill="none" stroke={C.faint} strokeWidth="2" strokeDasharray="5 5" />
      {label(140, 63, "?", { size: 18, color: C.faint })}
    </Frame>
  );
}

export interface IllustrationEntry {
  slug: string;
  title: string;
  usage: string;
  Component: ComponentType<IllusProps>;
}

/** Catalogue (galerie /design/illustrations et génération des fichiers statiques). */
export const ILLUSTRATIONS: IllustrationEntry[] = [
  { slug: "hero-boucle", title: "Une chute trouve preneur à côté (animation de 10 s)", usage: "Accueil", Component: HeroLoop },
  { slug: "pilier-photo", title: "Publier un lot en photo", usage: "Accueil, Déclarer", Component: PillarPhoto },
  { slug: "pilier-local", title: "Acheter à moins de 50 km", usage: "Accueil", Component: PillarLocal },
  { slug: "pilier-previsions", title: "Anticiper son approvisionnement", usage: "Accueil, aperçu Connecté", Component: PillarForecast },
  { slug: "carte-ecosysteme", title: "Vendeurs et acheteurs dans un rayon de 50 km (schéma)", usage: "Comment ça marche", Component: EcosystemMap },
  { slug: "matrice-positionnement", title: "Positionnement : local et réemploi", usage: "Comment ça marche", Component: PositioningMatrix },
  { slug: "architecture-erp", title: "Architecture du connecteur ERP en 4 blocs", usage: "Connecteur ERP", Component: ErpArchitecture },
  { slug: "tuto-photo-1", title: "Photographier le lot", usage: "Tutoriel A", Component: TutoPhoto1 },
  { slug: "tuto-photo-2", title: "Vérifier la fiche proposée", usage: "Tutoriel A", Component: TutoPhoto2 },
  { slug: "tuto-photo-3", title: "Publier", usage: "Tutoriel A", Component: TutoPhoto3 },
  { slug: "tuto-csv-1", title: "Remplir le modèle", usage: "Tutoriel B", Component: TutoCsv1 },
  { slug: "tuto-csv-2", title: "Importer le fichier", usage: "Tutoriel B", Component: TutoCsv2 },
  { slug: "tuto-csv-3", title: "Corriger les lignes signalées", usage: "Tutoriel B", Component: TutoCsv3 },
  { slug: "tuto-erp-1", title: "Repérer les chutes dans l'ERP", usage: "Tutoriel C", Component: TutoErp1 },
  { slug: "tuto-erp-2", title: "Brancher la clé d'API", usage: "Tutoriel C", Component: TutoErp2 },
  { slug: "tuto-erp-3", title: "Publication automatique", usage: "Tutoriel C", Component: TutoErp3 },
  { slug: "tuto-previsions-1", title: "Décrire son besoin", usage: "Tutoriel D", Component: TutoForecast1 },
  { slug: "tuto-previsions-2", title: "Choisir ses sources régulières", usage: "Tutoriel D", Component: TutoForecast2 },
  { slug: "tuto-previsions-3", title: "Lire le verdict", usage: "Tutoriel D", Component: TutoForecast3 },
  { slug: "vide-besoins", title: "Aucun besoin pour l'instant", usage: "États vides", Component: EmptyNeeds },
];
