-- Prompt 5, chantier N3 : glossaire en langage courant (page /aide/glossaire et bulles « ? »).
-- Les définitions décrivent l'outil ; elles ne contiennent aucune valeur normative.
create table if not exists glossary_terms (
  slug text primary key,
  term text not null,
  definition text not null,
  technical text,                 -- terme technique équivalent (P10, score…), affiché en petit
  position integer not null default 0,
  updated_at timestamptz not null default now()
);

insert into glossary_terms(slug, term, definition, technical, position) values
  ('source-reguliere', 'Source régulière', 'Un vendeur qui dépose souvent le même type de chute (même matière, même nuance, même secteur). Nous la reconnaissons automatiquement à partir de ses lots.', 'flux', 1),
  ('mon-besoin', 'Mon besoin', 'Ce que vous consommez : une matière, une quantité et un rythme, par exemple 2 tonnes d''acier par mois.', 'besoin d''approvisionnement', 2),
  ('couverture', 'Couverture', 'Les chances que vos sources régulières fournissent votre besoin sur les 12 prochaines semaines.', 'probabilité de couverture', 3),
  ('cas-prudent', 'Cas prudent', 'Une quantité que vous recevrez très probablement : elle n''est pas atteinte seulement 1 fois sur 10. C''est le chiffre à retenir pour ne pas manquer.', 'P10', 4),
  ('cas-probable', 'Cas probable', 'La valeur du milieu : une chance sur deux d''avoir plus, une chance sur deux d''avoir moins.', 'P50 (médiane)', 5),
  ('cas-favorable', 'Cas favorable', 'Une quantité rarement dépassée : seulement 1 fois sur 10. Ne comptez pas dessus pour planifier.', 'P90', 6),
  ('fiabilite-source', 'Fiabilité de la source', 'Une note de 0 à 100 : régularité des dépôts, stabilité de la fiche matière et ventes passées sans litige. Le détail du calcul est consultable.', 'score de régularité', 7),
  ('part-captable', 'Part captable', 'La part de la production d''une source que vous obtenez vraiment : d''autres acheteurs achètent aussi ses lots.', null, 8),
  ('dependance', 'Dépendance', 'Quand une seule source fournit l''essentiel de votre couverture : si elle s''arrête, vous manquez de matière.', 'concentration', 9),
  ('tolerance', 'Tolérance', 'Le manque que vous acceptez avant de parler de rupture, en pourcentage du besoin.', null, 10),
  ('delai-reaction', 'Délai de réaction', 'Le temps qu''il vous faut pour commander de la matière neuve si les chutes ne suffisent pas.', null, 11),
  ('suivre-source', 'Suivre une source', 'Recevoir une notification à chaque nouveau lot d''une source régulière, sans créer de besoin. Disponible dans toutes les formules.', null, 12),
  ('prevision', 'Prévision', 'Une estimation calculée sur l''historique des dépôts faits sur la plateforme. Elle est informative et n''engage pas les vendeurs.', null, 13),
  ('donnees-demo', 'Données de démonstration', 'Des données fictives, générées pour montrer le fonctionnement de l''outil. Ce n''est jamais une performance réelle.', null, 14)
on conflict (slug) do nothing;

-- RLS : lecture par le serveur uniquement (page publique rendue côté serveur).
do $$
begin
  alter table public.glossary_terms enable row level security;
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on public.glossary_terms from anon; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on public.glossary_terms from authenticated; end if;
end $$;
