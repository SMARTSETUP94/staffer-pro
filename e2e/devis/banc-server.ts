// Banc local « devis signé → refusé » : base jetable locale (structure réelle, données fictives), proposition exécutée telle quelle.
// Jamais importé par src ni par la configuration publiée. Écoute uniquement 127.0.0.1:8084.
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import postgres from 'postgres';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const project = process.cwd(); const temp = '/tmp/browser/devis-refus/runtime'; mkdirSync(temp, { recursive: true });
const sql = postgres({ host: '/tmp/jetable', port: 5544, database: process.env['BANC_BASE'] ?? 'banc', username: 'postgres', max: 1, onnotice: () => {} });
const UID: Record<string, string> = { admin: '00000000-0000-0000-0000-0000000000a1', chargee: '00000000-0000-0000-0000-0000000000c1', autre: '00000000-0000-0000-0000-0000000000c2' };
const RPC: Record<string, string[]> = {
  devis_refus_signe_consequences: ['_devis_id'], devis_signe_refuser: ['_devis_id', '_motif', '_motif_texte', '_nouvelle_version'],
  devis_statuts_historique: ['_devis_id'], fabrication_devis_non_signes_lire: ['_affaire'],
  devis_deplacement_consequences: ['_devis_id', '_cible'], devis_deplacement_cibles: ['_devis_id', '_recherche'], devis_deplacements_historique: ['_devis_id'],
  devis_deplacer: ['_devis_id', '_cible', '_motif', '_motif_texte', '_client', '_archiver_origine'],
};
async function traiter(chemin: string, moi: string, d: Record<string, unknown>, fonctionAbsente: boolean): Promise<unknown> {
  const uid = UID[moi]; if (!uid) throw new Error('Identité fictive inconnue');
  return sql.begin(async (t) => {
    await t`SELECT set_config('request.jwt.claim.sub', ${uid}, true), set_config('request.jwt.claims', '{}', true), set_config('app.devis_rpc', '', true)`;
    if (chemin === 'etat') return (await t`
      SELECT a.id affaire_id, a.numero chantier, a.nom, a.phase::text, (a.archived_at IS NOT NULL) archivee,
        (SELECT coalesce(sum((public.devis_calculer_interne(d.id)->>'net_ht')::numeric),0)::float8 FROM public.devis d WHERE d.affaire_id=a.id AND d.redige_dans_staffing AND NOT d.est_modele AND d.supprime_le IS NULL AND d.statut_redaction='signe') ca_signe,
        (SELECT count(*)::int FROM public.fabrication_pieces p WHERE p.affaire_id=a.id AND p.supprime_le IS NULL) pieces,
        (SELECT count(*)::int FROM public.fabrication_piece_metiers m JOIN public.fabrication_pieces p ON p.id=m.piece_id WHERE p.affaire_id=a.id AND m.statut='termine') validations,
        (SELECT jsonb_agg(jsonb_build_object('id',d.id,'numero',d.numero,'version',d.version,'statut',d.statut_redaction,'pennylane',d.pennylane_numero) ORDER BY d.version,d.numero)
           FROM public.devis d WHERE d.affaire_id=a.id AND d.supprime_le IS NULL) devis
      FROM public.affaires a ORDER BY a.numero`);
    if (chemin.startsWith('rpc/')) {
      const nom = chemin.slice(4);
      if (fonctionAbsente && (nom === 'devis_refus_signe_consequences' || nom === 'devis_signe_refuser')) throw Object.assign(new Error('Fonction absente du banc'), { code: 'PGRST202' });
      const params = RPC[nom]; if (!params) throw Object.assign(new Error('Fonction absente du banc'), { code: 'PGRST202' });
      const valeurs = params.map((p) => (d[p] === undefined ? null : d[p])) as (string | boolean | null)[];
      const lignes = await t.unsafe(`SELECT public.${nom}(${params.map((p, i) => `${p} => $${i + 1}`).join(', ')}) AS r`, valeurs);
      return lignes[0]?.['r'] ?? null;
    }
    throw new Error(`Action inconnue : ${chemin}`);
  });
}
writeFileSync(resolve(temp, 'index.html'), `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Banc devis refusé</title></head><body><div id="root"></div><script type="module" src="/@fs/${project}/e2e/devis/${process.env['BANC_PAGE'] ?? 'banc-app.tsx'}"></script></body></html>`);
const server = await createServer({
  configFile: false, envFile: false, root: temp,
  plugins: [react(), tailwind(), { name: 'banc-devis-refus', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1:8084'); if (!url.pathname.startsWith('/__devis/')) return next();
    const json = (data: unknown, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
    try { const chunks: Buffer[] = []; for await (const c of req) chunks.push(Buffer.from(c)); json({ result: await traiter(url.pathname.slice('/__devis/'.length), url.searchParams.get('moi') ?? '', JSON.parse(Buffer.concat(chunks).toString() || '{}'), url.searchParams.get('fonction') === 'absente') }); }
    catch (e) { json({ error: e instanceof Error ? e.message : 'Refusé', code: (e as { code?: string }).code }, 400); }
  }); } }],
  resolve: { alias: [
    { find: '@/integrations/supabase/client', replacement: resolve(project, 'e2e/devis/banc-client.ts') },
    { find: '@', replacement: resolve(project, 'src') },
  ] },
  server: { host: '127.0.0.1', port: 8084, strictPort: true, fs: { allow: [project, temp] } }, optimizeDeps: { include: [] },
});
await server.listen(); console.log('Banc devis refusé prêt sur 127.0.0.1:8084 — base jetable locale uniquement');
const close = async () => { await server.close(); await sql.end(); rmSync(temp, { recursive: true, force: true }); process.exit(0); };
process.on('SIGINT', close); process.on('SIGTERM', close);
