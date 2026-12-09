/**
 * Illustrations SVG par matière et par forme (profilé en I, tôle, tube, barre, palette, copeaux,
 * granulés…) — traits fins façon plan technique + aplat de la couleur de matière.
 * Utilisées quand un lot n'a pas de photo. Variations déterministes (graine = id du lot) :
 * longueurs et empilements changent d'un lot à l'autre, sans aléa au rendu.
 */
import clsx from "clsx";

function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

type Family = "profile" | "sheet" | "bar" | "tube" | "chips" | "pallet" | "coil" | "granules" | "bulk";
function family(form: string | null | undefined): Family {
  const f = (form ?? "").toLowerCase();
  if (f.includes("profil")) return "profile";
  if (f.includes("tôle") || f.includes("tole") || f.includes("plaque") || f.includes("panneau")) return "sheet";
  if (f.includes("barre")) return "bar";
  if (f.includes("tube")) return "tube";
  if (f.includes("copeau")) return "chips";
  if (f.includes("palette")) return "pallet";
  if (f.includes("rouleau") || f.includes("bobine")) return "coil";
  if (f.includes("granul")) return "granules";
  return "bulk";
}

// Projection isométrique légère
const ISO = { dx: 0.5, dy: -0.28 };
const p = (x: number, y: number, z: number) => `${(x + z * ISO.dx).toFixed(1)},${(y + z * ISO.dy).toFixed(1)}`;

function Beam({ x, y, len }: { x: number; y: number; len: number }) {
  // Section en I extrudée selon z
  const sec: [number, number][] = [
    [0, 0], [18, 0], [18, 3], [11, 3], [11, 13], [18, 13], [18, 16], [0, 16], [0, 13], [7, 13], [7, 3], [0, 3],
  ];
  const front = sec.map(([a, b]) => p(x + a, y + b, 0)).join(" ");
  const back = sec.map(([a, b]) => p(x + a, y + b, len)).join(" ");
  return (
    <g>
      <polygon points={back} className="mat-fill" opacity={0.5} />
      <polygon points={`${p(x, y, 0)} ${p(x + 18, y, 0)} ${p(x + 18, y, len)} ${p(x, y, len)}`} className="mat-fill" opacity={0.85} />
      <polygon points={`${p(x + 18, y, 0)} ${p(x + 18, y + 16, 0)} ${p(x + 18, y + 16, len)} ${p(x + 18, y, len)}`} className="mat-fill" opacity={0.6} />
      <polygon points={front} className="mat-fill mat-stroke" />
    </g>
  );
}

function Sheet({ x, y, w, d, i }: { x: number; y: number; w: number; d: number; i: number }) {
  return <polygon points={`${p(x, y, 0)} ${p(x + w, y, 0)} ${p(x + w, y, d)} ${p(x, y, d)}`} className="mat-fill mat-stroke" opacity={0.55 + (i % 3) * 0.15} />;
}

export function MaterialArt({ material, form, seed, className, label }: { material: string; form?: string | null; seed: string; className?: string; label?: string }) {
  const r = rng(seed + material + (form ?? ""));
  const fam = family(form);
  const color = `var(--mat-${material}, var(--mat-autre))`;
  const shapes: React.ReactNode[] = [];

  if (fam === "profile") {
    const n = 2 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) shapes.push(<Beam key={i} x={70 + i * 20 - (i % 2) * 6} y={150 - Math.floor(i / 2) * 17 - (i % 2) * 17} len={90 + r() * 90} />);
  } else if (fam === "sheet") {
    const n = 4 + Math.floor(r() * 6);
    const w = 110 + r() * 50;
    const d = 70 + r() * 50;
    for (let i = 0; i < n; i++) shapes.push(<Sheet key={i} x={60 + r() * 6} y={165 - i * 5} w={w} d={d} i={i} />);
  } else if (fam === "bar" || fam === "tube") {
    const rows = 2 + Math.floor(r() * 2);
    for (let row = 0; row < rows; row++) {
      const cols = 5 - row;
      for (let c = 0; c < cols; c++) {
        const cx = 80 + c * 16 + row * 8;
        const cy = 160 - row * 14;
        const len = 120 + r() * 70;
        shapes.push(
          <g key={`${row}-${c}`}>
            <line x1={cx} y1={cy - 7} x2={cx + len * ISO.dx} y2={cy - 7 + len * ISO.dy} className="mat-stroke" />
            <line x1={cx} y1={cy + 7} x2={cx + len * ISO.dx} y2={cy + 7 + len * ISO.dy} className="mat-stroke" opacity={0.5} />
            <circle cx={cx} cy={cy} r={7} className="mat-fill mat-stroke" />
            {fam === "tube" && <circle cx={cx} cy={cy} r={3.5} fill="var(--bg-1)" className="mat-stroke" />}
          </g>,
        );
      }
    }
  } else if (fam === "chips") {
    for (let i = 0; i < 26; i++) {
      const cx = 70 + r() * 150;
      const cy = 120 + r() * 50 - Math.max(0, 40 - Math.abs(cx - 145) * 0.5);
      const s = 5 + r() * 7;
      shapes.push(<path key={i} d={`M${cx},${cy} q${s},-${s} ${s * 2},0 q-${s},${s * 0.8} -${s * 1.4},${s * 0.2}`} className="mat-stroke" fill="none" transform={`rotate(${Math.round(r() * 360)} ${cx} ${cy})`} />);
    }
  } else if (fam === "pallet") {
    shapes.push(
      <g key="base">
        <polygon points={`${p(55, 170, 0)} ${p(185, 170, 0)} ${p(185, 170, 90)} ${p(55, 170, 90)}`} fill="var(--mat-bois)" opacity={0.35} stroke="var(--mat-bois)" />
        {[0, 1, 2].map((k) => (
          <polygon key={k} points={`${p(55 + k * 58, 178, 0)} ${p(70 + k * 58, 178, 0)} ${p(70 + k * 58, 170, 0)} ${p(55 + k * 58, 170, 0)}`} fill="var(--mat-bois)" opacity={0.6} />
        ))}
      </g>,
    );
    const boxes = 2 + Math.floor(r() * 3);
    for (let i = 0; i < boxes; i++) {
      const bx = 62 + (i % 2) * 60;
      const by = 168 - Math.floor(i / 2) * 34;
      shapes.push(<Sheet key={`b${i}`} x={bx} y={by - 30} w={56} d={40} i={i} />, <rect key={`f${i}`} x={bx} y={by - 30} width={56} height={30} className="mat-fill mat-stroke" opacity={0.8} />);
    }
  } else if (fam === "coil") {
    const n = 1 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      const cx = 110 + i * 70;
      for (let k = 0; k < 6; k++) shapes.push(<ellipse key={`${i}-${k}`} cx={cx} cy={130} rx={40 - k * 5} ry={48 - k * 6} className="mat-stroke" fill={k === 0 ? color : "none"} fillOpacity={0.25} />);
    }
  } else if (fam === "granules") {
    for (let i = 0; i < 160; i++) {
      const a = r() * Math.PI;
      const rad = Math.sqrt(r()) * 80;
      const cx = 145 + Math.cos(a) * rad * 1.3;
      const cy = 175 - Math.sin(a) * rad * 0.7;
      shapes.push(<circle key={i} cx={cx} cy={cy} r={2 + r() * 1.5} className="mat-fill" opacity={0.5 + r() * 0.5} />);
    }
  } else {
    for (let i = 0; i < 9; i++) {
      const x = 60 + r() * 130;
      const y = 120 + r() * 50;
      const w = 20 + r() * 50;
      shapes.push(<polygon key={i} points={`${x},${y} ${x + w},${y - 6} ${x + w + 8},${y + 8} ${x + 6},${y + 14}`} className="mat-fill mat-stroke" opacity={0.5 + r() * 0.4} />);
    }
  }

  return (
    <svg viewBox="0 0 300 220" className={clsx("block shrink-0", !/(^|\s)h-/.test(className ?? "") && "h-full", !/(^|\s)w-/.test(className ?? "") && "w-full", className)} role="img" aria-label={label ?? `Illustration ${material}${form ? ` — ${form}` : ""}`} style={{ ["--mat" as string]: color }}>
      <defs>
        <pattern id={`g-${seed.slice(0, 8)}`} width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M20 0H0V20" fill="none" stroke="var(--grid-line)" strokeWidth="1" />
        </pattern>
        <radialGradient id={`l-${seed.slice(0, 8)}`} cx="0.3" cy="0.2" r="0.9">
          <stop offset="0" stopColor={color} stopOpacity="0.22" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="300" height="220" fill="var(--bg-1)" />
      <rect width="300" height="220" fill={`url(#g-${seed.slice(0, 8)})`} />
      <rect width="300" height="220" fill={`url(#l-${seed.slice(0, 8)})`} />
      <ellipse cx="150" cy="186" rx="110" ry="10" fill="black" opacity="0.18" />
      <g>{shapes}</g>
      {/* Cotation décorative */}
      <g stroke="var(--text-3)" strokeWidth="0.8" fill="none" opacity="0.7">
        <path d="M40 200h220M40 196v8M260 196v8" />
        <path d="M44 200l6 -2.5v5zM256 200l-6 -2.5v5z" fill="var(--text-3)" />
      </g>
    </svg>
  );
}
