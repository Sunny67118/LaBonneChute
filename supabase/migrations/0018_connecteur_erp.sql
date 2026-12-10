-- Prompt 5, chantier P : page publique /connecteur-erp.
-- Statut des connecteurs ERP, administrable ; « En préparation » par défaut (aucun connecteur n'est encore construit).
create table if not exists erp_connectors_status (
  code text primary key,
  name text not null,                -- nom de l'éditeur, en texte : jamais de logo (marques de leurs détenteurs)
  status text not null default 'en_preparation' check (status in ('en_preparation','pilote','disponible')),
  note text,
  position integer not null default 0,
  updated_at timestamptz not null default now()
);
insert into erp_connectors_status(code, name, position) values ('sap', 'SAP', 1), ('divalto', 'Divalto', 2)
on conflict (code) do nothing;

-- « Être prévenu » : inscriptions avec consentement RGPD explicite (données minimales, suppression sur demande).
create table if not exists erp_interest (
  id uuid primary key default gen_random_uuid(),
  connector text not null references erp_connectors_status(code) on delete cascade,
  email text not null,
  company text,
  consent_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (connector, email)
);

do $$
declare t text;
begin
  foreach t in array array['erp_connectors_status','erp_interest'] loop
    execute format('alter table public.%I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on public.%I from anon', t); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on public.%I from authenticated', t); end if;
  end loop;
end $$;
