# Recette « Mon chantier » (lot 2.28)

Banc local, personnes inventées, aucune requête vers l'extérieur.

- `banc.ts` : fausse base et faux stockage sur le port 8090 (chaîne des migrations, puis les deux propositions
  `hors-ligne-1-a-approuver.sql` et `hors-ligne-2-a-approuver.sql`). `bun e2e/chantier/banc.ts`
- `parcours-isole.py` : étapes 0 à 12 au navigateur sur une **version construite**. `python3 e2e/chantier/parcours-isole.py`

La version construite doit pointer sur le banc, jamais sur la vraie base. Dans une copie du projet hors du dépôt, sans
`.env`, avec un environnement vidé des variables `*SUPABASE*` :

```bash
VITE_SUPABASE_URL=http://127.0.0.1:8090 VITE_SUPABASE_PUBLISHABLE_KEY=essai-anon VITE_SUPABASE_PROJECT_ID=essai \
SUPABASE_URL=http://127.0.0.1:8090 SUPABASE_PUBLISHABLE_KEY=essai-anon bunx vite build
grep -rq "supabase.co" .output/public && echo "STOP : la copie vise une vraie base"
bunx wrangler dev --config .output/server/wrangler.json --port 8095 --ip 127.0.0.1 \
  --var SUPABASE_URL:http://127.0.0.1:8090 --var SUPABASE_PUBLISHABLE_KEY:essai-anon --var SUPABASE_SERVICE_ROLE_KEY:essai-service
```

Redémarrer le banc avant chaque passage : le parcours écrit dans la base en mémoire.

Ce que ce parcours ne remplace pas : un vrai iPhone et un vrai Android (appareil photo, icône, mémoire de Safari, place
réelle, coupure réelle), ni un vrai HEIC.
