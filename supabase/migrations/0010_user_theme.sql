-- Complément n°2, chantier E : thème mémorisé par utilisateur (commun à /app et /admin).
alter table users add column if not exists theme text not null default 'dark' check (theme in ('system', 'dark', 'light'));
