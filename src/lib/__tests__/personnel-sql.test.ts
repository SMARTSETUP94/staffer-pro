// Essais sur PostgreSQL jetable (PGlite), données fictives : import du personnel, archivage, charges, droits des fiches.
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite, type Transaction } from "@electric-sql/pglite";

const ADMIN = "00000000-0000-0000-0000-0000000000a1", CHEF = "00000000-0000-0000-0000-0000000000c1", RH = "00000000-0000-0000-0000-0000000000b1";
const SOCLE = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
CREATE TYPE public.app_role AS ENUM ('admin','chef_chantier','rh','employe');
CREATE TYPE public.contrat_type AS ENUM ('CDI','Interim','CDD','Independant');
CREATE TYPE public.statut_contrat_type AS ENUM ('CDI','CDDU intermittent','CDD chantier','Intérim','Apprenti','Intermittent','Auto-entrepreneur');
CREATE TABLE public.user_roles(user_id uuid, role public.app_role);
CREATE FUNCTION public.has_role(_user_id uuid,_role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role) $$;
CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.has_role(auth.uid(),'admin') $$;
CREATE FUNCTION public.is_chef_or_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'chef_chantier') $$;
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
ALTER TABLE public.employes ENABLE ROW LEVEL SECURITY;
CREATE POLICY employes_admin_chef_modify ON public.employes FOR ALL TO authenticated USING (public.is_chef_or_admin()) WITH CHECK (public.is_chef_or_admin());
CREATE POLICY employes_select_self_or_chef ON public.employes FOR SELECT TO authenticated USING (public.is_chef_or_admin() OR profile_id = auth.uid());
CREATE TABLE public.assignations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employe_id uuid);
CREATE TABLE public.feature_flags(flag_key text PRIMARY KEY, description text, enabled_globally boolean NOT NULL DEFAULT false);
INSERT INTO public.user_roles VALUES ('${ADMIN}','admin'),('${CHEF}','chef_chantier'),('${RH}','rh');
INSERT INTO public.employes(id,prenom,nom,metier_principal_id,type_contrat,taux_horaire_brut,taux_horaire_charge) VALUES
 ('00000000-0000-0000-0000-000000000e01','Alice','FICTIVE',1,'Interim',99.99,149.99),
 ('00000000-0000-0000-0000-000000000e02','Bruno','INVENTE',3,'Interim',NULL,NULL),
 ('00000000-0000-0000-0000-000000000e03','Chloé','EXEMPLE',3,'CDI',88.88,133.32);
INSERT INTO public.assignations(employe_id) VALUES ('00000000-0000-0000-0000-000000000e01');
`;
const E1 = "00000000-0000-0000-0000-000000000e01", E2 = "00000000-0000-0000-0000-000000000e02", E3 = "00000000-0000-0000-0000-000000000e03";
let db: PGlite;
const lire = (f: string) => readFileSync(f, "utf8");
/** Exécute en tant qu'utilisateur connecté ; toute erreur annule la transaction. */
async function en<T>(uid: string, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`SELECT set_config('request.jwt.claim.sub',$1,true)`, [uid]);
    await tx.exec("SET LOCAL ROLE authenticated");
    return fn(tx);
  }) as Promise<T>;
}
const importer = (uid: string, lignes: unknown[]) => en(uid, async (tx) => (await tx.query<{ r: { creees: number; modifiees: number } }>(`SELECT public.personnel_import_appliquer($1::jsonb,'fictif.xlsx','abc') r`, [JSON.stringify(lignes)])).rows[0]!.r);

beforeAll(async () => {
  db = new PGlite(); await db.exec(SOCLE);
  await db.exec(lire("docs/propositions/personnel-import-a-approuver.sql"));
  await db.exec(lire("docs/propositions/charges-patronales-a-approuver.sql"));
  await db.exec(lire("docs/propositions/droits-fiches-personnel-etape-1.sql"));
}, 60000);
afterAll(async () => { await db.close(); });

describe("import du personnel (0169)", () => {
  it("applique une sélection en une fois et journalise avant / après", async () => {
    const r = await importer(ADMIN, [
      { employe_id: E2, avant: { taux_horaire_brut: null, statut_contrat: null }, apres: { taux_horaire_brut: 77.77, statut_contrat: "CDDU intermittent" } },
      { employe_id: null, avant: {}, apres: { nom: "NOUVEAU", prenom: "Denis", metier_principal_id: 1, statut_contrat: "CDDU intermittent", a_completer: true } },
    ]);
    expect(r).toMatchObject({ creees: 1, modifiees: 1 });
    const e = (await db.query<{ taux_horaire_brut: string; statut_contrat: string; type_contrat: string }>(`SELECT taux_horaire_brut,statut_contrat,type_contrat FROM employes WHERE id=$1`, [E2])).rows[0]!;
    expect(Number(e.taux_horaire_brut)).toBe(77.77); expect(e.statut_contrat).toBe("CDDU intermittent"); expect(e.type_contrat).toBe("Interim");
    const j = (await db.query<{ action: string; avant: Record<string, unknown>; apres: Record<string, unknown>; auteur: string }>(`SELECT action,avant,apres,auteur FROM employes_modifications_journal ORDER BY action`)).rows;
    expect(j.map((x) => x.action)).toEqual(["creation", "modification"]);
    expect(j[1]).toMatchObject({ avant: { taux_horaire_brut: null, statut_contrat: null }, apres: { taux_horaire_brut: 77.77 }, auteur: ADMIN });
  });
  it("refuse tout si une fiche a changé depuis l'aperçu", async () => {
    await expect(importer(ADMIN, [
      { employe_id: E3, avant: { poste_principal: null }, apres: { poste_principal: "Menuisier" } },
      { employe_id: E1, avant: { taux_horaire_brut: 1 }, apres: { taux_horaire_brut: 2 } },
    ])).rejects.toThrow(/FICHE_MODIFIEE_DEPUIS_APERCU/);
    expect((await db.query<{ poste_principal: string | null }>(`SELECT poste_principal FROM employes WHERE id=$1`, [E3])).rows[0]!.poste_principal).toBeNull();
  });
  it("refuse un non-admin et un champ hors liste", async () => {
    await expect(importer(CHEF, [{ employe_id: E3, avant: {}, apres: { poste_principal: "X" } }])).rejects.toThrow(/ACCES_REFUSE/);
    await expect(importer(ADMIN, [{ employe_id: E3, avant: {}, apres: { actif: false } }])).rejects.toThrow(/CHAMP_NON_AUTORISE/);
  });
  it("journal illisible pour un chef", async () => {
    expect((await en(CHEF, (tx) => tx.query(`SELECT 1 FROM employes_modifications_journal`))).rows).toHaveLength(0);
    expect((await en(ADMIN, (tx) => tx.query(`SELECT 1 FROM employes_modifications_journal`))).rows.length).toBeGreaterThan(0);
  });
});

describe("archivage (0169)", () => {
  const archiver = (uid: string, ids: string[], oui: boolean) => en(uid, async (tx) => (await tx.query<{ r: { fiches: number } }>(`SELECT public.personnel_archiver($1::uuid[],$2) r`, [ids, oui])).rows[0]!.r);
  it("refuse une fiche staffée", async () => { await expect(archiver(ADMIN, [E1, E2], true)).rejects.toThrow(/FICHE_STAFFEE_NON_ARCHIVABLE/); });
  it("archive puis restaure, avec journal", async () => {
    expect((await archiver(ADMIN, [E2], true)).fiches).toBe(1);
    expect((await db.query<{ actif: boolean }>(`SELECT actif FROM employes WHERE id=$1`, [E2])).rows[0]!.actif).toBe(false);
    expect((await archiver(ADMIN, [E2], false)).fiches).toBe(1);
    expect((await db.query<{ n: number }>(`SELECT count(*)::int n FROM employes_modifications_journal WHERE action IN ('archivage','restauration')`)).rows[0]!.n).toBe(2);
    await expect(archiver(CHEF, [E2], true)).rejects.toThrow(/ACCES_REFUSE/);
  });
});

describe("charges patronales (0170)", () => {
  it("une version non validée, 19 lignes à confirmer, AT/MP et mobilité vides, interrupteur coupé", async () => {
    const v = (await db.query<{ validee_expert_comptable: boolean }>(`SELECT validee_expert_comptable FROM charges_patronales_versions`)).rows;
    expect(v).toHaveLength(1); expect(v[0]!.validee_expert_comptable).toBe(false);
    const l = (await db.query<{ code: string; taux: string | null; a_confirmer: boolean }>(`SELECT code,taux,a_confirmer FROM charges_patronales_lignes`)).rows;
    expect(l).toHaveLength(19); expect(l.every((x) => x.a_confirmer)).toBe(true);
    expect(l.filter((x) => x.taux === null).map((x) => x.code).sort()).toEqual(["at_mp", "versement_mobilite"]);
    expect((await db.query<{ enabled_globally: boolean }>(`SELECT enabled_globally FROM feature_flags WHERE flag_key='taux_charge_calcule'`)).rows[0]!.enabled_globally).toBe(false);
  });
  it("lecture réservée aux admins", async () => {
    expect((await en(CHEF, (tx) => tx.query(`SELECT 1 FROM charges_patronales_lignes`))).rows).toHaveLength(0);
    expect((await en(ADMIN, (tx) => tx.query(`SELECT 1 FROM charges_patronales_lignes`))).rows).toHaveLength(19);
  });
});

describe("droits sur les fiches — étape 1", () => {
  it("un chef modifie les champs courants, même en renvoyant la rémunération inchangée", async () => {
    await en(CHEF, (tx) => tx.query(`UPDATE employes SET telephone='0600000000', taux_horaire_brut=99.99, forfait=false WHERE id=$1`, [E1]));
    expect((await db.query<{ telephone: string }>(`SELECT telephone FROM employes WHERE id=$1`, [E1])).rows[0]!.telephone).toBe("0600000000");
  });
  it("un chef ne change ni rémunération, ni contrat, ni adresse", async () => {
    await expect(en(CHEF, (tx) => tx.query(`UPDATE employes SET taux_horaire_brut=1 WHERE id=$1`, [E1]))).rejects.toThrow(/rémunération/);
    await expect(en(CHEF, (tx) => tx.query(`UPDATE employes SET forfait=true WHERE id=$1`, [E1]))).rejects.toThrow(/rémunération/);
    await expect(en(CHEF, (tx) => tx.query(`UPDATE employes SET statut_contrat='CDI' WHERE id=$1`, [E1]))).rejects.toThrow(/contrat/);
    await expect(en(CHEF, (tx) => tx.query(`UPDATE employes SET adresse='1 rue Fictive' WHERE id=$1`, [E1]))).rejects.toThrow(/adresse/);
  });
  it("un chef crée une fiche sans rémunération, jamais avec", async () => {
    await en(CHEF, (tx) => tx.query(`INSERT INTO employes(prenom,nom,metier_principal_id,type_contrat,agence_interim) VALUES('Eva','RENFORT',1,'Interim','Agence fictive')`));
    await expect(en(CHEF, (tx) => tx.query(`INSERT INTO employes(prenom,nom,metier_principal_id,taux_horaire_brut) VALUES('Fab','RENFORT',1,5)`))).rejects.toThrow(/rémunération/);
  });
  it("un admin modifie tout ; admin et RH lisent les rémunérations, pas le chef", async () => {
    await en(ADMIN, (tx) => tx.query(`UPDATE employes SET taux_horaire_brut=66.66, statut_contrat='CDI' WHERE id=$1`, [E3]));
    expect((await en(ADMIN, (tx) => tx.query(`SELECT * FROM public.employes_remuneration_lire()`))).rows.length).toBeGreaterThan(2);
    expect((await en(RH, (tx) => tx.query(`SELECT * FROM public.employes_remuneration_lire()`))).rows.length).toBeGreaterThan(2);
    await expect(en(CHEF, (tx) => tx.query(`SELECT * FROM public.employes_remuneration_lire()`))).rejects.toThrow(/ACCES_REFUSE/);
  });
});

describe("droits sur les fiches — étape 2 (après publication)", () => {
  it("plus personne ne lit les trois colonnes dans la table ; les autres restent lisibles", async () => {
    await db.exec(lire("docs/propositions/droits-fiches-personnel-etape-2-apres-publication.sql"));
    await expect(en(CHEF, (tx) => tx.query(`SELECT taux_horaire_brut FROM employes`))).rejects.toThrow(/permission denied/);
    await expect(en(CHEF, (tx) => tx.query(`SELECT forfait FROM employes`))).rejects.toThrow(/permission denied/);
    await expect(en(ADMIN, (tx) => tx.query(`SELECT * FROM employes`))).rejects.toThrow(/permission denied/);
    expect((await en(CHEF, (tx) => tx.query(`SELECT id,nom,prenom,statut_contrat,code_postal FROM employes`))).rows.length).toBeGreaterThan(2);
    expect((await en(CHEF, (tx) => tx.query(`UPDATE employes SET mobile='0700000000' WHERE id=$1 RETURNING id`, [E1]))).rows).toHaveLength(1);
    expect((await en(ADMIN, (tx) => tx.query(`SELECT * FROM public.employes_remuneration_lire()`))).rows.length).toBeGreaterThan(2);
  });
});

describe("lecture du barème par la RH (0172)", () => {
  it("la RH lit le barème comme les admins, sans pouvoir l'écrire ; le chef ne lit toujours rien", async () => {
    expect((await en(RH, (tx) => tx.query(`SELECT 1 FROM charges_patronales_lignes`))).rows).toHaveLength(0);
    await db.exec(lire("docs/propositions/bareme-charges-lecture-rh-a-approuver.sql"));
    expect((await en(RH, (tx) => tx.query(`SELECT 1 FROM charges_patronales_lignes`))).rows).toHaveLength(19);
    expect((await en(RH, (tx) => tx.query(`SELECT 1 FROM charges_patronales_versions`))).rows).toHaveLength(1);
    expect((await en(RH, (tx) => tx.query(`UPDATE charges_patronales_lignes SET taux = 99 RETURNING id`))).rows).toHaveLength(0);
    expect((await en(RH, (tx) => tx.query(`UPDATE charges_patronales_versions SET smic_horaire = 99 RETURNING id`))).rows).toHaveLength(0);
    expect((await en(RH, (tx) => tx.query(`DELETE FROM charges_patronales_lignes RETURNING id`))).rows).toHaveLength(0);
    await expect(en(RH, (tx) => tx.query(`INSERT INTO charges_patronales_lignes(version_id, organisme, code, libelle) SELECT id,'X','x','x' FROM charges_patronales_versions`))).rejects.toThrow();
    expect((await en(CHEF, (tx) => tx.query(`SELECT 1 FROM charges_patronales_lignes`))).rows).toHaveLength(0);
    expect((await en(ADMIN, (tx) => tx.query(`SELECT 1 FROM charges_patronales_lignes`))).rows).toHaveLength(19);
    expect((await db.query(`SELECT 1 FROM charges_patronales_lignes WHERE taux = 99`)).rows).toHaveLength(0);
  });
});

// Dernier bloc du fichier : il retire des droits de lecture, les essais précédents ne doivent pas s'exécuter après.
describe("droits des fiches, étape 2 (à appliquer après publication)", () => {
  it("plus personne ne lit les trois colonnes dans la table ; le reste fonctionne comme avant", async () => {
    await db.exec(lire("docs/propositions/droits-fiches-personnel-etape-2-apres-publication.sql"));
    for (const qui of [ADMIN, RH, CHEF]) {
      await expect(en(qui, (tx) => tx.query(`SELECT taux_horaire_brut FROM employes`))).rejects.toThrow(/permission denied/);
      await expect(en(qui, (tx) => tx.query(`SELECT forfait FROM employes`))).rejects.toThrow(/permission denied/);
      await expect(en(qui, (tx) => tx.query(`SELECT * FROM employes`))).rejects.toThrow(/permission denied/);
    }
    // Lecture des autres champs, pour tous ceux qui lisaient déjà les fiches.
    expect((await en(CHEF, (tx) => tx.query(`SELECT id,nom,prenom,type_contrat,statut_contrat,date_naissance,adresse,code_postal,ville,a_completer,matricule_silae FROM employes`))).rows.length).toBeGreaterThan(2);
    // Admin et RH : rémunérations par la fonction dédiée ; refus pour le chef.
    expect((await en(ADMIN, (tx) => tx.query(`SELECT * FROM public.employes_remuneration_lire()`))).rows.length).toBeGreaterThan(2);
    expect((await en(RH, (tx) => tx.query(`SELECT * FROM public.employes_remuneration_lire()`))).rows.length).toBeGreaterThan(2);
    await expect(en(CHEF, (tx) => tx.query(`SELECT * FROM public.employes_remuneration_lire()`))).rejects.toThrow(/ACCES_REFUSE/);
    // Écritures inchangées : le chef modifie un champ libre, l'admin enregistre un taux et crée une fiche, l'import fonctionne.
    expect((await en(CHEF, (tx) => tx.query(`UPDATE employes SET mobile='0711111111' WHERE id=$1 RETURNING id`, [E1]))).rows).toHaveLength(1);
    expect((await en(ADMIN, (tx) => tx.query(`UPDATE employes SET taux_horaire_brut=66.66, forfait=true WHERE id=$1 RETURNING id`, [E3]))).rows).toHaveLength(1);
    expect((await en(ADMIN, (tx) => tx.query(`INSERT INTO employes(nom,prenom,metier_principal_id,taux_horaire_brut) VALUES ('ETAPE','Deux',1,55.55) RETURNING id`))).rows).toHaveLength(1);
    const r = await importer(ADMIN, [{ employe_id: E3, avant: { taux_horaire_brut: 66.66 }, apres: { taux_horaire_brut: 44.44 } }]);
    expect(r).toMatchObject({ modifiees: 1 });
    expect((await en(ADMIN, (tx) => tx.query(`SELECT public.personnel_archiver(ARRAY[$1]::uuid[], true)`, [E2]))).rows).toHaveLength(1);
  });
});
