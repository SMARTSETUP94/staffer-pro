// Banc d'essai du carnet de teintes : les propositions exactes des lots 2.27, 2.29 et 2.32, sur PostgreSQL jetable.
// Données inventées, aucun réseau.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createIsolatedDatabase, ACTEUR, AFFAIRE, SECOND_AFFAIRE } from "../../../../e2e/fabrication/isolated-db";
import { createScreenGateway, hashScreenToken, newScreenToken } from "../../fabrication/ecran-core.server";
import { ficheFinitionSchema } from "../../fabrication/fiche-finition";

export { ACTEUR, AFFAIRE, SECOND_AFFAIRE };
export const AUTRE = "00000000-0000-0000-0000-000000000002";
/** La teinte à peindre de la fiche d'essai. */
export const CLE = "b679136a869dd7be";

const lire = (nom: string) => readFileSync(resolve("docs/propositions", nom), "utf8");
export const SQL27 = lire("fiches-atelier-a-approuver.sql");
export const SQL29 = lire("debit-peinture-a-approuver.sql");
export const SQL = lire("carnet-teintes-a-approuver.sql");
export const RETOUR = SQL.split("\n").filter((l) => l.startsWith("--RETOUR ")).map((l) => l.slice(9)).join("\n");
export const finitionEssai = () => ficheFinitionSchema.parse(JSON.parse(readFileSync(resolve("src/lib/fabrication/__tests__/fiches/finition-essai.json"), "utf8")));

const CONNEXION = `
 CREATE TABLE IF NOT EXISTS public.mcp_write_confirmations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, client_id text, tool text,
  arguments_hash text, payload_hash text, affaire_id uuid, etape_id uuid, snapshot text, expires_at timestamptz DEFAULT now()+interval '10 minutes', executed_at timestamptz, result jsonb);
 CREATE TABLE IF NOT EXISTS public.mcp_audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, client_id text NOT NULL, tool text NOT NULL,
  arguments jsonb NOT NULL DEFAULT '{}', nb_lignes integer NOT NULL DEFAULT 0, duree_ms integer NOT NULL DEFAULT 0, statut text NOT NULL, created_at timestamptz DEFAULT now(),
  affaire_id uuid, etape_id uuid, confirmation_id uuid, diff jsonb NOT NULL DEFAULT '{}');
`;

/** `avecLot229` faux : pour montrer que la proposition s'arrête sans le lot 2.29. */
export async function creerBanc({ applique = true } = {}) {
  const banc = await createIsolatedDatabase(process.cwd());
  const db = banc.db;
  await db.exec("ALTER TYPE public.app_role ADD VALUE 'logistique'");
  await db.exec(readFileSync("drizzle/migrations/0235_ecran_suivi.sql", "utf8"));
  await db.exec(readFileSync("src/lib/mcp/__tests__/sql/banc-fabrication.sql", "utf8"));
  await db.exec(lire("mcp-fabrication-a-approuver.sql"));
  // Même préparation que l'essai du lot 2.29 : ce que la proposition du lot 2.27 vérifie en base.
  await db.exec(readFileSync("src/lib/mcp/__tests__/sql/reference-avant-pieces-ajouter.sql", "utf8"));
  const source = readFileSync("drizzle/migrations/0191_mcp_charge_affaires.sql", "utf8");
  const droit = "GRANT EXECUTE ON FUNCTION public.mcp_outil_en_cours(text) TO authenticated, service_role;";
  const debut = source.indexOf("CREATE FUNCTION public.mcp_outil_en_cours("), fin = source.indexOf(droit, debut);
  if (debut < 0 || fin < 0) throw new Error("Fonction de confirmation absente");
  await db.exec(source.slice(debut, fin) + droit);
  await db.exec(`CREATE SCHEMA extensions; CREATE FUNCTION extensions.digest(text,text) RETURNS bytea LANGUAGE sql IMMUTABLE AS $$SELECT sha256(convert_to($1,'UTF8'))$$;
    GRANT EXECUTE ON FUNCTION public.mcp_assert_write(text) TO authenticated;`);
  await db.exec(CONNEXION);
  await db.query("INSERT INTO mcp_connections VALUES($1,'claude',NULL)", [ACTEUR]);
  await db.query("INSERT INTO profiles(id,full_name) VALUES($1,'Camille Essai') ON CONFLICT (id) DO UPDATE SET full_name='Camille Essai'", [ACTEUR]);
  await db.transaction(async (tx) => { await tx.exec(SQL27); });
  await db.transaction(async (tx) => { await tx.exec(SQL29); });
  const avant = await photographier(db);
  if (applique) await db.transaction(async (tx) => { await tx.exec(SQL); });

  async function identite(sub: string, claims: Record<string, unknown>) {
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [sub, JSON.stringify(claims)]);
  }
  /** Appel d'une fonction sous un compte : « bureau » (admin), « claude », « service » (tablette), ou un identifiant. */
  async function rpc<T = any>(qui: string, nom: string, args: Record<string, unknown> = {}): Promise<T> {
    const [sub, claims] = qui === "service" ? ["", { role: "service_role" }] : qui === "claude" ? [ACTEUR, { role: "authenticated", client_id: "claude" }]
      : [qui === "bureau" ? ACTEUR : qui, { role: "authenticated" }];
    await identite(sub, claims);
    const e = Object.entries(args);
    const r = await db.query<{ v: T }>(`SELECT public.${nom}(${e.map(([k], i) => `${k} => $${i + 1}`).join(",")}) v`,
      e.map(([, v]) => (v !== null && typeof v === "object" ? JSON.stringify(v) : v)));
    await identite(ACTEUR, { role: "authenticated" });
    return r.rows[0]!.v;
  }
  async function role(r: string | null) {
    await db.query("DELETE FROM user_roles WHERE user_id=$1", [AUTRE]);
    if (r) await db.query("INSERT INTO user_roles VALUES($1,$2::app_role)", [AUTRE, r]);
    return AUTRE;
  }
  const gateway = createScreenGateway({ rpc: (n, a) => rpc("service", n, a) });
  async function tablette(libelle: string, metiers = "{3}") {
    const id = await rpc<string>("bureau", "fabrication_ecran_poste_enregistrer", { _poste: null, _libelle: libelle, _metiers: metiers });
    const ticket = newScreenToken(), jeton = newScreenToken();
    await rpc("bureau", "fabrication_ecran_appairage_creer", { _poste: id, _empreinte: await hashScreenToken(ticket) });
    await gateway.pair(await hashScreenToken(ticket), await hashScreenToken(jeton));
    return hashScreenToken(jeton);
  }
  /** Une pièce peinte, affichée aux écrans, avec la fiche de finition d'essai. */
  async function peinture(affaire: string, nom: string, afficher = true) {
    const [piece] = await rpc<string[]>("bureau", "fabrication_liste_ajouter", { _affaire: affaire, _lignes: [{ nom, quantite: 1, metiers: [1, 3] }] });
    await rpc("bureau", "fabrication_fiche_deposer", { _affaire: affaire, _piece: piece, _genre: "finition", _contenu: finitionEssai(), _vue: null });
    await rpc("bureau", "fabrication_affichage_enregistrer", { _affaire: affaire, _affiche: afficher });
    return piece!;
  }
  return { ...banc, avant, rpc, role, tablette, peinture, identite };
}

/** Tout ce que la proposition pourrait toucher : fonctions, droits, tables, colonnes, déclencheurs, politiques. */
export async function photographier(db: { query: <T>(s: string) => Promise<{ rows: T[] }> }) {
  return (await db.query<{ x: string }>(`
    SELECT 'f '||oid::regprocedure::text||' '||md5(prosrc)||' '||coalesce(proacl::text,'') x FROM pg_proc WHERE pronamespace='public'::regnamespace
    UNION ALL SELECT 't '||relname||' '||coalesce(relacl::text,'') FROM pg_class WHERE relnamespace='public'::regnamespace
    UNION ALL SELECT 'c '||table_name||'.'||column_name||' '||data_type||' '||coalesce(column_default,'') FROM information_schema.columns WHERE table_schema='public'
    UNION ALL SELECT 'p '||tablename||' '||policyname FROM pg_policies WHERE schemaname='public'
    UNION ALL SELECT 'g '||tgname||' '||tgrelid::regclass::text FROM pg_trigger WHERE NOT tgisinternal ORDER BY 1`)).rows.map((r) => r.x);
}
