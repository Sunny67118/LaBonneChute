"use client";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { ArrowLeft, ArrowRight, Camera, ImagePlus, Loader2, RotateCw, Star, Trash2, TriangleAlert, Upload } from "lucide-react";
import { Alert, Badge, Button } from "../ui";

export interface PhotoView {
  id: string;
  url: string;
  srcSet: { webp: string; avif: string } | null;
  blur: string | null;
  width: number | null;
  height: number | null;
  hints: { dark: boolean; blurry: boolean } | null;
}

interface Item {
  key: string;
  photo?: PhotoView;
  preview?: string;
  progress: number;
  error?: string;
  busy?: boolean;
}

export const MIN_PHOTOS = 1;
export const MAX_PHOTOS = 8;
const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,.heic,.heif";

/**
 * Compression côté navigateur : orientation EXIF appliquée par createImageBitmap, plus grand côté 2560 px, JPEG 85 %.
 * Le ré-encodage par canvas supprime aussi les métadonnées (GPS) avant l'envoi. HEIC non décodable par le
 * navigateur (Chrome, Firefox) : envoyé tel quel, converti côté serveur.
 */
async function compress(file: File): Promise<Blob> {
  const small = file.size < 1_500_000 && /jpe?g|webp/.test(file.type);
  if (small) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

function send(url: string, body: FormData, onProgress: (p: number) => void): Promise<{ status: number; data: { photo?: PhotoView; error?: string } }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 95));
    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* réponse non JSON */
      }
      resolve({ status: xhr.status, data });
    };
    xhr.onerror = () => resolve({ status: 0, data: { error: "Connexion interrompue : réessayez." } });
    xhr.send(body);
  });
}

let seq = 0;

/**
 * Gestion des photos d'un lot (1 à 8) : appareil photo ou galerie, glisser-déposer, progression,
 * réordonner (la première est la couverture), pivoter, supprimer, indication photo sombre / floue.
 * - Sans `lotId` : photos « en attente », la liste ordonnée des identifiants est remontée via `onChange`.
 * - Avec `lotId` : chaque modification est enregistrée immédiatement sur le lot (après publication).
 */
export function PhotoManager({
  lotId,
  initial = [],
  onChange,
  minRequired = MIN_PHOTOS,
}: {
  lotId?: string;
  initial?: PhotoView[];
  onChange?: (photos: PhotoView[]) => void;
  minRequired?: number;
}) {
  const [items, setItems] = useState<Item[]>(() => initial.map((p) => ({ key: p.id, photo: p, progress: 100 })));
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const dragFrom = useRef<number | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  const done = items.filter((i) => i.photo).map((i) => i.photo!);
  const doneKey = done.map((p) => `${p.id}:${p.url}`).join("|");
  useEffect(() => {
    onChangeRef.current?.(items.filter((i) => i.photo).map((i) => i.photo!));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doneKey]);

  const patch = (key: string, p: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...p } : i)));

  async function addFiles(list: FileList | File[] | null) {
    setError(null);
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
    const room = MAX_PHOTOS - items.length;
    if (files.length > room) setError(`${MAX_PHOTOS} photos maximum par lot : ${files.length - Math.max(0, room)} photo(s) non ajoutée(s).`);
    const accepted = files.slice(0, Math.max(0, room));
    const fresh: Item[] = accepted.map((f) => ({ key: `n${++seq}`, preview: f.type === "image/heic" || /\.heic$/i.test(f.name) ? undefined : URL.createObjectURL(f), progress: 0 }));
    setItems((l) => [...l, ...fresh]);
    await Promise.all(
      accepted.map(async (f, i) => {
        const it = fresh[i];
        const blob = await compress(f);
        if (blob.size > MAX_BYTES) return patch(it.key, { error: "Photo trop lourde (10 Mo maximum)." });
        const fd = new FormData();
        fd.append("file", blob, f.name.replace(/\.(heic|heif|png|webp)$/i, (m) => (blob === f ? m : ".jpg")));
        if (lotId) fd.append("lotId", lotId);
        const r = await send("/api/photos", fd, (p) => patch(it.key, { progress: p }));
        if (r.status === 201 && r.data.photo) {
          patch(it.key, { photo: r.data.photo, progress: 100 });
          setStatus(`Photo ajoutée.${r.data.photo.hints?.dark ? " Elle semble sombre." : ""}${r.data.photo.hints?.blurry ? " Elle semble floue." : ""}`);
        } else patch(it.key, { error: r.data.error ?? "Envoi impossible.", progress: 0 });
      }),
    );
  }

  async function persistOrder(next: Item[]) {
    setItems(next);
    if (!lotId) return;
    const ids = next.filter((i) => i.photo).map((i) => i.photo!.id);
    const r = await fetch(`/api/lots/${lotId}/photos`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
    if (!r.ok) setError((await r.json().catch(() => ({}))).error ?? "Ordre non enregistré.");
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    void persistOrder(next);
    setStatus(to === 0 ? "Photo définie comme couverture." : `Photo déplacée en position ${to + 1}.`);
  }

  async function remove(it: Item) {
    setError(null);
    if (it.photo) {
      if (lotId && done.length <= minRequired) {
        setError("Un lot en ligne doit garder au moins une photo : ajoutez-en une autre avant de supprimer celle-ci.");
        return;
      }
      patch(it.key, { busy: true });
      const r = await fetch(`/api/photos/${it.photo.id}`, { method: "DELETE" });
      if (!r.ok) {
        patch(it.key, { busy: false });
        setError((await r.json().catch(() => ({}))).error ?? "Suppression impossible.");
        return;
      }
    }
    if (it.preview) URL.revokeObjectURL(it.preview);
    setItems((l) => l.filter((x) => x.key !== it.key));
    setStatus("Photo supprimée.");
  }

  async function rotate(it: Item) {
    if (!it.photo) return;
    patch(it.key, { busy: true });
    const r = await fetch(`/api/photos/${it.photo.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rotate: 90 }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.photo) {
      patch(it.key, { photo: d.photo, busy: false, preview: undefined });
      setStatus("Photo pivotée.");
    } else {
      patch(it.key, { busy: false });
      setError(d.error ?? "Rotation impossible.");
    }
  }

  const full = items.length >= MAX_PHOTOS;
  const uploading = items.some((i) => !i.photo && !i.error);

  return (
    <div className="flex flex-col gap-3">
      {error && <Alert tone="red">{error}</Alert>}
      <div
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          setOver(false);
          void addFiles(e.dataTransfer.files);
        }}
        className={clsx(
          "flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-line bg-bg-1 p-6 text-center transition-colors",
          over && "border-accent bg-accent/5",
          items.length === 0 && "pulse-ring",
        )}
      >
        <span className="grid h-14 w-14 place-items-center rounded-full bg-accent/10 text-accent">
          <Camera aria-hidden className="h-7 w-7" />
        </span>
        <p className="text-base font-semibold">Photographiez la benne, le rack ou la palette</p>
        <p className="text-sm text-text-2">
          {MIN_PHOTOS} photo obligatoire, jusqu&apos;à {MAX_PHOTOS}. Lumière du jour, vue d&apos;ensemble puis détails. Glissez-déposez vos fichiers ici.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" onClick={() => cameraRef.current?.click()} disabled={full}>
            <Camera aria-hidden className="h-4 w-4" /> Prendre une photo
          </Button>
          <Button type="button" variant="secondary" onClick={() => galleryRef.current?.click()} disabled={full}>
            <Upload aria-hidden className="h-4 w-4" /> Choisir dans la galerie
          </Button>
        </div>
        <input ref={cameraRef} type="file" accept={ACCEPT} capture="environment" className="sr-only" tabIndex={-1} aria-label="Prendre une photo" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
        <input ref={galleryRef} type="file" accept={ACCEPT} multiple className="sr-only" tabIndex={-1} aria-label="Choisir des photos" data-testid="photo-input" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
      </div>

      {items.length > 0 && (
        <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Photos du lot (la première est la couverture)">
          {items.map((it, i) => {
            const p = it.photo;
            return (
              <li
                key={it.key}
                draggable={!!p}
                onDragStart={() => (dragFrom.current = i)}
                onDragOver={(e) => dragFrom.current != null && e.preventDefault()}
                onDrop={(e) => {
                  if (dragFrom.current == null) return;
                  e.preventDefault();
                  move(dragFrom.current, i);
                  dragFrom.current = null;
                }}
                className={clsx("group relative overflow-hidden rounded-lg border bg-bg-2", i === 0 ? "border-accent" : "border-line")}
                data-testid="photo-item"
              >
                <div className="relative aspect-[4/3] bg-bg-3" style={p?.blur ? { backgroundImage: `url(${p.blur})`, backgroundSize: "cover" } : undefined}>
                  {p ? (
                    <picture>
                      {p.srcSet && <source type="image/avif" srcSet={p.srcSet.avif} sizes="200px" />}
                      {p.srcSet && <source type="image/webp" srcSet={p.srcSet.webp} sizes="200px" />}
                      <img src={p.url} alt={`Photo ${i + 1}${i === 0 ? " (couverture)" : ""}`} className="h-full w-full object-cover" />
                    </picture>
                  ) : it.preview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={it.preview} alt="" className="h-full w-full object-cover opacity-60" />
                  ) : (
                    <span className="grid h-full place-items-center text-text-3"><ImagePlus aria-hidden className="h-6 w-6" /></span>
                  )}
                  {!p && !it.error && (
                    <span className="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden rounded-full bg-black/40" role="progressbar" aria-label={`Envoi de la photo ${i + 1}`} aria-valuenow={it.progress} aria-valuemin={0} aria-valuemax={100}>
                      <span className="block h-full bg-accent transition-[width]" style={{ width: `${Math.max(5, it.progress)}%` }} />
                    </span>
                  )}
                  {(it.busy || (!p && !it.error && it.progress >= 95)) && (
                    <span className="absolute inset-0 grid place-items-center bg-black/30"><Loader2 aria-hidden className="h-6 w-6 animate-spin text-white" /></span>
                  )}
                  {i === 0 && p && <Badge tone="accent" className="absolute left-1.5 top-1.5"><Star aria-hidden className="h-3 w-3" /> Couverture</Badge>}
                  {p?.hints && (p.hints.dark || p.hints.blurry) && (
                    <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-warning px-2 py-0.5 text-[11px] font-semibold text-black">
                      <TriangleAlert aria-hidden className="h-3 w-3" /> {p.hints.dark ? "Photo sombre" : "Photo floue"}
                    </span>
                  )}
                </div>
                {it.error && <p className="p-2 text-xs text-danger" role="alert">{it.error}</p>}
                <div className="flex items-center justify-between gap-1 p-1.5">
                  <div className="flex gap-1">
                    <IconBtn label={`Déplacer la photo ${i + 1} vers la gauche`} onClick={() => move(i, i - 1)} disabled={!p || i === 0}><ArrowLeft className="h-3.5 w-3.5" /></IconBtn>
                    <IconBtn label={`Déplacer la photo ${i + 1} vers la droite`} onClick={() => move(i, i + 1)} disabled={!p || i === items.length - 1}><ArrowRight className="h-3.5 w-3.5" /></IconBtn>
                    {i > 0 && <IconBtn label={`Utiliser la photo ${i + 1} comme couverture`} onClick={() => move(i, 0)} disabled={!p}><Star className="h-3.5 w-3.5" /></IconBtn>}
                  </div>
                  <div className="flex gap-1">
                    <IconBtn label={`Pivoter la photo ${i + 1}`} onClick={() => rotate(it)} disabled={!p || it.busy}><RotateCw className="h-3.5 w-3.5" /></IconBtn>
                    <IconBtn label={`Supprimer la photo ${i + 1}`} onClick={() => remove(it)} disabled={it.busy || (!p && !it.error)} danger><Trash2 className="h-3.5 w-3.5" /></IconBtn>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <p className="text-xs text-text-3" aria-live="polite">
        {done.length}/{MAX_PHOTOS} photo{done.length > 1 ? "s" : ""}{uploading ? " — envoi en cours…" : ""} {status}
      </p>
    </div>
  );
}

function IconBtn({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={clsx("grid h-8 w-8 place-items-center rounded-md border border-line text-text-2 transition-colors hover:bg-bg-3 disabled:opacity-30", danger && "hover:border-danger hover:text-danger")}
    >
      <span aria-hidden>{children}</span>
    </button>
  );
}
