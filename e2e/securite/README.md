# Recette « Sécurité » (lot 2.35)

Banc local, personnes et chantiers inventés, stockage en mémoire, aucune requête vers l'extérieur.

- `bun e2e/securite/banc.ts` (port 8094 ; `SANS_SQL=1` pour vérifier que rien ne change sans la proposition), puis une
  copie de l'application qui vise le banc, puis `python3 e2e/securite/parcours-isole.py` (commandes en tête du parcours ;
  banc neuf à chaque passage).
- Essais de la base et des règles : `src/lib/securite/__tests__/`.

Non essayés : vrai téléphone, vraie tablette, lecteur d'écran, vrai stockage, tâche du jour sur la vraie base, site publié.
