import type { Queryable } from "@/server/db";
import { seedPhotoFactory } from "@/server/seed-photos";

/** Une photo de démonstration (règle : 1 photo minimum pour publier). */
export async function testPhotos(db: Queryable) {
  return [await seedPhotoFactory(db)("acier", "profilé", 0)];
}
