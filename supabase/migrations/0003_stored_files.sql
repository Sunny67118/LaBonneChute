-- Stockage des fichiers privés (photos, PDF) directement en base.
-- Utilisé quand ni Supabase Storage ni un disque persistant ne sont disponibles (ex. Vercel + Neon).
create table if not exists stored_files (
  key text primary key,
  content_type text not null,
  data bytea not null,
  created_at timestamptz not null default now()
);
alter table stored_files enable row level security;
