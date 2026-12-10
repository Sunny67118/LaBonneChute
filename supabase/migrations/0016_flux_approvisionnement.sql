-- Chantier L : flux récurrents, besoins d'approvisionnement, prévisions et modèle de machine learning.

-- Flux = source récurrente (vendeur, famille, nuance/spécification regroupée, zone).
create table if not exists supply_flows (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  material text not null,
  spec_cluster text not null,                -- clé de regroupement (famille|désignation|classe d'épaisseur…)
  label text not null,
  declared jsonb,                            -- flux déclaré : { "frequency": "hebdomadaire", "volume_kg": 2000, "weekdays": [5] }
  status text not null default 'actif' check (status in ('actif','pause','archive')),
  visibility text not null default 'standard' check (visibility in ('standard','minimal','masque')),
  lat double precision,
  lng double precision,
  reference_specs jsonb not null default '{}'::jsonb, -- fiche représentative (dernier lot) pour la compatibilité
  demo boolean not null default false,       -- « Données de démonstration »
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, spec_cluster)
);
create index if not exists supply_flows_material_idx on supply_flows(material) where status = 'actif';

create table if not exists flow_lots (
  flow_id uuid not null references supply_flows(id) on delete cascade,
  lot_id uuid not null references lots(id) on delete cascade,
  confidence numeric not null default 1,     -- 0..1, similarité de la fiche
  confirmed boolean not null default false,  -- confirmé par le vendeur
  created_at timestamptz not null default now(),
  primary key (lot_id)                       -- un lot appartient à un seul flux
);
create index if not exists flow_lots_flow_idx on flow_lots(flow_id);

-- Série hebdomadaire par flux (calculée par la tâche planifiée ; pour la démo : générée).
create table if not exists flow_observations (
  flow_id uuid not null references supply_flows(id) on delete cascade,
  week date not null,                        -- lundi de la semaine
  deposits integer not null default 0,
  qty_kg numeric not null default 0,
  sold_kg numeric not null default 0,
  avg_days_to_sale numeric,
  conform integer not null default 0,
  disputes integer not null default 0,
  spec_changed boolean not null default false,
  primary key (flow_id, week)
);

create table if not exists flow_forecasts (
  id uuid primary key default gen_random_uuid(),
  flow_id uuid not null references supply_flows(id) on delete cascade,
  computed_at timestamptz not null default now(),
  model_version text not null,               -- « stats-v1 » ou version du modèle ML
  level text not null check (level in ('stats','ml','insuffisant')),
  horizon_weeks integer not null,
  weekly jsonb not null default '[]'::jsonb, -- [{ "week": "2026-12-14", "p10": 0, "p50": 800, "p90": 2100 }]
  next_deposit jsonb,                        -- { "expected": "2026-12-16", "from": "...", "to": "..." }
  regularity_score integer,
  category text,
  profile text,
  factors jsonb,                             -- détail du score (transparence)
  reliability jsonb,                         -- métriques de validation du flux
  n_observations integer not null default 0,
  n_deposits integer not null default 0,
  insufficient boolean not null default false,
  anomalies jsonb not null default '[]'::jsonb
);
create index if not exists flow_forecasts_flow_idx on flow_forecasts(flow_id, computed_at desc);

-- Suivre une source sans besoin (« Suivre cette source »).
create table if not exists flow_follows (
  flow_id uuid not null references supply_flows(id) on delete cascade,
  organization_id uuid not null references organizations(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (flow_id, organization_id)
);

create table if not exists supply_needs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  requirement_id uuid references buyer_requirements(id) on delete set null,
  name text not null,
  material text not null,
  qty_kg_per_period numeric not null check (qty_kg_per_period > 0),
  period_weeks integer not null default 4 check (period_weeks between 1 and 52),
  reaction_days integer not null default 7,
  tolerance_pct integer not null default 10 check (tolerance_pct between 0 and 100),
  radius_km integer not null default 50,
  capturable_share numeric,                  -- null = estimée (historique) ou valeur prudente par défaut
  alerts jsonb not null default '{"missing":true,"regularity":true,"new_source":true,"coverage":true,"dominant":true}'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists supply_needs_org_idx on supply_needs(organization_id);

create table if not exists need_flow_links (
  need_id uuid not null references supply_needs(id) on delete cascade,
  flow_id uuid not null references supply_flows(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (need_id, flow_id)
);

create table if not exists need_coverage_runs (
  id uuid primary key default gen_random_uuid(),
  need_id uuid not null references supply_needs(id) on delete cascade,
  computed_at timestamptz not null default now(),
  horizon_weeks integer not null,
  scenario jsonb,                            -- null = situation actuelle
  result jsonb not null                      -- couverture, probabilité, manque, dépendance, recommandations
);
create index if not exists need_coverage_runs_need_idx on need_coverage_runs(need_id, computed_at desc);

create table if not exists model_registry (
  id uuid primary key default gen_random_uuid(),
  version text not null unique,
  kind text not null default 'quantile_gbm',
  trained_at timestamptz not null default now(),
  dataset jsonb not null default '{}'::jsonb,
  metrics jsonb not null default '{}'::jsonb,
  params jsonb not null default '{}'::jsonb,
  model jsonb,                               -- arbres sérialisés (petit modèle : quelques centaines de Ko)
  status text not null default 'candidat' check (status in ('candidat','actif','archive')),
  demo boolean not null default false
);

create table if not exists ml_job_runs (
  id uuid primary key default gen_random_uuid(),
  job text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'en_cours' check (status in ('en_cours','ok','erreur')),
  details jsonb
);

-- Notifications « dépôt attendu non arrivé » etc. : une seule par flux / besoin et par semaine.
create table if not exists supply_alert_log (
  key text primary key,
  created_at timestamptz not null default now()
);

-- RLS : accès serveur uniquement. Les vues acheteur d'un flux passent par une route qui n'expose que
-- des agrégats (src/server/flows.ts, buyerFlowView) : jamais l'historique brut ni les volumes exacts.
do $$
declare t text;
begin
  foreach t in array array['supply_flows','flow_lots','flow_observations','flow_forecasts','flow_follows','supply_needs',
                           'need_flow_links','need_coverage_runs','model_registry','ml_job_runs','supply_alert_log'] loop
    execute format('alter table public.%I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on public.%I from anon', t); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on public.%I from authenticated', t); end if;
  end loop;
end $$;
