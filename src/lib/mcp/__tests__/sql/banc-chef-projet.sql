-- Banc jetable uniquement (PGlite) : compléments du lot « chef de projet » et « collègues IA » (après les migrations 0191, 0193 et 0194).
-- Tables réduites aux colonnes utilisées ; politiques et droits recopiés de la base. Données fictives.
ALTER TABLE public.user_roles ADD COLUMN status text NOT NULL DEFAULT 'actif';
CREATE TABLE public.employes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), profile_id uuid, prenom text, nom text, actif boolean NOT NULL DEFAULT true, created_at timestamptz DEFAULT now());
CREATE TABLE public.affaire_roles(affaire_id uuid NOT NULL, role text NOT NULL, employe_id uuid NOT NULL);
CREATE TABLE public.feature_flags(flag_key text PRIMARY KEY, description text, enabled_globally boolean NOT NULL DEFAULT false,
  enabled_for_user_ids uuid[] NOT NULL DEFAULT '{}', enabled_for_roles text[] NOT NULL DEFAULT '{}', created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TYPE public.sous_traitant_type AS ENUM ('transport','manutention','fabrication','autre');
CREATE TABLE public.sous_traitants(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nom text NOT NULL, type public.sous_traitant_type NOT NULL DEFAULT 'transport', contact_nom text, email text,
  telephone text, adresse text, siret text, tarif_jour_eur numeric, tarif_km_eur numeric, notes text, actif boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), created_by uuid);
CREATE TRIGGER trg_sous_traitants_updated_at BEFORE UPDATE ON public.sous_traitants FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
ALTER TABLE public.sous_traitants ENABLE ROW LEVEL SECURITY;
CREATE POLICY st_select_chef_admin ON public.sous_traitants FOR SELECT TO authenticated USING (is_chef_or_admin());
CREATE POLICY st_modify_chef_admin ON public.sous_traitants TO authenticated USING (is_chef_or_admin()) WITH CHECK (is_chef_or_admin());
CREATE TABLE public.fabrication_pieces(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid NOT NULL REFERENCES public.affaires(id), groupe_id uuid, devis_ligne_id uuid,
  code text, nom text NOT NULL, quantite numeric NOT NULL DEFAULT 1, est_groupe boolean NOT NULL DEFAULT false, supprime_le timestamptz, version_liste int NOT NULL DEFAULT 1);
CREATE TABLE public.fabrication_piece_metiers(piece_id uuid NOT NULL REFERENCES public.fabrication_pieces(id), metier_id int NOT NULL, actif boolean NOT NULL DEFAULT true,
  ordre int NOT NULL DEFAULT 0, statut text NOT NULL DEFAULT 'a_faire', validation_id uuid, termine_le timestamptz, termine_par uuid, termine_par_libelle text, PRIMARY KEY (piece_id, metier_id));
CREATE TABLE public.fabrication_piece_heures(piece_id uuid NOT NULL, metier_id int NOT NULL, heures_unite numeric NOT NULL DEFAULT 0, PRIMARY KEY (piece_id, metier_id));
CREATE TABLE public.fabrication_signalements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid NOT NULL, piece_id uuid NOT NULL, motif text NOT NULL, note text,
  cree_le timestamptz NOT NULL DEFAULT now(), cree_par uuid NOT NULL, traite_le timestamptz, traite_par uuid, reponse text);
CREATE TABLE public.fabrication_journal(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid, piece_id uuid, metier_id int, evenement text, acteur_id uuid, acteur_libelle text,
  motif text, code_piece text, nom_piece text, reference_operation uuid, cible_evenement_id uuid, reference_document uuid, survenu_le timestamptz NOT NULL DEFAULT clock_timestamp());
GRANT SELECT ON public.employes, public.affaire_roles, public.feature_flags, public.fabrication_pieces, public.fabrication_piece_metiers, public.fabrication_piece_heures,
  public.fabrication_signalements TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sous_traitants TO authenticated;
