-- Chantier M : remettre en vente une annonce déjà publiée (duplication, programmation, rappels).

-- Filiation : nouveau lot → lot d'origine (compteur « déjà vendu N fois », rattachement au même flux).
alter table lots add column if not exists source_lot_id uuid references lots(id) on delete set null;
create index if not exists lots_source_lot_idx on lots(source_lot_id) where source_lot_id is not null;

-- Dépôt prévisionnel programmé : visible, « Disponible à partir du … », non achetable avant cette date.
alter table lots add column if not exists available_from timestamptz;

-- Points à confirmer avant de republier : { "photos": false, "quantity": false, "price": false, "documents": false,
-- "previous": { "weight_kg": 1200, "price_per_t_cents": 42000 } }. null = lot qui ne vient pas d'une duplication.
alter table lots add column if not exists republish_checks jsonb;

-- Photos reprises d'un lot précédent : proposées, pas encore confirmées pour ce lot.
-- Le fichier est partagé (même storage_path) : la suppression ne l'efface que s'il n'est plus référencé.
alter table lot_photos add column if not exists copied_from_lot_id uuid references lots(id) on delete set null;
alter table lot_photos add column if not exists confirmed boolean not null default true;

-- Rappel récurrent : notification avec lien direct, jamais de publication automatique.
create table if not exists republish_reminders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  source_lot_id uuid not null references lots(id) on delete cascade,
  label text not null,
  weekday smallint not null check (weekday between 0 and 6),   -- 0 = dimanche (getDay)
  active boolean not null default true,
  last_sent_at timestamptz,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, source_lot_id)
);

do $$
begin
  execute 'alter table public.republish_reminders enable row level security';
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on public.republish_reminders from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke all on public.republish_reminders from authenticated'; end if;
end $$;
