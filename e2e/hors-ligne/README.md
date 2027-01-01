# Recette « Hors ligne 1 » (lot 2.26)

Banc local, personnes inventées, aucune requête vers l'extérieur.

- `banc.ts` : fausse base sur le port 8090 (migrations rejouées en mémoire puis le SQL de
  `docs/propositions/hors-ligne-1-a-approuver.sql`). `bun e2e/hors-ligne/banc.ts`
- `parcours-isole.py` : étapes 0 à 21 au navigateur sur une **version construite** (le service worker ne s'inscrit pas en
  développement). `python3 e2e/hors-ligne/parcours-isole.py`

La version construite doit pointer sur le banc, jamais sur la vraie base. Dans une copie du projet hors du dépôt :

```bash
VITE_SUPABASE_URL=http://127.0.0.1:8090 VITE_SUPABASE_PUBLISHABLE_KEY=essai-anon \
SUPABASE_URL=http://127.0.0.1:8090 SUPABASE_PUBLISHABLE_KEY=essai-anon VITE_SUPABASE_PROJECT_ID=essai bunx vite build
grep -rq "supabase.co" dist/client && echo "STOP : la copie vise une vraie base"
bunx wrangler dev --config dist/server/wrangler.json --port 8095 --ip 127.0.0.1
```

Redémarrer le banc avant chaque passage : le parcours écrit dans la base en mémoire.

Ce que ce parcours ne remplace pas : un vrai iPhone et un vrai Android (icône, mémoire de Safari, coupure réelle).
