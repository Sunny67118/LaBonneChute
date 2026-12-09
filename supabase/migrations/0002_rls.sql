-- Row Level Security : activée sur TOUTES les tables.
-- Architecture : l'application accède à la base uniquement côté serveur (rôle propriétaire /
-- service), et applique l'isolation par organisation dans src/server/authz.ts.
-- Les rôles Supabase exposés au navigateur (anon, authenticated) n'ont AUCUNE politique :
-- ils ne peuvent rien lire ni écrire directement (défense en profondeur).
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on public.%I from anon', t.tablename);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on public.%I from authenticated', t.tablename);
    end if;
  end loop;
end $$;
