-- Complément n° 5 — Chuti, l'assistant IA (chantier Q, § Q10).
-- Même architecture que le reste du schéma (0002_rls.sql) : RLS activée, aucun droit pour les rôles exposés au
-- navigateur (anon, authenticated) ; l'isolation (un utilisateur ne lit que SES conversations, organisation
-- déduite de la session) est appliquée côté serveur dans src/server/agent/*.

-- Réglages non sensibles de l'agent (nom, messages d'accueil, suggestions, plafonds, rétention, interrupteurs)
create table if not exists agent_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references users(id) on delete set null
);

-- Conversations : uniquement pour les utilisateurs connectés (visiteurs anonymes : mémoire de session du navigateur)
create table if not exists agent_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  organization_id uuid references organizations(id) on delete set null,
  title text,
  context jsonb not null default '{}'::jsonb,       -- contexte de page NON sensible (route, mode, formule, étape)
  status text not null default 'active' check (status in ('active','archived')),
  flagged boolean not null default false,           -- signalée (pouce bas + commentaire) : consultable par l'admin, anonymisée
  share_allowed boolean not null default false,     -- l'utilisateur autorise l'équipe à la consulter
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists agent_conversations_user_idx on agent_conversations(user_id, updated_at desc);

create table if not exists agent_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references agent_conversations(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,                            -- texte après masquage des motifs sensibles
  tool_calls jsonb not null default '[]'::jsonb,    -- résumé : noms d'outils et statut, jamais de résultat complet
  cards jsonb not null default '[]'::jsonb,         -- cartes affichées (lot, simulation, action proposée…)
  mode text not null default 'llm' check (mode in ('llm','faq','guard')),
  input_tokens integer,
  output_tokens integer,
  latency_ms integer,
  prompt_version text,
  model text,
  created_at timestamptz not null default now()
);
create index if not exists agent_messages_conv_idx on agent_messages(conversation_id, created_at);

create table if not exists agent_feedback (
  id uuid primary key default gen_random_uuid(),
  message_id uuid references agent_messages(id) on delete cascade,
  user_id uuid references users(id) on delete cascade,
  rating smallint not null check (rating in (-1, 1)),
  comment text,
  created_at timestamptz not null default now(),
  unique (message_id, user_id)
);

-- Actions proposées par l'agent : jamais exécutées sans clic de l'utilisateur (jeton à usage unique)
create table if not exists agent_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  organization_id uuid references organizations(id) on delete cascade,
  conversation_id uuid references agent_conversations(id) on delete set null,
  type text not null,
  params jsonb not null,
  params_hash text not null,
  summary text not null,
  token_hash text not null unique,
  status text not null default 'proposed' check (status in ('proposed','executed','failed','cancelled','expired')),
  result jsonb,
  initiated_by text not null default 'agent' check (initiated_by = 'agent'),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  executed_at timestamptz
);
create index if not exists agent_actions_user_idx on agent_actions(user_id, created_at desc);

-- Index de la base de connaissances : passages + vecteur (tableau de réels, comme lot_search_index — 0013)
create table if not exists agent_kb_chunks (
  id text primary key,
  article text not null,
  titre text not null,
  heading text not null,
  text text not null,
  audience text not null check (audience in ('anonyme','connecte','connecte_plan','admin')),
  link text,
  a_valider boolean not null default false,
  hash text not null,
  model text,
  embedding real[],
  updated_at timestamptz not null default now()
);
create index if not exists agent_kb_chunks_audience_idx on agent_kb_chunks(audience);

-- Événements d'usage (statistiques, budget, coupe-circuit) : AUCUN contenu de message
create table if not exists agent_events (
  id bigserial primary key,
  kind text not null check (kind in ('message','unanswered','error','limit','blocked','action','feedback')),
  mode text,
  user_id uuid references users(id) on delete set null,
  organization_id uuid references organizations(id) on delete set null,
  anonymous boolean not null default false,
  topic text,                                       -- article le plus pertinent (sujets fréquents)
  question_hash text,                               -- empreinte (questions sans réponse regroupées sans contenu)
  question_excerpt text,                            -- extrait masqué et tronqué, seulement pour « sans réponse »
  input_tokens integer,
  output_tokens integer,
  cost_usd numeric,
  latency_ms integer,
  created_at timestamptz not null default now()
);
create index if not exists agent_events_created_idx on agent_events(created_at);

create table if not exists support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete set null,
  organization_id uuid references organizations(id) on delete set null,
  email text,
  summary text not null,
  context jsonb not null default '{}'::jsonb,
  conversation_id uuid references agent_conversations(id) on delete set null,
  initiated_by text not null default 'user' check (initiated_by in ('user','agent')),
  status text not null default 'ouvert' check (status in ('ouvert','en_cours','resolu')),
  created_at timestamptz not null default now()
);

-- Suggestions proactives de Chuti : désactivables dans le profil
alter table users add column if not exists agent_tips boolean not null default true;
-- Brouillon préparé par l'assistant (« Brouillon à confirmer » dans Mes lots)
alter table lots add column if not exists agent_draft boolean not null default false;

do $$
declare t text;
begin
  foreach t in array array['agent_settings','agent_conversations','agent_messages','agent_feedback','agent_actions','agent_kb_chunks','agent_events','support_tickets'] loop
    execute format('alter table public.%I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on public.%I from anon', t); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on public.%I from authenticated', t); end if;
  end loop;
end $$;

-- Information sur l'assistant IA dans les textes juridiques (bases déjà peuplées ; textes modifiés dans l'admin non écrasés)
update legal_texts set body = body || E'\n\n9. Assistant IA (Chuti)\nChuti est un assistant fondé sur l''intelligence artificielle, pas un humain. Ses réponses sont indicatives : seules les pages du site, les documents et les tarifs en vigueur font foi. Il agit avec les droits de l''utilisateur connecté, ne paie, ne publie, ne modifie un abonnement et ne supprime rien : il peut préparer un brouillon ou un réglage que l''utilisateur confirme lui-même. Il ne donne pas d''avis juridique, fiscal ou financier.' where slug = 'cgu' and body not like '%Chuti%';
update legal_texts set body = body || E'\n\nAssistant IA (Chuti) : vos questions, la page consultée (sans nom, e-mail, SIRET ni adresse) et des résultats réduits sont envoyés à un prestataire d''IA — Google (API Gemini) par défaut, Anthropic (Claude) si configuré — pour produire la réponse. Les numéros de carte, IBAN et mots de passe détectés sont masqués avant envoi. Les conversations des utilisateurs connectés sont conservées 90 jours par défaut puis supprimées ; elles peuvent être supprimées à tout moment depuis l''assistant et ne servent pas à entraîner un modèle. Les visiteurs non connectés ne voient leur conversation conservée que dans leur navigateur, le temps de la session.' where slug = 'confidentialite' and body not like '%Chuti%';
