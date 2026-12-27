-- Banc jetable uniquement (PGlite) : compléments du lot « heures » (après les migrations 0195 et 0196).
-- Tables réduites aux colonnes utilisées ; heures_saisies avec toutes ses colonnes et contraintes. Données fictives.
-- Les fonctions, déclencheurs et politiques réels sont chargés ensuite depuis reference-avant-heures.sql.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'rh';
CREATE TYPE public.heures_statut AS ENUM ('brouillon','soumis','valide','rejete');
CREATE TYPE public.fabrication_etape_type AS ENUM ('be','numerique','bois','metal','peinture','tapisserie','manutention');
CREATE TYPE public.notification_type AS ENUM ('heures_soumises','heures_validees','heures_rejetees');
ALTER TABLE public.profiles ADD COLUMN email text;
ALTER TABLE public.employes ADD COLUMN fusionne_dans uuid;
ALTER TABLE public.affaire_etapes_logistiques ADD COLUMN type text, ADD COLUMN heure_debut time, ADD COLUMN heure_fin time;
CREATE TABLE public.metiers(id integer PRIMARY KEY, libelle text NOT NULL);
CREATE TABLE public.assignations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid NOT NULL REFERENCES public.affaires(id), employe_id uuid, date date NOT NULL,
  demi_journee text NOT NULL DEFAULT 'JOURNEE', heure_debut time, heure_fin time, phase text, type_operation text, etape_logistique_id uuid);
CREATE TABLE public.heures_saisies(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), assignation_id uuid, employe_id uuid NOT NULL REFERENCES public.employes(id), affaire_id uuid NOT NULL REFERENCES public.affaires(id),
  date date NOT NULL, heure_debut time, heure_fin time, heures_reelles numeric, statut public.heures_statut NOT NULL DEFAULT 'brouillon', commentaire text,
  valide_par uuid REFERENCES public.profiles(id), valide_le timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  rejete_par uuid REFERENCES public.profiles(id), rejete_le timestamptz, motif_rejet text, motif_rejet_lu_le timestamptz, devis_id uuid REFERENCES public.devis(id),
  heures_nuit numeric NOT NULL DEFAULT 0, fabrication_objet_id uuid, fabrication_etape_type public.fabrication_etape_type, duree_pause_minutes integer NOT NULL DEFAULT 0,
  saisi_par uuid REFERENCES public.profiles(id), saisi_par_chef boolean NOT NULL DEFAULT false, metier_id integer REFERENCES public.metiers(id), etape_chantier text,
  CONSTRAINT chk_heures_saisies_heures_positives CHECK (heures_reelles IS NULL OR heures_reelles >= 0),
  CONSTRAINT heures_saisies_duree_pause_check CHECK (duree_pause_minutes >= 0 AND duree_pause_minutes < 1440),
  CONSTRAINT heures_saisies_etape_chantier_check CHECK (etape_chantier IS NULL OR etape_chantier = ANY (ARRAY['Montage','Démontage','Rotation','Permanence','Finition','Chargement','Déchargement','Traçage'])));
CREATE UNIQUE INDEX uq_heures_saisies_employe_assignation ON public.heures_saisies(employe_id, assignation_id) WHERE assignation_id IS NOT NULL;
CREATE TABLE public.heures_saisies_historique(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), heure_saisie_id uuid, user_id uuid, ancien_statut public.heures_statut,
  nouveau_statut public.heures_statut, commentaire text, action_type text, pour_compte_de uuid);
CREATE TABLE public.heures_validations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), heure_saisie_id uuid, valide_par_chef_id uuid, action text, valeur_avant numeric,
  valeur_apres numeric, commentaire text, role_au_moment text);
CREATE TABLE public.notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, type public.notification_type NOT NULL, titre text, message text,
  lien text, metadata jsonb, created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE VIEW public.v_chefs_par_affaire AS SELECT NULL::uuid AS affaire_id, NULL::uuid AS employe_id, NULL::text AS role WHERE false;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.heures_saisies TO authenticated;
GRANT SELECT ON public.metiers, public.assignations, public.employes TO authenticated;
