-- Complément n°2 (H) : information sur l'envoi des photos à un prestataire d'analyse (Google Gemini).
-- Ajout en fin de texte pour les bases déjà peuplées (les textes ont pu être modifiés dans l'admin : on ne les écrase pas).
update legal_texts set body = body || E'\n\nAnalyse des photos : pour pré-remplir l''annonce, les photos du lot (redimensionnées, sans métadonnées ni position GPS) et la précision éventuellement saisie sont envoyées à un prestataire d''analyse par intelligence artificielle — Google (API Gemini) par défaut, Anthropic (Claude) en secours. Aucune autre donnée n''est transmise (ni SIRET, ni nom, ni adresse, ni e-mail). La proposition est indicative : vous vérifiez chaque champ et la pesée réelle fait foi.'
  where slug = 'cgu' and body not like '%Gemini%';
update legal_texts set body = body || E'\n\nAnalyse des photos de lots : Google (API Gemini), et Anthropic (Claude) en secours, reçoivent uniquement les photos ré-encodées sans métadonnées et la précision saisie, jamais vos coordonnées. Traitement possible hors de l''Union européenne, dans le cadre de clauses contractuelles types.'
  where slug = 'confidentialite' and body not like '%Gemini%';
