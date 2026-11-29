// Banc local « chef du jour » : PostgreSQL en mémoire (PGlite), données fictives, migration 0167 exécutée telle quelle.
// Jamais importé par src ni par la configuration publiée. Écoute uniquement 127.0.0.1:8082.
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { joursAtelier } from '../../src/lib/atelier-personnes';

const project = process.cwd(); const temp = '/tmp/browser/chef-du-jour/runtime'; mkdirSync(temp, { recursive: true });
const A = '00000000-0000-0000-0000-00000000000a';
const P = ['1', '2', '3'].map(n => `00000000-0000-0000-0000-00000000010${n}`);
const E = ['1', '2', '3'].map(n => `00000000-0000-0000-0000-00000000020${n}`);
const PERSONNES = [{ id: P[0], prenom: 'Alice', nom: 'Martin' }, { id: P[1], prenom: 'Bruno', nom: 'Durand' }, { id: P[2], prenom: 'Chloé', nom: 'Petit' }];
const ETAPES = [
  { id: E[0], date: '2026-12-01', fin: '2026-12-01', heure: '07:00:00', heure_fin: '12:00:00', type: 'montage' },
  { id: E[1], date: '2026-12-01', fin: '2026-12-01', heure: '14:00:00', heure_fin: '17:00:00', type: 'livraison' },
  { id: E[2], date: '2026-12-02', fin: '2026-12-02', heure: '07:00:00', heure_fin: '15:00:00', type: 'montage' },
].map(e => ({ ...e, horaire_libre: null, note: null, nb_vehicules: null, nb_chefs_equipe: null, permis_requis: null, caces_requis: null, caces_autre_requis: null, vehicule: null, nb_personnes: 3, responsable: null, lieu: 'Lieu fictif', numero: 'REC-4130', nom: 'Salon fictif', affaire_id: A }));
const db = new PGlite();
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE assignations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid, employe_id uuid, dispos_intervenant_id uuid,
    date date, demi_journee text DEFAULT 'JOURNEE', pole_planning text, terrain boolean NOT NULL DEFAULT true,
    historique_terrain boolean NOT NULL DEFAULT false, est_chef_jour boolean NOT NULL DEFAULT false,
    metier_id int, badge_atelier text, etape_logistique_id uuid, role_terrain text DEFAULT 'equipier', statut_confirmation text);
  CREATE UNIQUE INDEX assignations_chef_jour_unique ON assignations(affaire_id,date,demi_journee) WHERE est_chef_jour = true;
  CREATE FUNCTION enforce_unique_chef_jour() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
  CREATE TRIGGER trg_unique_chef_jour BEFORE INSERT OR UPDATE OF est_chef_jour, affaire_id, date ON assignations
    FOR EACH ROW WHEN (new.est_chef_jour = true) EXECUTE FUNCTION enforce_unique_chef_jour();
  CREATE FUNCTION planning_atelier_ecriture_autorisee() RETURNS boolean LANGUAGE sql AS 'SELECT true';
  CREATE FUNCTION planning_terrain_ecrire_autorise() RETURNS boolean LANGUAGE sql AS 'SELECT true';
  INSERT INTO assignations(affaire_id,employe_id,date,pole_planning,metier_id) SELECT '${A}',p::uuid,d::date,'atelier',1
    FROM unnest(ARRAY['${P[0]}','${P[1]}']) p, generate_series('2026-11-30'::date,'2026-12-04'::date,'1 day') d;
  INSERT INTO assignations(affaire_id,employe_id,date,pole_planning,metier_id) SELECT '${A}','${P[2]}',d::date,'atelier',1
    FROM generate_series('2026-11-30'::date,'2026-12-02'::date,'1 day') d;
  INSERT INTO assignations(affaire_id,employe_id,date,etape_logistique_id) VALUES
    ('${A}','${P[0]}','2026-12-01','${E[0]}'),('${A}','${P[0]}','2026-12-01','${E[1]}'),('${A}','${P[1]}','2026-12-01','${E[0]}'),('${A}','${P[2]}','2026-12-01','${E[0]}'),
    ('${A}','${P[0]}','2026-12-02','${E[2]}'),('${A}','${P[1]}','2026-12-02','${E[2]}');
`);
const sql = readFileSync(resolve(project, 'drizzle/migrations/0167_chef_du_jour_par_pole.sql'), 'utf8');
const banc = sql.split('-- >>> BANC DEBUT')[1]?.split('-- >>> BANC FIN')[0]; if (!banc) throw new Error('Section banc absente');
await db.exec(banc);
const un = async (q: string, p: unknown[]) => Number((await db.query<{ n: number }>(q, p)).rows[0]?.n ?? 0);
writeFileSync(resolve(temp, 'index.html'), `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Banc chef du jour</title></head><body><div id="root"></div><script type="module" src="/@fs/${project}/e2e/chef-du-jour/banc-app.tsx"></script></body></html>`);

async function traiter(chemin: string, d: Record<string, unknown>): Promise<unknown> {
  if (chemin === 'fn/lirePersonnesAtelier') return {
    personnes: PERSONNES.map(p => ({ ...p, origine: 'employe', actif: true })),
    presences: (await db.query(`SELECT id, affaire_id, metier_id, date::text, employe_id, dispos_intervenant_id, badge_atelier, est_chef_jour FROM assignations WHERE pole_planning='atelier' ORDER BY date, id`)).rows };
  if (chemin === 'fn/definirChefAtelier') {
    const days = joursAtelier(String(d['debut']), String(d['fin']), d['jours'] as string[] | undefined); if (!days.length) throw new Error('Choisir entre 1 et 130 jours ouvrés');
    const ranges = d['jours'] ? days.map(j => ({ debut: j, fin: j })) : [{ debut: d['debut'], fin: d['fin'] }]; let total = 0;
    for (const r of ranges) total += await un('SELECT planning_atelier_chef_jour_definir($1,$2,$3,$4,$5) n', [d['affaire'], d['personne'], r.debut, r.fin, d['chef']]);
    return total;
  }
  if (chemin === 'fn/modifierPersonneAtelier') {
    const days = joursAtelier(String(d['debut']), String(d['fin']), d['jours'] as string[] | undefined); let n = 0;
    for (const j of days) {
      if (d['retirer']) n += (await db.query(`DELETE FROM assignations WHERE pole_planning='atelier' AND affaire_id=$1 AND metier_id=$2 AND employe_id=$3 AND date=$4`, [d['affaire'], d['metier'], d['personne'], j])).affectedRows ?? 0;
      else if (!(await db.query(`SELECT 1 FROM assignations WHERE pole_planning='atelier' AND affaire_id=$1 AND metier_id=$2 AND employe_id=$3 AND date=$4`, [d['affaire'], d['metier'], d['personne'], j])).rows.length) { await db.query(`INSERT INTO assignations(affaire_id,employe_id,date,pole_planning,metier_id) VALUES($1,$2,$3,'atelier',$4)`, [d['affaire'], d['personne'], j, d['metier']]); n++; }
    }
    return n;
  }
  if (chemin === 'fn/ecran') {
    const lignes = (await db.query(`SELECT date::text, employe_id, bool_or(est_chef_jour) chef FROM assignations WHERE pole_planning='atelier' AND date BETWEEN '2026-11-30' AND '2026-12-02' GROUP BY 1,2 ORDER BY 1,2`)).rows as { date: string; employe_id: string; chef: boolean }[];
    return { jours: ['2026-11-30', '2026-12-01', '2026-12-02'], total: lignes.length, lignes: lignes.map(l => { const p = PERSONNES.find(p => p.id === l.employe_id); return { date: l.date, prenom: p?.prenom ?? '', initiale: p?.nom[0] ?? '', metier_id: 1, chantier_code: '6064', chantier_nom: 'Salle fictive', couleur: 0, chef: l.chef }; }) };
  }
  if (chemin === 'rpc/planning_terrain_ecrire_autorise') return true;
  if (chemin === 'rpc/planning_terrain_referent_definir') return un('SELECT planning_terrain_referent_definir($1,$2,$3,$4,$5) n', [d['_affaire'], d['_personne'], d['_debut'], d['_fin'], d['_referent']]);
  if (chemin === 'rpc/planning_terrain_semaine') return {
    references: { personnes: PERSONNES.map(p => ({ ...p, origine: 'employe', actif: true, poste: null })), affaires: [{ id: A, numero: 'REC-4130' }] },
    affectations: (await db.query(`SELECT id, employe_id, dispos_intervenant_id, etape_logistique_id etape_id, date::text, affaire_id, role_terrain role, statut_confirmation confirmation, historique_terrain historique, est_chef_jour FROM assignations WHERE pole_planning IS NULL AND date BETWEEN $1 AND $2 ORDER BY date, id`, [d['_debut'], d['_fin']])).rows,
    etapes: ETAPES.filter(e => e.date <= String(d['_fin']) && e.fin >= String(d['_debut'])), dispos: [] };
  if (chemin === 'etat') return (await db.query(`SELECT employe_id::text p, coalesce(pole_planning,'terrain') pole, date::text, count(*)::int n FROM assignations WHERE est_chef_jour GROUP BY 1,2,3 ORDER BY 3,2,1`)).rows;
  throw new Error(`Action inconnue : ${chemin}`);
}
const server = await createServer({
  configFile: false, envFile: false, root: temp,
  plugins: [react(), tailwind(), { name: 'banc-chef-du-jour', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1:8082'); if (!url.pathname.startsWith('/__chef/')) return next();
    const json = (data: unknown, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
    try { const chunks: Buffer[] = []; for await (const c of req) chunks.push(Buffer.from(c)); json({ result: await traiter(url.pathname.slice('/__chef/'.length), JSON.parse(Buffer.concat(chunks).toString() || '{}')) }); }
    catch (e) { json({ error: e instanceof Error ? e.message : 'Refusé' }, 400); }
  }); } }],
  resolve: { alias: [
    { find: /^@tanstack\/react-start(\/server)?$/, replacement: resolve(project, 'e2e/chef-du-jour/banc-start.ts') },
    { find: /^@\/integrations\/supabase\/(auth-middleware|auth-attacher|client\.server)$/, replacement: resolve(project, 'e2e/chef-du-jour/banc-start.ts') },
    { find: '@/lib/atelier-personnes.functions', replacement: resolve(project, 'e2e/chef-du-jour/banc-client.ts') },
    { find: '@/integrations/supabase/client', replacement: resolve(project, 'e2e/chef-du-jour/banc-client.ts') },
    { find: '@/lib/auth-context', replacement: resolve(project, 'e2e/chef-du-jour/banc-start.ts') },
    { find: '@', replacement: resolve(project, 'src') },
  ] },
  server: { host: '127.0.0.1', port: 8082, strictPort: true, fs: { allow: [project, temp] } }, optimizeDeps: { include: [] },
});
await server.listen(); console.log('Banc chef du jour prêt sur 127.0.0.1:8082 — PostgreSQL en mémoire uniquement');
const close = async () => { await server.close(); await db.close(); rmSync(temp, { recursive: true, force: true }); process.exit(0); };
process.on('SIGINT', () => void close()); process.on('SIGTERM', () => void close());
