// Banc jetable (PGlite) du lot 2.36 : la chaîne des heures jusqu'à « Mon planning », ce que la vraie base a en plus pour
// les étapes (droits, règles de la table, fonction de modification), puis des personnes et un chantier inventés.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { monterBase } from "../../hors-ligne/__tests__/banc-chaine";

export const PROPOSITION = readFileSync("docs/propositions/etape-complete-a-approuver.sql", "utf8");
export const RETOUR = PROPOSITION.split("\n")
  .filter((l) => l.startsWith("--RETOUR "))
  .map((l) => l.slice("--RETOUR ".length))
  .join("\n");

const MODIFIER = /CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?app_modifier_etape_logistique\b.*?AS (\$\w*\$).*?\1[^;]*;/s.exec(
  readFileSync("drizzle/migrations/0097_qualite_colonnes_et_planning_etape4.sql", "utf8"),
)![0];

export const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const ADMIN = u(1), LOGIS = u(2), CHEF = u(3), COMMERCIAL = u(4), MILA = u(5), NOE = u(6), TABLETTE = u(7), COUPE = u(8), CHEF_PARTI = u(9);
export const E = { admin: u(201), logis: u(202), chef: u(203), commercial: u(204), mila: u(205), noe: u(206), yann: u(207) };
export const C6101 = u(100), C6102 = u(101);
export const MONTAGE = u(400), LIVRAISON = u(401), ANNULEE = u(402), AILLEURS = u(403);
export const PLATEAU = u(500), CLOISON = u(501), GROUPE = u(502);
export const CAMION = u(600), CONTACT = u(700), DOC_ARRETE = u(800), DOC_BILLET = u(801), DOC_AUTRE = u(802);
export const JETON_YANN = "a".repeat(64), JETON_KARIM = "b".repeat(64);
export const hash = (j: string) => createHash("sha256").update(j).digest("hex");

const COMPLEMENTS = `
  ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'system';
  ALTER TABLE public.capabilities ADD COLUMN IF NOT EXISTS label text, ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS category text, ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
  CREATE UNIQUE INDEX IF NOT EXISTS banc_capabilities_cle ON public.capabilities(key);
  CREATE UNIQUE INDEX IF NOT EXISTS banc_role_capabilities_cle ON public.role_capabilities(role, capability);
  ALTER TABLE public.contacts_logistiques ADD COLUMN IF NOT EXISTS fonction text, ADD COLUMN IF NOT EXISTS email text, ADD COLUMN IF NOT EXISTS societe text,
    ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
  ALTER TABLE public.contacts_logistiques ALTER COLUMN id SET DEFAULT gen_random_uuid(), ALTER COLUMN actif SET DEFAULT true;
  ALTER TABLE public.affaire_documents ALTER COLUMN id SET DEFAULT gen_random_uuid(), ALTER COLUMN uploaded_at SET DEFAULT now();
  ALTER TABLE public.vehicules ADD COLUMN IF NOT EXISTS immatriculation text, ADD COLUMN IF NOT EXISTS actif boolean NOT NULL DEFAULT true;
  ALTER TABLE public.affaire_etapes_logistiques ALTER COLUMN statut SET DEFAULT 'valide', ALTER COLUMN updated_at SET DEFAULT now();
  CREATE OR REPLACE FUNCTION public.user_has_affaire_access(_affaire_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
    $$ SELECT EXISTS (SELECT 1 FROM public.assignations a JOIN public.employes e ON e.id = a.employe_id WHERE a.affaire_id = _affaire_id AND e.profile_id = auth.uid()) $$;
  ALTER TABLE public.affaire_etapes_logistiques ENABLE ROW LEVEL SECURITY;
  CREATE POLICY etapes_log_select ON public.affaire_etapes_logistiques FOR SELECT TO authenticated USING (public.user_has_cap('logistique.planning.view'));
  CREATE POLICY etapes_log_insert ON public.affaire_etapes_logistiques FOR INSERT TO authenticated WITH CHECK (public.user_has_cap('logistique.etape.edit') AND (public.user_cap_scope('logistique.etape.edit') = 'all' OR public.user_has_affaire_access(affaire_id)));
  CREATE POLICY etapes_log_update ON public.affaire_etapes_logistiques FOR UPDATE TO authenticated USING (public.user_has_cap('logistique.etape.edit') AND (public.user_cap_scope('logistique.etape.edit') = 'all' OR public.user_has_affaire_access(affaire_id))) WITH CHECK (public.user_has_cap('logistique.etape.edit') AND (public.user_cap_scope('logistique.etape.edit') = 'all' OR public.user_has_affaire_access(affaire_id)));
  GRANT SELECT, INSERT, UPDATE ON public.affaire_etapes_logistiques, public.contacts_logistiques TO authenticated;
  ALTER TABLE public.contacts_logistiques ENABLE ROW LEVEL SECURITY;
  CREATE POLICY contacts_log_select ON public.contacts_logistiques FOR SELECT TO authenticated USING (public.user_has_cap('logistique.planning.view'));
  CREATE POLICY contacts_log_write ON public.contacts_logistiques FOR ALL TO authenticated USING (public.user_has_cap('logistique.etape.edit')) WITH CHECK (public.user_has_cap('logistique.etape.edit'));
  GRANT SELECT ON public.contacts_logistiques TO authenticated;
  DELETE FROM public.role_capabilities WHERE capability IN ('logistique.etape.edit','logistique.planning.view');
  INSERT INTO public.role_capabilities(role,capability,granted,scope) VALUES
    ('admin','logistique.etape.edit',true,'all'),('logistique','logistique.etape.edit',true,'all'),('chef_chantier','logistique.etape.edit',true,'team'),
    ('admin','logistique.planning.view',true,'all'),('logistique','logistique.planning.view',true,'all'),('chef_chantier','logistique.planning.view',true,'all'),
    ('commercial','logistique.planning.view',true,'all');
`;

export async function monterEtape(db: PGlite) {
  await monterBase(db);
  await db.exec(COMPLEMENTS);
  await db.exec(MODIFIER);
  await db.exec("GRANT EXECUTE ON FUNCTION public.app_modifier_etape_logistique(uuid,jsonb) TO authenticated");
}

export const plusJours = (jour: string, n: number) => new Date(Date.parse(`${jour}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const aujourdhui = async (db: PGlite) => (await db.query<{ d: string }>("SELECT public.heures_int_aujourdhui()::text d")).rows[0]!.d;

export const affecter = (db: PGlite, employe: string, affaire: string, jour: string, etape: string) =>
  db.exec(`INSERT INTO assignations(employe_id,affaire_id,metier_id,date,demi_journee,heures,terrain,etape_logistique_id,role_terrain)
    VALUES ('${employe}','${affaire}',1,'${jour}','JOURNEE',0,true,'${etape}','equipier')`);

/**
 * Le 6101 : montage demain (Mila, compte sans droit au planning, et Yann, téléphone accepté), livraison dans quatre
 * jours, une étape annulée. Nora, chef d'équipe, ne modifie que ses chantiers (elle est sur le 6101).
 */
export async function semer(db: PGlite) {
  const jour = await aujourdhui(db);
  const comptes: [string, string, string][] = [
    [ADMIN, "admin", "actif"], [LOGIS, "logistique", "actif"], [CHEF, "chef_chantier", "actif"], [COMMERCIAL, "commercial", "actif"],
    [MILA, "employe", "actif"], [NOE, "employe", "actif"], [TABLETTE, "ecran_atelier", "actif"], [COUPE, "logistique", "desactive"], [CHEF_PARTI, "chef_chantier", "actif"],
  ];
  await db.exec(`
    INSERT INTO metiers(id,libelle,code,ordre) VALUES (1,'Menuiserie','construction',1) ON CONFLICT DO NOTHING;
    INSERT INTO user_roles(user_id,role,status) VALUES ${comptes.map(([i, r, s]) => `('${i}','${r}','${s}')`).join(",")};
    INSERT INTO profiles(id,full_name) SELECT x::uuid, 'Compte ' || right(x,1) FROM unnest(ARRAY['${comptes.map(([i]) => i).join("','")}']) x ON CONFLICT DO NOTHING;
    INSERT INTO employes(id,prenom,nom,profile_id,actif,metier_principal_id,type_contrat) VALUES
      ('${E.admin}','Gabin','Fictif','${ADMIN}',true,1,'CDI'), ('${E.logis}','Lou','Logistique','${LOGIS}',true,1,'CDI'),
      ('${E.chef}','Nora','Chef','${CHEF}',true,1,'CDI'), ('${E.mila}','Mila','Inventée','${MILA}',true,1,'CDI'),
      ('${E.noe}','Noé','Ailleurs','${NOE}',true,1,'CDI'), ('${E.yann}','Yann','Fictif',NULL,true,1,'Interim');
    INSERT INTO clients(id,nom,nom_normalise) VALUES ('${u(90)}','Maison Inventée','maison inventee') ON CONFLICT DO NOTHING;
    INSERT INTO affaires(id,numero,nom,client,client_id,phase,statut,lieu,charge_affaires_id) VALUES
      ('${C6101}','6101','Stand Démo','Maison Inventée','${u(90)}','signe','en_cours','1 rue Inventée, Paris','${COMMERCIAL}'),
      ('${C6102}','6102','Vitrine Démo','Maison Inventée','${u(90)}','signe','en_cours','2 rue Inventée, Paris',NULL);
    INSERT INTO vehicules(id,nom) VALUES ('${CAMION}','Camion 20 m3');
    INSERT INTO contacts_logistiques(id,nom,telephone,fonction) VALUES ('${CONTACT}','Rosa Gardienne','06 11 22 33 44','Gardienne');
    INSERT INTO affaire_etapes_logistiques(id,affaire_id,type,date_debut,date_fin,heure_debut) VALUES
      ('${MONTAGE}','${C6101}','montage','${plusJours(jour, 1)}',NULL,'07:00'),
      ('${LIVRAISON}','${C6101}','livraison','${plusJours(jour, 4)}',NULL,NULL),
      ('${ANNULEE}','${C6101}','demontage','${plusJours(jour, 5)}',NULL,NULL),
      ('${AILLEURS}','${C6102}','montage','${plusJours(jour, 2)}',NULL,NULL);
    UPDATE affaire_etapes_logistiques SET statut='annule' WHERE id='${ANNULEE}';
    INSERT INTO affaire_documents(id,affaire_id,filename,storage_path,mime_type) VALUES
      ('${DOC_ARRETE}','${C6101}','arrete.pdf','${C6101}/arrete.pdf','application/pdf'), ('${DOC_BILLET}','${C6101}','billet.pdf','${C6101}/billet.pdf','application/pdf'),
      ('${DOC_AUTRE}','${C6102}','autre.pdf','${C6102}/autre.pdf','application/pdf');
    INSERT INTO dispos_intervenants(id,prenom,nom,telephone,jeton_hash,employe_id) VALUES
      ('${u(301)}','Yann','Fictif','0600000001','${hash(JETON_YANN)}','${E.yann}'), ('${u(302)}','Karim','Nonrelié','0600000002','${hash(JETON_KARIM)}',NULL);
    INSERT INTO heures_telephones(intervenant_id,jeton_hash,statut) VALUES ('${u(301)}','${hash(JETON_YANN)}','confirme');
  `);
  await db.query(
    "INSERT INTO fabrication_pieces(id,affaire_id,code,nom,quantite,est_groupe,ordre,cree_par) VALUES ($1,$4,'A1','Plateau',4,false,1,$5),($2,$4,'B1','Cloison',2,false,2,$5),($3,$4,'G','Ensemble',1,true,0,$5)",
    [PLATEAU, CLOISON, GROUPE, C6101, ADMIN],
  );
  await affecter(db, E.mila, C6101, plusJours(jour, 1), MONTAGE);
  await affecter(db, E.yann, C6101, plusJours(jour, 1), MONTAGE);
  await affecter(db, E.chef, C6101, plusJours(jour, 1), MONTAGE);
  return jour;
}
