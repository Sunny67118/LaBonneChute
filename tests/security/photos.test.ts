import { beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { getDb, migrate, type Db } from "@/server/db";
import { processPhoto, sniffImage, PhotoError } from "@/server/images";
import { attachPhotos, deletePhoto, fetchPhotoFromUrl, reorderPhotos, uploadPhoto, countLotPhotos } from "@/server/photos";
import { createLot, publishLot } from "@/server/lots";
import { getFile } from "@/server/storage";
import { seed } from "@/server/seed";

let db: Db;
const jpegWithGps = () =>
  sharp({ create: { width: 600, height: 300, channels: 3, background: "#7a8691" } })
    .jpeg()
    .withMetadata({ orientation: 6, exif: { IFD0: { Make: "TestCam", Artist: "Atelier Dupont" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "48/1 35/1 0/1" } } })
    .toBuffer();

const org = async (name: string) =>
  (await db.one<{ id: string }>(
    "insert into organizations(name, lat, lng, can_sell, can_buy, address, city) values ($1,48.58,7.75,true,true,'1 rue Test','Testville') returning id",
    [name],
  ))!.id;

beforeAll(async () => {
  db = await getDb();
  await migrate(db);
  await seed(db);
});

describe("Chaîne de traitement des photos", () => {
  it("applique l'orientation EXIF puis supprime toutes les métadonnées (GPS compris)", async () => {
    const src = await jpegWithGps();
    expect((await sharp(src).metadata()).exif).toBeTruthy();
    const out = await processPhoto(src);
    // orientation 6 = rotation 90° : 600×300 devient 300×600
    expect(out.width).toBe(300);
    expect(out.height).toBe(600);
    for (const f of out.files) {
      const m = await sharp(f.buf).metadata();
      expect(m.exif, f.suffix).toBeUndefined();
      expect(m.xmp, f.suffix).toBeUndefined();
      expect(f.buf.includes(Buffer.from("Atelier Dupont"))).toBe(false);
    }
    expect(out.files.map((f) => f.suffix).sort()).toEqual(["1600.avif", "1600.webp", "400.avif", "400.webp", "800.avif", "800.webp"]);
    expect(out.blur.startsWith("data:image/webp;base64,")).toBe(true);
  });

  it("refuse un faux JPEG, un SVG, un PDF et un fichier vide (signature binaire vérifiée)", async () => {
    await expect(processPhoto(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"))).rejects.toBeInstanceOf(PhotoError);
    await expect(processPhoto(Buffer.from("%PDF-1.7 fake pdf content here"))).rejects.toBeInstanceOf(PhotoError);
    await expect(processPhoto(Buffer.from("GIF89a-not-a-jpeg-but-named-like-one"))).rejects.toBeInstanceOf(PhotoError);
    await expect(processPhoto(Buffer.alloc(0))).rejects.toBeInstanceOf(PhotoError);
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("image/jpeg");
  });

  it("refuse une image tronquée et une image de plus de 10 Mo", async () => {
    const good = await jpegWithGps();
    await expect(processPhoto(good.subarray(0, 200))).rejects.toBeInstanceOf(PhotoError);
    await expect(processPhoto(Buffer.concat([good, Buffer.alloc(10 * 1024 * 1024)]))).rejects.toThrow(/10 Mo/);
  });

  it("signale une photo sombre", async () => {
    const dark = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#0a0a0a" } }).jpeg().toBuffer();
    expect((await processPhoto(dark)).hints.dark).toBe(true);
  });
});

describe("Règles 1 à 8 photos et isolement entre organisations", () => {
  it("publication impossible sans photo ; 9e photo refusée ; dernière photo d'un lot en ligne non supprimable", async () => {
    const a = await org("Photos A");
    await expect(createLot(a, { material: "acier", estimated_weight_kg: 900, price_per_t_eur: 400, publish: true }, { source: "manuel" }, db)).rejects.toThrow(/photo/i);
    const draft = await createLot(a, { material: "acier", estimated_weight_kg: 900, price_per_t_eur: 400, publish: false }, { source: "manuel" }, db);
    await expect(publishLot(draft.id, db)).rejects.toThrow(/photo/i);
    const img = await jpegWithGps();
    const ids: string[] = [];
    for (let i = 0; i < 8; i++) ids.push((await uploadPhoto(a, null, img, {}, db)).id);
    await attachPhotos(a, draft.id, ids, db);
    await expect(uploadPhoto(a, null, img, { lotId: draft.id }, db)).rejects.toThrow(/8 photos/);
    const lot = await publishLot(draft.id, db);
    expect(lot.status).toBe("publie");
    await reorderPhotos(a, draft.id, [...ids].reverse());
    const cover = await db.one<{ id: string }>("select id from lot_photos where lot_id = $1 order by position limit 1", [draft.id]);
    expect(cover?.id).toBe(ids[7]);
    for (const id of ids.slice(1)) await deletePhoto(a, null, id);
    expect(await countLotPhotos(draft.id)).toBe(1);
    await expect(deletePhoto(a, null, ids[0])).rejects.toThrow(/au moins une photo/);
  });

  it("B ne peut ni supprimer, ni réordonner, ni rattacher les photos de A", async () => {
    const a = await org("Photos A2");
    const b = await org("Photos B2");
    const p = await uploadPhoto(a, null, await jpegWithGps(), {}, db);
    await expect(deletePhoto(b, null, p.id)).rejects.toThrow(/introuvable/i);
    const lotB = await createLot(b, { material: "acier", estimated_weight_kg: 500, price_per_t_eur: 400, publish: false }, { source: "manuel" }, db);
    await expect(attachPhotos(b, lotB.id, [p.id], db)).rejects.toThrow(/introuvable/i);
    await expect(reorderPhotos(b, lotB.id, [p.id])).rejects.toThrow();
    expect(await getFile(p.storage_path)).toBeTruthy();
  });

  it("import par URL : refuse HTTP interne, IP privée, identifiants et métadonnées cloud (SSRF)", async () => {
    for (const u of ["http://127.0.0.1/x.jpg", "https://169.254.169.254/latest/meta-data", "https://user:pw@example.com/a.jpg", "https://localhost/a.jpg", "file:///etc/passwd", "https://10.0.0.5/a.jpg"]) {
      await expect(fetchPhotoFromUrl(u), u).rejects.toBeInstanceOf(PhotoError);
    }
  });
});
