// Banc jetable (PGlite) du lot 2.28 : la chaîne du lot 2.26, ce que la vraie base a en plus (lu le 1er janvier 2027),
// les deux propositions appliquées telles quelles, puis des personnes et des chantiers inventés.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { monterBase } from "../../hors-ligne/__tests__/banc-chaine";

export const PROPOSITION_1 = readFileSync("docs/propositions/hors-ligne-1-a-approuver.sql", "utf8");
export const PROPOSITION_2 = readFileSync("docs/propositions/hors-ligne-2-a-approuver.sql", "utf8");

export const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const ADMIN = u(1),
  BE = u(2),
  PROJET = u(3),
  LOGIS = u(4),
  NINA = u(5),
  TECH = u(6);
export const E = {
  admin: u(201),
  be: u(202),
  projet: u(203),
  logis: u(204),
  nina: u(205),
  tech: u(206),
  yann: u(207),
  karim: u(208),
};
export const PLATEAU = u(100),
  VITRINE = u(101),
  ARCHIVE = u(102);
export const ETAPE_MONTAGE = u(400),
  ETAPE_VITRINE = u(401);
export const JETON = "a".repeat(64),
  JETON_YANN = "b".repeat(64),
  JETON_KARIM = "c".repeat(64),
  JETON_REFUSE = "d".repeat(64),
  JETON_INCONNU = "e".repeat(64);
export const hash = (j: string) => createHash("sha256").update(j).digest("hex");

/** Ce que la vraie base a et que la chaîne d'essai n'a pas. */
const COMPLEMENTS = `
  ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'mission_probleme';
  ALTER TABLE public.affaire_documents ADD COLUMN IF NOT EXISTS taille_bytes bigint NOT NULL DEFAULT 1000,
    ADD COLUMN IF NOT EXISTS empreinte_sha256 text, ADD COLUMN IF NOT EXISTS mission_phase text, ADD COLUMN IF NOT EXISTS description text;
  ALTER TABLE storage.objects ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN IF NOT EXISTS metadata jsonb, ADD COLUMN IF NOT EXISTS version text;
  CREATE TABLE IF NOT EXISTS public.fabrication_objets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid, respo_fab_id uuid);
  ALTER TABLE public.affaire_equipe ADD COLUMN IF NOT EXISTS removed_at timestamptz;
  CREATE OR REPLACE FUNCTION public.user_has_affaire_access(_affaire_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
    $$ SELECT EXISTS (SELECT 1 FROM public.assignations a JOIN public.employes e ON e.id = a.employe_id WHERE a.affaire_id = _affaire_id AND e.profile_id = auth.uid()) $$;
  CREATE OR REPLACE FUNCTION public.user_is_mentioned_on_affaire(_affaire_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
    $$ SELECT EXISTS (SELECT 1 FROM public.affaire_commentaires c WHERE c.affaire_id = _affaire_id AND auth.uid() = ANY (c.mentions)) $$;
  CREATE TRIGGER trg_etapes_log_updated BEFORE UPDATE ON public.affaire_etapes_logistiques FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  DELETE FROM public.role_capabilities WHERE capability IN ('section.affaires','logistique.etape.edit','logistique.planning.view','section.pipeline_opportunites');
  INSERT INTO public.role_capabilities(role,capability,granted,scope) VALUES
    ('admin','section.affaires',true,'all'),('chef_chantier','section.affaires',true,'all'),('bureau_etude','section.affaires',true,'metier'),
    ('logistique','section.affaires',true,'own'),('atelier_chef','section.affaires',true,'metier'),
    ('admin','logistique.etape.edit',true,'all'),('chef_chantier','logistique.etape.edit',true,'all'),('logistique','logistique.etape.edit',true,'all'),
    ('bureau_etude','logistique.etape.edit',true,'all'),
    ('admin','logistique.planning.view',true,'all'),('logistique','logistique.planning.view',true,'all'),('chef_chantier','logistique.planning.view',true,'all');
`;

export async function monterChantier(
  db: PGlite,
  { sansSql2 = false }: { sansSql2?: boolean } = {},
) {
  await monterBase(db);
  await db.exec("ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'chef_pose'");
  await db.exec(COMPLEMENTS);
  await db.exec(PROPOSITION_1);
  if (!sansSql2) await db.exec(PROPOSITION_2);
}

const aujourdhui = async (db: PGlite) =>
  (await db.query<{ d: string }>("SELECT public.heures_int_aujourdhui()::text d")).rows[0]!.d;
export const plusJours = (jour: string, n: number) =>
  new Date(Date.parse(`${jour}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Des personnes, des chantiers et des documents inventés. Nina et Yann montent le Plateau ; Karim la Vitrine. */
export async function semer(db: PGlite) {
  const jour = await aujourdhui(db);
  const comptes = [ADMIN, BE, PROJET, LOGIS, NINA, TECH];
  await db.exec(`
    INSERT INTO metiers(id,libelle,code,ordre) VALUES (1,'Construction','construction',1) ON CONFLICT DO NOTHING;
    INSERT INTO user_roles(user_id,role) VALUES ('${ADMIN}','admin'),('${BE}','bureau_etude'),('${PROJET}','chef_chantier'),
      ('${LOGIS}','logistique'),('${NINA}','employe'),('${TECH}','employe');
    INSERT INTO profiles(id,full_name) SELECT x::uuid,'Compte fictif' FROM unnest(ARRAY['${comptes.join("','")}']) x;
    INSERT INTO affaires(id,numero,nom,phase,statut,lieu,acces_livraison,code_acces,contact_site_nom,contact_site_tel,consignes_tenue) VALUES
      ('${PLATEAU}','7014','Plateau fictif','signe','en_cours','12 rue Inventée, Paris','Quai B','4521','Rose Imaginée','0612345678','Tenue noire'),
      ('${VITRINE}','7015','Vitrine fictive','signe','en_cours','3 rue Imaginée, Paris',NULL,NULL,NULL,NULL,NULL),
      ('${ARCHIVE}','7016','Ancien fictif','signe','en_cours','1 rue Passée, Paris',NULL,NULL,NULL,NULL,NULL);
    INSERT INTO employes(id,profile_id,prenom,nom,metier_principal_id,type_contrat,telephone) VALUES
      ('${E.admin}','${ADMIN}','Ada','Admin',NULL,'CDI','0600000001'),('${E.be}','${BE}','Bea','Etude',NULL,'CDI','0600000002'),
      ('${E.projet}','${PROJET}','Paul','Projet',NULL,'CDI','0600000003'),('${E.logis}','${LOGIS}','Lou','Logistique',NULL,'CDI','0600000004'),
      ('${E.nina}','${NINA}','Nina','Peintre',1,'CDI','0600000005'),('${E.tech}','${TECH}','Tom','Technique',1,'CDI','0600000006'),
      ('${E.yann}',NULL,'Yann','Fictif',1,'Interim','0600000007'),('${E.karim}',NULL,'Karim','Inventé',1,'CDI','0600000008');
    -- Le bureau d'études lit l'affaire comme aujourd'hui (portée « métier » : responsable de fabrication).
    INSERT INTO fabrication_objets(affaire_id,respo_fab_id) VALUES ('${PLATEAU}','${BE}');
    INSERT INTO affaire_roles(affaire_id,role,employe_id) VALUES ('${PLATEAU}','responsable_projet','${E.projet}');
    UPDATE affaires SET chef_projet_id = '${PROJET}' WHERE id = '${PLATEAU}';
    INSERT INTO affaire_etapes_logistiques(id,affaire_id,type,date_debut,date_fin,heure_debut,heure_fin,statut,commentaire_equipe,note,lieu_libre,updated_at) VALUES
      ('${ETAPE_MONTAGE}','${PLATEAU}','montage','${jour}','${plusJours(jour, 1)}','08:00','17:00','valide','Entrer par le quai','NOTE INTERNE SECRETE',NULL,now()),
      ('${ETAPE_VITRINE}','${VITRINE}','montage','${jour}','${jour}','09:00','12:00','valide',NULL,NULL,NULL,now());
  `);
  for (const [i, [nom, jeton, employe, statut]] of (
    [
      ["Nina", JETON, E.nina, "confirme"],
      ["Yann", JETON_YANN, E.yann, "confirme"],
      ["Karim", JETON_KARIM, E.karim, "confirme"],
      ["Refuse", JETON_REFUSE, E.logis, "refuse"],
    ] as const
  ).entries())
    await db.exec(`
      INSERT INTO dispos_intervenants(id,prenom,nom,telephone,employe_id,jeton_hash) VALUES ('${u(300 + i)}','${nom}','Fictif','06${String(i + 1).repeat(8)}','${employe}','${hash(jeton)}');
      INSERT INTO heures_telephones(intervenant_id,jeton_hash,statut,demande_le) VALUES ('${u(300 + i)}','${hash(jeton)}','${statut}',now());`);
  for (const [employe, affaire, etape, d] of [
    [E.nina, PLATEAU, ETAPE_MONTAGE, jour],
    [E.nina, PLATEAU, ETAPE_MONTAGE, plusJours(jour, 1)],
    [E.yann, PLATEAU, ETAPE_MONTAGE, jour],
    [E.karim, VITRINE, ETAPE_VITRINE, jour],
    [E.logis, PLATEAU, ETAPE_MONTAGE, jour],
  ] as const)
    await affecter(db, employe, affaire, etape, d);
  await db.exec("UPDATE heures_options SET valeur = 'ouvert' WHERE cle = 'hors_ligne'");
  return jour;
}
export const affecter = (
  db: PGlite,
  employe: string,
  affaire: string,
  etape: string | null,
  jour: string,
) =>
  db.exec(`INSERT INTO assignations(employe_id,affaire_id,metier_id,date,demi_journee,heures,terrain,etape_logistique_id)
    VALUES ('${employe}','${affaire}',1,'${jour}','JOURNEE',0,true,${etape ? `'${etape}'` : "NULL"})`);

/** Un document et son fichier dans le stockage. */
export async function deposer(
  db: PGlite,
  id: string,
  affaire: string,
  categorie: string | null,
  options: { nom?: string; mime?: string } = {},
) {
  const mime = options.mime ?? "application/pdf";
  const chemin = `${affaire}/${id}.pdf`;
  await db.exec(`
    INSERT INTO storage.objects(bucket_id,name,metadata,version) VALUES ('affaires-photos','${chemin}','{"eTag":"v1","size":1000}','1');
    INSERT INTO affaire_documents(id,affaire_id,filename,categorie,storage_path,mime_type,uploaded_by)
      VALUES ('${id}','${affaire}','${options.nom ?? `doc-${id.slice(-3)}.pdf`}',${categorie ? `'${categorie}'` : "NULL"},'${chemin}','${mime}','${ADMIN}');`);
  return chemin;
}
