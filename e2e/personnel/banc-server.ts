// Banc local « personnel » : PostgreSQL en mémoire (PGlite), données entièrement fictives, migrations 0169 à 0171 exécutées telles quelles.
// Jamais importé par src ni par la configuration publiée. Écoute uniquement 127.0.0.1:8083.
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { mkdirSync, writeFileSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { lireClasseur } from '../../src/lib/personnel/import-excel';

const project = process.cwd(); const temp = '/tmp/browser/personnel/runtime'; mkdirSync(temp, { recursive: true });
const UID = { admin: '00000000-0000-0000-0000-0000000000a1', chef: '00000000-0000-0000-0000-0000000000c1', rh: '00000000-0000-0000-0000-0000000000b1' } as const;
const e = (n: number) => `00000000-0000-0000-0000-000000000e${String(n).padStart(2, '0')}`;
const db = new PGlite();
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
CREATE TYPE public.app_role AS ENUM ('admin','chef_chantier','rh','employe');
CREATE TYPE public.contrat_type AS ENUM ('CDI','Interim','CDD','Independant');
CREATE TYPE public.statut_contrat_type AS ENUM ('CDI','CDDU intermittent','CDD chantier','Intérim','Apprenti','Intermittent','Auto-entrepreneur');
CREATE TABLE public.user_roles(user_id uuid, role public.app_role);
CREATE FUNCTION public.has_role(_user_id uuid,_role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role) $$;
CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.has_role(auth.uid(),'admin') $$;
CREATE FUNCTION public.is_chef_or_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'chef_chantier') OR public.has_role(auth.uid(),'rh') $$;
CREATE TABLE public.metiers(id int PRIMARY KEY, code text, libelle text, couleur text, ordre int);
INSERT INTO public.metiers VALUES (1,'construction','Menuiserie','#b45309',1),(2,'metallerie','Métallerie','#475569',2),(3,'peinture','Peinture','#be123c',3),(5,'tapisserie','Tapisserie','#7c3aed',5),(7,'logistique','Logistique','#0f766e',7);
CREATE TABLE public.employes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), profile_id uuid, prenom text NOT NULL, nom text NOT NULL, email text, telephone text,
  type_contrat public.contrat_type NOT NULL DEFAULT 'CDI', agence_interim text, metier_principal_id integer NOT NULL, actif boolean NOT NULL DEFAULT true,
  date_entree date, date_sortie date, notes text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  is_apprenti boolean NOT NULL DEFAULT false, non_staffing boolean NOT NULL DEFAULT false, sous_type_contrat text, date_naissance date, adresse text, mobile text,
  est_livreur boolean NOT NULL DEFAULT false, categories_permis text[] NOT NULL DEFAULT '{}', metiers_secondaires integer[] NOT NULL DEFAULT '{}',
  competences_polyvalentes jsonb NOT NULL DEFAULT '{}', niveau_seniorite integer NOT NULL DEFAULT 1, taux_horaire_brut numeric, taux_horaire_charge numeric,
  forfait boolean NOT NULL DEFAULT false, statut_contrat public.statut_contrat_type, poste_principal text, est_cadre boolean NOT NULL DEFAULT false,
  matricule_silae text, est_chef_equipe_terrain boolean NOT NULL DEFAULT false, caces text[] NOT NULL DEFAULT '{}', fusionne_dans uuid, fusionne_le timestamptz,
  historique_qualite jsonb NOT NULL DEFAULT '[]');
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employes TO authenticated;
GRANT SELECT ON public.metiers TO authenticated;
ALTER TABLE public.employes ENABLE ROW LEVEL SECURITY;
CREATE POLICY employes_admin_chef_modify ON public.employes FOR ALL TO authenticated USING (public.is_chef_or_admin()) WITH CHECK (public.is_chef_or_admin());
CREATE TABLE public.assignations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employe_id uuid);
CREATE TABLE public.feature_flags(flag_key text PRIMARY KEY, description text, enabled_globally boolean NOT NULL DEFAULT false);
GRANT SELECT ON public.feature_flags, public.assignations TO authenticated;
INSERT INTO public.user_roles VALUES ('${UID.admin}','admin'),('${UID.chef}','chef_chantier'),('${UID.rh}','rh');
INSERT INTO public.employes(id,prenom,nom,metier_principal_id,type_contrat,email,taux_horaire_brut,taux_horaire_charge,agence_interim,statut_contrat,date_naissance) VALUES
 ('${e(1)}','Alice','FICTIVE',1,'Interim','alice@exemple.test',20.00,31.00,NULL,NULL,'1990-01-01'),
 ('${e(2)}','Bruno','INVENTE',3,'Interim',NULL,NULL,NULL,NULL,NULL,NULL),
 ('${e(3)}','Chloé','EXEMPLE',3,'Interim','chloe@exemple.test',22.00,33.00,NULL,NULL,NULL),
 ('${e(4)}','Alex','JUMEAU',1,'Interim',NULL,NULL,NULL,NULL,NULL,NULL),
 ('${e(5)}','Alex','Jumeau',2,'Interim',NULL,NULL,NULL,NULL,NULL,NULL),
 ('${e(6)}','Renfort','AGENCE',7,'Interim',NULL,NULL,NULL,'Agence fictive',NULL,NULL),
 ('${e(7)}','A','RIVERIDE',7,'Interim',NULL,NULL,NULL,NULL,NULL,NULL),
 ('${e(8)}','Hors','CLASSEUR',5,'Interim',NULL,NULL,NULL,NULL,'CDDU intermittent',NULL),
 ('${e(9)}','Staffé','SANSCONTRAT',1,'Interim',NULL,NULL,NULL,NULL,NULL,NULL),
 ('${e(10)}','Areski','AIDEL',1,'Interim',NULL,NULL,NULL,NULL,NULL,NULL);
INSERT INTO public.assignations(employe_id) VALUES ('${e(9)}'),('${e(10)}'),('${e(1)}');
`);
const migrations = readdirSync(resolve(project, 'drizzle/migrations')).filter((f) => /^(0169|0170|0171)_.*\.sql$/.test(f)).sort();
if (migrations.length !== 3) throw new Error('Migrations 0169 à 0171 introuvables');
for (const f of migrations) await db.exec(readFileSync(resolve(project, 'drizzle/migrations', f), 'utf8'));

type Role = keyof typeof UID;
async function en<T>(role: Role, fn: (tx: { query: PGlite['query'] }) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`SELECT set_config('request.jwt.claim.sub',$1,true)`, [UID[role]]);
    await tx.exec('SET LOCAL ROLE authenticated');
    return fn(tx as unknown as { query: PGlite['query'] });
  }) as Promise<T>;
}
// Comme l'API réelle : les nombres décimaux en nombres, les dates en AAAA-MM-JJ.
function normaliser<T extends { rows: Record<string, unknown>[]; fields: { name: string; dataTypeID: number }[] }>(r: T): T {
  for (const row of r.rows) for (const f of r.fields) {
    const v = row[f.name];
    if (f.dataTypeID === 1700 && typeof v === 'string') row[f.name] = Number(v);
    else if (f.dataTypeID === 1082 && v instanceof Date) row[f.name] = v.toISOString().slice(0, 10);
  }
  return r;
}
const ident = (s: unknown) => { if (typeof s !== 'string' || !/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error('Identifiant refusé'); return `"${s}"`; };
const param = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string') ? `{${v.join(',')}}` : v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
type Filtre = { t: 'eq' | 'in' | 'lte' | 'gt' | 'non_nul'; col: string; val?: unknown };
type Requete = { table: string; op: 'select' | 'update'; filtres: Filtre[]; ordre: { col: string; asc: boolean }[]; limite?: number; unique?: boolean; valeurs?: Record<string, unknown> };

async function traiter(chemin: string, d: Record<string, unknown>, role: Role, fichier?: File): Promise<unknown> {
  if (chemin.startsWith('rpc/')) {
    const nom = ident(chemin.slice(4)); const cles = Object.keys(d);
    return en(role, async (tx) => {
      const r = normaliser(await tx.query<Record<string, unknown>>(`SELECT * FROM public.${nom}(${cles.map((k, i) => `${ident(k)} => $${i + 1}`).join(', ')})`, cles.map((k) => param(d[k]))));
      const seule = r.fields.length === 1 && `"${r.fields[0]!.name}"` === nom;
      return seule ? r.rows[0]?.[r.fields[0]!.name] ?? null : r.rows;
    });
  }
  if (chemin === 'q') {
    const q = d as unknown as Requete; const p: unknown[] = [];
    const existe = (await db.query(`SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=$1`, [q.table])).rows.length > 0;
    if (!existe) return q.unique ? null : [];
    const ou = q.filtres.map((f) => {
      if (f.t === 'non_nul') return `${ident(f.col)} IS NOT NULL`;
      if (f.t === 'in') { p.push(`{${(f.val as string[]).join(',')}}`); return `${ident(f.col)}::text = ANY($${p.length}::text[])`; }
      p.push(f.val); return `${ident(f.col)} ${f.t === 'eq' ? '=' : f.t === 'lte' ? '<=' : '>'} $${p.length}`;
    });
    const where = ou.length ? ` WHERE ${ou.join(' AND ')}` : '';
    return en(role, async (tx) => {
      if (q.op === 'update') {
        const cles = Object.keys(q.valeurs ?? {});
        const set = cles.map((k) => { p.push(param(q.valeurs![k])); return `${ident(k)} = $${p.length}`; }).join(', ');
        return normaliser(await tx.query<Record<string, unknown>>(`UPDATE public.${ident(q.table)} SET ${set}${where} RETURNING *`, p)).rows;
      }
      const ordre = q.ordre.length ? ` ORDER BY ${q.ordre.map((o) => `${ident(o.col)} ${o.asc ? 'ASC' : 'DESC'}`).join(', ')}` : '';
      const rows = normaliser(await tx.query<Record<string, unknown>>(`SELECT * FROM public.${ident(q.table)}${where}${ordre}${q.limite ? ` LIMIT ${Number(q.limite)}` : ''}`, p)).rows;
      return q.unique ? rows[0] ?? null : rows;
    });
  }
  if (chemin === 'fn/analyser') {
    if (role !== 'admin') throw new Error('Réservé aux administrateurs');
    if (!fichier) throw new Error('Fichier manquant ou vide');
    const octets = new Uint8Array(await fichier.arrayBuffer());
    const { bdd, historiques, ignorees } = lireClasseur(octets);
    const sha256 = [...new Uint8Array(await crypto.subtle.digest('SHA-256', octets))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const fiches = (await db.query(`SELECT id, nom, prenom, email, adresse, code_postal, ville, date_naissance::text, poste_principal, type_contrat, statut_contrat, agence_interim, actif, a_completer,
      taux_horaire_brut::float8 taux_horaire_brut, taux_horaire_charge::float8 taux_horaire_charge, forfait FROM employes WHERE fusionne_dans IS NULL ORDER BY nom`)).rows;
    const staffes = (await db.query<{ id: string }>(`SELECT DISTINCT employe_id id FROM assignations WHERE employe_id IS NOT NULL`)).rows.map((r) => r.id);
    return { fichier: { nom: fichier.name, sha256 }, bdd, ignorees, fiches, historiques: [...historiques], staffes };
  }
  if (chemin === 'etat') return {
    fiches: (await db.query(`SELECT nom, prenom, actif, type_contrat, statut_contrat, a_completer, taux_horaire_brut::float8 brut, forfait, email, date_naissance::text FROM employes ORDER BY nom, prenom`)).rows,
    journal: (await db.query(`SELECT action, origine, count(*)::int n, count(DISTINCT lot_id)::int lots FROM employes_modifications_journal GROUP BY 1,2 ORDER BY 1,2`)).rows,
    bareme: (await db.query(`SELECT smic_horaire::float8 smic, plafond_horaire_ss::float8 plafond, (SELECT taux::float8 FROM charges_patronales_lignes WHERE code='at_mp') at_mp, (SELECT count(*)::int FROM charges_patronales_lignes) lignes, (SELECT enabled_globally FROM feature_flags WHERE flag_key='taux_charge_calcule') interrupteur FROM charges_patronales_versions`)).rows,
  };
  throw new Error(`Action inconnue : ${chemin}`);
}
writeFileSync(resolve(temp, 'index.html'), `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Banc personnel</title></head><body><div id="root"></div><script type="module" src="/@fs${resolve(project, 'e2e/personnel/banc-app.tsx')}"></script></body></html>`);
const ici = (f: string) => resolve(project, 'e2e/personnel', f);
const server = await createServer({
  configFile: false, envFile: false, root: temp,
  plugins: [react(), tailwind(), { name: 'banc-personnel', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1:8083'); if (!url.pathname.startsWith('/__p/')) return next();
    const json = (data: unknown, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
    try {
      const chunks: Buffer[] = []; for await (const c of req) chunks.push(Buffer.from(c));
      const corps = Buffer.concat(chunks); const type = String(req.headers['content-type'] ?? '');
      const role = (['admin', 'chef', 'rh'] as const).find((r) => r === req.headers['x-banc-role']) ?? 'admin';
      let d: Record<string, unknown> = {}, fichier: File | undefined;
      if (type.startsWith('multipart/')) { const f = (await new Response(corps, { headers: { 'content-type': type } }).formData()).get('fichier'); if (f instanceof File) fichier = f; }
      else d = JSON.parse(corps.toString() || '{}');
      json({ result: await traiter(url.pathname.slice('/__p/'.length), d, role, fichier) });
    } catch (err) { json({ error: err instanceof Error ? err.message : 'Refusé' }, 400); }
  }); } }],
  resolve: { alias: [
    { find: /^@tanstack\/react-start(\/server)?$/, replacement: resolve(project, 'e2e/chef-du-jour/banc-start.ts') },
    { find: '@/lib/personnel/import.functions', replacement: ici('banc-client.ts') },
    { find: '@/integrations/supabase/client', replacement: ici('banc-client.ts') },
    { find: '@/hooks/use-capability', replacement: ici('banc-client.ts') },
    { find: '@/lib/capability-guard', replacement: ici('banc-client.ts') },
    { find: '@/lib/auth-context', replacement: resolve(project, 'e2e/chef-du-jour/banc-start.ts') },
    { find: '@', replacement: resolve(project, 'src') },
  ] },
  server: { host: '127.0.0.1', port: 8083, strictPort: true, fs: { allow: [project, temp] } }, optimizeDeps: { include: [] },
});
await server.listen(); console.log('Banc personnel prêt sur 127.0.0.1:8083 — PostgreSQL en mémoire uniquement');
const close = async () => { await server.close(); await db.close(); rmSync(temp, { recursive: true, force: true }); process.exit(0); };
process.on('SIGINT', () => void close()); process.on('SIGTERM', () => void close());
