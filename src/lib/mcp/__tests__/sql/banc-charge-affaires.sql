-- Banc jetable uniquement (PGlite) : tables réduites aux colonnes utilisées, politiques recopiées de la base, doublures nommées ici.
-- Les vraies fonctions sont chargées ensuite depuis reference-charge-affaires-reel.sql. Toutes les données sont fictives.
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE mcp_business_rls NOLOGIN; GRANT authenticated TO mcp_business_rls;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
CREATE SCHEMA extensions;
CREATE EXTENSION unaccent SCHEMA extensions;
CREATE FUNCTION extensions.digest(text, text) RETURNS bytea LANGUAGE sql IMMUTABLE AS $$SELECT sha256(convert_to($1,'UTF8'))$$;
CREATE TYPE public.app_role AS ENUM ('admin','chef_chantier','employe','commercial','bureau_etude','logistique');
CREATE TYPE public.affaire_phase AS ENUM ('opportunite','signe');
CREATE TYPE public.opportunite_statut AS ENUM ('a_faire','envoye','a_l_etude','presque_gagne','gagne','perdu','termine');
CREATE TYPE public.devis_redaction_statut AS ENUM ('brouillon','a_valider','valide','transfere','signe','refuse','remplace');
CREATE TYPE public.devis_statut AS ENUM ('brouillon','signe','facture','en_cours','termine','cloture');
CREATE TYPE public.opp_action_type AS ENUM ('note_interne','devis_envoye','autre');
CREATE TYPE public.opp_jalon_etape AS ENUM ('qualification','devis_envoye','negociation','signature');

CREATE TABLE public.user_roles(user_id uuid, role public.app_role);
CREATE TABLE public.role_capabilities(role public.app_role, capability text, granted boolean DEFAULT true, scope text DEFAULT 'all');
CREATE TABLE public.profiles(id uuid PRIMARY KEY, full_name text);
CREATE TABLE public.affaires(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), numero text, nom text, client text, client_id uuid, client_contact_id uuid,
  phase public.affaire_phase NOT NULL DEFAULT 'opportunite', statut_opportunite public.opportunite_statut, statut text DEFAULT 'prospect', code_opportunite text,
  signed_at timestamptz, archived_at timestamptz, updated_at timestamptz DEFAULT now(), created_at timestamptz DEFAULT now(), typologie_future text,
  chef_projet_id uuid, dessinateur_id uuid, charge_affaires_id uuid, ca_estime_ht numeric,
  CONSTRAINT affaires_phase_statut_coherence CHECK ((phase='opportunite' AND statut_opportunite IS NOT NULL) OR (phase='signe' AND statut_opportunite IS NULL)));
CREATE TABLE public.clients(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nom text NOT NULL, nom_normalise text NOT NULL, domaines_email text[] NOT NULL DEFAULT '{}',
  siret text, notes text, actif boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), created_by uuid,
  adresse text, telephone text, email text, site_web text, code_postal text, ville text, tva_intracom text,
  type_client text NOT NULL DEFAULT 'entreprise' CHECK (type_client IN ('entreprise','particulier')), pays text NOT NULL DEFAULT 'FR' CHECK (pays ~ '^[A-Z]{2}$'),
  siren text CHECK (siren ~ '^\d{9}$'), emails_facturation text[] NOT NULL DEFAULT '{}', destinataire_facturation text,
  conditions_paiement text DEFAULT 'Paiement sous 30 jours' CHECK (conditions_paiement IN ('Payable dès réception','Paiement sous 30 jours','Paiement 30 jours fin de mois','Paiement sous 45 jours','Paiement 45 jours fin de mois','Paiement sous 60 jours')),
  langue_facturation text NOT NULL DEFAULT 'fr_FR', reference_client text, raison_sociale text, plateforme_facturation text, numero_compte_client text, pennylane_id text,
  prenom_facturation text, nom_facturation text);
CREATE UNIQUE INDEX clients_nom_normalise_uidx ON public.clients(nom_normalise);
CREATE TABLE public.client_contacts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), client_id uuid NOT NULL REFERENCES public.clients(id), nom text, prenom text, email text,
  telephone text, fonction text, notes text, actif boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), created_by uuid);
CREATE UNIQUE INDEX client_contacts_client_email_uidx ON public.client_contacts(client_id, lower(email)) WHERE email IS NOT NULL;
CREATE TABLE public.affaire_documents(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid NOT NULL REFERENCES public.affaires(id), filename text NOT NULL,
  nom_lisible text, categorie text, categorie_source text, deleted_at timestamptz);
CREATE TABLE public.devis_familles(id uuid PRIMARY KEY, groupe_options_id uuid);
CREATE TABLE public.devis(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid NOT NULL REFERENCES public.affaires(id), numero text, version int DEFAULT 1, revision int DEFAULT 1,
  famille_id uuid, statut_redaction public.devis_redaction_statut DEFAULT 'brouillon', statut public.devis_statut DEFAULT 'brouillon', redige_dans_staffing boolean DEFAULT true,
  est_modele boolean DEFAULT false, supprime_le timestamptz, client_id uuid, client_final_id uuid, updated_at timestamptz DEFAULT now(), date_envoi date, date_signature date,
  heures_be_fige numeric, montant_ht numeric, totaux_snapshot jsonb, numero_progbat text, non_retenue_le timestamptz, affaire_origine_ignoree uuid,
  date_devis date, created_at timestamptz DEFAULT now());
-- Lecteur devis_objets_rechercher : lignes, heures, matières et postes (avec les montants, qui ne doivent jamais ressortir).
CREATE TABLE public.devis_lignes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), devis_id uuid NOT NULL REFERENCES public.devis(id), type text NOT NULL, libelle text, quantite numeric DEFAULT 1,
  descriptif_client text, longueur_mm numeric, largeur_mm numeric, hauteur_mm numeric, finition text, supprime_le timestamptz);
CREATE TABLE public.devis_postes_ref(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL);
CREATE TABLE public.devis_heures(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ligne_id uuid NOT NULL REFERENCES public.devis_lignes(id), poste_id uuid NOT NULL REFERENCES public.devis_postes_ref(id),
  heures numeric NOT NULL, par_unite boolean NOT NULL DEFAULT true, taux_vente numeric, cout_revient numeric, montant_force numeric, supprime_le timestamptz);
CREATE TABLE public.devis_materiaux(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ligne_id uuid NOT NULL REFERENCES public.devis_lignes(id), materiau_id uuid, designation text, epaisseur_mm numeric,
  quantite numeric, unite text, prix_achat numeric, coefficient numeric, ordre numeric, supprime_le timestamptz, created_at timestamptz DEFAULT now());
-- Copie conforme de la base.
CREATE FUNCTION public.devis_normalize(t text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO 'public', 'extensions' AS $$
  SELECT lower(regexp_replace(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t,'')), '\s+', ' ', 'g')) $$;
CREATE TABLE public.opportunite_actions(id uuid DEFAULT gen_random_uuid(), affaire_id uuid, type public.opp_action_type, date timestamptz DEFAULT now(), texte text, auteur_id uuid);
CREATE TABLE public.opportunite_jalons(affaire_id uuid, etape public.opp_jalon_etape, date_atteinte date, ordre int, updated_at timestamptz DEFAULT now(), UNIQUE(affaire_id, etape));
CREATE TABLE public.devis_statuts_journal(devis_id uuid, affaire_id uuid, de public.devis_redaction_statut, vers public.devis_redaction_statut, motif_code text, motif_texte text, consequences jsonb, auteur uuid);
CREATE TABLE public.devis_controles_journal(devis_id uuid, cible public.devis_redaction_statut, empreinte text, controles jsonb, avertissements_confirmes boolean, confirmation text, auteur uuid, source text, transaction_id bigint);
CREATE TABLE public.mcp_connections(user_id uuid, client_id text, revoked_at timestamptz);
CREATE TABLE public.mcp_write_dispatch_context(txid bigint PRIMARY KEY, tool text, user_id uuid, client_id text);
CREATE TABLE public.mcp_write_confirmations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, client_id text, tool text, arguments_hash text, payload_hash text,
  affaire_id uuid, etape_id uuid, snapshot text, expires_at timestamptz DEFAULT now()+interval '10 minutes', executed_at timestamptz, result jsonb);
CREATE TABLE public.mcp_audit_log(id uuid DEFAULT gen_random_uuid(), user_id uuid, client_id text, tool text, arguments jsonb, nb_lignes int, duree_ms int, statut text, affaire_id uuid, etape_id uuid, confirmation_id uuid, diff jsonb);
CREATE TABLE public.devis_mcp_journal(devis_id uuid, affaire_id uuid, outil text, mode text, arguments jsonb, apercu jsonb, resultat jsonb, statut text, auteur uuid, client_id text);
CREATE TABLE public.mcp_write_external_keys(tool text, key_hash text, affaire_id uuid, etape_id uuid, result jsonb, request_hash text);

-- Doublures (hors périmètre de la proposition) : drapeaux, accès d'équipe, contrôles de devis et passage à « Finalisé » réduits.
CREATE TABLE public.essai_controles(devis_id uuid PRIMARY KEY, bloquants int DEFAULT 0, avertissements int DEFAULT 0);
CREATE FUNCTION public.is_feature_flag_enabled(_flag_key text) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT true$$;
CREATE FUNCTION public.user_has_affaire_access(_affaire_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT false$$;
CREATE FUNCTION public.devis_peut_lire(_devis_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=auth.uid())$$;
CREATE FUNCTION public.devis_heures_be(_devis_id uuid) RETURNS numeric LANGUAGE sql STABLE AS $$SELECT 0::numeric$$;
CREATE FUNCTION public.devis_assert_brouillon(_devis_id uuid) RETURNS void LANGUAGE sql AS $$SELECT$$;
CREATE FUNCTION public.devis_controles_lire(_devis_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('points','[]'::jsonb,'bloquants',coalesce(c.bloquants,0),'avertissements',coalesce(c.avertissements,0),'empreinte',md5(d.id::text||coalesce(d.updated_at::text,'')))
  FROM devis d LEFT JOIN essai_controles c ON c.devis_id=d.id WHERE d.id=_devis_id $$;
CREATE FUNCTION public.devis_statut_changer(_devis_id uuid, _statut public.devis_redaction_statut) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM set_config('app.devis_rpc','on',true); UPDATE devis SET statut_redaction=_statut, updated_at=clock_timestamp() WHERE id=_devis_id; END $$;
-- Citée par mcp_write_preview et mcp_execute_write_locked (aucune étape dans ces essais).
CREATE TABLE public.affaire_etapes_logistiques(id uuid PRIMARY KEY, affaire_id uuid, updated_at timestamptz);
