-- Complément n°2 / chantier I2 : durcissement de l'authentification.

-- Sessions : inactivité, double authentification en attente, réauthentification récente.
alter table sessions add column if not exists last_seen_at timestamptz not null default now();
alter table sessions add column if not exists mfa_pending boolean not null default false;
alter table sessions add column if not exists reauth_at timestamptz;
alter table sessions add column if not exists user_agent text;
create index if not exists sessions_user_idx on sessions(user_id);

-- Utilisateurs : TOTP (secret chiffré AES-256-GCM), verrouillage progressif.
alter table users add column if not exists totp_secret_enc text;
alter table users add column if not exists totp_enabled boolean not null default false;
alter table users add column if not exists totp_last_step bigint;
alter table users add column if not exists failed_logins integer not null default 0;
alter table users add column if not exists locked_until timestamptz;
alter table users add column if not exists password_changed_at timestamptz;

-- API publique : portées minimales par clé et journal des appels.
alter table api_keys add column if not exists scopes text[] not null default array['lots:read', 'lots:write', 'transactions:read'];
create table if not exists api_request_log (
  id bigserial primary key,
  api_key_id uuid references api_keys(id) on delete set null,
  organization_id uuid references organizations(id) on delete cascade,
  method text not null,
  path text not null,
  status integer not null,
  created_at timestamptz not null default now()
);
create index if not exists api_request_log_org_idx on api_request_log(organization_id, created_at desc);
alter table api_request_log enable row level security;
