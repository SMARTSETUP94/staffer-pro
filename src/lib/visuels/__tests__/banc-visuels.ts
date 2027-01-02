// Banc d'essai des visuels : la proposition exacte, sur PostgreSQL jetable, au-dessus du banc de la fabrication.
// Données inventées, aucun réseau.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createIsolatedDatabase, ACTEUR, AFFAIRE, SECOND_AFFAIRE } from "../../../../e2e/fabrication/isolated-db";
import { hashScreenToken, newScreenToken, createScreenGateway } from "../../fabrication/ecran-core.server";

export { ACTEUR, AFFAIRE, SECOND_AFFAIRE };
export const AUTRE = "00000000-0000-0000-0000-000000000002";
export const DOC = "00000000-0000-0000-0000-0000000000d1";
export const DOC2 = "00000000-0000-0000-0000-0000000000d2";
export const DOC_AUTRE = "00000000-0000-0000-0000-0000000000d3";
export const SQL = readFileSync(resolve("docs/propositions/visuels-a-approuver.sql"), "utf8");
export const RETOUR = SQL.split("\n").filter((l) => l.startsWith("--RETOUR ")).map((l) => l.slice(9)).join("\n");

/** Ce qui existe en base de connexion mais pas dans le banc de la fabrication. */
const CONNEXION = `
 CREATE TABLE public.mcp_connections(user_id uuid, client_id text, revoked_at timestamptz);
 CREATE TABLE public.mcp_write_confirmations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, client_id text, tool text,
  arguments_hash text, payload_hash text, affaire_id uuid, etape_id uuid, snapshot text, expires_at timestamptz DEFAULT now()+interval '10 minutes', executed_at timestamptz, result jsonb);
 CREATE TABLE public.mcp_audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, client_id text NOT NULL, tool text NOT NULL,
  arguments jsonb NOT NULL DEFAULT '{}', nb_lignes integer NOT NULL DEFAULT 0, duree_ms integer NOT NULL DEFAULT 0, statut text NOT NULL, created_at timestamptz DEFAULT now(),
  affaire_id uuid, etape_id uuid, confirmation_id uuid, diff jsonb NOT NULL DEFAULT '{}');
 CREATE TABLE public.flags_essai(cle text PRIMARY KEY);
 INSERT INTO public.flags_essai VALUES ('mcp_v1'),('mcp_v2_write');
 CREATE FUNCTION public.is_feature_flag_enabled(k text) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT EXISTS(SELECT 1 FROM public.flags_essai WHERE cle=k)$$;
`;
/** En base, le droit est coupé en deux : la règle métier, et la porte du connecteur (lecture seule hors confirmation). */
const DROIT = `
 ALTER FUNCTION public.fabrication_droit(uuid,text) RENAME TO fabrication_droit_interne;
 CREATE FUNCTION public.fabrication_droit(_affaire_id uuid, _action text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT (auth.jwt()->>'client_id' IS NULL OR _action='lire') AND public.fabrication_droit_interne(_affaire_id,_action) $$;
`;

export async function creerBanc() {
  const banc = await createIsolatedDatabase(resolve("."));
  const db = banc.db;
  const interne = (await db.query<{ d: string }>("SELECT pg_get_functiondef('public.fabrication_droit(uuid,text)'::regprocedure) d")).rows[0]!.d;
  await db.exec(DROIT);
  // Le corps devient la règle métier, sans la porte du connecteur.
  await db.exec(interne.replace("public.fabrication_droit(", "public.fabrication_droit_interne(").replace(/AND auth\.jwt\(\)->>'client_id' IS NULL/, ""));
  await db.exec(CONNEXION);
  const avant = await photographier(db);
  await db.exec(SQL);
  await db.query(`INSERT INTO affaire_documents(id,affaire_id,filename,mime_type,taille_bytes,storage_path,uploaded_by) VALUES
    ($1,$4,'panneau-v1.pdf','application/pdf',2000,'essai/v1.pdf',$6), ($2,$4,'panneau-v2.pdf','application/pdf',2100,'essai/v2.pdf',$6),
    ($3,$5,'autre.pdf','application/pdf',900,'essai/autre.pdf',$6)`, [DOC, DOC2, DOC_AUTRE, AFFAIRE, SECOND_AFFAIRE, ACTEUR]);
  await db.query("INSERT INTO profiles(id,full_name) VALUES($1,'Camille Essai') ON CONFLICT (id) DO UPDATE SET full_name='Camille Essai'", [ACTEUR]);
  await db.query("INSERT INTO mcp_connections VALUES($1,'claude',NULL)", [ACTEUR]);

  async function identite(sub: string, claims: Record<string, unknown>) {
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [sub, JSON.stringify(claims)]);
  }
  /** Appel d'une fonction sous un compte. `qui` : bureau, claude, service (tablette), ou un identifiant. */
  async function rpc<T = any>(qui: string, nom: string, args: Record<string, unknown> = {}): Promise<T> {
    const [sub, claims] = qui === "service" ? ["", { role: "service_role" }] : qui === "claude" ? [ACTEUR, { role: "authenticated", client_id: "claude" }]
      : [qui === "bureau" ? ACTEUR : qui, { role: "authenticated" }];
    await identite(sub, claims);
    const e = Object.entries(args);
    const r = await db.query<{ v: T }>(`SELECT public.${nom}(${e.map(([k], i) => `${k} => $${i + 1}`).join(",")}) v`,
      e.map(([, v]) => (v !== null && typeof v === "object" ? JSON.stringify(v) : v)));
    return r.rows[0]!.v;
  }
  async function role(r: string | null) {
    await db.query("DELETE FROM user_roles WHERE user_id=$1", [AUTRE]);
    if (r) await db.query("INSERT INTO user_roles VALUES($1,$2::app_role)", [AUTRE, r]);
    return AUTRE;
  }
  const gateway = createScreenGateway({ rpc: (n, a) => rpc("service", n, a) });
  async function tablette(libelle: string) {
    const id = await rpc<string>("bureau", "fabrication_ecran_poste_enregistrer", { _poste: null, _libelle: libelle, _metiers: "{9}" });
    const ticket = newScreenToken(), jeton = newScreenToken();
    await rpc("bureau", "fabrication_ecran_appairage_creer", { _poste: id, _empreinte: await hashScreenToken(ticket) });
    await gateway.pair(await hashScreenToken(ticket), await hashScreenToken(jeton));
    return hashScreenToken(jeton);
  }
  /** Met l'Impression UV sur des pièces et affiche le chantier aux écrans. */
  async function impression(affaire: string, noms: string[]) {
    const pieces = (await db.query<{ id: string; nom: string }>("SELECT id,nom FROM fabrication_pieces WHERE affaire_id=$1 AND nom=ANY($2) AND NOT est_groupe", [affaire, noms])).rows;
    for (const p of pieces) await db.query("INSERT INTO fabrication_piece_metiers(piece_id,metier_id,actif,ordre,statut) VALUES($1,9,true,9,'a_faire') ON CONFLICT DO NOTHING", [p.id]);
    await identite(ACTEUR, { role: "authenticated" });
    await db.query("SELECT public.fabrication_affichage_enregistrer($1,true)", [affaire]);
    return pieces;
  }
  return { ...banc, avant, rpc, role, tablette, impression, identite };
}

/** Tout ce que la proposition pourrait toucher : fonctions, droits, tables, déclencheurs. */
export async function photographier(db: { query: <T>(s: string) => Promise<{ rows: T[] }> }) {
  return (await db.query<{ x: string }>(`
    SELECT 'f '||oid::regprocedure::text||' '||md5(prosrc)||' '||coalesce(proacl::text,'') x FROM pg_proc WHERE pronamespace='public'::regnamespace
    UNION ALL SELECT 't '||relname||' '||coalesce(relacl::text,'') FROM pg_class WHERE relnamespace='public'::regnamespace
    UNION ALL SELECT 'g '||tgname||' '||tgrelid::regclass::text FROM pg_trigger WHERE NOT tgisinternal ORDER BY 1`)).rows.map((r) => r.x);
}
