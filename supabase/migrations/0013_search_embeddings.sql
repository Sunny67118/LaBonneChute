-- Recherche intelligente : vecteur de chaque lot (modèle d'embeddings exécuté sur notre serveur) et empreinte du
-- texte indexé (modèle + texte), pour ne recalculer que si l'annonce change.
-- Table séparée : les requêtes `select l.*` ne transportent pas les vecteurs.
-- Tableau de réels plutôt que pgvector : identique en local (PGlite) et en production, suffisant pour quelques
-- milliers de lots (classement en mémoire). Au-delà : pgvector + index HNSW.
create table if not exists lot_search_index (
  lot_id uuid primary key references lots(id) on delete cascade,
  hash text not null,
  embedding real[] not null,
  updated_at timestamptz not null default now()
);
alter table lot_search_index enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on public.lot_search_index from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke all on public.lot_search_index from authenticated'; end if;
end $$;
