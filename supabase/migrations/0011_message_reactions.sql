-- Complément n°2, chantier B2 : réactions emoji sur les messages.
-- Une même réaction par utilisateur et par message ; valeur bornée (la liste blanche est
-- vérifiée côté serveur dans src/lib/reactions.ts, la contrainte de longueur est une seconde barrière).
create table if not exists message_reactions (
  message_id uuid not null references messages(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  organization_id uuid not null references organizations(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
create index if not exists message_reactions_message_idx on message_reactions(message_id);

-- Même modèle que 0002_rls : RLS active, aucun accès pour les rôles exposés au navigateur ;
-- seul le serveur (qui vérifie la participation au fil) lit et écrit.
alter table message_reactions enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.message_reactions from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on public.message_reactions from authenticated';
  end if;
end $$;
