-- Lot 2.24 (1/2), à approuver par Gabin : créer une opportunité pour un client ou un contact déjà connu ne se refuse plus.
-- Remplace une seule fonction existante. Aucune table, aucun droit, aucune donnée modifiés par la migration.
DO $garde$ BEGIN
  IF md5(pg_get_functiondef('public.app_creer_opportunite_client(jsonb)'::regprocedure)) <> 'cd6b62992289b6153db4f8be28e91bdc' THEN
    RAISE EXCEPTION 'app_creer_opportunite_client a changé depuis la préparation de ce lot : ne rien remplacer, prévenir Gabin.';
  END IF;
END $garde$;

CREATE OR REPLACE FUNCTION public.app_creer_opportunite_client(_p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  c public.clients; k public.client_contacts; a uuid; patch jsonb; n integer := 0;
  v_client text := NULLIF(btrim(_p->>'client_nom'), '');
  v_cle text := regexp_replace(devis_normalize(_p->>'client_nom'),'[^a-z0-9]+','','g');
  v_nom text := NULLIF(btrim(_p->'contact'->>'nom'), '');
  v_email text := NULLIF(btrim(_p->'contact'->>'email'), '');
  v_tel text := NULLIF(btrim(_p->'contact'->>'telephone'), '');
  v_client_repris boolean := false; v_contact_repris boolean := false;
BEGIN
  IF auth.jwt()->>'client_id' IS NOT NULL AND current_user<>'mcp_business_rls' THEN RAISE EXCEPTION 'Écriture OAuth uniquement via confirmation MCP'; END IF;
  IF NOT user_has_cap('action.create_opportunite') THEN RAISE EXCEPTION 'Droit création insuffisant'; END IF;

  -- 1. Le client : par son identifiant, sinon par son nom, sans tenir compte des majuscules, des accents ni de la ponctuation.
  IF _p->>'client_id' IS NOT NULL THEN
    SELECT * INTO c FROM clients WHERE id=(_p->>'client_id')::uuid;
    IF c.id IS NULL THEN RAISE EXCEPTION 'Client introuvable'; END IF;
  ELSE
    IF v_client IS NULL THEN RAISE EXCEPTION 'Nom du client obligatoire'; END IF;
    SELECT * INTO c FROM clients
     WHERE lower(btrim(nom))=lower(v_client)
        OR (v_cle<>'' AND regexp_replace(devis_normalize(nom),'[^a-z0-9]+','','g')=v_cle)
        OR (btrim(nom_normalise)<>'' AND btrim(nom_normalise)=btrim(normalize_client_name(v_client)))
     ORDER BY (lower(btrim(nom))=lower(v_client)) DESC, (regexp_replace(devis_normalize(nom),'[^a-z0-9]+','','g')=v_cle) DESC, actif DESC, created_at, id LIMIT 1;
    -- L'index unique des clients remplace les lettres accentuées par un blanc : deux noms différents peuvent s'y confondre. Là, une personne choisit.
    IF c.id IS NOT NULL AND regexp_replace(devis_normalize(c.nom),'[^a-z0-9]+','','g')<>v_cle THEN
      RAISE EXCEPTION 'Un client au nom très proche existe déjà : « % ». Choisissez-le, ou précisez le nom.', c.nom;
    END IF;
  END IF;
  -- Une fiche fusionnée renvoie à la fiche conservée.
  WHILE c.fusionne_dans IS NOT NULL AND n<5 LOOP SELECT * INTO c FROM clients WHERE id=c.fusionne_dans; n:=n+1; END LOOP;
  IF c.id IS NOT NULL AND NOT c.actif THEN
    RAISE EXCEPTION 'Ce client existe déjà, mais sa fiche est archivée : « % ». Réactivez-la dans Staffing, puis recommencez.', c.nom;
  END IF;
  v_client_repris := c.id IS NOT NULL;
  IF c.id IS NULL THEN
    IF COALESCE((_p->>'creer_client')::boolean,false)=false THEN RAISE EXCEPTION 'Client inconnu: confirmer creer_client=true dans un nouvel aperçu'; END IF;
    INSERT INTO clients(nom,created_by) VALUES(v_client,auth.uid()) RETURNING * INTO c;
  END IF;

  a:=create_opportunite(c.nom,_p->>'intitule','9000',COALESCE((_p->>'charge_affaires_id')::uuid,auth.uid()),'petit',CURRENT_DATE,_p->>'description');
  patch:=jsonb_build_object('client_id',c.id,'lieu',_p->>'lieu','date_montage',_p->>'date_montage','date_demontage',_p->>'date_demontage','date_evenement_debut',_p->>'date_evenement','typologie_future',_p->>'typologie_future','ca_estime_ht',_p->'ca_estime_ht','opportunite_source',_p->'source');

  -- 2. Le contact : même e-mail chez ce client, ou même nom complet s'il n'y a pas d'e-mail. Repris tel quel ; seules ses cases vides se complètent.
  IF _p ? 'contact' AND (v_nom IS NOT NULL OR v_email IS NOT NULL OR v_tel IS NOT NULL) THEN
    IF v_email IS NOT NULL THEN
      SELECT * INTO k FROM client_contacts WHERE client_id=c.id AND lower(btrim(email))=lower(v_email) ORDER BY actif DESC, id LIMIT 1;
    ELSIF v_nom IS NOT NULL THEN
      SELECT * INTO k FROM client_contacts WHERE client_id=c.id AND actif
        AND devis_normalize(btrim(concat_ws(' ',NULLIF(btrim(prenom),''),NULLIF(btrim(nom),''))))=devis_normalize(v_nom) ORDER BY id LIMIT 1;
    END IF;
    v_contact_repris := k.id IS NOT NULL;
    IF v_contact_repris THEN
      -- Sans le droit de modifier un client, cette ligne ne change rien (règles de la table).
      UPDATE client_contacts SET
        nom=CASE WHEN NULLIF(btrim(nom),'') IS NULL AND NULLIF(btrim(prenom),'') IS NULL THEN COALESCE(v_nom,nom) ELSE nom END,
        telephone=COALESCE(NULLIF(btrim(telephone),''),v_tel), updated_at=now()
       WHERE id=k.id AND ((v_tel IS NOT NULL AND NULLIF(btrim(telephone),'') IS NULL)
          OR (v_nom IS NOT NULL AND NULLIF(btrim(nom),'') IS NULL AND NULLIF(btrim(prenom),'') IS NULL));
    ELSE
      INSERT INTO client_contacts(client_id,nom,email,telephone,created_by) VALUES(c.id,v_nom,v_email,v_tel,auth.uid()) RETURNING * INTO k;
    END IF;
    patch:=patch || jsonb_build_object('client_contact_id',k.id);
  END IF;

  PERFORM app_modifier_affaire(a,patch);
  RETURN (SELECT jsonb_build_object('id',id,'affaire_id',id,'numero',numero,'client_id',client_id,'client_repris',v_client_repris,'contact_repris',v_contact_repris) FROM affaires WHERE id=a);
END $function$;
