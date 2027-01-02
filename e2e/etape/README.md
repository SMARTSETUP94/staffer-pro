# Recette « L'étape complète » (lot 2.36)

Banc local, personnes et chantiers inventés, stockage en mémoire, aucune requête vers l'extérieur.

- `bun e2e/etape/banc.ts` (port 8096 ; `SANS_SQL=1` pour vérifier que rien ne change sans la proposition), puis une
  copie de l'application qui vise le banc (port 8098), puis `python3 e2e/etape/parcours-isole.py` (commandes en tête du
  parcours ; banc neuf à chaque passage).
- Deux coches au même instant, sur un vrai PostgreSQL 16 : `PG_BIN=<dossier bin> bun e2e/etape/concurrence.ts`.
- Essais de la base et des règles : `src/lib/etape/__tests__/`.

Non essayés : vrai téléphone, vraie tablette, lecteur d'écran, vrai stockage, Claude, tâche du jour sur la vraie base,
site publié.
