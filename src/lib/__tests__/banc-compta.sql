-- Banc jetable uniquement (PGlite) : ce que la comptabilité lit et écrit, après la préparation RH et atelier.
-- Colonnes, contraintes et déclencheurs repris de la base ; données inventées par les essais.

-- Comme en base : un objet neuf est d'abord ouvert à tous ; c'est à la migration de le refermer.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;

CREATE TABLE public.capabilities(key text PRIMARY KEY);
INSERT INTO public.capabilities(key) VALUES ('section.affaires'),('affaires.view'),('section.inbox'),('inbox.view'),('section.devis'),('devis.view'),('devis.pennylane'),('clients.view'),('clients.update'),
  ('data.client_contacts'),('data.journal_client'),('feedback.create'),('action.export_data'),('api.mcp'),('api.mcp.write'),('devis.couts'),('devis.rediger'),('devis.parametres');

ALTER TABLE public.affaire_documents ADD COLUMN uploaded_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN uploaded_by uuid, ADD COLUMN document_parent_id uuid;
ALTER TABLE public.devis ADD COLUMN tva_pct numeric, ADD COLUMN motif_tva text, ADD COLUMN motif_tva_texte text, ADD COLUMN date_validite date, ADD COLUMN chantier_adresse text, ADD COLUMN contact_id uuid;
ALTER TABLE public.devis_lignes ADD COLUMN parent_id uuid, ADD COLUMN ordre numeric NOT NULL DEFAULT 0, ADD COLUMN texte text, ADD COLUMN interne boolean NOT NULL DEFAULT false, ADD COLUMN option_incluse boolean NOT NULL DEFAULT false;
CREATE TABLE public.devis_exports(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), devis_id uuid NOT NULL REFERENCES public.devis(id), version integer NOT NULL, statut_redaction text NOT NULL, niveau text NOT NULL,
  filigrane boolean NOT NULL DEFAULT false, storage_path text NOT NULL UNIQUE, cree_par uuid NOT NULL, cree_le timestamptz NOT NULL DEFAULT now(), format text NOT NULL DEFAULT 'pdf');
-- Les coordonnées bancaires sont bien là : aucune lecture de la comptabilité ne doit les rendre.
CREATE TABLE public.parametres_entreprise(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), raison_sociale text NOT NULL, marque_commerciale text NOT NULL, adresse_ligne1 text NOT NULL, code_postal text NOT NULL, ville text NOT NULL,
  siret text NOT NULL, tva_intracom text, telephone text, iban text, bic text, created_at timestamptz NOT NULL DEFAULT now());

ALTER TABLE public.clients ADD COLUMN pennylane_rapproche_le timestamptz, ADD COLUMN pennylane_rapproche_par uuid, ADD COLUMN pennylane_rapprochement_motif text;
-- La base écarte sans bruit un SIREN, un code postal ou un mail faux (fonction réelle, déjà chargée par la préparation).
DROP TRIGGER IF EXISTS trg_clients_controle_pennylane ON public.clients;
CREATE TRIGGER trg_clients_controle_pennylane BEFORE INSERT OR UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.clients_controle_pennylane();

ALTER TABLE public.notes_de_frais ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN valide_par uuid, ADD COLUMN valide_le timestamptz, ADD COLUMN rembourse_par uuid, ADD COLUMN rembourse_le timestamptz;
-- La garde réelle des notes de frais : hors direction, toute correction repasse « en attente ».
CREATE FUNCTION public.guard_note_frais() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'UPDATE' THEN
    NEW.user_id := OLD.user_id;
    IF NOT public.is_admin() THEN
      NEW.statut := 'en_attente'; NEW.motif_rejet := NULL;
      NEW.valide_par := OLD.valide_par; NEW.valide_le := OLD.valide_le; NEW.rembourse_par := OLD.rembourse_par; NEW.rembourse_le := OLD.rembourse_le;
    ELSIF NEW.statut IS DISTINCT FROM OLD.statut THEN
      IF NEW.statut = 'rejetee' AND nullif(trim(NEW.motif_rejet),'') IS NULL THEN RAISE EXCEPTION 'Motif de rejet obligatoire'; END IF;
      IF NEW.statut = 'validee' THEN NEW.valide_par := auth.uid(); NEW.valide_le := now(); END IF;
      IF NEW.statut = 'remboursee' THEN NEW.rembourse_par := auth.uid(); NEW.rembourse_le := now(); END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_guard_note_frais BEFORE INSERT OR UPDATE ON public.notes_de_frais FOR EACH ROW EXECUTE FUNCTION public.guard_note_frais();

CREATE UNIQUE INDEX IF NOT EXISTS facturation_demandes_total_unique ON public.facturation_demandes(devis_id) WHERE annulee_le IS NULL AND nature IN ('total','solde') AND devis_id IS NOT NULL;
