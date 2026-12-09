-- Thème clair par défaut (décision du 9 décembre 2026, phase POC).
-- Les comptes existants n'avaient que la valeur par défaut « dark » (aucun choix explicite
-- distinguable) : ils passent en clair ; chacun peut rechoisir « Sombre » dans son menu profil.
alter table users alter column theme set default 'light';
update users set theme = 'light' where theme = 'dark';
