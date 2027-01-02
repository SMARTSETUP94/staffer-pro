# Banc des liens (lot 2.30)

Base PostgreSQL en mémoire (`PGlite`), proposition `docs/propositions/liens-externes-a-approuver.sql` appliquée telle quelle, données inventées, aucun accès à Lovable Cloud. Les remplacements (client serveur, appels du bureau, session) n'existent que dans ce serveur d'essai.

- `bun e2e/liens/serveur-isole.ts` puis `python3 e2e/liens/parcours-isole.py` (banc neuf à chaque fois) : les trois demandes du bureau au téléphone, réseau coupé, page rouverte, anglais, sans JavaScript, script ajouté refusé, 360 / 390 / 1366.
- `bun e2e/liens/concurrence.ts` : deux réponses au même instant sur un vrai PostgreSQL à deux connexions (`PG_BIN` si les programmes du système sont incomplets).

Essais unitaires : `src/lib/liens/__tests__/`. Non essayés : le vrai stockage, le vrai téléphone, le site publié.
