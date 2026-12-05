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
  // Banc « statuts des devis »
  devis_lire: ['_devis_id'], devis_controles_lire: ['_devis_id'], devis_finaliser: ['_devis_id', '_confirmer_avertissements', '_empreinte_controles'],
  devis_marquer_envoye: ['_devis_id', '_date'], devis_enregistrer_transfert: ['_devis_id', '_numero', '_total_progbat', '_motif'],
  devis_repasser_brouillon: ['_devis_id', '_motif'], devis_statut_changer: ['_devis_id', '_statut'], devis_soumettre: ['_devis_id', '_note'],
  // Banc « devis séparés »
  devis_lister: ['_affaire_id'], devis_familles_infos: ['_devis_ids'], devis_affaire_totaux: ['_affaire_id'], devis_modeles_lister: ['_actifs_seulement'],
  devis_creer_separe: ['_affaire_id', '_type', '_reference_devis_id', '_intitule', '_reference_dans_groupe', '_modele_id'], devis_signer_version: ['_devis_id', '_date'],
  // Banc « numérotation XXXX-YY-RN »
  devis_numeros_infos: ['_devis_ids'],
  // Banc « dimensions des matériaux »
  devis_materiau_enregistrer: ['_ligne_id', '_m'], devis_materiau_epaisseur_verifier: ['_devis_materiau_id'], devis_element_supprimer: ['_kind', '_id', '_restaurer'],
  materiaux_rechercher: ['_q', '_familles', '_fournisseurs', '_epaisseur', '_recent_seulement', '_tri', '_limit'], materiaux_acces_rapides: ['_devis_id'],
  materiaux_epaisseurs_disponibles: ['_ids'], devis_materiaux_ecarts: ['_devis_id'], devis_materiaux_propositions_etat: ['_devis_id'], devis_taux_lister: [],
  // Banc « export équipe »
  devis_lire_client: ['_devis_id'],
};
// Fonctions qui renvoient des lignes (et non une valeur) ; fonctions des devis séparés, absentes avant leur migration.
const LIGNES = new Set(['devis_lister', 'devis_familles_infos', 'devis_numeros_infos', 'devis_modeles_lister', 'materiaux_rechercher', 'materiaux_epaisseurs_disponibles', 'devis_materiaux_ecarts', 'devis_materiaux_propositions_etat', 'devis_taux_lister']);
// Banc « dimensions des matériaux » : fonctions et colonnes absentes avant la migration.
const DIMENSIONS = new Set(['materiaux_epaisseurs_disponibles', 'devis_materiau_epaisseur_verifier']);
const COLONNES_DIMENSIONS = ['epaisseur_mm', 'longueur_mm', 'largeur_mm', 'ajoute_par_mcp', 'epaisseur_supposee', 'epaisseur_verifiee_le', 'epaisseur_verifiee_par'];
const SEPARES = new Set(['devis_familles_infos', 'devis_affaire_totaux', 'devis_creer_separe']);
const TYPES: Record<string, string> = { _date: 'date', _total_progbat: 'numeric', _statut: 'public.devis_redaction_statut', _confirmer_avertissements: 'boolean', _devis_ids: 'uuid[]', _reference_dans_groupe: 'boolean', _actifs_seulement: 'boolean',
  _m: 'jsonb', _ids: 'uuid[]', _familles: 'text[]', _fournisseurs: 'uuid[]', _epaisseur: 'numeric', _recent_seulement: 'boolean', _limit: 'integer', _restaurer: 'boolean' };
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
    if (chemin === 'etat-statuts') return (await t`
      SELECT d.id, d.numero, d.version, d.affaire_id, a.numero affaire_numero, d.statut_redaction::text statut_redaction, d.numero_progbat, d.date_envoi::text date_envoi,
        (public.devis_calculer_interne(d.id)->>'net_ht')::float8 net_ht, a.charge_affaires_id, p.full_name charge_affaires_nom, d.cree_par_mcp
      FROM public.devis d JOIN public.affaires a ON a.id=d.affaire_id LEFT JOIN public.profiles p ON p.id=a.charge_affaires_id
      WHERE a.numero='9909' AND d.supprime_le IS NULL ORDER BY d.version`);
    if (chemin === 'etat-materiaux') return (await t`
      SELECT d.id, d.numero, d.statut_redaction::text statut_redaction, d.note_mcp,
        (SELECT l.id FROM public.devis_lignes l WHERE l.devis_id=d.id AND l.type='objet' AND l.supprime_le IS NULL ORDER BY l.ordre LIMIT 1) ligne_id
      FROM public.devis d JOIN public.affaires a ON a.id=d.affaire_id WHERE a.numero='9909' AND d.supprime_le IS NULL ORDER BY d.version`);
    if (chemin === 'table/devis') {
      const ids = Array.isArray(d['ids']) ? (d['ids'] as string[]) : null;
      if (d['colonnes'] && String(d['colonnes']).includes('a_relire_le') && fonctionAbsente) throw Object.assign(new Error('column devis.a_relire_le does not exist'), { code: '42703' });
      return (await t`SELECT id, cree_par_mcp, statut_redaction::text statut_redaction, numero_progbat, pennylane_numero, pennylane_lien, pennylane_quote_id,
        to_jsonb(d)->>'a_relire_le' a_relire_le, note_mcp, modifie_par_humain_le, note_mcp_coches FROM public.devis d WHERE ${ids ? t`d.id = ANY(${ids}::uuid[])` : t`true`} LIMIT 200`);
    }
    if (chemin.startsWith('rpc/')) {
      const nom = chemin.slice(4);
      if (fonctionAbsente && (nom === 'devis_refus_signe_consequences' || nom === 'devis_signe_refuser' || nom === 'devis_repasser_brouillon')) throw Object.assign(new Error('Fonction absente du banc'), { code: 'PGRST202' });
      if (fonctionAbsente && SEPARES.has(nom)) throw Object.assign(new Error('Fonction absente du banc'), { code: 'PGRST202' });
      if (fonctionAbsente && DIMENSIONS.has(nom)) throw Object.assign(new Error('Fonction absente du banc'), { code: 'PGRST202' });
      const params = RPC[nom]; if (!params) throw Object.assign(new Error('Fonction absente du banc'), { code: 'PGRST202' });
      const presents = params.filter((p) => d[p] !== undefined || !['devis_marquer_envoye', 'devis_enregistrer_transfert', 'devis_soumettre'].includes(nom) || p === '_devis_id');
      const valeurs = presents.map((p) => (d[p] === undefined || d[p] === null ? null : TYPES[p] === 'jsonb' ? JSON.stringify(d[p]) : Array.isArray(d[p]) ? `{${(d[p] as string[]).join(',')}}` : String(d[p]))) as (string | null)[];
      const appel = (corps: string) => (LIGNES.has(nom) ? `SELECT to_jsonb(x) AS r FROM public.${nom}(${corps}) x` : `SELECT public.${nom}(${corps}) AS r`);
      const lignes = await t.unsafe(appel(presents.map((p, i) => `${p} => $${i + 1}::${TYPES[p] ?? (p.endsWith('_id') || p === '_cible' ? 'uuid' : p === '_nouvelle_version' || p === '_archiver_origine' ? 'boolean' : 'text')}`).join(', ')), valeurs);
      if (nom === 'devis_lire' && fonctionAbsente && process.env['BANC_PAGE'] === 'banc-materiaux-app.tsx') {
        // Simule la base d'avant la migration « dimensions » : les lignes matériaux n'ont pas encore les nouvelles colonnes.
        const r = lignes[0]?.['r'] as { materiaux?: Record<string, unknown>[] } | null;
        if (r?.materiaux) r.materiaux = r.materiaux.map((m) => Object.fromEntries(Object.entries(m).filter(([k]) => !COLONNES_DIMENSIONS.includes(k))));
        return r;
      }
      return LIGNES.has(nom) ? lignes.map((l) => l['r']) : lignes[0]?.['r'] ?? null;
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
    { find: '@/integrations/supabase/client', replacement: resolve(project, `e2e/devis/${process.env['BANC_CLIENT'] ?? 'banc-client.ts'}`) },
    { find: '@/lib/server-fns/images-devis.functions', replacement: resolve(project, 'e2e/devis/banc-materiaux-stubs.ts') },
    { find: '@', replacement: resolve(project, 'src') },
  ] },
  server: { host: '127.0.0.1', port: 8084, strictPort: true, fs: { allow: [project, temp] } }, optimizeDeps: { include: [] },
});
await server.listen(); console.log('Banc devis refusé prêt sur 127.0.0.1:8084 — base jetable locale uniquement');
const close = async () => { await server.close(); await sql.end(); rmSync(temp, { recursive: true, force: true }); process.exit(0); };
process.on('SIGINT', close); process.on('SIGTERM', close);
