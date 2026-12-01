// Banc local « Qualité des données » après refus de devis signés : base jetable locale (structure réelle, données fictives).
// Jamais importé par src ni par la configuration publiée. Écoute uniquement 127.0.0.1:8085. Lecture seule.
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import postgres from 'postgres';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const project = process.cwd(); const temp = '/tmp/browser/devis-qualite/runtime'; mkdirSync(temp, { recursive: true });
const sql = postgres({ host: '/tmp/jetable', port: 5544, database: process.env['BANC_BASE'] ?? 'banc2', username: 'postgres', max: 1, onnotice: () => {} });
// Mêmes colonnes que le lecteur admin réel pour les chantiers, les devis et le journal des refus ; le reste est vide sur ce banc.
async function lire() {
  const affaires = await sql`SELECT id,numero,nom,phase::text,statut_opportunite::text,ca_estime_ht,charge_affaires_id,date_evenement_debut,date_montage,created_at FROM public.affaires WHERE archived_at IS NULL ORDER BY id`;
  const devis = await sql`SELECT id,numero,affaire_id,created_at,cree_par_mcp,statut_redaction::text,redige_dans_staffing, NULL::numeric net_ht FROM public.devis WHERE supprime_le IS NULL AND NOT est_modele AND NOT archive ORDER BY id`;
  const refus = await sql`SELECT id,devis_id,affaire_id,motif_code,nouvelle_version_id,cree_le FROM public.devis_statuts_journal WHERE vers='refuse' ORDER BY id`;
  return { employes: [], dispos: [], clients: [], affaires, demandes: [], devis, affectes: [], actions: [], refus };
}
const stubs = resolve(project, 'e2e/devis/banc-qualite-stubs.tsx');
writeFileSync(resolve(temp, 'index.html'), `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Banc Qualité</title></head><body><div id="root"></div><script type="module" src="/@fs/${resolve(project, 'e2e/devis/banc-qualite-app.tsx')}"></script></body></html>`);
const server = await createServer({
  configFile: false, envFile: false, root: temp,
  plugins: [react(), tailwind(), { name: 'banc-qualite', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (!(req.url ?? '').startsWith('/__qualite')) return next();
    res.setHeader('Content-Type', 'application/json');
    try { res.end(JSON.stringify(await lire())); } catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: e instanceof Error ? e.message : 'Erreur' })); }
  }); } }],
  resolve: { alias: [
    ...['@/hooks/use-qualite', '@/lib/auth-context', '@tanstack/react-router', '@/integrations/supabase/client', '@/lib/server-fns/classement-pj.functions'].map((find) => ({ find, replacement: stubs })),
    { find: '@', replacement: resolve(project, 'src') },
  ] },
  server: { host: '127.0.0.1', port: 8085, strictPort: true, fs: { allow: [project, temp] } }, optimizeDeps: { include: [] },
});
await server.listen(); console.log('Banc Qualité prêt sur 127.0.0.1:8085 — base jetable locale uniquement');
const close = async () => { await server.close(); await sql.end(); rmSync(temp, { recursive: true, force: true }); process.exit(0); };
process.on('SIGINT', close); process.on('SIGTERM', close);
