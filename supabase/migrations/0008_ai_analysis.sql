-- Complément n°2, chantier H : analyse des photos (Gemini / Claude / manuel), journal d'appels, cache, limites.
create table if not exists ai_calls (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id) on delete set null,
  user_id uuid references users(id) on delete set null,
  provider text not null,                -- gemini | claude | manual
  model text,
  status text not null,                  -- ok | cache | error | timeout | quota | invalid_key | invalid_output | limit | disabled
  latency_ms integer,
  photos integer not null default 0,
  input_tokens integer,
  output_tokens integer,
  cost_usd numeric(10,6),
  error_code text,
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists ai_calls_org_day_idx on ai_calls(organization_id, created_at);
create index if not exists ai_calls_created_idx on ai_calls(created_at);
alter table ai_calls enable row level security;

-- Cache par empreinte : même jeu de photos (SHA-256 des variantes 1600) + même contexte → pas de nouvel appel.
create table if not exists ai_analysis_cache (
  key text primary key,
  organization_id uuid references organizations(id) on delete cascade,
  provider text not null,
  model text,
  result jsonb not null,
  created_at timestamptz not null default now()
);
alter table ai_analysis_cache enable row level security;

alter table ai_predictions add column if not exists model text;
alter table ai_predictions add column if not exists photo_hashes text[];
