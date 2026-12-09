import { BadgeCheck, Clock, Leaf, MapPin, Star } from "lucide-react";
import { Badge } from "../ui";
import { dateFr, materialLabel, num } from "@/lib/format";
import type { PublicProfile } from "@/server/profiles";

const responseLabel = (m: number | null) => (m == null ? "—" : m < 60 ? "moins d'une heure" : m < 24 * 60 ? `environ ${Math.round(m / 60)} h` : `environ ${Math.round(m / 1440)} j`);

/** Contenu du profil public (partagé par la page et le tiroir). */
export function ProfileView({ p, compact = false }: { p: PublicProfile; compact?: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-accent to-bg-3 font-display text-lg font-bold text-on-accent" aria-hidden>{p.initials}</span>
        <div className="min-w-0">
          <p className={compact ? "font-display text-lg font-bold" : "sr-only"}>{p.name}</p>
          <div className="flex flex-wrap items-center gap-2 text-sm text-text-2">
            {p.verified ? <Badge tone="info"><BadgeCheck aria-hidden className="h-3.5 w-3.5" /> Vérifié</Badge> : <Badge>Vérification en cours</Badge>}
            {p.city && <span className="inline-flex items-center gap-1"><MapPin aria-hidden className="h-3.5 w-3.5" /> {p.city}{p.region ? ` · ${p.region}` : ""}</span>}
          </div>
          <p className="text-xs text-text-3">Membre depuis {dateFr(p.memberSince)}</p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <Fact k="Note" v={p.rating ? <span className="inline-flex items-center gap-1"><Star aria-hidden className="h-3.5 w-3.5 fill-warning text-warning" /> {num(p.rating, 1)} <span className="text-text-3">({p.ratingsCount})</span></span> : "pas encore d'avis"} />
        <Fact k="Transactions" v={p.transactions} />
        <Fact k="Réponse" v={<span className="inline-flex items-center gap-1"><Clock aria-hidden className="h-3.5 w-3.5" /> {responseLabel(p.responseMinutes)}</span>} />
        <Fact k="Matière réemployée" v={<span className="inline-flex items-center gap-1"><Leaf aria-hidden className="h-3.5 w-3.5 text-success" /> {num(p.tonnesReused, 1)} t</span>} />
      </dl>
      {(p.materialsSold.length > 0 || p.materialsWanted.length > 0) && (
        <div className="flex flex-col gap-1 text-sm">
          {p.materialsSold.length > 0 && <p><span className="text-text-2">Vend : </span>{p.materialsSold.map(materialLabel).join(", ")}</p>}
          {p.materialsWanted.length > 0 && <p><span className="text-text-2">Recherche : </span>{p.materialsWanted.map(materialLabel).join(", ")}</p>}
        </div>
      )}
      {p.co2AvoidedKg != null && p.co2AvoidedKg > 0 && <p className="text-xs text-text-3">Impact (méthode publique) : environ {num(p.co2AvoidedKg / 1000, 1)} t CO₂e évitées.</p>}
      {p.reviews.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="font-display font-semibold">Avis</h3>
          <ul className="flex flex-col gap-2">
            {p.reviews.slice(0, compact ? 2 : 5).map((r, i) => (
              <li key={i} className="rounded-lg border border-line bg-bg-1 p-3 text-sm">
                <p className="flex items-center gap-1 text-xs text-text-2"><Star aria-hidden className="h-3 w-3 fill-warning text-warning" /> {r.score}/5 · {r.from} · {dateFr(r.date)}</p>
                <p className="mt-1">{r.comment}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-text-3">Adresse exacte et coordonnées communiquées uniquement après paiement.</p>
    </div>
  );
}

function Fact({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-bg-1 p-2">
      <dt className="text-[11px] uppercase tracking-wider text-text-3">{k}</dt>
      <dd className="tabular font-semibold">{v}</dd>
    </div>
  );
}
