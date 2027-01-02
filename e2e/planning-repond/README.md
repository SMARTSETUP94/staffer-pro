# Recette « Mon planning répond » (lot 2.33)

Banc local, personnes inventées, aucune requête vers l'extérieur.

- `bun e2e/planning-repond/banc.ts` (port 8091 ; `SANS_SQL=1` pour vérifier que rien ne change sans la proposition), puis
  une copie de l'application qui vise le banc, puis `python3 e2e/planning-repond/parcours-isole.py` (commandes en tête du
  parcours ; banc neuf à chaque passage).
- `bun e2e/planning-repond/concurrence.ts` : deux gestes au même instant sur un vrai PostgreSQL (`PG_BIN` si les
  programmes du système sont incomplets).

Essais de la base : `src/lib/heures/__tests__/heures-demarrage-sql.test.ts` (« Mon planning répond »).
Non essayés : vrai téléphone, lecteur d'écran, file hors ligne au navigateur, site publié.
