-- La Bonne Chute — schéma initial
-- Compatible PostgreSQL 15+ (Supabase) et PGlite (développement local sans installation).
-- Montants en centimes (entiers), quantités en kg, dates en timestamptz (affichage Europe/Paris).
-- La recherche géographique utilise la fonction distance_km() (haversine) : voir DECISIONS.md
-- (migration 0003 optionnelle pour PostGIS / ST_DWithin sur Supabase).

create table if not exists regions (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  center_lat double precision not null,
  center_lng double precision not null,
  radius_km integer not null default 80,
  is_open boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  siret text unique,
  naf_code text,
  address text,
  postal_code text,
  city text,
  lat double precision,
  lng double precision,
  can_sell boolean not null default true,
  can_buy boolean not null default false,
  plan text not null default 'essentiel' check (plan in ('essentiel','volume','connecte')),
  rse_option boolean not null default false,
  subscription_status text not null default 'none' check (subscription_status in ('none','trialing','active','past_due','canceled')),
  subscription_trial_ends_at timestamptz,
  connector_setup_paid boolean not null default false,
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','manual_review')),
  status text not null default 'active' check (status in ('active','suspended')),
  stripe_account_id text,
  stripe_onboarded boolean not null default false,
  stripe_customer_id text,
  stripe_subscription_id text,
  region_id uuid references regions(id),
  qr_token text unique,
  phone text,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text,
  full_name text,
  is_admin boolean not null default false,
  consent_ai_logging boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  organization_id uuid not null references organizations(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, organization_id)
);

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists magic_links (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists api_keys (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  prefix text not null,
  key_hash text not null unique,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists webhooks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  url text not null,
  secret text not null,
  events text[] not null default array['lot.sold','payment.released'],
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  webhook_id uuid not null references webhooks(id) on delete cascade,
  event text not null,
  payload jsonb not null,
  status_code integer,
  error text,
  created_at timestamptz not null default now()
);

create table if not exists materials (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,           -- acier, aluminium, inox, cuivre_laiton, bois, plastique, autre
  label text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists reference_prices (
  id uuid primary key default gen_random_uuid(),
  material text not null,
  form text,                            -- null = toutes formes
  new_price_min_eur_t numeric,
  new_price_max_eur_t numeric,
  recycler_price_min_eur_t numeric,     -- négatif = l'usine paie pour évacuer
  recycler_price_max_eur_t numeric,
  warning text,
  source text,
  source_date date,
  status text not null default 'a_valider' check (status in ('a_valider','valide')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists emission_factors (
  id uuid primary key default gen_random_uuid(),
  material text not null unique,
  factor_kgco2e_per_t numeric,          -- null = non renseigné → CO2 non calculé
  source text default 'Base Empreinte ADEME',
  source_date date,
  status text not null default 'a_valider' check (status in ('a_valider','valide')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists lots (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  seller_org_id uuid not null references organizations(id) on delete cascade,
  title text not null,
  material text not null,
  form text,
  grade text,
  condition text not null default 'chute_propre' check (condition in ('neuf_non_utilise','chute_propre','legerement_oxyde','souille')),
  dimensions text,
  packaging text,
  description text,
  estimated_weight_kg numeric not null,
  estimated_weight_min_kg numeric,
  estimated_weight_max_kg numeric,
  actual_weight_kg numeric,
  price_per_t_cents bigint not null,
  suggested_price_per_t_cents bigint,
  coefficient numeric,
  total_price_cents bigint not null,
  pickup_address text,
  pickup_city text,
  lat double precision,
  lng double precision,
  status text not null default 'brouillon' check (status in ('brouillon','publie','reserve','paye','a_retirer','livre','receptionne','cloture','expire','annule','litige')),
  legal_qualification text not null default 'a_confirmer' check (legal_qualification in ('a_confirmer','dechet','sous_produit')),
  source text not null default 'photo' check (source in ('photo','excel','api','manuel')),
  ai_prediction jsonb,
  ai_confidence numeric,
  import_batch_id uuid,
  external_ref text,
  published_at timestamptz,
  expires_at timestamptz,
  reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists lots_status_idx on lots(status);
create index if not exists lots_seller_idx on lots(seller_org_id);
create index if not exists lots_material_idx on lots(material);
create index if not exists lots_geo_idx on lots(lat, lng);

create table if not exists lot_photos (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null references lots(id) on delete cascade,
  storage_path text not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists ai_predictions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id) on delete set null,
  lot_id uuid references lots(id) on delete set null,
  provider text not null,
  output jsonb not null,
  corrected jsonb,
  created_at timestamptz not null default now()
);

create table if not exists import_batches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  filename text not null,
  mapping jsonb not null,
  total_rows integer not null default 0,
  imported_rows integer not null default 0,
  errors jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists buyer_alerts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  material text not null,
  form text,
  lat double precision not null,
  lng double precision not null,
  radius_km integer not null default 50,
  min_kg numeric,
  max_kg numeric,
  max_price_per_t_cents bigint,
  frequency text not null default 'immediate' check (frequency in ('immediate','daily')),
  active boolean not null default true,
  last_digest_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  lot_id uuid not null references lots(id),
  seller_org_id uuid not null references organizations(id),
  buyer_org_id uuid not null references organizations(id),
  lot_price_cents bigint not null,
  buyer_fee_cents bigint not null,
  seller_commission_cents bigint not null,
  seller_net_cents bigint not null,
  platform_revenue_cents bigint not null,
  payment_fee_cents bigint not null default 0,
  delivery_cost_cents bigint not null default 0,
  buyer_total_cents bigint not null,
  seller_plan text not null,
  logistics text not null check (logistics in ('enlevement','livraison')),
  pickup_slot timestamptz,
  status text not null default 'en_attente_paiement' check (status in ('en_attente_paiement','paye','a_retirer','livre','receptionne','libere','rembourse','rembourse_partiel','litige','annule')),
  payment_mode text not null default 'simule' check (payment_mode in ('stripe','simule')),
  stripe_payment_intent_id text,
  stripe_checkout_session_id text,
  stripe_transfer_id text,
  actual_weight_kg numeric,
  distance_km numeric,
  paid_at timestamptz,
  received_at timestamptz,
  released_at timestamptz,
  auto_release_at timestamptz,
  refunded_cents bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Un lot ne peut avoir qu'une seule transaction active (empêche le double paiement).
create unique index if not exists transactions_one_active_per_lot on transactions(lot_id)
  where status not in ('annule','rembourse');

create table if not exists shipments (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references transactions(id) on delete cascade,
  carrier_id uuid,
  carrier_name text not null,
  cost_cents bigint not null,
  tracking_ref text,
  status text not null default 'reserve',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists document_counters (
  kind text primary key,
  year integer not null,
  value integer not null default 0
);

create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('registre','cession','facture','certificat_rse','bsd')),
  organization_id uuid references organizations(id),
  transaction_id uuid references transactions(id),
  number text not null unique,
  storage_path text not null,
  sha256 text not null,
  template_variant text,
  created_at timestamptz not null default now()
);

create table if not exists registry_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  transaction_id uuid references transactions(id),
  entry_date date not null,
  waste_description text not null,
  waste_code text,
  quantity_kg numeric not null,
  destination_name text not null,
  destination_siret text,
  destination_address text,
  treatment text not null default 'Réemploi / réutilisation',
  legal_qualification text not null,
  carrier text,
  created_at timestamptz not null default now()
);

create table if not exists impact_certificates (
  id uuid primary key default gen_random_uuid(),
  public_id text not null unique,
  organization_id uuid not null references organizations(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  level text not null check (level in ('simple','complet')),
  tonnes_reused numeric not null,
  co2_avoided_kg numeric,
  co2_note text,
  avg_distance_km numeric,
  revenue_cents bigint,
  breakdown jsonb not null default '[]'::jsonb,
  document_id uuid references documents(id),
  created_at timestamptz not null default now()
);

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null references lots(id) on delete cascade,
  thread_buyer_org_id uuid not null references organizations(id),
  sender_org_id uuid not null references organizations(id),
  sender_user_id uuid references users(id) on delete set null,
  body text not null,
  original_body text,
  masked boolean not null default false,
  attachment_path text,
  flagged boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists ratings (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references transactions(id) on delete cascade,
  rater_org_id uuid not null references organizations(id),
  rated_org_id uuid not null references organizations(id),
  score integer not null check (score between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  unique (transaction_id, rater_org_id)
);

create table if not exists disputes (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references transactions(id) on delete cascade,
  opened_by_org_id uuid not null references organizations(id),
  reason text not null,
  photos text[] not null default '{}',
  status text not null default 'ouvert' check (status in ('ouvert','en_arbitrage','resolu_remboursement','resolu_partiel','resolu_liberation')),
  resolution_note text,
  refund_cents bigint,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_org_idx on notifications(organization_id, read_at);

create table if not exists email_outbox (
  id uuid primary key default gen_random_uuid(),
  to_email text not null,
  subject text not null,
  html text not null,
  provider text not null,
  status text not null,
  created_at timestamptz not null default now()
);

create table if not exists audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references users(id) on delete set null,
  organization_id uuid references organizations(id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  details jsonb,
  created_at timestamptz not null default now()
);

create table if not exists partner_carriers (
  id uuid primary key default gen_random_uuid(),
  region_id uuid references regions(id) on delete cascade,
  name text not null,
  provider text not null default 'demo',
  price_per_km_cents integer not null default 150,
  base_price_cents integer not null default 4000,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists prospects (
  id uuid primary key default gen_random_uuid(),
  company_name text not null,
  contact_name text,
  city text,
  sector text,
  channel text not null default 'visite_usine' check (channel in ('visite_usine','cci_federation','salon','editeur_erp','bouche_a_oreille','autre')),
  status text not null default 'a_visiter' check (status in ('a_visiter','demo_faite','inscrite','active')),
  notes text,
  organization_id uuid references organizations(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists matching_contacts (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null references lots(id) on delete cascade,
  buyer_org_id uuid references organizations(id),
  admin_user_id uuid references users(id) on delete set null,
  channel text not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists settings (
  key text primary key,
  value jsonb not null,
  description text,
  updated_at timestamptz not null default now()
);

create table if not exists legal_texts (
  slug text primary key,
  title text not null,
  body text not null,
  updated_at timestamptz not null default now()
);

create table if not exists plans (
  code text primary key check (code in ('essentiel','volume','connecte')),
  label text not null,
  entry_door text not null,
  monthly_price_cents bigint not null,
  setup_fee_cents bigint not null default 0,
  seller_commission_rate numeric not null,
  rse_level text not null check (rse_level in ('simple','complet')),
  stripe_price_id text,
  updated_at timestamptz not null default now()
);

create table if not exists rate_limits (
  key text primary key,
  count integer not null,
  window_start timestamptz not null
);

-- Distance orthodromique (km) — haversine, sans extension requise.
create or replace function distance_km(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 6371.0088 * 2 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ))
$$;
