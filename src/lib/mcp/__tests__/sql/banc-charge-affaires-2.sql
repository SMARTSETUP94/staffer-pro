-- Compléments du banc pour le lot « chargé d'affaires, suite » (après banc-charge-affaires.sql et les fonctions réelles). Données fictives.
ALTER TABLE public.affaires ADD COLUMN typologie text GENERATED ALWAYS AS (CASE WHEN numero ~ '^2[0-9]{4}$' THEN 'stockage' END) STORED,
  ADD COLUMN date_montage date, ADD COLUMN date_demontage date, ADD COLUMN date_opportunite date, ADD COLUMN statut_opportunite_depuis timestamptz,
  ADD COLUMN taille text, ADD COLUMN lieu text, ADD COLUMN notes text;
ALTER TABLE public.clients ADD COLUMN secteur text, ADD COLUMN fusionne_dans uuid, ADD COLUMN fusionne_le timestamptz, ADD COLUMN import_lot text;
ALTER TABLE public.devis ADD COLUMN libelle text, ADD COLUMN livre_le timestamptz, ADD COLUMN archive boolean NOT NULL DEFAULT false;
ALTER TABLE public.opportunite_actions ADD COLUMN created_at timestamptz DEFAULT now();
CREATE TABLE public.emails_entrants(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), client_id uuid, received_at timestamptz);
CREATE TYPE public.note_frais_statut AS ENUM ('en_attente','validee','rejetee','remboursee');
CREATE TABLE public.notes_de_frais(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT auth.uid(), date_depense date NOT NULL DEFAULT current_date,
  fournisseur text NOT NULL, categorie text NOT NULL DEFAULT 'autre', montant_ttc numeric NOT NULL, taux_tva numeric NOT NULL DEFAULT 20, montant_tva numeric NOT NULL DEFAULT 0,
  montant_ht numeric NOT NULL DEFAULT 0, affaire_id uuid, chantier_libre text, commentaire text, justificatif_path text, statut public.note_frais_statut NOT NULL DEFAULT 'en_attente',
  motif_rejet text, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.notes_de_frais ENABLE ROW LEVEL SECURITY;
CREATE POLICY ndf_select ON public.notes_de_frais FOR SELECT TO authenticated USING (user_id = auth.uid() OR is_admin());
CREATE POLICY ndf_insert ON public.notes_de_frais FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND statut = 'en_attente');
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notes_de_frais TO authenticated;
CREATE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN NEW.updated_at := now(); RETURN NEW; END$$;
GRANT SELECT, UPDATE ON public.emails_entrants TO authenticated;
ALTER TABLE public.devis_familles ADD COLUMN type text NOT NULL DEFAULT 'principal';
