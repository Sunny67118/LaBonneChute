# Photos du jeu de démonstration

Déposez ici des photos **sous licence CC0 (domaine public) uniquement**, une ligne par fichier dans `CREDITS.md`.

- Nommage : `<matiere>-<forme>-<n>.jpg` (ex. `acier-profile-1.jpg`, `bois-panneau-2.webp`) ou `<matiere>-<n>.jpg`.
  Matières : `acier`, `inox`, `aluminium`, `cuivre_laiton`, `bois`, `plastique`.
- Formats : JPEG, PNG ou WebP, 10 Mo maximum. Elles passent par la même chaîne que les photos des utilisateurs
  (orientation, suppression des métadonnées, variantes 400/800/1600 WebP + AVIF).
- Jamais de lien direct vers une image hébergée ailleurs (« hotlink ») : les fichiers sont copiés dans le dépôt.
- Aucune photo de personne, de plaque d'immatriculation, de logo ou d'enseigne reconnaissable.

Si le dossier ne contient aucune photo pour une matière, le jeu d'essai génère une **illustration procédurale**
(`src/server/seed-photos.ts`) traitée par la même chaîne : les cartes affichent toujours un vrai `<img>` responsive.
Voir LIMITES.md.
