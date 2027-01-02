# Recette « Le dossier de la société » (lot 2.34)

Banc local, personnes et papiers inventés, stockage en mémoire, aucune requête vers l'extérieur.

- `bun e2e/societe/banc.ts` (port 8093 ; `SANS_SQL=1` pour vérifier que rien ne change sans la proposition), puis une
  copie de l'application qui vise le banc, puis `python3 e2e/societe/parcours-isole.py` (commandes en tête du parcours ;
  banc neuf à chaque passage).
- Essais de la base et du dépôt : `src/lib/societe/__tests__/`.

Non essayés : vrai téléphone, lecteur d'écran, vrai stockage, tâche du jour sur la vraie base, connecteur depuis Claude,
site publié.
