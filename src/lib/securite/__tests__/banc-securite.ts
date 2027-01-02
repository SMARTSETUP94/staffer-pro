// Banc jetable (PGlite) du lot 2.35 : la chaîne des heures jusqu'à « Mon planning », ce que la vraie base a en plus
// pour la sécurité, puis des personnes et des chantiers inventés.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { monterBase } from "../../hors-ligne/__tests__/banc-chaine";

export const PROPOSITION = readFileSync("docs/propositions/securite-a-approuver.sql", "utf8");
export const RETOUR = PROPOSITION.split("\n")
  .filter((l) => l.startsWith("--RETOUR"))
  .map((l) => l.slice("--RETOUR ".length))
  .join("\n");

export const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const ADMIN = u(1), RH = u(2), LOGIS = u(3), CHEF_ATELIER = u(4), CHEF = u(5), MILA = u(6), SALARIE = u(7), TABLETTE = u(8), COUPE = u(9);
export const E = { admin: u(201), rh: u(202), logis: u(203), atelier: u(204), chef: u(205), mila: u(206), salarie: u(207), yann: u(208), karim: u(209) };
export const C6101 = u(100), C6102 = u(101), SANS_ADRESSE = u(102);
export const ETAPE_MONTAGE = u(400), ETAPE_VITRINE = u(401), ETAPE_NUE = u(402);
export const JETON_YANN = "a".repeat(64), JETON_KARIM = "b".repeat(64), JETON_REFUSE = "c".repeat(64);
export const POSTE = u(500);
export const EMPREINTE = "f".repeat(64);
export const hash = (j: string) => createHash("sha256").update(j).digest("hex");

const COMPLEMENTS = `
  ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'system';
  ALTER TABLE public.capabilities ADD COLUMN IF NOT EXISTS label text, ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS category text, ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
  CREATE UNIQUE INDEX IF NOT EXISTS banc_capabilities_cle ON public.capabilities(key);
  CREATE UNIQUE INDEX IF NOT EXISTS banc_role_capabilities_cle ON public.role_capabilities(role, capability);
  ALTER TABLE public.affaire_documents ADD COLUMN IF NOT EXISTS taille_bytes bigint NOT NULL DEFAULT 1000,
    ADD COLUMN IF NOT EXISTS description text, ADD COLUMN IF NOT EXISTS prise_le date, ADD COLUMN IF NOT EXISTS nom_lisible text,
    ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
  ALTER TABLE public.affaire_documents ADD CONSTRAINT banc_categorie CHECK (categorie IS NULL OR categorie IN ('plan','logistique','autre','incident'));
  ALTER TABLE public.affaire_equipe ADD COLUMN IF NOT EXISTS removed_at timestamptz;
  CREATE OR REPLACE FUNCTION public.user_has_affaire_access(_affaire_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
    $$ SELECT EXISTS (SELECT 1 FROM public.assignations a JOIN public.employes e ON e.id = a.employe_id WHERE a.affaire_id = _affaire_id AND e.profile_id = auth.uid()) $$;
  CREATE OR REPLACE FUNCTION public.user_is_mentioned_on_affaire(_affaire_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  -- Les écrans d'atelier : la vraie fonction vérifie la session et lève 42501 ; le banc fait pareil sur une table.
  CREATE TABLE public.fabrication_ecran_postes(id uuid PRIMARY KEY, libelle text NOT NULL);
  CREATE TABLE public.banc_sessions(empreinte text PRIMARY KEY, poste_id uuid NOT NULL);
  CREATE FUNCTION public.fabrication_ecran_session(_empreinte text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
  DECLARE v uuid;
  BEGIN
    SELECT poste_id INTO v FROM public.banc_sessions WHERE empreinte = _empreinte;
    IF v IS NULL THEN RAISE EXCEPTION 'Session écran refusée' USING ERRCODE = '42501'; END IF;
    RETURN jsonb_build_object('poste_id', v, 'vue', 'poste');
  END $$;
  REVOKE ALL ON FUNCTION public.fabrication_ecran_session(text) FROM PUBLIC, anon, authenticated;
  DELETE FROM public.role_capabilities WHERE capability IN ('section.affaires','logistique.etape.edit','affaires.edit');
  INSERT INTO public.role_capabilities(role,capability,granted,scope) VALUES
    ('admin','section.affaires',true,'all'),('chef_chantier','section.affaires',true,'all'),('logistique','section.affaires',true,'all'),
    ('admin','logistique.etape.edit',true,'all'),('logistique','logistique.etape.edit',true,'all'),
    ('admin','affaires.edit',true,'all');
`;

export async function monterSecurite(db: PGlite) {
  await monterBase(db);
  await db.exec(COMPLEMENTS);
}

export const plusJours = (jour: string, n: number) => new Date(Date.parse(`${jour}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const aujourdhui = async (db: PGlite) => (await db.query<{ d: string }>("SELECT public.heures_int_aujourdhui()::text d")).rows[0]!.d;

export const affecter = (db: PGlite, employe: string, affaire: string, jour: string, { etape = null as string | null, chef = false, atelier = false } = {}) =>
  db.exec(`INSERT INTO assignations(employe_id,affaire_id,metier_id,date,demi_journee,heures,terrain,etape_logistique_id,role_terrain,pole_planning)
    VALUES ('${employe}','${affaire}',1,'${jour}','JOURNEE',0,true,${etape ? `'${etape}'` : "NULL"},'${chef ? "chef_equipe" : "equipier"}',${atelier ? "'atelier'" : "NULL"})`);

/**
 * Mila (compte, sans rôle particulier) et Yann (téléphone) montent le 6101, Yann en chef d'équipe ; Mila passe aussi sur le
 * 6102 ; Karim (téléphone) est sur un chantier sans adresse. Paul est chef d'atelier.
 */
export async function semer(db: PGlite) {
  const jour = await aujourdhui(db);
  const comptes: [string, string, string][] = [
    [ADMIN, "admin", "Gabin Fictif"], [RH, "rh", "Sami Rh"], [LOGIS, "logistique", "Lou Logistique"], [CHEF_ATELIER, "atelier_chef", "Paul Atelier"],
    [CHEF, "chef_chantier", "Nora Chef"], [MILA, "employe", "Mila Inventée"], [SALARIE, "employe", "Max Salarié"], [TABLETTE, "ecran_atelier", "Tablette"],
  ];
  await db.exec(`
    INSERT INTO metiers(id,libelle,code,ordre) VALUES (1,'Menuiserie','construction',1), (2,'Métallerie','metallerie',2) ON CONFLICT DO NOTHING;
    INSERT INTO user_roles(user_id,role,status) VALUES ${comptes.map(([i, r]) => `('${i}','${r}','actif')`).join(",")}, ('${COUPE}','admin','desactive');
    INSERT INTO profiles(id,full_name) VALUES ${comptes.map(([i, , n]) => `('${i}','${n}')`).join(",")} ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name;
    INSERT INTO affaires(id,numero,nom,phase,statut,lieu,acces_livraison,code_acces) VALUES
      ('${C6101}','6101','Stand inventé','signe','en_cours','12 rue Inventée, Paris','Quai B, 3e étage','4521'),
      ('${C6102}','6102','Vitrine inventée','signe','en_cours','3 rue Imaginée, Paris',NULL,NULL),
      ('${SANS_ADRESSE}','6103','Salon inventé','signe','en_cours',NULL,NULL,NULL);
    INSERT INTO employes(id,profile_id,prenom,nom,metier_principal_id,type_contrat,telephone) VALUES
      ('${E.admin}','${ADMIN}','Gabin','Fictif',NULL,'CDI','0600000001'), ('${E.rh}','${RH}','Sami','Rh',NULL,'CDI','0600000002'),
      ('${E.logis}','${LOGIS}','Lou','Logistique',NULL,'CDI','0600000003'), ('${E.atelier}','${CHEF_ATELIER}','Paul','Atelier',1,'CDI','0600000004'),
      ('${E.chef}','${CHEF}','Nora','Chef',NULL,'CDI','0600000005'), ('${E.mila}','${MILA}','Mila','Inventée',1,'CDI','0600000006'),
      ('${E.salarie}','${SALARIE}','Max','Salarié',1,'CDI','0600000007'),
      ('${E.yann}',NULL,'Yann','Fictif',1,'Interim','0600000008'), ('${E.karim}',NULL,'Karim','Inventé',1,'Interim','0600000009');
    INSERT INTO affaire_etapes_logistiques(id,affaire_id,type,date_debut,date_fin,heure_debut,heure_fin,statut,updated_at) VALUES
      ('${ETAPE_MONTAGE}','${C6101}','montage','${jour}','${plusJours(jour, 1)}','08:00','17:00','valide',now()),
      ('${ETAPE_VITRINE}','${C6102}','montage','${jour}','${jour}','14:00','18:00','valide',now()),
      ('${ETAPE_NUE}','${SANS_ADRESSE}','montage','${jour}','${jour}','09:00','12:00','valide',now());
    INSERT INTO lieux(type,adresse_complete,actif) VALUES ('atelier','8 avenue Fictive, 94400 Vitry',true);
    INSERT INTO heures_chefs(perimetre,metier_id,employe_id) VALUES ('atelier',1,'${E.atelier}');
    INSERT INTO fabrication_ecran_postes VALUES ('${POSTE}','Menuiserie');
    INSERT INTO banc_sessions VALUES ('${EMPREINTE}','${POSTE}');
  `);
  for (const [i, [nom, jeton, employe, statut]] of ([["Yann", JETON_YANN, E.yann, "confirme"], ["Karim", JETON_KARIM, E.karim, "confirme"], ["Max", JETON_REFUSE, E.salarie, "refuse"]] as const).entries())
    await db.exec(`
      INSERT INTO dispos_intervenants(id,prenom,nom,telephone,employe_id,jeton_hash) VALUES ('${u(300 + i)}','${nom}','Fictif','07${String(i + 1).repeat(8)}','${employe}','${hash(jeton)}');
      INSERT INTO heures_telephones(intervenant_id,jeton_hash,statut,demande_le) VALUES ('${u(300 + i)}','${hash(jeton)}','${statut}',now());`);
  await affecter(db, E.mila, C6101, jour, { etape: ETAPE_MONTAGE });
  await affecter(db, E.mila, C6102, jour, { etape: ETAPE_VITRINE });
  await affecter(db, E.yann, C6101, jour, { etape: ETAPE_MONTAGE, chef: true });
  await affecter(db, E.karim, SANS_ADRESSE, jour, { etape: ETAPE_NUE });
  return jour;
}
