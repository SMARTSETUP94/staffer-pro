-- PROPOSITION À APPROUVER — NON APPLIQUÉE
-- Connecteur Claude et écrans, lot « chargé d'affaires, suite » (version 2.14.0).
-- PARTIE A — UNIQUEMENT DES AJOUTS : 4 tables, 2 colonnes facultatives sur affaires, index, fonctions et déclencheurs nouveaux.
-- Aucune fonction existante redéfinie, aucun droit, politique, rôle ni capacité existant modifié, aucune donnée écrite.
-- Peut s'appliquer seule : les écrans et les lectures du connecteur fonctionnent alors ; les écritures du connecteur attendent la partie B.

-- ------------------------------------------------------------------ A0. Aides

-- Montants clients : droit devis.view porté par un rôle qui n'est pas un rôle d'atelier (l'atelier ne voit aucun montant).
CREATE FUNCTION public.voit_montants_clients()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM user_roles ur JOIN role_capabilities rc ON rc.role = ur.role
    WHERE ur.user_id = auth.uid() AND rc.capability = 'devis.view' AND rc.granted
      AND ur.role::text NOT IN ('atelier_chef','atelier_metier','ecran_atelier'));
$function$;
REVOKE ALL ON FUNCTION public.voit_montants_clients() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.voit_montants_clients() TO authenticated, service_role;

-- L'application (sans client OAuth) passe ; un jeton du connecteur demande api.mcp et une connexion active.
CREATE FUNCTION public.suivi_jeton_admis()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (auth.jwt()->>'client_id' IS NULL OR (user_has_cap('api.mcp')
    AND EXISTS (SELECT 1 FROM mcp_connections WHERE user_id = auth.uid() AND client_id = auth.jwt()->>'client_id' AND revoked_at IS NULL)));
$function$;
REVOKE ALL ON FUNCTION public.suivi_jeton_admis() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.suivi_jeton_admis() TO authenticated, service_role;

-- ------------------------------------------------------------------ A1. Budget annoncé par le client (distinct de affaires.ca_estime_ht)
CREATE TABLE public.affaire_budgets_client (
  affaire_id uuid PRIMARY KEY REFERENCES public.affaires(id) ON DELETE CASCADE,
  montant_ht numeric NOT NULL CHECK (montant_ht >= 0 AND montant_ht < 1e10),
  annonce_le date,
  source text CHECK (length(source) <= 300),
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE public.affaire_budgets_client FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.affaire_budgets_client TO authenticated;
GRANT ALL ON TABLE public.affaire_budgets_client TO service_role;
ALTER TABLE public.affaire_budgets_client ENABLE ROW LEVEL SECURITY;
CREATE POLICY affaire_budgets_client_lecture ON public.affaire_budgets_client FOR SELECT TO authenticated
  USING ((SELECT public.voit_montants_clients()) AND EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = affaire_budgets_client.affaire_id));

-- ------------------------------------------------------------------ A2. Raison de perte, facultative, jamais remplie à la place de quelqu'un
ALTER TABLE public.affaires
  ADD COLUMN perte_raison text CONSTRAINT affaires_perte_raison_check
    CHECK (perte_raison IN ('prix','delai','sans_nouvelles','projet_annule','concurrent','client_non_retenu','hors_metier','interne','doublon','autre')),
  ADD COLUMN perte_detail text CONSTRAINT affaires_perte_detail_check CHECK (length(perte_detail) <= 1000);

-- ------------------------------------------------------------------ A3. Rappels commerciaux, rattachés à un client
CREATE TABLE public.rappels_commerciaux (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('prospect','ancien_client','agence','avis','evenement','stockage','litige','autre')),
  client_id uuid NOT NULL REFERENCES public.clients(id),
  affaire_id uuid REFERENCES public.affaires(id) ON DELETE SET NULL,
  objet text NOT NULL CHECK (length(btrim(objet)) BETWEEN 1 AND 200),
  note text CHECK (length(note) <= 2000),
  echeance date,
  responsable_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resultat text CHECK (resultat IN ('joint','pas_de_reponse','interesse','pas_interesse','a_rappeler','fait','clos')),
  fait_le timestamptz,
  fait_par uuid,
  satisfaction smallint CHECK (satisfaction BETWEEN 1 AND 5),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((fait_le IS NULL) = (resultat IS NULL))
);
CREATE INDEX rappels_commerciaux_client ON public.rappels_commerciaux (client_id, echeance);
CREATE INDEX rappels_commerciaux_ouverts ON public.rappels_commerciaux (echeance) WHERE fait_le IS NULL;
CREATE INDEX rappels_commerciaux_affaire ON public.rappels_commerciaux (affaire_id);
CREATE INDEX rappels_commerciaux_responsable ON public.rappels_commerciaux (responsable_id);
REVOKE ALL ON TABLE public.rappels_commerciaux FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.rappels_commerciaux TO authenticated;
GRANT ALL ON TABLE public.rappels_commerciaux TO service_role;
ALTER TABLE public.rappels_commerciaux ENABLE ROW LEVEL SECURITY;
CREATE POLICY rappels_commerciaux_lecture ON public.rappels_commerciaux FOR SELECT TO authenticated
  USING ((SELECT public.current_user_has_capability('clients.view')));
CREATE TRIGGER trg_rappels_commerciaux_updated_at BEFORE UPDATE ON public.rappels_commerciaux
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Fusion par qualite_fusionner_clients (la fiche est désactivée) : les rappels suivent la fiche gardée.
-- merge_clients supprime la fiche : voir la partie B. Tant qu'elle n'est pas appliquée, cette suppression échoue
-- s'il y a des rappels (rien n'est perdu).
CREATE FUNCTION public.rappels_suivre_fusion_client()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE rappels_commerciaux SET client_id = NEW.fusionne_dans WHERE client_id = NEW.id;
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION public.rappels_suivre_fusion_client() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_rappels_suivre_fusion AFTER UPDATE OF fusionne_dans ON public.clients
  FOR EACH ROW WHEN (NEW.fusionne_dans IS NOT NULL AND NEW.fusionne_dans IS DISTINCT FROM OLD.fusionne_dans)
  EXECUTE FUNCTION public.rappels_suivre_fusion_client();

-- ------------------------------------------------------------------ A4. Demandes de facturation, sans aucune colonne de montant
CREATE TABLE public.facturation_demandes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE,
  devis_id uuid REFERENCES public.devis(id) ON DELETE SET NULL,
  nature text NOT NULL CHECK (nature IN ('acompte','situation','solde','total','periode')),
  pourcentage numeric(5,2) CHECK (pourcentage > 0 AND pourcentage <= 100),
  periode text CHECK (length(periode) <= 120),
  libelle text CHECK (length(libelle) <= 300),
  bon_commande_id uuid REFERENCES public.affaire_bons_commande(id) ON DELETE SET NULL,
  note text CHECK (length(note) <= 1000),
  demandee_le timestamptz NOT NULL DEFAULT now(),
  demandee_par uuid NOT NULL,
  facture_numero text CHECK (length(btrim(facture_numero)) BETWEEN 1 AND 60),
  facturee_le date,
  facturee_par uuid,
  annulee_le timestamptz,
  annulee_par uuid,
  motif_annulation text CHECK (length(motif_annulation) <= 500),
  CHECK ((facturee_le IS NULL) = (facture_numero IS NULL)),
  CHECK ((annulee_le IS NULL) = (motif_annulation IS NULL))
);
CREATE INDEX facturation_demandes_affaire ON public.facturation_demandes (affaire_id);
CREATE INDEX facturation_demandes_devis ON public.facturation_demandes (devis_id);
CREATE INDEX facturation_demandes_bon ON public.facturation_demandes (bon_commande_id);
CREATE UNIQUE INDEX facturation_demandes_total_unique ON public.facturation_demandes (devis_id)
  WHERE annulee_le IS NULL AND nature IN ('total','solde') AND devis_id IS NOT NULL;
REVOKE ALL ON TABLE public.facturation_demandes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.facturation_demandes TO authenticated;
GRANT ALL ON TABLE public.facturation_demandes TO service_role;
ALTER TABLE public.facturation_demandes ENABLE ROW LEVEL SECURITY;
CREATE POLICY facturation_demandes_lecture ON public.facturation_demandes FOR SELECT TO authenticated
  USING ((SELECT public.current_user_has_capability('devis.view')));

CREATE FUNCTION public.facturation_demandes_garde()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.annulee_le IS NULL AND NEW.devis_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('facturation:'||NEW.devis_id::text,0));
    IF NEW.nature IN ('total','solde') AND EXISTS (SELECT 1 FROM facturation_demandes
         WHERE devis_id=NEW.devis_id AND id<>NEW.id AND annulee_le IS NULL AND nature IN ('total','solde')) THEN
      RAISE EXCEPTION 'Une demande « total » ou « solde » existe déjà pour ce devis'; END IF;
    IF coalesce(NEW.pourcentage,0) + coalesce((SELECT sum(pourcentage) FROM facturation_demandes
         WHERE devis_id=NEW.devis_id AND id<>NEW.id AND annulee_le IS NULL),0) > 100 THEN
      RAISE EXCEPTION 'La somme des pourcentages demandés dépasse 100 %% pour ce devis'; END IF;
  END IF;
  RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.facturation_demandes_garde() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_facturation_demandes_garde BEFORE INSERT OR UPDATE ON public.facturation_demandes
  FOR EACH ROW EXECUTE FUNCTION public.facturation_demandes_garde();

-- ------------------------------------------------------------------ A5. Périodes de stockage (l'historique reste)
CREATE TABLE public.stockage_periodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE,
  debut date NOT NULL,
  fin date NOT NULL,
  surface_m2 numeric CHECK (surface_m2 > 0 AND surface_m2 < 1e6),
  emplacement text CHECK (length(emplacement) <= 120),
  periodicite text CHECK (periodicite IN ('mensuelle','trimestrielle','semestrielle','annuelle')),
  devis_id uuid REFERENCES public.devis(id) ON DELETE SET NULL,
  note text CHECK (length(note) <= 500),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  annule_le timestamptz,
  annule_par uuid,
  motif_annulation text CHECK (length(motif_annulation) <= 500),
  CHECK (fin >= debut),
  CHECK ((annule_le IS NULL) = (motif_annulation IS NULL))
);
CREATE INDEX stockage_periodes_affaire ON public.stockage_periodes (affaire_id, debut);
CREATE INDEX stockage_periodes_fin ON public.stockage_periodes (fin) WHERE annule_le IS NULL;
CREATE INDEX stockage_periodes_devis ON public.stockage_periodes (devis_id);
REVOKE ALL ON TABLE public.stockage_periodes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.stockage_periodes TO authenticated;
GRANT ALL ON TABLE public.stockage_periodes TO service_role;
ALTER TABLE public.stockage_periodes ENABLE ROW LEVEL SECURITY;
CREATE POLICY stockage_periodes_lecture ON public.stockage_periodes FOR SELECT TO authenticated
  USING ((SELECT public.current_user_has_capability('section.affaires')) AND EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = stockage_periodes.affaire_id));

CREATE FUNCTION public.stockage_periodes_garde()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.annule_le IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('stockage:'||NEW.affaire_id::text,0));
    IF NOT EXISTS (SELECT 1 FROM affaires WHERE id=NEW.affaire_id AND typologie='stockage') THEN
      RAISE EXCEPTION 'Période de stockage réservée aux affaires de stockage'; END IF;
    IF EXISTS (SELECT 1 FROM stockage_periodes p WHERE p.affaire_id=NEW.affaire_id AND p.id<>NEW.id AND p.annule_le IS NULL
         AND daterange(p.debut,p.fin,'[]') && daterange(NEW.debut,NEW.fin,'[]')) THEN
      RAISE EXCEPTION 'Cette période chevauche une période déjà enregistrée'; END IF;
  END IF;
  RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.stockage_periodes_garde() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_stockage_periodes_garde BEFORE INSERT OR UPDATE ON public.stockage_periodes
  FOR EACH ROW EXECUTE FUNCTION public.stockage_periodes_garde();

-- ------------------------------------------------------------------ A6. Écritures de l'application (écrans et, via la partie B, connecteur)
-- Jetons OAuth refusés hors d'une confirmation du connecteur.

CREATE FUNCTION public.budget_client_enregistrer(_affaire_id uuid, _montant_ht numeric, _annonce_le date DEFAULT NULL, _source text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.affaire_budgets_client;
BEGIN
  PERFORM mcp_assert_legacy_oauth_write('budget_client_enregistrer');
  IF auth.uid() IS NULL OR NOT voit_montants_clients()
     OR NOT (user_can_write_affaire(_affaire_id,'devis.rediger') OR user_can_write_affaire(_affaire_id,'action.edit_opportunite')) THEN
    RAISE EXCEPTION 'Droits insuffisants sur cette affaire' USING ERRCODE='42501'; END IF;
  IF _montant_ht IS NULL OR _montant_ht < 0 OR _montant_ht >= 1e10 THEN RAISE EXCEPTION 'Montant HT invalide'; END IF;
  IF _annonce_le IS NOT NULL AND _annonce_le > (now() AT TIME ZONE 'Europe/Paris')::date THEN RAISE EXCEPTION 'La date d''annonce ne peut pas être dans le futur'; END IF;
  IF length(_source) > 300 THEN RAISE EXCEPTION 'Source : 300 caractères au plus'; END IF;
  INSERT INTO affaire_budgets_client(affaire_id,montant_ht,annonce_le,source,updated_by)
  VALUES (_affaire_id,_montant_ht,_annonce_le,nullif(btrim(_source),''),auth.uid())
  ON CONFLICT (affaire_id) DO UPDATE SET montant_ht=EXCLUDED.montant_ht, annonce_le=EXCLUDED.annonce_le, source=EXCLUDED.source,
    updated_by=EXCLUDED.updated_by, updated_at=now()
  RETURNING * INTO v;
  RETURN jsonb_build_object('affaire_id',v.affaire_id,'montant_ht',v.montant_ht,'annonce_le',v.annonce_le,'source',v.source);
END $function$;
REVOKE ALL ON FUNCTION public.budget_client_enregistrer(uuid,numeric,date,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.budget_client_enregistrer(uuid,numeric,date,text) TO authenticated, service_role;

-- Ne change jamais le statut. Ouverte à qui peut aujourd'hui passer une opportunité en « Perdu ».
CREATE FUNCTION public.opportunite_perte_raison_enregistrer(_affaire_id uuid, _raison text, _detail text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a public.affaires; v_detail text := nullif(btrim(coalesce(_detail,'')),''); v_libelle text;
BEGIN
  PERFORM mcp_assert_legacy_oauth_write('opportunite_perte_raison_enregistrer');
  SELECT * INTO a FROM affaires WHERE id=_affaire_id AND archived_at IS NULL FOR UPDATE;
  IF auth.uid() IS NULL OR a.id IS NULL OR NOT (current_user_has_capability('section.pipeline_opportunites') OR is_chef_or_admin()
       OR user_can_write_affaire(_affaire_id,'action.edit_opportunite')) THEN
    RAISE EXCEPTION 'Opportunité introuvable ou droits insuffisants' USING ERRCODE='42501'; END IF;
  IF a.phase IS DISTINCT FROM 'opportunite' OR a.statut_opportunite = 'gagne' THEN
    RAISE EXCEPTION 'Raison de perte : opportunité non signée et non gagnée uniquement'; END IF;
  v_libelle := CASE _raison WHEN 'prix' THEN 'Prix' WHEN 'delai' THEN 'Délai' WHEN 'sans_nouvelles' THEN 'Sans nouvelles'
    WHEN 'projet_annule' THEN 'Projet annulé' WHEN 'concurrent' THEN 'Concurrent' WHEN 'client_non_retenu' THEN 'Client non retenu'
    WHEN 'hors_metier' THEN 'Hors métier' WHEN 'interne' THEN 'Raison interne' WHEN 'doublon' THEN 'Doublon' WHEN 'autre' THEN 'Autre' END;
  IF v_libelle IS NULL THEN RAISE EXCEPTION 'Raison de perte inconnue'; END IF;
  IF length(v_detail) > 1000 THEN RAISE EXCEPTION 'Détail : 1000 caractères au plus'; END IF;
  IF a.perte_raison IS DISTINCT FROM _raison OR a.perte_detail IS DISTINCT FROM v_detail THEN
    UPDATE affaires SET perte_raison=_raison, perte_detail=v_detail WHERE id=_affaire_id;
    INSERT INTO opportunite_actions(affaire_id,type,texte,auteur_id)
    VALUES (_affaire_id,'note_interne','Raison de la perte : '||v_libelle||coalesce(' — '||v_detail,''),auth.uid());
  END IF;
  RETURN jsonb_build_object('affaire_id',_affaire_id,'raison',_raison,'detail',v_detail);
END $function$;
REVOKE ALL ON FUNCTION public.opportunite_perte_raison_enregistrer(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.opportunite_perte_raison_enregistrer(uuid,text,text) TO authenticated, service_role;

CREATE FUNCTION public.rappel_commercial_creer(_client_id uuid, _type text, _objet text, _note text DEFAULT NULL, _echeance date DEFAULT NULL,
   _responsable_id uuid DEFAULT NULL, _affaire_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid;
BEGIN
  PERFORM mcp_assert_legacy_oauth_write('rappel_commercial_creer');
  IF auth.uid() IS NULL OR NOT current_user_has_capability('clients.update') THEN
    RAISE EXCEPTION 'Droit de modifier les clients requis' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM clients WHERE id=_client_id AND actif AND fusionne_dans IS NULL) THEN RAISE EXCEPTION 'Client introuvable ou fusionné'; END IF;
  IF length(btrim(coalesce(_objet,''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Objet obligatoire (200 caractères au plus)'; END IF;
  IF _affaire_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM affaires WHERE id=_affaire_id AND archived_at IS NULL) THEN RAISE EXCEPTION 'Affaire introuvable ou archivée'; END IF;
  IF _responsable_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM profiles WHERE id=_responsable_id) THEN RAISE EXCEPTION 'Responsable inconnu'; END IF;
  INSERT INTO rappels_commerciaux(type,client_id,affaire_id,objet,note,echeance,responsable_id,created_by)
  VALUES (_type,_client_id,_affaire_id,btrim(_objet),nullif(btrim(_note),''),_echeance,_responsable_id,auth.uid())
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('rappel_id',v_id);
END $function$;
REVOKE ALL ON FUNCTION public.rappel_commercial_creer(uuid,text,text,text,date,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rappel_commercial_creer(uuid,text,text,text,date,uuid,uuid) TO authenticated, service_role;

-- Valeurs nulles : inchangées.
CREATE FUNCTION public.rappel_commercial_modifier(_id uuid, _echeance date DEFAULT NULL, _note text DEFAULT NULL, _responsable_id uuid DEFAULT NULL, _objet text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.rappels_commerciaux;
BEGIN
  PERFORM mcp_assert_legacy_oauth_write('rappel_commercial_modifier');
  SELECT * INTO r FROM rappels_commerciaux WHERE id=_id FOR UPDATE;
  IF auth.uid() IS NULL OR r.id IS NULL OR NOT current_user_has_capability('clients.update') THEN
    RAISE EXCEPTION 'Rappel introuvable ou droits insuffisants' USING ERRCODE='42501'; END IF;
  IF r.fait_le IS NOT NULL THEN RAISE EXCEPTION 'Ce rappel est déjà terminé'; END IF;
  IF _responsable_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM profiles WHERE id=_responsable_id) THEN RAISE EXCEPTION 'Responsable inconnu'; END IF;
  IF _objet IS NOT NULL AND length(btrim(_objet)) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Objet : 1 à 200 caractères'; END IF;
  UPDATE rappels_commerciaux SET echeance=coalesce(_echeance,echeance), note=coalesce(nullif(btrim(_note),''),note),
    responsable_id=coalesce(_responsable_id,responsable_id), objet=coalesce(btrim(_objet),objet) WHERE id=_id;
  RETURN jsonb_build_object('rappel_id',_id);
END $function$;
REVOKE ALL ON FUNCTION public.rappel_commercial_modifier(uuid,date,text,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rappel_commercial_modifier(uuid,date,text,uuid,text) TO authenticated, service_role;

-- Terminer avec un résultat ; la suite éventuelle est créée dans la même transaction.
CREATE FUNCTION public.rappel_commercial_terminer(_id uuid, _resultat text, _note text DEFAULT NULL, _satisfaction integer DEFAULT NULL,
   _suite_objet text DEFAULT NULL, _suite_echeance date DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.rappels_commerciaux; v_suite uuid; v_note text := nullif(btrim(coalesce(_note,'')),'');
BEGIN
  PERFORM mcp_assert_legacy_oauth_write('rappel_commercial_terminer');
  SELECT * INTO r FROM rappels_commerciaux WHERE id=_id FOR UPDATE;
  IF auth.uid() IS NULL OR r.id IS NULL OR NOT current_user_has_capability('clients.update') THEN
    RAISE EXCEPTION 'Rappel introuvable ou droits insuffisants' USING ERRCODE='42501'; END IF;
  IF r.fait_le IS NOT NULL THEN RAISE EXCEPTION 'Ce rappel est déjà terminé'; END IF;
  IF _resultat IS NULL OR _resultat NOT IN ('joint','pas_de_reponse','interesse','pas_interesse','a_rappeler','fait','clos') THEN RAISE EXCEPTION 'Résultat inconnu'; END IF;
  IF _suite_objet IS NOT NULL AND (length(btrim(_suite_objet)) NOT BETWEEN 1 AND 200 OR _suite_echeance IS NULL) THEN
    RAISE EXCEPTION 'La suite demande un objet (200 caractères au plus) et une échéance'; END IF;
  IF v_note IS NOT NULL THEN
    v_note := concat_ws(E'\n', r.note, v_note);
    IF length(v_note) > 2000 THEN RAISE EXCEPTION 'Note trop longue (2000 caractères au plus avec la note existante)'; END IF;
  END IF;
  UPDATE rappels_commerciaux SET resultat=_resultat, fait_le=now(), fait_par=auth.uid(), satisfaction=_satisfaction, note=coalesce(v_note,note) WHERE id=_id;
  IF _suite_objet IS NOT NULL THEN
    INSERT INTO rappels_commerciaux(type,client_id,affaire_id,objet,echeance,responsable_id,created_by)
    VALUES (r.type,r.client_id,r.affaire_id,btrim(_suite_objet),_suite_echeance,r.responsable_id,auth.uid()) RETURNING id INTO v_suite;
  END IF;
  RETURN jsonb_build_object('rappel_id',_id,'suite_id',v_suite);
END $function$;
REVOKE ALL ON FUNCTION public.rappel_commercial_terminer(uuid,text,text,integer,text,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rappel_commercial_terminer(uuid,text,text,integer,text,date) TO authenticated, service_role;

CREATE FUNCTION public.facturation_demande_creer(_affaire_id uuid, _nature text, _devis_id uuid DEFAULT NULL, _pourcentage numeric DEFAULT NULL,
   _periode text DEFAULT NULL, _libelle text DEFAULT NULL, _bon_commande_id uuid DEFAULT NULL, _note text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d public.devis; v_id uuid;
BEGIN
  PERFORM mcp_assert_legacy_oauth_write('facturation_demande_creer');
  IF auth.uid() IS NULL OR NOT user_can_write_affaire(_affaire_id,'devis.rediger') THEN
    RAISE EXCEPTION 'Droits insuffisants sur cette affaire' USING ERRCODE='42501'; END IF;
  IF _nature IS NULL OR _nature NOT IN ('acompte','situation','solde','total','periode') THEN RAISE EXCEPTION 'Nature inconnue'; END IF;
  IF _devis_id IS NOT NULL THEN
    SELECT * INTO d FROM devis WHERE id=_devis_id AND affaire_id=_affaire_id AND NOT est_modele AND supprime_le IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Devis absent de cette affaire'; END IF;
    IF NOT (CASE WHEN d.redige_dans_staffing THEN d.statut_redaction='signe' ELSE d.statut IN ('signe','en_cours','termine') AND NOT d.archive END) THEN
      RAISE EXCEPTION 'Ce devis n''est pas signé : facturation refusée'; END IF;
  ELSIF NOT EXISTS (SELECT 1 FROM affaires WHERE id=_affaire_id AND phase='signe') THEN
    RAISE EXCEPTION 'Sans devis, seule une affaire signée peut être facturée';
  END IF;
  IF _bon_commande_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM affaire_bons_commande WHERE id=_bon_commande_id AND affaire_id=_affaire_id AND annule_le IS NULL) THEN
    RAISE EXCEPTION 'Bon de commande absent de cette affaire ou annulé'; END IF;
  INSERT INTO facturation_demandes(affaire_id,devis_id,nature,pourcentage,periode,libelle,bon_commande_id,note,demandee_par)
  VALUES (_affaire_id,_devis_id,_nature,_pourcentage,nullif(btrim(_periode),''),nullif(btrim(_libelle),''),_bon_commande_id,nullif(btrim(_note),''),auth.uid())
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('demande_id',v_id);
END $function$;
REVOKE ALL ON FUNCTION public.facturation_demande_creer(uuid,text,uuid,numeric,text,text,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.facturation_demande_creer(uuid,text,uuid,numeric,text,text,uuid,text) TO authenticated, service_role;

CREATE FUNCTION public.facturation_demande_facturer(_id uuid, _numero text, _date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE f public.facturation_demandes;
BEGIN
  PERFORM mcp_assert_legacy_oauth_write('facturation_demande_facturer');
  IF auth.uid() IS NULL OR NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Réservé aux administrateurs (comptabilité)' USING ERRCODE='42501'; END IF;
  SELECT * INTO f FROM facturation_demandes WHERE id=_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  IF f.annulee_le IS NOT NULL THEN RAISE EXCEPTION 'Demande annulée'; END IF;
  IF f.facturee_le IS NOT NULL THEN RAISE EXCEPTION 'Demande déjà facturée'; END IF;
  IF length(btrim(coalesce(_numero,''))) NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'Numéro de facture obligatoire (60 caractères au plus)'; END IF;
  IF _date IS NULL OR _date > (now() AT TIME ZONE 'Europe/Paris')::date THEN RAISE EXCEPTION 'Date de facture manquante ou dans le futur'; END IF;
  UPDATE facturation_demandes SET facture_numero=btrim(_numero), facturee_le=_date, facturee_par=auth.uid() WHERE id=_id;
  RETURN jsonb_build_object('demande_id',_id,'facturee',true);
END $function$;
REVOKE ALL ON FUNCTION public.facturation_demande_facturer(uuid,text,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.facturation_demande_facturer(uuid,text,date) TO authenticated, service_role;

CREATE FUNCTION public.facturation_demande_annuler(_id uuid, _motif text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE f public.facturation_demandes;
BEGIN
  PERFORM mcp_assert_legacy_oauth_write('facturation_demande_annuler');
  SELECT * INTO f FROM facturation_demandes WHERE id=_id FOR UPDATE;
  IF auth.uid() IS NULL OR f.id IS NULL OR NOT (has_role(auth.uid(),'admin') OR (f.facturee_le IS NULL AND user_can_write_affaire(f.affaire_id,'devis.rediger'))) THEN
    RAISE EXCEPTION 'Demande introuvable ou droits insuffisants (une demande facturée s''annule par un administrateur)' USING ERRCODE='42501'; END IF;
  IF f.annulee_le IS NOT NULL THEN RAISE EXCEPTION 'Demande déjà annulée'; END IF;
  IF length(btrim(coalesce(_motif,''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Motif d''annulation obligatoire (500 caractères au plus)'; END IF;
  UPDATE facturation_demandes SET annulee_le=now(), annulee_par=auth.uid(), motif_annulation=btrim(_motif) WHERE id=_id;
  RETURN jsonb_build_object('demande_id',_id,'annulee',true);
END $function$;
REVOKE ALL ON FUNCTION public.facturation_demande_annuler(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.facturation_demande_annuler(uuid,text) TO authenticated, service_role;

CREATE FUNCTION public.stockage_periode_enregistrer(_affaire_id uuid, _debut date, _fin date, _surface_m2 numeric DEFAULT NULL,
   _emplacement text DEFAULT NULL, _periodicite text DEFAULT NULL, _devis_id uuid DEFAULT NULL, _note text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid;
BEGIN
  PERFORM mcp_assert_legacy_oauth_write('stockage_periode_enregistrer');
  IF auth.uid() IS NULL OR NOT (user_can_write_affaire(_affaire_id,'section.affaires') OR user_can_write_affaire(_affaire_id,'devis.rediger')) THEN
    RAISE EXCEPTION 'Droits insuffisants sur cette affaire' USING ERRCODE='42501'; END IF;
  IF _debut IS NULL OR _fin IS NULL OR _fin < _debut THEN RAISE EXCEPTION 'Dates de période invalides'; END IF;
  IF _devis_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM devis WHERE id=_devis_id AND affaire_id=_affaire_id AND NOT est_modele AND supprime_le IS NULL) THEN
    RAISE EXCEPTION 'Devis absent de cette affaire'; END IF;
  INSERT INTO stockage_periodes(affaire_id,debut,fin,surface_m2,emplacement,periodicite,devis_id,note,created_by)
  VALUES (_affaire_id,_debut,_fin,_surface_m2,nullif(btrim(_emplacement),''),_periodicite,_devis_id,nullif(btrim(_note),''),auth.uid())
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('periode_id',v_id);
END $function$;
REVOKE ALL ON FUNCTION public.stockage_periode_enregistrer(uuid,date,date,numeric,text,text,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stockage_periode_enregistrer(uuid,date,date,numeric,text,text,uuid,text) TO authenticated, service_role;

CREATE FUNCTION public.stockage_periode_annuler(_id uuid, _motif text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE p public.stockage_periodes;
BEGIN
  PERFORM mcp_assert_legacy_oauth_write('stockage_periode_annuler');
  SELECT * INTO p FROM stockage_periodes WHERE id=_id FOR UPDATE;
  IF auth.uid() IS NULL OR p.id IS NULL OR NOT (user_can_write_affaire(p.affaire_id,'section.affaires') OR user_can_write_affaire(p.affaire_id,'devis.rediger')) THEN
    RAISE EXCEPTION 'Période introuvable ou droits insuffisants' USING ERRCODE='42501'; END IF;
  IF p.annule_le IS NOT NULL THEN RAISE EXCEPTION 'Cette période est déjà annulée'; END IF;
  IF length(btrim(coalesce(_motif,''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Motif d''annulation obligatoire (500 caractères au plus)'; END IF;
  UPDATE stockage_periodes SET annule_le=now(), annule_par=auth.uid(), motif_annulation=btrim(_motif) WHERE id=_id;
  RETURN jsonb_build_object('periode_id',_id,'annulee',true);
END $function$;
REVOKE ALL ON FUNCTION public.stockage_periode_annuler(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stockage_periode_annuler(uuid,text) TO authenticated, service_role;

-- ------------------------------------------------------------------ A7. Lectures (écrans et connecteur)

-- Une ligne par client actif non fusionné. Aucun montant, aucun contenu de mail.
CREATE FUNCTION public.clients_suivi_lire()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT suivi_jeton_admis() OR NOT current_user_has_capability('clients.view') OR user_cap_scope('clients.view') <> 'all' THEN
    RAISE EXCEPTION 'Suivi des clients refusé' USING ERRCODE='42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(x ORDER BY lower(x->>'nom'), x->>'id') FROM (
    SELECT jsonb_build_object(
      'id', c.id, 'nom', c.nom, 'raison_sociale', c.raison_sociale, 'ville', c.ville, 'type_client', c.type_client, 'secteur', c.secteur,
      'domaines_email', coalesce(to_jsonb(c.domaines_email), '[]'::jsonb), 'emails', to_jsonb(array_remove(array_cat(ARRAY[c.email], c.emails_facturation), NULL)),
      'siren', coalesce(c.siren, left(c.siret, 9)), 'siret_present', c.siret IS NOT NULL, 'adresse_presente', (c.adresse IS NOT NULL AND c.ville IS NOT NULL),
      'mail_facturation_present', coalesce(cardinality(c.emails_facturation), 0) > 0, 'importe_compta', c.import_lot IS NOT NULL,
      'nb_opportunites', s.total, 'nb_signees', s.signees, 'nb_perdues', s.perdues, 'nb_en_cours', s.en_cours,
      'derniere_affaire', d.affaire,
      'derniere_commande_le', greatest(s.signee_le, (SELECT max(b.date_reception) FROM affaire_bons_commande b JOIN affaires a ON a.id=b.affaire_id
                                                     WHERE a.client_id=c.id AND b.annule_le IS NULL)),
      'dernier_echange_le', greatest(
         (SELECT max(o.date)::date FROM opportunite_actions o JOIN affaires a ON a.id=o.affaire_id WHERE a.client_id=c.id AND o.type::text <> 'note_interne'),
         (SELECT max(e.received_at)::date FROM emails_entrants e WHERE e.client_id=c.id),
         (SELECT max(r.fait_le)::date FROM rappels_commerciaux r WHERE r.client_id=c.id)),
      'rappel_du', EXISTS (SELECT 1 FROM rappels_commerciaux r WHERE r.client_id=c.id AND r.fait_le IS NULL AND r.echeance <= (now() AT TIME ZONE 'Europe/Paris')::date),
      'contact', k.contact) AS x
    FROM clients c
    LEFT JOIN LATERAL (SELECT count(*) AS total, count(*) FILTER (WHERE a.phase='signe') AS signees,
        count(*) FILTER (WHERE a.phase='opportunite' AND a.statut_opportunite IN ('perdu','termine')) AS perdues,
        count(*) FILTER (WHERE a.phase='opportunite' AND a.statut_opportunite NOT IN ('perdu','termine')) AS en_cours,
        max(a.signed_at)::date AS signee_le
      FROM affaires a WHERE a.client_id=c.id AND a.archived_at IS NULL) s ON true
    LEFT JOIN LATERAL (SELECT jsonb_build_object('numero', a.numero, 'nom', a.nom, 'date', coalesce(a.date_montage, a.date_opportunite, a.created_at::date)) AS affaire
      FROM affaires a WHERE a.client_id=c.id AND a.archived_at IS NULL
      ORDER BY coalesce(a.date_montage, a.date_opportunite, a.created_at::date) DESC NULLS LAST, a.id LIMIT 1) d ON true
    LEFT JOIN LATERAL (SELECT jsonb_build_object('nom', nullif(btrim(concat_ws(' ', t.prenom, t.nom)), ''), 'email', t.email, 'telephone', t.telephone) AS contact
      FROM client_contacts t WHERE t.client_id=c.id AND t.actif IS NOT FALSE ORDER BY t.created_at, t.id LIMIT 1) k ON true
    WHERE c.actif AND c.fusionne_dans IS NULL) q), '[]'::jsonb);
END $function$;
REVOKE ALL ON FUNCTION public.clients_suivi_lire() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clients_suivi_lire() TO authenticated, service_role;

CREATE FUNCTION public.rappels_commerciaux_lire(_etat text DEFAULT 'ouverts', _type text DEFAULT NULL, _client_id uuid DEFAULT NULL,
   _limit integer DEFAULT 100, _offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT suivi_jeton_admis() OR NOT current_user_has_capability('clients.view') THEN RAISE EXCEPTION 'Rappels refusés' USING ERRCODE='42501'; END IF;
  RETURN (WITH f AS (
      SELECT r.* FROM rappels_commerciaux r
      WHERE (coalesce(_etat,'ouverts') = 'tous' OR r.fait_le IS NULL) AND (_type IS NULL OR r.type=_type) AND (_client_id IS NULL OR r.client_id=_client_id))
    SELECT jsonb_build_object('total', (SELECT count(*) FROM f), 'rows', coalesce((SELECT jsonb_agg(x.j ORDER BY x.rang) FROM (
      SELECT row_number() OVER w AS rang, jsonb_build_object('id', f.id, 'type', f.type, 'objet', f.objet, 'note', f.note, 'echeance', f.echeance,
        'client', jsonb_build_object('id', c.id, 'nom', c.nom),
        'affaire', CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) END,
        'responsable', CASE WHEN f.responsable_id IS NOT NULL THEN jsonb_build_object('id', f.responsable_id, 'nom', p.full_name) END,
        'resultat', f.resultat, 'fait_le', f.fait_le, 'satisfaction', f.satisfaction, 'created_at', f.created_at) AS j
      FROM f JOIN clients c ON c.id=f.client_id LEFT JOIN affaires a ON a.id=f.affaire_id LEFT JOIN profiles p ON p.id=f.responsable_id
      WINDOW w AS (ORDER BY (f.fait_le IS NOT NULL), CASE WHEN f.fait_le IS NULL THEN f.echeance END ASC NULLS LAST, f.fait_le DESC, f.created_at, f.id)
      ORDER BY rang LIMIT least(greatest(coalesce(_limit,100),1),500) OFFSET greatest(coalesce(_offset,0),0)) x), '[]'::jsonb)));
END $function$;
REVOKE ALL ON FUNCTION public.rappels_commerciaux_lire(text,text,uuid,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rappels_commerciaux_lire(text,text,uuid,integer,integer) TO authenticated, service_role;

-- Perdues = opportunités non signées « perdu » ou clôturées (« termine »). Même périmètre que le pipeline. Aucun montant.
CREATE FUNCTION public.opportunites_perdues_lire(_depuis date DEFAULT NULL, _limit integer DEFAULT 25, _offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_tous boolean; v_depuis date;
BEGIN
  IF NOT suivi_jeton_admis() OR NOT current_user_has_capability('section.pipeline_opportunites')
     OR NOT (current_user_has_capability('opportunites.read.all') OR current_user_has_capability('opportunites.read.mine')) THEN
    RAISE EXCEPTION 'Pipeline refusé' USING ERRCODE='42501'; END IF;
  v_tous := current_user_has_capability('opportunites.read.all');
  v_depuis := greatest(coalesce(_depuis, current_date - 90), current_date - 730);
  RETURN (WITH portee AS (
      SELECT a.* FROM affaires a WHERE a.archived_at IS NULL AND (v_tous OR a.charge_affaires_id = auth.uid())),
    perdues AS (
      SELECT p.*, coalesce(p.statut_opportunite_depuis, p.updated_at)::date AS perdue_le FROM portee p
      WHERE p.phase='opportunite' AND p.statut_opportunite IN ('perdu','termine') AND coalesce(p.statut_opportunite_depuis, p.updated_at)::date >= v_depuis),
    gagnees AS (
      SELECT coalesce(p.signed_at, p.statut_opportunite_depuis)::date AS le FROM portee p
      WHERE ((p.phase='signe' AND p.signed_at IS NOT NULL AND p.code_opportunite IS NOT NULL) OR (p.phase='opportunite' AND p.statut_opportunite='gagne'))
        AND coalesce(p.signed_at, p.statut_opportunite_depuis)::date >= v_depuis)
    SELECT jsonb_build_object('depuis', v_depuis, 'total', (SELECT count(*) FROM perdues),
      'synthese', jsonb_build_object(
        'par_raison', coalesce((SELECT jsonb_object_agg(x.r, x.n) FROM (SELECT perte_raison AS r, count(*) AS n FROM perdues WHERE perte_raison IS NOT NULL GROUP BY 1) x), '{}'::jsonb),
        'sans_raison', (SELECT count(*) FROM perdues WHERE perte_raison IS NULL),
        'par_mois', coalesce((SELECT jsonb_agg(jsonb_build_object('mois', m.mois, 'gagnees', m.g, 'perdues', m.p) ORDER BY m.mois) FROM (
            SELECT mois, sum(g)::int AS g, sum(p)::int AS p FROM (
              SELECT to_char(le,'YYYY-MM') AS mois, 1 AS g, 0 AS p FROM gagnees
              UNION ALL SELECT to_char(perdue_le,'YYYY-MM'), 0, 1 FROM perdues) u GROUP BY mois) m), '[]'::jsonb)),
      'rows', coalesce((SELECT jsonb_agg(y.j ORDER BY y.perdue_le DESC, y.id) FROM (
        SELECT p.id, p.perdue_le, jsonb_build_object('affaire_id', p.id, 'numero', p.numero, 'nom', p.nom, 'client', p.client, 'perdue_le', p.perdue_le,
          'typologie_future', p.typologie_future, 'taille', p.taille, 'raison', p.perte_raison, 'detail', p.perte_detail,
          'motif_note', (SELECT o.texte FROM opportunite_actions o WHERE o.affaire_id=p.id AND o.texte ILIKE 'Clôturée perdue%motif%' ORDER BY o.created_at DESC, o.id LIMIT 1),
          'nb_devis', (SELECT count(*) FROM devis d WHERE d.affaire_id=p.id AND NOT d.est_modele AND d.supprime_le IS NULL),
          'dernier_devis_envoye_le', (SELECT max(d.date_envoi) FROM devis d WHERE d.affaire_id=p.id AND NOT d.est_modele AND d.supprime_le IS NULL),
          'jours_ouverts', greatest(p.perdue_le - coalesce(p.date_opportunite, p.created_at::date), 0)) AS j
        FROM perdues p ORDER BY p.perdue_le DESC, p.id LIMIT least(greatest(coalesce(_limit,25),1),500) OFFSET greatest(coalesce(_offset,0),0)) y), '[]'::jsonb)));
END $function$;
REVOKE ALL ON FUNCTION public.opportunites_perdues_lire(date,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.opportunites_perdues_lire(date,integer,integer) TO authenticated, service_role;

-- Devis signés des affaires non archivées et leurs demandes actives. Montants : devis.view hors atelier.
CREATE FUNCTION public.facturation_suivi_lire(_etat text DEFAULT 'a_demander', _limit integer DEFAULT 25, _offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_etat text := coalesce(_etat,'a_demander'); v_tout boolean; v_lim int := least(greatest(coalesce(_limit,25),1),2000); v_off int := greatest(coalesce(_offset,0),0);
BEGIN
  IF NOT suivi_jeton_admis() OR NOT voit_montants_clients() THEN RAISE EXCEPTION 'Suivi de facturation refusé' USING ERRCODE='42501'; END IF;
  IF v_etat NOT IN ('a_demander','demandees','facturees','toutes') THEN RAISE EXCEPTION 'État inconnu'; END IF;
  v_tout := has_role(auth.uid(),'admin') OR current_user_has_capability('devis.rediger');
  RETURN (WITH visibles AS (
      SELECT f.*, CASE WHEN f.bon_commande_id IS NOT NULL THEN (SELECT b.numero FROM affaire_bons_commande b WHERE b.id=f.bon_commande_id) END AS bon_numero,
        (SELECT p.full_name FROM profiles p WHERE p.id=f.demandee_par) AS demandee_par_nom
      FROM facturation_demandes f WHERE f.annulee_le IS NULL),
    demandes AS (
      SELECT v.devis_id, v.affaire_id, jsonb_build_object('id', v.id, 'nature', v.nature, 'pourcentage', v.pourcentage, 'periode', v.periode, 'libelle', v.libelle,
        'note', v.note, 'bon_commande_id', v.bon_commande_id, 'bon_numero', v.bon_numero, 'demandee_le', v.demandee_le, 'demandee_par', v.demandee_par_nom,
        'facture_numero', v.facture_numero, 'facturee_le', v.facturee_le) AS j, v.nature, v.pourcentage, v.facturee_le, v.demandee_le, v.id
      FROM visibles v),
    signes AS (
      SELECT d.id, d.affaire_id, d.numero, d.libelle, d.date_signature, d.livre_le, d.numero_progbat,
        coalesce((d.totaux_snapshot->>'net_ht')::numeric, (d.totaux_snapshot->>'total_ht')::numeric, d.montant_ht) AS montant_ht,
        coalesce(fa.type,'principal') AS devis_type
      FROM devis d LEFT JOIN devis_familles fa ON fa.id=d.famille_id JOIN affaires a ON a.id=d.affaire_id
      WHERE a.archived_at IS NULL AND NOT d.est_modele AND d.supprime_le IS NULL
        AND CASE WHEN d.redige_dans_staffing THEN d.statut_redaction='signe' AND (v_tout OR devis_peut_lire(d.id))
                 ELSE d.statut IN ('signe','en_cours','termine') AND NOT d.archive AND (v_tout OR is_chef_or_admin() OR user_has_affaire_access(d.affaire_id)) END),
    lignes AS (
      SELECT s.*, coalesce((SELECT sum(x.pourcentage) FROM demandes x WHERE x.devis_id=s.id),0) AS pct,
        EXISTS (SELECT 1 FROM demandes x WHERE x.devis_id=s.id AND x.nature IN ('total','solde')) AS complet,
        EXISTS (SELECT 1 FROM demandes x WHERE x.devis_id=s.id AND x.facturee_le IS NULL) AS en_attente,
        EXISTS (SELECT 1 FROM demandes x WHERE x.devis_id=s.id AND x.facturee_le IS NOT NULL) AS facture
      FROM signes s),
    filtrees AS (
      SELECT * FROM lignes l WHERE v_etat='toutes' OR (v_etat='a_demander' AND NOT l.complet AND l.pct < 100)
        OR (v_etat='demandees' AND l.en_attente) OR (v_etat='facturees' AND l.facture))
    SELECT jsonb_build_object('total', (SELECT count(*) FROM filtrees),
      'rows', coalesce((SELECT jsonb_agg(z.j ORDER BY z.rang) FROM (
        SELECT row_number() OVER (ORDER BY f.date_signature DESC NULLS LAST, a.numero, f.id) AS rang, jsonb_build_object(
          'affaire_id', a.id, 'numero', a.numero, 'nom', a.nom, 'client', coalesce(c.nom, a.client), 'client_id', a.client_id,
          'typologie', a.typologie, 'statut_affaire', a.statut, 'date_montage', a.date_montage, 'date_demontage', a.date_demontage,
          'devis_id', f.id, 'devis_numero', f.numero, 'devis_libelle', f.libelle, 'devis_type', f.devis_type, 'date_signature', f.date_signature,
          'livre_le', f.livre_le, 'montant_ht', f.montant_ht, 'numero_progbat', f.numero_progbat,
          'bons', coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'numero', b.numero, 'mentions_facture', b.mentions_facture) ORDER BY b.date_reception, b.id)
              FROM affaire_bons_commande b WHERE b.affaire_id=a.id AND b.annule_le IS NULL AND (b.devis_id IS NULL OR b.devis_id=f.id)), '[]'::jsonb),
          'demandes', coalesce((SELECT jsonb_agg(x.j ORDER BY x.demandee_le, x.id) FROM demandes x WHERE x.devis_id=f.id), '[]'::jsonb),
          'pourcentage_demande', CASE WHEN f.complet THEN 100 ELSE f.pct END,
          'facturation', jsonb_build_object('emails', coalesce(to_jsonb(c.emails_facturation), '[]'::jsonb), 'destinataire', c.destinataire_facturation,
              'plateforme', c.plateforme_facturation, 'conditions_paiement', c.conditions_paiement, 'siren_present', coalesce(c.siren, left(c.siret,9)) IS NOT NULL)) AS j
        FROM filtrees f JOIN affaires a ON a.id=f.affaire_id LEFT JOIN clients c ON c.id=a.client_id
        ORDER BY rang LIMIT v_lim OFFSET v_off) z), '[]'::jsonb),
      -- Demandes sans devis (affaire signée, stockage…) : hors de la liste par devis.
      'sans_devis', CASE WHEN v_etat='a_demander' THEN '[]'::jsonb ELSE coalesce((SELECT jsonb_agg(x.j || jsonb_build_object('affaire_id', a.id,
            'numero', a.numero, 'nom', a.nom, 'client', coalesce(c.nom, a.client), 'client_id', a.client_id) ORDER BY x.demandee_le DESC, x.id)
          FROM demandes x JOIN affaires a ON a.id=x.affaire_id LEFT JOIN clients c ON c.id=a.client_id
          WHERE x.devis_id IS NULL AND a.archived_at IS NULL AND (v_tout OR user_has_affaire_access(a.id))
            AND (v_etat='toutes' OR (v_etat='demandees' AND x.facturee_le IS NULL) OR (v_etat='facturees' AND x.facturee_le IS NOT NULL))), '[]'::jsonb) END));
END $function$;
REVOKE ALL ON FUNCTION public.facturation_suivi_lire(text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.facturation_suivi_lire(text,integer,integer) TO authenticated, service_role;

-- Affaires de stockage non terminées. Montant et notes (elles citent des montants) : devis.view hors atelier.
CREATE FUNCTION public.stockages_suivi_lire()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_montants boolean; v_jour date := (now() AT TIME ZONE 'Europe/Paris')::date;
BEGIN
  IF NOT suivi_jeton_admis() OR NOT current_user_has_capability('section.affaires') OR user_cap_scope('section.affaires') <> 'all' THEN
    RAISE EXCEPTION 'Suivi des stockages refusé' USING ERRCODE='42501'; END IF;
  v_montants := voit_montants_clients();
  RETURN coalesce((SELECT jsonb_agg(q.j ORDER BY q.fin NULLS LAST, q.numero, q.id) FROM (
    SELECT a.id, a.numero, cour.fin, jsonb_build_object('affaire_id', a.id, 'numero', a.numero, 'nom', a.nom, 'client', coalesce(c.nom, a.client),
      'client_id', a.client_id, 'lieu', a.lieu, 'statut', a.statut,
      'periode_courante', CASE WHEN cour.id IS NOT NULL THEN jsonb_build_object('debut', cour.debut, 'fin', cour.fin, 'surface_m2', cour.surface_m2,
          'emplacement', cour.emplacement, 'periodicite', cour.periodicite) END,
      'periodes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'debut', p.debut, 'fin', p.fin, 'surface_m2', p.surface_m2, 'emplacement', p.emplacement,
          'periodicite', p.periodicite, 'devis_id', p.devis_id, 'annule_le', p.annule_le) ORDER BY p.debut DESC, p.id)
          FROM stockage_periodes p WHERE p.affaire_id=a.id), '[]'::jsonb),
      'jours_restants', cour.fin - v_jour,
      'contact', ct.contact,
      'devis', CASE WHEN dv.id IS NOT NULL THEN jsonb_build_object('id', dv.id, 'numero', dv.numero, 'statut', dv.statut)
          || CASE WHEN v_montants THEN jsonb_build_object('montant_ht', dv.montant_ht) ELSE '{}'::jsonb END END)
      || CASE WHEN v_montants THEN jsonb_build_object('notes', a.notes) ELSE '{}'::jsonb END AS j
    FROM affaires a
    LEFT JOIN clients c ON c.id=a.client_id
    LEFT JOIN LATERAL (SELECT * FROM stockage_periodes p WHERE p.affaire_id=a.id AND p.annule_le IS NULL
        ORDER BY (v_jour BETWEEN p.debut AND p.fin) DESC, p.fin DESC, p.id LIMIT 1) cour ON true
    LEFT JOIN LATERAL (SELECT jsonb_build_object('nom', nullif(btrim(concat_ws(' ', t.prenom, t.nom)), ''), 'email', t.email, 'telephone', t.telephone) AS contact
        FROM client_contacts t WHERE t.client_id=a.client_id AND t.actif IS NOT FALSE
        ORDER BY (t.id=a.client_contact_id) DESC NULLS LAST, t.created_at, t.id LIMIT 1) ct ON true
    LEFT JOIN LATERAL (SELECT d.id, d.numero, CASE WHEN d.redige_dans_staffing THEN d.statut_redaction::text ELSE d.statut::text END AS statut,
          coalesce((d.totaux_snapshot->>'net_ht')::numeric, (d.totaux_snapshot->>'total_ht')::numeric, d.montant_ht) AS montant_ht
        FROM devis d WHERE d.affaire_id=a.id AND NOT d.est_modele AND d.supprime_le IS NULL AND d.statut_redaction IS DISTINCT FROM 'remplace'
          AND d.statut_redaction IS DISTINCT FROM 'refuse'
        ORDER BY (d.id=cour.devis_id) DESC NULLS LAST, (d.statut_redaction='signe' OR d.statut='signe') DESC NULLS LAST, d.version DESC NULLS LAST, d.id LIMIT 1) dv ON true
    WHERE a.typologie='stockage' AND a.archived_at IS NULL AND a.statut NOT IN ('termine','annule')) q), '[]'::jsonb);
END $function$;
REVOKE ALL ON FUNCTION public.stockages_suivi_lire() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stockages_suivi_lire() TO authenticated, service_role;

-- ------------------------------------------------------------------ A8. Connecteur : états relus sous verrou et écritures confirmées
-- Les écritures ci-dessous ne sont atteignables qu'après la partie B (mcp_dispatch_write) ; avant, chaque appel est refusé.

CREATE FUNCTION public.mcp_charge_affaires_2_prete()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid = 'public.mcp_assert_write(text)'::regprocedure AND p.prosrc LIKE '%rappel_commercial_enregistrer%');
$function$;
REVOKE ALL ON FUNCTION public.mcp_charge_affaires_2_prete() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_charge_affaires_2_prete() TO authenticated, service_role;

CREATE FUNCTION public.mcp_rappel_empreinte(_p jsonb, _verrou boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.rappels_commerciaux; c public.clients; v_client uuid; v_doublons text := ''; n jsonb := _p->'nouveau_client'; v_siren text;
BEGIN
  IF NOT suivi_jeton_admis() OR NOT current_user_has_capability('clients.view') THEN RAISE EXCEPTION 'Accès client refusé' USING ERRCODE='42501'; END IF;
  IF _p->>'rappel_id' IS NOT NULL THEN
    IF _verrou AND mcp_dispatch_actif() THEN SELECT * INTO r FROM rappels_commerciaux WHERE id=(_p->>'rappel_id')::uuid FOR UPDATE;
    ELSE SELECT * INTO r FROM rappels_commerciaux WHERE id=(_p->>'rappel_id')::uuid; END IF;
    IF r.id IS NULL THEN RAISE EXCEPTION 'Rappel introuvable'; END IF;
  END IF;
  v_client := coalesce(r.client_id, (_p->>'client_id')::uuid);
  IF v_client IS NOT NULL THEN
    IF _verrou AND mcp_dispatch_actif() THEN SELECT * INTO c FROM clients WHERE id=v_client FOR UPDATE;
    ELSE SELECT * INTO c FROM clients WHERE id=v_client; END IF;
    IF c.id IS NULL THEN RAISE EXCEPTION 'Client introuvable'; END IF;
  ELSIF jsonb_typeof(n)='object' THEN
    v_siren := left(n->>'siret', 9);
    SELECT coalesce(string_agg(x.id::text, ',' ORDER BY x.id), '') INTO v_doublons FROM clients x
      WHERE x.nom_normalise=normalize_client_name(n->>'nom') OR (v_siren IS NOT NULL AND coalesce(x.siren, left(x.siret,9))=v_siren);
  END IF;
  RETURN md5(concat_ws(chr(30), coalesce(r::text,''), coalesce(concat_ws(chr(31), c.id::text, c.nom, c.actif::text, c.fusionne_dans::text),''), v_doublons));
END $function$;
REVOKE ALL ON FUNCTION public.mcp_rappel_empreinte(jsonb,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_rappel_empreinte(jsonb,boolean) TO authenticated, service_role;

CREATE FUNCTION public.mcp_facturation_etat(_affaire_id uuid, _verrou boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a public.affaires; v_devis jsonb; v_demandes jsonb; v_bons jsonb; v_client jsonb; v_montants boolean;
BEGIN
  IF NOT suivi_jeton_admis() OR NOT (user_can_write_affaire(_affaire_id,'devis.rediger') OR user_can_write_affaire(_affaire_id,'devis.view')) THEN
    RAISE EXCEPTION 'Accès à la facturation de cette affaire refusé' USING ERRCODE='42501'; END IF;
  v_montants := voit_montants_clients();
  IF _verrou AND mcp_dispatch_actif() THEN
    PERFORM 1 FROM devis WHERE affaire_id=_affaire_id FOR UPDATE;
    PERFORM 1 FROM facturation_demandes WHERE affaire_id=_affaire_id FOR UPDATE;
  END IF;
  SELECT * INTO a FROM affaires WHERE id=_affaire_id AND archived_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Affaire introuvable'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'numero', d.numero, 'version', d.version,
      'signe', CASE WHEN d.redige_dans_staffing THEN d.statut_redaction='signe' ELSE d.statut IN ('signe','en_cours','termine') AND NOT d.archive END,
      'net_ht', coalesce((d.totaux_snapshot->>'net_ht')::numeric, (d.totaux_snapshot->>'total_ht')::numeric, d.montant_ht)) ORDER BY d.id), '[]'::jsonb)
    INTO v_devis FROM devis d WHERE d.affaire_id=_affaire_id AND NOT d.est_modele AND d.supprime_le IS NULL;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'devis_id', f.devis_id, 'nature', f.nature, 'pourcentage', f.pourcentage,
      'facturee_le', f.facturee_le) ORDER BY f.id), '[]'::jsonb)
    INTO v_demandes FROM facturation_demandes f WHERE f.affaire_id=_affaire_id AND f.annulee_le IS NULL;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'numero', b.numero, 'devis_id', b.devis_id, 'mentions_facture', b.mentions_facture) ORDER BY b.id), '[]'::jsonb)
    INTO v_bons FROM affaire_bons_commande b WHERE b.affaire_id=_affaire_id AND b.annule_le IS NULL;
  SELECT jsonb_build_object('id', c.id, 'nom', c.nom, 'emails_facturation', coalesce(to_jsonb(c.emails_facturation), '[]'::jsonb),
      'siren_present', coalesce(c.siren, left(c.siret,9)) IS NOT NULL) INTO v_client FROM clients c WHERE c.id=a.client_id;
  RETURN jsonb_build_object('empreinte', md5(concat_ws(chr(30), a.phase::text, v_devis::text, v_demandes::text, v_bons::text)),
    'affaire', jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom, 'phase', a.phase, 'client', a.client), 'client', v_client,
    'devis', CASE WHEN v_montants THEN v_devis ELSE (SELECT coalesce(jsonb_agg(x - 'net_ht'), '[]'::jsonb) FROM jsonb_array_elements(v_devis) x) END,
    'demandes', v_demandes, 'bons', v_bons);
END $function$;
REVOKE ALL ON FUNCTION public.mcp_facturation_etat(uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_facturation_etat(uuid,boolean) TO authenticated, service_role;

CREATE FUNCTION public.mcp_stockage_etat(_affaire_id uuid, _verrou boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v jsonb; v_typo text;
BEGIN
  IF NOT suivi_jeton_admis() OR NOT (user_can_write_affaire(_affaire_id,'section.affaires') OR user_can_write_affaire(_affaire_id,'devis.rediger')) THEN
    RAISE EXCEPTION 'Accès au stockage de cette affaire refusé' USING ERRCODE='42501'; END IF;
  IF _verrou AND mcp_dispatch_actif() THEN PERFORM 1 FROM stockage_periodes WHERE affaire_id=_affaire_id FOR UPDATE; END IF;
  SELECT typologie INTO v_typo FROM affaires WHERE id=_affaire_id;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'debut', debut, 'fin', fin) ORDER BY debut, id), '[]'::jsonb) INTO v
    FROM stockage_periodes WHERE affaire_id=_affaire_id AND annule_le IS NULL;
  RETURN jsonb_build_object('empreinte', md5(v::text), 'typologie', v_typo, 'periodes', v);
END $function$;
REVOKE ALL ON FUNCTION public.mcp_stockage_etat(uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_stockage_etat(uuid,boolean) TO authenticated, service_role;

CREATE FUNCTION public.mcp_budget_client_confirme(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE avant jsonb;
BEGIN
  PERFORM mcp_charge_affaires_garde('budget_client_enregistrer', _p, ARRAY['mode','montant_ht','annonce_le','source','avant']);
  SELECT jsonb_build_object('montant_ht',montant_ht,'annonce_le',annonce_le,'source',source) INTO avant FROM affaire_budgets_client WHERE affaire_id=_affaire_id;
  IF coalesce(avant,'null'::jsonb) IS DISTINCT FROM coalesce(_p->'avant','null'::jsonb) THEN
    RAISE EXCEPTION 'Les données ont changé depuis l''aperçu : demander un nouvel aperçu'; END IF;
  RETURN budget_client_enregistrer(_affaire_id, (_p->>'montant_ht')::numeric, (_p->>'annonce_le')::date, _p->>'source');
END $function$;
REVOKE ALL ON FUNCTION public.mcp_budget_client_confirme(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_budget_client_confirme(uuid,jsonb) TO authenticated, service_role;

CREATE FUNCTION public.mcp_opportunite_raison_perte_confirme(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE avant jsonb;
BEGIN
  PERFORM mcp_charge_affaires_garde('opportunite_raison_perte', _p, ARRAY['mode','raison','detail','avant']);
  SELECT jsonb_build_object('raison',perte_raison,'detail',perte_detail) INTO avant FROM affaires WHERE id=_affaire_id;
  IF avant IS DISTINCT FROM _p->'avant' THEN RAISE EXCEPTION 'Les données ont changé depuis l''aperçu : demander un nouvel aperçu'; END IF;
  RETURN opportunite_perte_raison_enregistrer(_affaire_id, _p->>'raison', _p->>'detail');
END $function$;
REVOKE ALL ON FUNCTION public.mcp_opportunite_raison_perte_confirme(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_opportunite_raison_perte_confirme(uuid,jsonb) TO authenticated, service_role;

-- L'empreinte du client et du rappel est relue sous verrou par mcp_execute_write_locked (partie B) avant cet appel.
CREATE FUNCTION public.mcp_rappel_commercial_confirme(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE n jsonb := _p->'nouveau_client'; f jsonb := _p->'fait'; k text; v_client uuid := (_p->>'client_id')::uuid; ct jsonb; apres public.clients;
  v_cols text; v_vals text; v_siren text; champs jsonb; v_cree boolean := false;
BEGIN
  PERFORM mcp_charge_affaires_garde('rappel_commercial_enregistrer', _p,
    ARRAY['mode','rappel_id','client_id','nouveau_client','affaire_id','type','objet','note','echeance','responsable_id','fait']);
  IF _p->>'rappel_id' IS NOT NULL THEN
    IF f IS NOT NULL AND jsonb_typeof(f)='object' THEN
      RETURN rappel_commercial_terminer((_p->>'rappel_id')::uuid, f->>'resultat', f->>'note', (f->>'satisfaction')::integer,
        f->'suite'->>'objet', (f->'suite'->>'echeance')::date);
    END IF;
    RETURN rappel_commercial_modifier((_p->>'rappel_id')::uuid, (_p->>'echeance')::date, _p->>'note', (_p->>'responsable_id')::uuid, _p->>'objet');
  END IF;
  IF jsonb_typeof(n)='object' THEN
    IF v_client IS NOT NULL THEN RAISE EXCEPTION 'Indiquer client_id ou nouveau_client, pas les deux'; END IF;
    IF NOT is_chef_or_admin() THEN RAISE EXCEPTION 'Création d''un client réservée aux chefs d''équipe et aux admins' USING ERRCODE='42501'; END IF;
    ct := n->'contact'; champs := n - 'contact';
    FOR k IN SELECT jsonb_object_keys(champs) LOOP
      IF k NOT IN ('nom','site_web','telephone','email','adresse','code_postal','ville','siret','siren') THEN RAISE EXCEPTION 'Champ interdit : %', k; END IF;
      IF jsonb_typeof(champs->k)<>'string' OR btrim(champs->>k)='' THEN RAISE EXCEPTION 'Valeur vide refusée pour %', k; END IF;
    END LOOP;
    IF NOT champs ? 'nom' THEN RAISE EXCEPTION 'Nom obligatoire pour créer un client'; END IF;
    IF EXISTS (SELECT 1 FROM clients WHERE nom_normalise=normalize_client_name(champs->>'nom')) THEN RAISE EXCEPTION 'Un client porte déjà ce nom'; END IF;
    v_siren := coalesce(champs->>'siren', left(champs->>'siret', 9));
    IF v_siren IS NOT NULL AND EXISTS (SELECT 1 FROM clients WHERE actif AND coalesce(siren, left(siret,9))=v_siren) THEN
      RAISE EXCEPTION 'Un client actif porte déjà ce SIREN'; END IF;
    SELECT string_agg(format('%I', x), ','), string_agg(format('p.%I', x), ',') INTO v_cols, v_vals FROM jsonb_object_keys(champs) x;
    EXECUTE format('INSERT INTO public.clients AS t (%s, created_by) SELECT %s, $2 FROM jsonb_populate_record(NULL::public.clients,$1) p RETURNING t.*', v_cols, v_vals)
      INTO apres USING champs, auth.uid();
    FOR k IN SELECT jsonb_object_keys(champs) LOOP
      IF to_jsonb(apres)->k IS DISTINCT FROM champs->k THEN RAISE EXCEPTION 'Valeur non conforme pour « % » : la fiche l''aurait écartée, rien n''a été écrit', k; END IF;
    END LOOP;
    v_client := apres.id; v_cree := true;
    IF jsonb_typeof(ct)='object' THEN
      FOR k IN SELECT jsonb_object_keys(ct) LOOP
        IF k NOT IN ('prenom','nom','fonction','email','telephone') THEN RAISE EXCEPTION 'Champ de contact interdit : %', k; END IF;
      END LOOP;
      IF coalesce(ct->>'nom', ct->>'prenom', ct->>'email') IS NULL THEN RAISE EXCEPTION 'Un contact demande au moins un prénom, un nom ou un e-mail'; END IF;
      INSERT INTO client_contacts(client_id,prenom,nom,fonction,email,telephone,created_by)
      VALUES (v_client, ct->>'prenom', ct->>'nom', ct->>'fonction', ct->>'email', ct->>'telephone', auth.uid());
    END IF;
  END IF;
  IF v_client IS NULL THEN RAISE EXCEPTION 'Client obligatoire'; END IF;
  RETURN rappel_commercial_creer(v_client, _p->>'type', _p->>'objet', _p->>'note', (_p->>'echeance')::date, (_p->>'responsable_id')::uuid, _affaire_id)
    || jsonb_build_object('client_id', v_client, 'client_cree', v_cree);
END $function$;
REVOKE ALL ON FUNCTION public.mcp_rappel_commercial_confirme(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_rappel_commercial_confirme(uuid,jsonb) TO authenticated, service_role;

CREATE FUNCTION public.mcp_facturation_demander_confirme(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM mcp_charge_affaires_garde('facturation_demander', _p,
    ARRAY['mode','devis_id','nature','pourcentage','periode','libelle','bon_de_commande_id','note','empreinte']);
  IF mcp_facturation_etat(_affaire_id, true)->>'empreinte' IS DISTINCT FROM _p->>'empreinte' THEN
    RAISE EXCEPTION 'Les données ont changé depuis l''aperçu : demander un nouvel aperçu'; END IF;
  RETURN facturation_demande_creer(_affaire_id, _p->>'nature', (_p->>'devis_id')::uuid, (_p->>'pourcentage')::numeric, _p->>'periode',
    _p->>'libelle', (_p->>'bon_de_commande_id')::uuid, _p->>'note');
END $function$;
REVOKE ALL ON FUNCTION public.mcp_facturation_demander_confirme(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_facturation_demander_confirme(uuid,jsonb) TO authenticated, service_role;

CREATE FUNCTION public.mcp_stockage_periode_confirme(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM mcp_charge_affaires_garde('stockage_periode_enregistrer', _p,
    ARRAY['mode','debut','fin','surface_m2','emplacement','periodicite','devis_id','note','empreinte']);
  IF mcp_stockage_etat(_affaire_id, true)->>'empreinte' IS DISTINCT FROM _p->>'empreinte' THEN
    RAISE EXCEPTION 'Les données ont changé depuis l''aperçu : demander un nouvel aperçu'; END IF;
  RETURN stockage_periode_enregistrer(_affaire_id, (_p->>'debut')::date, (_p->>'fin')::date, (_p->>'surface_m2')::numeric, _p->>'emplacement',
    _p->>'periodicite', (_p->>'devis_id')::uuid, _p->>'note');
END $function$;
REVOKE ALL ON FUNCTION public.mcp_stockage_periode_confirme(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_stockage_periode_confirme(uuid,jsonb) TO authenticated, service_role;

-- Note de frais pour SOI, toujours « en_attente » ; aucune validation ni remboursement. Écrite sous les politiques de la personne.
CREATE FUNCTION public.mcp_note_de_frais_confirme(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid; v_ttc numeric := (_p->>'montant_ttc')::numeric; v_ht numeric := (_p->>'montant_ht')::numeric; v_tva numeric := (_p->>'montant_tva')::numeric;
  v_libre text := nullif(btrim(coalesce(_p->>'chantier_libre','')),''); v_path text := _p->>'justificatif_path';
BEGIN
  PERFORM mcp_charge_affaires_garde('note_de_frais_creer', _p, ARRAY['mode','date_depense','fournisseur','categorie','montant_ttc','taux_tva',
    'montant_ht','montant_tva','affaire_id','chantier_libre','commentaire','justificatif_path']);
  IF (_affaire_id IS NULL) = (v_libre IS NULL) THEN RAISE EXCEPTION 'Indiquer affaire_id ou chantier_libre, exclusivement'; END IF;
  IF length(btrim(coalesce(_p->>'fournisseur',''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Fournisseur obligatoire'; END IF;
  IF coalesce(_p->>'categorie','') NOT IN ('repas','carburant','peage_parking','transport','hebergement','materiel','fournitures','autre') THEN RAISE EXCEPTION 'Catégorie inconnue'; END IF;
  IF (_p->>'taux_tva')::numeric NOT IN (20,10,5.5,0) THEN RAISE EXCEPTION 'Taux de TVA inconnu'; END IF;
  IF v_ttc IS NULL OR v_ttc <= 0 OR v_ht IS NULL OR v_tva IS NULL OR abs(v_ht + v_tva - v_ttc) > 0.01 THEN RAISE EXCEPTION 'Montants incohérents'; END IF;
  IF _p->>'date_depense' IS NULL OR (_p->>'date_depense')::date > (now() AT TIME ZONE 'Europe/Paris')::date THEN RAISE EXCEPTION 'Date de dépense manquante ou dans le futur'; END IF;
  IF v_path IS NOT NULL AND (split_part(v_path,'/',1) <> auth.uid()::text OR v_path ~ '\.\.') THEN RAISE EXCEPTION 'Justificatif refusé'; END IF;
  INSERT INTO notes_de_frais(user_id,date_depense,fournisseur,categorie,montant_ttc,taux_tva,montant_tva,montant_ht,affaire_id,chantier_libre,commentaire,justificatif_path,statut)
  VALUES (auth.uid(),(_p->>'date_depense')::date,btrim(_p->>'fournisseur'),_p->>'categorie',v_ttc,(_p->>'taux_tva')::numeric,v_tva,v_ht,_affaire_id,v_libre,
    nullif(btrim(_p->>'commentaire'),''),v_path,'en_attente')
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('note_id', v_id, 'statut_note', 'en_attente');
END $function$;
REVOKE ALL ON FUNCTION public.mcp_note_de_frais_confirme(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_note_de_frais_confirme(uuid,jsonb) TO authenticated, service_role;
