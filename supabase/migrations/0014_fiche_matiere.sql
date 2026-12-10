-- Chantier K : fiche d'identification des matières.
-- Formulaire piloté par des définitions (tables administrables), provenance par champ, versions de fiche,
-- documents joints, garde-fou « déchet dangereux », cahiers des charges acheteur, fiche figée dans la transaction.

create table if not exists spec_field_definitions (
  id uuid primary key default gen_random_uuid(),
  family text not null,                 -- commun | acier | inox | aluminium | cuivre_laiton | bois | plastique | surstock | autre
  key text not null,
  label_fr text not null,
  help_fr text,
  type text not null check (type in ('text','number','range','enum','autocomplete','boolean','date','percent','multi','composition')),
  unit text,                            -- unité SI de stockage (mm, kg, %, MPa, °C, g/10 min…)
  input_units text[] not null default '{}', -- unités de saisie proposées (converties vers « unit »)
  level text not null default 'optional' check (level in ('required','recommended','optional')),
  options jsonb not null default '[]'::jsonb,   -- [{ "value": "...", "label": "..." }]
  validation jsonb not null default '{}'::jsonb, -- { "min": 0, "max": 100, "pattern": "..." }
  section text not null check (section in ('identification','composition','proprietes','dimensions','tracabilite','conformite','compatibilite')),
  show_in_card boolean not null default false,
  filterable boolean not null default false,
  sensitive boolean not null default false,     -- porte une provenance (composition, propriétés, humidité, nuance)
  ord integer not null default 0,
  status text not null default 'a_valider' check (status in ('a_valider','valide')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (family, key)
);

create table if not exists reference_grades (
  id uuid primary key default gen_random_uuid(),
  family text not null,
  designation text not null,
  aliases text[] not null default '{}',
  standard text,
  number text,                          -- numéro matière (ex. 1.0038)
  composition jsonb not null default '{}'::jsonb,  -- { "C": { "max": 0.17 }, "Cr": { "min": 17.5, "max": 19.5 } } en % massique
  properties jsonb not null default '{}'::jsonb,   -- { "limite_elastique": { "min": 235 } } en MPa
  source text,
  source_date date,
  note text,
  status text not null default 'a_valider' check (status in ('a_valider','valide')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (family, designation)
);

create table if not exists plausibility_ranges (
  id uuid primary key default gen_random_uuid(),
  family text not null,
  key text not null,
  min numeric,
  max numeric,
  unit text,
  message text,
  source text,
  status text not null default 'a_valider' check (status in ('a_valider','valide')),
  created_at timestamptz not null default now(),
  unique (family, key)
);

create table if not exists usage_tags (
  id uuid primary key default gen_random_uuid(),
  family text not null,
  code text not null,
  label text not null,
  ord integer not null default 0,
  unique (family, code)
);

create table if not exists hazard_questions (
  id uuid primary key default gen_random_uuid(),
  family text,                          -- null = toutes les familles
  code text not null unique,
  question text not null,
  ord integer not null default 0,
  active boolean not null default true
);

-- Fiches modèles du vendeur (« Mes matières habituelles ») : base des déclarations en deux clics et des flux récurrents.
create table if not exists spec_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  material text not null,
  form text,
  grade text,
  condition text,
  packaging text,
  specs jsonb not null default '{}'::jsonb,
  spec_provenance jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists spec_templates_org_idx on spec_templates(organization_id);

-- Valeurs de la fiche (JSONB) + colonnes normalisées pour les filtres fréquents (mises à jour par déclencheur).
alter table lots add column if not exists specs jsonb not null default '{}'::jsonb;
alter table lots add column if not exists spec_provenance jsonb not null default '{}'::jsonb;
alter table lots add column if not exists spec_version integer not null default 0;
alter table lots add column if not exists completeness integer not null default 0;
alter table lots add column if not exists spec_label text not null default 'base';
alter table lots add column if not exists spec_qa jsonb not null default '[]'::jsonb;
alter table lots add column if not exists hazard_declared_at timestamptz;
alter table lots add column if not exists hazard_answers jsonb;
alter table lots add column if not exists spec_designation text;
alter table lots add column if not exists spec_thickness_min_mm numeric;
alter table lots add column if not exists spec_thickness_max_mm numeric;
alter table lots add column if not exists spec_width_min_mm numeric;
alter table lots add column if not exists spec_width_max_mm numeric;
alter table lots add column if not exists spec_length_min_mm numeric;
alter table lots add column if not exists spec_length_max_mm numeric;
alter table lots add column if not exists spec_humidity_pct numeric;
alter table lots add column if not exists spec_polymer text;
alter table lots add column if not exists spec_certified boolean not null default false;
alter table lots drop constraint if exists lots_spec_label_check;
alter table lots add constraint lots_spec_label_check check (spec_label in ('base','complete','certifiee'));
create index if not exists lots_spec_designation_idx on lots(lower(spec_designation));
create index if not exists lots_spec_thickness_idx on lots(spec_thickness_min_mm, spec_thickness_max_mm);
create index if not exists lots_completeness_idx on lots(completeness);
create index if not exists lots_specs_gin on lots using gin (specs);

-- Valeur minimale / maximale d'un champ (nombre simple ou fourchette { min, max }).
create or replace function lbc_spec_bound(s jsonb, k text, which text) returns numeric language plpgsql immutable as $$
declare v jsonb := s -> k;
begin
  if v is null then return null; end if;
  if jsonb_typeof(v) = 'number' then return (v #>> '{}')::numeric; end if;
  if jsonb_typeof(v) = 'object' then
    if v ? which and jsonb_typeof(v -> which) = 'number' then return (v ->> which)::numeric; end if;
    -- fourchette ouverte : on reprend l'autre borne
    if which = 'min' and v ? 'max' and jsonb_typeof(v -> 'max') = 'number' then return (v ->> 'max')::numeric; end if;
    if which = 'max' and v ? 'min' and jsonb_typeof(v -> 'min') = 'number' then return (v ->> 'min')::numeric; end if;
  end if;
  return null;
end $$;

create or replace function lbc_lots_specs_normalize() returns trigger language plpgsql as $$
begin
  new.spec_designation := nullif(coalesce(new.specs ->> 'nuance', new.specs ->> 'alliage', new.specs ->> 'designation',
                                         new.specs ->> 'essence', new.specs ->> 'polymere', new.specs ->> 'reference_fabricant', new.grade), '');
  new.spec_thickness_min_mm := lbc_spec_bound(new.specs, 'epaisseur', 'min');
  new.spec_thickness_max_mm := lbc_spec_bound(new.specs, 'epaisseur', 'max');
  new.spec_width_min_mm := lbc_spec_bound(new.specs, 'largeur', 'min');
  new.spec_width_max_mm := lbc_spec_bound(new.specs, 'largeur', 'max');
  new.spec_length_min_mm := lbc_spec_bound(new.specs, 'longueur', 'min');
  new.spec_length_max_mm := lbc_spec_bound(new.specs, 'longueur', 'max');
  new.spec_humidity_pct := lbc_spec_bound(new.specs, 'humidite', 'min');
  new.spec_polymer := nullif(new.specs ->> 'polymere', '');
  return new;
end $$;

drop trigger if exists lots_specs_normalize on lots;
create trigger lots_specs_normalize before insert or update of specs, grade on lots
  for each row execute function lbc_lots_specs_normalize();

-- Historique des versions de fiche (la version figée à l'achat est copiée dans la transaction).
create table if not exists lot_spec_versions (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null references lots(id) on delete cascade,
  version integer not null,
  specs jsonb not null,
  spec_provenance jsonb not null,
  completeness integer not null,
  spec_label text not null,
  important_change boolean not null default false,
  changed_keys text[] not null default '{}',
  changed_by uuid,
  created_at timestamptz not null default now(),
  unique (lot_id, version)
);

-- Documents joints au lot (certificat 3.1, rapport d'analyse, fiche technique, FDS, conformité, photo de marquage).
create table if not exists lot_documents (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null references lots(id) on delete cascade,
  organization_id uuid not null references organizations(id) on delete cascade,
  kind text not null check (kind in ('certificat_3_1','rapport_analyse','fiche_technique','fds','certificat_conformite','photo_marquage','autre')),
  storage_path text not null,
  filename text not null,
  mime text not null,
  size_bytes integer not null,
  justifies text[] not null default '{}',   -- clés de la fiche justifiées par ce document
  confirmed boolean not null default true,  -- false : repris d'un lot précédent, à confirmer (jamais montré à l'acheteur)
  copied_from uuid,
  demo boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists lot_documents_lot_idx on lot_documents(lot_id);

-- Cahier des charges acheteur : critères de compatibilité (alimentent alertes, tri « Pour vous » et suivi des flux).
create table if not exists buyer_requirements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  material text not null,
  criteria jsonb not null default '{}'::jsonb,
  quantity_kg numeric,
  frequency text check (frequency in ('ponctuel','hebdomadaire','mensuel','trimestriel')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists buyer_requirements_org_idx on buyer_requirements(organization_id);

-- Fiche figée à la commande (pièce contractuelle en cas de litige de conformité).
alter table transactions add column if not exists spec_snapshot jsonb;
alter table transactions add column if not exists spec_version integer;

-- Litige de conformité : la fiche figée est comparée aux constats de l'acheteur.
alter table disputes add column if not exists kind text not null default 'general';
alter table disputes drop constraint if exists disputes_kind_check;
alter table disputes add constraint disputes_kind_check check (kind in ('general','conformite'));
alter table disputes add column if not exists nonconform_keys text[] not null default '{}';

-- Row Level Security sur les nouvelles tables (même modèle que 0002 : accès serveur uniquement).
do $$
declare t text;
begin
  foreach t in array array['spec_field_definitions','reference_grades','plausibility_ranges','usage_tags','hazard_questions',
                           'spec_templates','lot_spec_versions','lot_documents','buyer_requirements'] loop
    execute format('alter table public.%I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on public.%I from anon', t); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on public.%I from authenticated', t); end if;
  end loop;
end $$;
