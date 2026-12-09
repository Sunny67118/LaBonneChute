-- OPTIONNEL (Supabase / Postgres avec PostGIS) : index géographique pour passer à grande échelle.
-- Non appliqué automatiquement (PGlite local n'embarque pas PostGIS). Voir DECISIONS.md.
create extension if not exists postgis;
alter table organizations add column if not exists geog geography(Point, 4326)
  generated always as (case when lat is null then null else st_setsrid(st_makepoint(lng, lat), 4326)::geography end) stored;
alter table lots add column if not exists geog geography(Point, 4326)
  generated always as (case when lat is null then null else st_setsrid(st_makepoint(lng, lat), 4326)::geography end) stored;
alter table buyer_alerts add column if not exists geog geography(Point, 4326)
  generated always as (st_setsrid(st_makepoint(lng, lat), 4326)::geography) stored;
create index if not exists lots_geog_gix on lots using gist(geog);
create index if not exists buyer_alerts_geog_gix on buyer_alerts using gist(geog);
-- Ensuite, définir USE_POSTGIS=true : src/server/geo.ts utilisera ST_DWithin.
