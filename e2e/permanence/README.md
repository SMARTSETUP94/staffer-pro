# Recette « La permanence » (lot 2.37)

Banc local, personnes et chantiers inventés, stockage en mémoire, aucune requête vers l'extérieur.

- `bun e2e/permanence/banc.ts` (port 8099 ; `SANS_SQL=1` pour vérifier que rien ne change sans la proposition), puis une
  copie de l'application qui vise le banc (port 8101), puis `python3 e2e/permanence/parcours-isole.py` (commandes en tête
  du parcours ; banc neuf à chaque passage).
- Essais de la base : `src/lib/permanence/__tests__/`.

Non essayés : vrai téléphone, lecteur d'écran, vrai stockage, Claude, site publié.
