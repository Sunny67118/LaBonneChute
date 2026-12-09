-- Complément n°2, chantier F + A : photos multiples (1 à 8), variantes optimisées, gestion après publication.
-- Une photo est d'abord téléversée « en attente » (lot_id null, rattachée à l'organisation), puis rattachée au lot.
alter table lot_photos alter column lot_id drop not null;
alter table lot_photos add column if not exists organization_id uuid references organizations(id) on delete cascade;
alter table lot_photos add column if not exists uploaded_by uuid references users(id) on delete set null;
alter table lot_photos add column if not exists base_key text;            -- préfixe des variantes : <base>-<largeur>.<format>
alter table lot_photos add column if not exists width integer;
alter table lot_photos add column if not exists height integer;
alter table lot_photos add column if not exists blur text;                -- vignette floue (data URI WebP 16 px)
alter table lot_photos add column if not exists content_hash text;        -- SHA-256 de la variante 1600 (cache d'analyse IA)
alter table lot_photos add column if not exists hints jsonb;              -- { dark, blurry, luminance, sharpness }
alter table lot_photos add column if not exists source_url text;          -- photo importée par URL (Excel / API)
update lot_photos p set organization_id = l.seller_org_id from lots l where p.lot_id = l.id and p.organization_id is null;
create index if not exists lot_photos_lot_idx on lot_photos(lot_id, position);
create index if not exists lot_photos_pending_idx on lot_photos(organization_id, created_at) where lot_id is null;
