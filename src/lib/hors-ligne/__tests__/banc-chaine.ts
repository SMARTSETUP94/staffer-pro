// Banc jetable (PGlite) : toute la chaîne des heures jusqu'à la migration 0234, comme
// heures-demarrage-sql.test.ts la monte, puis l'horloge remplaçable. Données fictives.
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";

const lire = (f: string) => readFileSync(f, "utf8");
const M = (n: string) => `drizzle/migrations/${n}.sql`;
const S = "src/lib/mcp/__tests__/sql/";
const H = "src/lib/heures/__tests__/";

export async function monterBase(db: PGlite) {
  const jouer = async (...fichiers: string[]) => {
    for (const f of fichiers) await db.exec(lire(f));
  };
  await jouer(`${S}banc-charge-affaires.sql`);
  for (const r of ["atelier_chef", "atelier_metier", "ecran_atelier"])
    await db.exec(`ALTER TYPE public.app_role ADD VALUE '${r}'`);
  await jouer(`${S}reference-charge-affaires-reel.sql`, `${S}reference-avant-charge-affaires.sql`);
  await db.exec(`ALTER FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) OWNER TO mcp_business_rls;
    GRANT USAGE ON SCHEMA public, auth, extensions TO anon, authenticated, service_role; GRANT CREATE ON SCHEMA public TO mcp_business_rls;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated; REVOKE ALL ON public.mcp_write_dispatch_context FROM authenticated;
    REVOKE ALL ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) TO service_role;
    REVOKE ALL ON FUNCTION public.mcp_assert_write(text) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.mcp_assert_write(text) TO authenticated, service_role;
    CREATE TRIGGER trg_clients_normalize BEFORE INSERT OR UPDATE OF nom ON public.clients FOR EACH ROW EXECUTE FUNCTION tg_clients_normalize();`);
  await jouer(M("0191_mcp_charge_affaires"), `${S}banc-charge-affaires-2.sql`, `${S}reference-avant-charge-affaires-2.sql`);
  await db.exec(
    "REVOKE ALL ON FUNCTION public.merge_clients(uuid,uuid) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.merge_clients(uuid,uuid) TO authenticated, service_role",
  );
  await jouer(
    M("0193_charge_affaires_suite_additif"),
    M("0194_charge_affaires_suite_b"),
    `${S}banc-chef-projet.sql`,
    `${S}reference-avant-chef-projet.sql`,
  );
  await db.exec(
    "REVOKE ALL ON FUNCTION public.mcp_fabrication_ouvert(text) FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.mcp_fabrication_ouvert(text) TO service_role",
  );
  await jouer(M("0195_chef_projet_additif"), M("0196_chef_projet_b"), `${S}banc-heures.sql`, `${S}reference-avant-heures.sql`);
  await db.exec(`REVOKE ALL ON FUNCTION public.notify_heures_change(), public.create_notification(uuid,public.notification_type,text,text,text,jsonb) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.create_notification(uuid,public.notification_type,text,text,text,jsonb) TO service_role`);
  await jouer(
    M("0197_heures_additif"),
    `${H}banc-heures-equipe.sql`,
    M("0201_heures_equipe_additif"),
    "docs/propositions/heures-equipe-b-a-approuver.sql",
    "src/lib/__tests__/banc-rh.sql",
    M("0203_rh_contrats_paie"),
    M("0204_rh_correction_heures_fichiers"),
    "src/lib/__tests__/banc-mon-atelier.sql",
    M("0205_mon_atelier"),
    M("0207_mon_atelier_phrase"),
    M("0208_role_comptable"),
    "src/lib/__tests__/banc-compta.sql",
    M("0209_comptabilite"),
    M("0210_comptabilite_lectures"),
    M("0211_comptabilite_piece_liee"),
  );
  await db.exec(`ALTER TABLE public.employes ADD COLUMN IF NOT EXISTS sous_type_contrat text;
    ALTER TABLE public.dispos_intervenants ADD COLUMN IF NOT EXISTS a_valider boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS cree_le timestamptz NOT NULL DEFAULT now(),
      ADD CONSTRAINT dispos_intervenants_telephone_check CHECK (telephone ~ '^0[67][0-9]{8}$'), ADD CONSTRAINT dispos_intervenants_telephone_key UNIQUE (telephone),
      ADD CONSTRAINT dispos_intervenants_jeton_hash_key UNIQUE (jeton_hash);
    CREATE UNIQUE INDEX dispos_intervenants_employe_unique ON public.dispos_intervenants (employe_id) WHERE employe_id IS NOT NULL;
    ALTER TABLE public.dispos_jours ADD UNIQUE (intervenant_id, jour);
    ALTER TABLE public.dispos_notes ADD PRIMARY KEY (intervenant_id, semaine);`);
  await jouer(
    M("0214_heures_demarrage"),
    M("0215_heures_demarrage_2"),
    M("0216_heures_demarrage_3"),
    M("0217_heures_demarrage_4"),
    M("0218_heures_demarrage_5"),
    M("0219_heures_demarrage_6"),
  );
  await db.exec(`CREATE TABLE IF NOT EXISTS public.devis_postes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), devis_id uuid NOT NULL REFERENCES public.devis(id), metier_id integer NOT NULL, heures_prevues numeric NOT NULL DEFAULT 0);
    ALTER TABLE public.metiers ADD COLUMN IF NOT EXISTS couleur text, ADD COLUMN IF NOT EXISTS ordre integer;
    ALTER TABLE public.assignations ADD COLUMN IF NOT EXISTS devis_id uuid;
    GRANT SELECT ON public.devis_postes TO authenticated`);
  await jouer(
    `${H}reference-avant-consommation.sql`,
    M("0220_heures_demarrage_7"),
    M("0221_heures_demarrage_7_correctif"),
    `${H}reference-avant-fusion.sql`,
    M("0222_heures_demarrage_8"),
    M("0223_heures_demarrage_9"),
    `${H}reference-avant-rh.sql`,
    M("0224_heures_rh_acces"),
    M("0225_heures_telephones_code"),
    M("0226_heures_telephones_code_correctif"),
    M("0227_heures_renforts"),
    M("0228_heures_absence_soi"),
    M("0229_heures_renforts_precis"),
    `${H}reference-avant-reserve.sql`,
    M("0230_absences_reserve"),
    M("0231_absences_reserve_correctif"),
    M("0232_absences_reserve_relecture"),
    M("0233_absences_reserve_suite"),
    `${H}reference-avant-mon-planning.sql`,
    M("0234_mon_planning"),
  );
  // L'horloge du banc : les vraies définitions, « now() » remplacé.
  await db.exec(`CREATE FUNCTION public.banc_maintenant() RETURNS timestamptz LANGUAGE sql STABLE AS
    $$ SELECT coalesce(nullif(current_setting('banc.maintenant', true), '')::timestamptz, now()) $$`);
  for (const f of ["heures_int_fini()", "heures_int_aujourdhui()"]) {
    const { rows } = await db.query<{ d: string }>(`SELECT pg_get_functiondef('public.${f}'::regprocedure) d`);
    await db.exec(rows[0]!.d.replaceAll("now()", "public.banc_maintenant()"));
  }
}
