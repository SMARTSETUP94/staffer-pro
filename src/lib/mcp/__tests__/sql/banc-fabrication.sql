-- Banc jetable uniquement (PGlite) : environnement minimal du connecteur autour de la proposition mcp-fabrication.
-- Les deux fonctions recopiées sont les définitions lues en base le 04/12/2026 ; le reste est un décor fictif.
ALTER TABLE affaire_documents ADD COLUMN IF NOT EXISTS uploaded_by uuid;
ALTER TABLE affaire_documents ADD COLUMN nom_lisible text, ADD COLUMN description text, ADD COLUMN categorie text, ADD COLUMN categorie_source text,
  ADD COLUMN empreinte_sha256 text, ADD COLUMN document_parent_id uuid, ADD COLUMN uploaded_at timestamptz DEFAULT now();
ALTER TABLE affaire_documents ALTER COLUMN id SET DEFAULT gen_random_uuid();
CREATE TABLE public.mcp_connections(user_id uuid, client_id text, revoked_at timestamptz);
CREATE TABLE public.mcp_write_dispatch_context(txid bigint, tool text, user_id uuid, client_id text, created_at timestamptz DEFAULT now());
CREATE FUNCTION public.is_feature_flag_enabled(_flag_key text) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT true$$;
CREATE FUNCTION public.user_can_write_affaire(_id uuid, _cap text) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT true$$;
CREATE OR REPLACE FUNCTION public.mcp_dispatch_actif()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS(SELECT 1 FROM public.mcp_write_dispatch_context WHERE txid=txid_current());
$function$;
CREATE OR REPLACE FUNCTION public.mcp_document_affaire_ajouter(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid; v_ex uuid; v_sha text := _p->>'empreinte_sha256'; v_cat text := NULLIF(_p->>'categorie','');
BEGIN
  IF NOT mcp_dispatch_actif() THEN RAISE EXCEPTION 'Écriture MCP hors confirmation refusée'; END IF;
  IF NOT user_can_write_affaire(_affaire_id, 'section.affaires') THEN RAISE EXCEPTION 'Droits insuffisants sur cette affaire' USING ERRCODE='42501'; END IF;
  IF v_sha IS NULL OR v_sha !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Empreinte obligatoire'; END IF;
  IF coalesce(_p->>'mime','') NOT IN ('image/jpeg','image/png','application/pdf') THEN RAISE EXCEPTION 'Type refusé (JPG, PNG ou PDF)'; END IF;
  IF coalesce((_p->>'size_bytes')::bigint,0) NOT BETWEEN 1 AND 10485760 THEN RAISE EXCEPTION 'Taille refusée (10 Mo maximum)'; END IF;
  IF (_p->>'storage_path') IS DISTINCT FROM (_affaire_id::text||'/mcp/'||v_sha||'.'||CASE _p->>'mime' WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png' ELSE 'pdf' END) THEN RAISE EXCEPTION 'Chemin de dépôt incohérent'; END IF;
  SELECT id INTO v_ex FROM affaire_documents WHERE affaire_id=_affaire_id AND empreinte_sha256=v_sha AND deleted_at IS NULL AND document_parent_id IS NULL ORDER BY uploaded_at LIMIT 1;
  IF v_ex IS NOT NULL THEN RETURN jsonb_build_object('document_id',v_ex,'doublon',true); END IF;
  INSERT INTO affaire_documents(affaire_id,storage_path,filename,nom_lisible,mime_type,taille_bytes,description,uploaded_by,categorie,categorie_source,empreinte_sha256)
  VALUES (_affaire_id, _p->>'storage_path', left(coalesce(NULLIF(trim(_p->>'nom'),''), v_sha),255),
          left(NULLIF(trim(_p->>'nom'),''),120), _p->>'mime', (_p->>'size_bytes')::bigint,
          left('Déposé par Claude — Source : '||coalesce(NULLIF(trim(_p->>'source'),''),'Claude'),500), auth.uid(), v_cat, CASE WHEN v_cat IS NULL THEN NULL ELSE 'ia' END, v_sha)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('document_id',v_id,'doublon',false);
END $function$;
-- Versions antérieures fictives des deux fonctions redéfinies : mêmes signatures, même propriétaire qu'en base.
CREATE ROLE mcp_business_rls NOLOGIN; GRANT authenticated TO mcp_business_rls;
CREATE FUNCTION public.mcp_assert_write(_tool text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$ BEGIN RAISE EXCEPTION 'Outil ou droit métier refusé'; END $$;
CREATE FUNCTION public.mcp_dispatch_write(_tool text, _p jsonb, _affaire_id uuid, _etape_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$ BEGIN RAISE EXCEPTION 'Outil interdit'; END $$;
ALTER FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) OWNER TO mcp_business_rls;
REVOKE ALL ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) FROM PUBLIC;
GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
-- Comme en base : la répartition n'est pas appelable directement par les comptes connectés.
REVOKE ALL ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) FROM PUBLIC, authenticated;
