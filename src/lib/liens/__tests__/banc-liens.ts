/* eslint-disable @typescript-eslint/no-explicit-any -- Banc d'essai : réponses JSON libres. */
// Banc jetable du lot 2.30 : PostgreSQL en mémoire (PGlite), les seules tables existantes que la proposition lit (mêmes
// colonnes que la vraie base, lues le 2 janvier 2027), la proposition appliquée telle quelle, puis des données inventées.
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";

export const PROPOSITION = readFileSync("docs/propositions/liens-externes-a-approuver.sql", "utf8");
export const RETOUR = PROPOSITION.split("\n")
  .filter((l) => l.startsWith("--RETOUR "))
  .map((l) => l.slice("--RETOUR ".length))
  .join("\n");

export const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const ADMIN = u(1),
  CHARGE = u(2),
  CHEF = u(3),
  BE = u(4),
  COMPTABLE = u(5),
  ATELIER = u(6),
  ATELIER_CHEF = u(7),
  INTERMITTENT = u(8),
  AUTRE = u(9),
  CHEF_PAR_ROLE = u(10),
  ECRAN = u(11);
export const AFFAIRE = u(100),
  VOISINE = u(101),
  ARCHIVE = u(102);
export const CLIENT = u(200);
export const DEVIS = u(300);
export const DOC = {
  plan: u(401),
  brief: u(402),
  sans: u(403),
  devis: u(404),
  offre: u(405),
  bon: u(406),
  voisin: u(407),
  facture: u(408),
};
export const COMMANDE = u(500);
export const hash = (t: string | Uint8Array) => createHash("sha256").update(t).digest("hex");
export const jeton = () => hash(randomUUID());

const SOCLE = `
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
-- Comme sur la vraie base : tout objet neuf de public est ouvert par défaut ; la proposition doit le refermer.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
CREATE TYPE public.app_role AS ENUM ('admin','chef_chantier','employe','rh','commercial','bureau_etude','atelier_chef','atelier_metier','logistique','poseur','chef_pose','ecran_atelier','comptable');
CREATE TYPE public.projet_role AS ENUM ('charge_affaires','concepteur','responsable_projet');
CREATE TYPE public.notification_type AS ENUM ('system');
CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text);
CREATE TABLE public.affaires (id uuid PRIMARY KEY, numero text, nom text, lieu text, client_id uuid, charge_affaires_id uuid, chef_projet_id uuid, archived_at timestamptz);
CREATE TABLE public.employes (id uuid PRIMARY KEY, profile_id uuid);
CREATE TABLE public.affaire_roles (affaire_id uuid, role public.projet_role, employe_id uuid);
CREATE TABLE public.user_roles (user_id uuid, role public.app_role);
CREATE TABLE public.role_capabilities (role public.app_role, capability text, granted boolean NOT NULL DEFAULT true, scope text DEFAULT 'all');
CREATE TABLE public.affaire_documents (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid, storage_path text, filename text, nom_lisible text, categorie text,
  mime_type text, taille_bytes bigint, uploaded_by uuid, description text, deleted_at timestamptz, deleted_by uuid, document_parent_id uuid);
CREATE TABLE public.affaire_bons_commande (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid, numero text, date_reception date, devis_id uuid, mentions_facture text, document_id uuid, note text, annule_le timestamptz);
CREATE TABLE public.compta_fournisseurs (id uuid PRIMARY KEY, nom text);
CREATE TABLE public.compta_pieces (id uuid PRIMARY KEY, genre text, fournisseur_id uuid, numero text, objet text, le date, promis_le date, annule_le timestamptz, document_id uuid, ht numeric, ttc numeric,
  statut text NOT NULL DEFAULT 'en_cours', cree_par uuid, maj_le timestamptz);
CREATE TABLE public.compta_journal (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, le timestamptz NOT NULL DEFAULT now(), par uuid, geste text NOT NULL, affaire_id uuid, facture_id uuid, piece_id uuid, phrase text, detail jsonb NOT NULL DEFAULT '{}');
CREATE TABLE public.compta_ventilations (piece_id uuid, affaire_id uuid, ht numeric);
CREATE TABLE public.devis (id uuid PRIMARY KEY, affaire_id uuid, numero text, version integer, date_devis date, date_envoi date, est_modele boolean NOT NULL DEFAULT false, supprime_le timestamptz, net_ht numeric);
CREATE TABLE public.clients (id uuid PRIMARY KEY, nom text, raison_sociale text, adresse text, code_postal text, ville text, siren text, tva_intracom text, emails_facturation text[] NOT NULL DEFAULT '{}');
CREATE TABLE public.parametres_entreprise (raison_sociale text, adresse_ligne1 text, code_postal text, ville text, siret text, tva_intracom text, iban text);
CREATE TABLE public.feature_flags (flag_key text PRIMARY KEY, description text, enabled_globally boolean NOT NULL DEFAULT false,
  enabled_for_user_ids uuid[] NOT NULL DEFAULT '{}', enabled_for_roles text[] NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, type public.notification_type NOT NULL, titre text NOT NULL, message text NOT NULL, lien text, metadata jsonb);
CREATE FUNCTION public.create_notification(_user_id uuid, _type public.notification_type, _titre text, _message text, _lien text DEFAULT NULL, _metadata jsonb DEFAULT '{}')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _id uuid; BEGIN IF _user_id IS NULL THEN RETURN NULL; END IF;
 INSERT INTO public.notifications (user_id,type,titre,message,lien,metadata) VALUES (_user_id,_type,_titre,_message,_lien,_metadata) RETURNING id INTO _id; RETURN _id; END $$;
`;

const SEMIS = `
INSERT INTO public.profiles VALUES ('${ADMIN}','Alice Admin'),('${CHARGE}','Charles Chargé'),('${CHEF}','Chloé Chef');
INSERT INTO public.user_roles VALUES ('${ADMIN}','admin'),('${CHARGE}','commercial'),('${CHEF}','chef_chantier'),('${BE}','bureau_etude'),('${COMPTABLE}','comptable'),
 ('${ATELIER}','atelier_metier'),('${ATELIER_CHEF}','atelier_chef'),('${INTERMITTENT}','poseur'),('${INTERMITTENT}','employe'),('${AUTRE}','commercial'),('${CHEF_PAR_ROLE}','chef_chantier'),('${ECRAN}','ecran_atelier');
INSERT INTO public.role_capabilities (role,capability) VALUES ('admin','section.affaires'),('commercial','section.affaires'),('chef_chantier','section.affaires'),
 ('bureau_etude','section.affaires'),('comptable','section.affaires'),('atelier_chef','section.affaires');
INSERT INTO public.affaires (id,numero,nom,client_id,charge_affaires_id,chef_projet_id,archived_at) VALUES
 ('${AFFAIRE}','6094','Pavillon fictif','${CLIENT}','${CHARGE}','${CHEF}',NULL),
 ('${VOISINE}','6095','Vitrine fictive',NULL,'${AUTRE}',NULL,NULL),
 ('${ARCHIVE}','6001','Ancien fictif',NULL,'${CHARGE}',NULL,now());
INSERT INTO public.employes VALUES ('${u(900)}','${CHEF_PAR_ROLE}');
INSERT INTO public.affaire_roles VALUES ('${AFFAIRE}','responsable_projet','${u(900)}');
INSERT INTO public.clients VALUES ('${CLIENT}','Maison Fictive','Maison Fictive SAS','1 rue Inventée','75001','Paris','552100554',NULL,'{compta@fictive.test}');
INSERT INTO public.devis (id,affaire_id,numero,version,date_devis,net_ht) VALUES ('${DEVIS}','${AFFAIRE}','6094-01-R1',1,'2026-12-01',12500);
INSERT INTO public.parametres_entreprise VALUES ('SET UP (fictif)','8 avenue Inventée','94400','Vitry-sur-Seine','55210055400013','FR40303265045','FR7630006000011234567890189');
INSERT INTO public.affaire_documents (id,affaire_id,storage_path,filename,nom_lisible,categorie,mime_type,taille_bytes) VALUES
 ('${DOC.plan}','${AFFAIRE}','${AFFAIRE}/plan.pdf','plan.pdf','Plan du stand','plan','application/pdf',20),
 ('${DOC.brief}','${AFFAIRE}','${AFFAIRE}/teinte.png','teinte.png',NULL,'visuel','image/png',20),
 ('${DOC.sans}','${AFFAIRE}','${AFFAIRE}/photo.jpg','photo.jpg',NULL,NULL,'image/jpeg',20),
 ('${DOC.devis}','${AFFAIRE}','${AFFAIRE}/devis.pdf','devis.pdf',NULL,'devis_setup','application/pdf',20),
 ('${DOC.offre}','${AFFAIRE}','${AFFAIRE}/offre.pdf','offre.pdf',NULL,'offre_fournisseur','application/pdf',20),
 ('${DOC.bon}','${AFFAIRE}','${AFFAIRE}/bon.pdf','bon.pdf',NULL,NULL,'application/pdf',20),
 ('${DOC.facture}','${AFFAIRE}','${AFFAIRE}/facture.pdf','facture.pdf',NULL,'autre','application/pdf',20),
 ('${DOC.voisin}','${VOISINE}','${VOISINE}/plan.pdf','plan.pdf',NULL,'plan','application/pdf',20);
INSERT INTO public.affaire_bons_commande (affaire_id,numero,date_reception,document_id) VALUES ('${AFFAIRE}','BC-ANCIEN','2026-12-02','${DOC.bon}');
INSERT INTO public.compta_fournisseurs VALUES ('${u(600)}','Bois Fictifs');
INSERT INTO public.compta_pieces (id,genre,fournisseur_id,numero,objet,le,ht,ttc,document_id) VALUES
 ('${COMMANDE}','commande','${u(600)}','CF-12','Panneaux de peuplier','2026-12-10',900,1080,'${DOC.facture}');
INSERT INTO public.compta_ventilations VALUES ('${COMMANDE}','${AFFAIRE}',900);
`;

export async function monterLiens(db: PGlite) {
  await db.exec(SOCLE);
  await db.exec(SEMIS);
  await db.transaction(async (tx) => {
    await tx.exec(PROPOSITION);
  });
}
/** L'interrupteur, pour des comptes choisis (essai) ou pour tous. */
export async function allumer(db: PGlite, comptes: string[] | "tous" | "aucun") {
  await db.query(
    "UPDATE public.feature_flags SET enabled_globally=$1, enabled_for_user_ids=$2::uuid[] WHERE flag_key='liens_externes'",
    [comptes === "tous", Array.isArray(comptes) ? comptes : []],
  );
}

/** Un appel comme le serveur le fait : rôle service_role, arguments nommés. */
export async function rpc<T = any>(
  db: PGlite,
  nom: string,
  args: Record<string, unknown>,
  role = "service_role",
): Promise<T> {
  const cles = Object.keys(args);
  const valeurs = cles.map((k) => {
    const v = args[k];
    return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
  });
  await db.exec(`SET ROLE ${role}`);
  try {
    const r = await db.query<{ r: T }>(
      `SELECT public.${nom}(${cles.map((k, i) => `${k} => $${i + 1}`).join(",")}) AS r`,
      valeurs,
    );
    return r.rows[0]!.r;
  } finally {
    // Après un refus dans une transaction, rien ne passe avant le retour au point de reprise : le refus d'abord.
    await db.exec("RESET ROLE").catch(() => undefined);
  }
}

export const DONNEES_COMMANDE = { projet: "Pavillon fictif", devis_id: DEVIS };
export const DONNEES_ACCORD = {
  objet: "teinte",
  projet: "Pavillon fictif",
  question: "Validez-vous la teinte du comptoir ?",
  documents: [DOC.plan, DOC.brief],
};
export const DONNEES_LIVRAISON = {
  reference: "CF-12",
  piece_id: COMMANDE,
  lignes: [{ designation: "Panneaux de peuplier 18 mm", quantite: "40", unite: "panneaux" }],
  date_voulue: "2027-02-01",
  adresse: "8 avenue Inventée, 94400 Vitry-sur-Seine",
  societe: "SET UP (fictif)",
  societe_adresse: "8 avenue Inventée, 94400 Vitry-sur-Seine",
  societe_siret: "55210055400013",
  societe_tva: "FR40303265045",
};
export const DONNEES = {
  commande: DONNEES_COMMANDE,
  accord: DONNEES_ACCORD,
  livraison: DONNEES_LIVRAISON,
} as const;

/** Un lien créé comme le serveur : relecture de la copie, puis création (les fichiers montrés sont inventés). */
export async function creerLien(
  db: PGlite,
  genre: keyof typeof DONNEES,
  o: {
    compte?: string;
    affaire?: string;
    donnees?: Record<string, unknown>;
    langue?: string;
    jours?: number;
    tailles?: number[];
  } = {},
) {
  const compte = o.compte ?? CHARGE,
    affaire = o.affaire ?? AFFAIRE,
    donnees = o.donnees ?? DONNEES[genre];
  const p = await rpc(db, "liens_srv_preparer", {
    _compte: compte,
    _affaire: affaire,
    _genre: genre,
    _donnees: donnees,
  });
  const t = jeton();
  const fichiers = (p.documents as { id: string; mime: string }[]).map((d, i) => ({
    document_id: d.id,
    chemin: `montre/${randomUUID()}/${randomUUID()}.${d.mime === "application/pdf" ? "pdf" : d.mime === "image/png" ? "png" : "jpg"}`,
    mime: d.mime,
    taille: o.tailles?.[i] ?? 20,
    empreinte: hash(d.id),
    source_empreinte: hash(d.id),
  }));
  const r = await rpc(db, "liens_srv_creer", {
    _compte: compte,
    _affaire: affaire,
    _genre: genre,
    _langue: o.langue ?? "fr",
    _jours: o.jours ?? 21,
    _donnees: donnees,
    _vu: p.copie,
    _empreinte: hash(t),
    _fichiers: fichiers,
  });
  return { id: r.id as string, jeton: t, empreinte: hash(t), copie: p.copie };
}

export const REPONSE = {
  commande: {
    sans_bon: true,
    numero: "PO-77",
    mentions: "Stand 4, allée B",
    societe: "Maison Fictive Groupe",
    adresse: "2 rue Neuve",
    code_postal: "75002",
    ville: "Paris",
    siren: "552 100 554",
    tva: "FR40303265045",
    emails: ["factures@fictive.test"],
    nom: "Camille Client",
    fonction: "Acheteuse",
    fichiers: [],
  },
  accord: { decision: "valide", mot: "", nom: "Camille Client", fonction: "Directrice" },
  livraison: { type: "confirme", date: "2027-02-01", nom: "" },
};
