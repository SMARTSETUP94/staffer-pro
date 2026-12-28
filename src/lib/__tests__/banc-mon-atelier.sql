-- Banc jetable uniquement (PGlite) : ce que « Mon atelier » lit et écrit de la fabrication et du planning, après la préparation RH.
-- Colonnes, contraintes et déclencheur de mention repris de la base ; données inventées par les essais.
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'mention';
CREATE TYPE public.demi_journee_type AS ENUM ('AM','PM','JOURNEE');
ALTER TABLE public.absences ADD COLUMN demi_journee public.demi_journee_type;
ALTER TABLE public.employes ADD COLUMN metiers_secondaires integer[] NOT NULL DEFAULT '{}';
ALTER TABLE public.fabrication_pieces ADD COLUMN devis_famille_id uuid, ADD COLUMN source_cle uuid, ADD COLUMN emplacement text, ADD COLUMN dimensions text, ADD COLUMN finition text,
  ADD COLUMN note_atelier text, ADD COLUMN description_atelier text, ADD COLUMN lien_3d text, ADD COLUMN ordre numeric NOT NULL DEFAULT 0, ADD COLUMN cree_le timestamptz NOT NULL DEFAULT now(), ADD COLUMN cree_par uuid;
ALTER TABLE public.fabrication_piece_metiers
  ADD CONSTRAINT fabrication_piece_metiers_metier_id_check CHECK (metier_id = ANY (ARRAY[1,2,3,4,5,9])),
  ADD CONSTRAINT fabrication_piece_metiers_statut_check CHECK (statut = ANY (ARRAY['a_faire','termine'])),
  ADD CONSTRAINT fabrication_piece_metiers_check CHECK ((statut = 'a_faire' AND validation_id IS NULL AND termine_le IS NULL AND termine_par IS NULL AND termine_par_libelle IS NULL)
    OR (statut = 'termine' AND validation_id IS NOT NULL AND termine_le IS NOT NULL AND termine_par IS NOT NULL AND termine_par_libelle IS NOT NULL));
ALTER TABLE public.affaire_documents ADD COLUMN storage_path text, ADD COLUMN mime_type text;
CREATE TABLE public.fabrication_documents(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid NOT NULL, piece_id uuid, document_id uuid NOT NULL, usage text NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now(), cree_par uuid, retire_le timestamptz, retire_par uuid);
CREATE TABLE public.affaire_commentaires(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid NOT NULL, author_id uuid NOT NULL, body text NOT NULL,
  mentions uuid[] NOT NULL DEFAULT '{}', attachments jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.affaire_planning_metier(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE, metier_id integer NOT NULL,
  date_debut date NOT NULL, date_fin date NOT NULL CHECK (date_fin >= date_debut), commentaire text, heures_prevues numeric, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (affaire_id, metier_id));
ALTER TABLE public.affaire_etapes_logistiques ADD COLUMN contenu text;
ALTER TABLE public.assignations ADD COLUMN metier_id integer, ADD COLUMN dispos_intervenant_id uuid, ADD COLUMN heures numeric(5,2) NOT NULL DEFAULT 4, ADD COLUMN terrain boolean NOT NULL DEFAULT false,
  ADD COLUMN historique_terrain boolean NOT NULL DEFAULT false, ADD COLUMN source_terrain text, ADD COLUMN role_terrain text, ADD COLUMN created_by uuid;
ALTER TABLE public.assignations ALTER COLUMN employe_id DROP NOT NULL,
  ADD CONSTRAINT assignations_atelier_coherent CHECK (pole_planning IS NULL OR (metier_id IS NOT NULL AND etape_logistique_id IS NULL AND heures = 0 AND terrain AND NOT historique_terrain)),
  ADD CONSTRAINT assignations_pole_planning_check CHECK (pole_planning IS NULL OR pole_planning = 'atelier'),
  ADD CONSTRAINT assignations_role_terrain_check CHECK (role_terrain = ANY (ARRAY['chef_equipe','equipier'])),
  ADD CONSTRAINT assignations_source_terrain_check CHECK (source_terrain IS NULL OR source_terrain = ANY (ARRAY['manuelle','historique_consolide','suggestion'])),
  ADD CONSTRAINT terrain_identite CHECK ((NOT terrain AND employe_id IS NOT NULL AND dispos_intervenant_id IS NULL) OR (terrain AND ((employe_id IS NOT NULL AND dispos_intervenant_id IS NULL) OR (employe_id IS NULL AND dispos_intervenant_id IS NOT NULL))));
CREATE UNIQUE INDEX assignations_atelier_unique ON public.assignations (affaire_id, metier_id, date, COALESCE(employe_id, dispos_intervenant_id)) WHERE pole_planning = 'atelier';
-- Le déclencheur réel des mentions, qui prévient les personnes citées dans un message de l'atelier.
CREATE FUNCTION public.notify_mention() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE m uuid; BEGIN
  FOREACH m IN ARRAY NEW.mentions LOOP IF m <> NEW.author_id THEN
    PERFORM public.create_notification(m, 'mention'::public.notification_type, 'Mention', substring(NEW.body FROM 1 FOR 120), '/affaires/' || NEW.affaire_id::text, '{}'::jsonb); END IF; END LOOP;
  RETURN NEW; END $$;
CREATE TRIGGER trg_notify_mention AFTER INSERT ON public.affaire_commentaires FOR EACH ROW EXECUTE FUNCTION public.notify_mention();
-- La reprise depuis le devis (déjà en base, hors de ce lot) n'est pas rejouée ici.
CREATE FUNCTION public.fabrication_reprendre_interne(_affaire uuid) RETURNS integer LANGUAGE sql AS $$ SELECT 0 $$;
REVOKE ALL ON FUNCTION public.fabrication_reprendre_interne(uuid), public.notify_mention() FROM PUBLIC, anon, authenticated;
-- Les neuf métiers, avec les mêmes numéros qu'en base : la migration accroche ses machines au 4 et au 9.
INSERT INTO public.metiers(id,libelle,code,ordre) SELECT n, l, lower(l), n FROM (VALUES (1,'Menuiserie'),(2,'Métallerie'),(3,'Peinture'),(4,'Numérique'),(5,'Tapisserie'),(6,'Machiniste'),(7,'Logistique'),(8,'Bureau d''étude'),(9,'Impression UV')) v(n,l) ON CONFLICT (id) DO NOTHING;
-- Les listes fermées de la base, là où l'atelier écrit ou compare.
CREATE TYPE public.confirmation_status AS ENUM ('non_requise','en_attente','confirmee','refusee');
CREATE TYPE public.etape_logistique_type AS ENUM ('appro','emballage','chargement','livraison','tracage','montage','finitions','permanence','demontage','dechargement','rotation');
CREATE TYPE public.etape_logistique_statut AS ENUM ('propose','valide','fait','annule');
ALTER TABLE public.assignations ALTER COLUMN demi_journee DROP DEFAULT, ALTER COLUMN demi_journee TYPE public.demi_journee_type USING demi_journee::public.demi_journee_type;
ALTER TABLE public.assignations ALTER COLUMN statut_confirmation DROP DEFAULT, ALTER COLUMN statut_confirmation TYPE public.confirmation_status USING statut_confirmation::public.confirmation_status, ALTER COLUMN statut_confirmation SET DEFAULT 'non_requise';
ALTER TABLE public.affaire_etapes_logistiques ALTER COLUMN type TYPE public.etape_logistique_type USING type::public.etape_logistique_type;
ALTER TABLE public.affaire_etapes_logistiques ALTER COLUMN statut DROP DEFAULT, ALTER COLUMN statut TYPE public.etape_logistique_statut USING statut::public.etape_logistique_statut, ALTER COLUMN statut SET DEFAULT 'valide';
