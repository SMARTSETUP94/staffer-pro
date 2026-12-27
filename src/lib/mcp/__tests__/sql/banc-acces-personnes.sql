-- Banc jetable (PGlite) du lot 2.17 : tables réduites aux colonnes utilisées, droits par défaut comme en production.
-- Les fonctions de droits réelles sont chargées ensuite depuis reference-avant-acces-personnes.sql. Données fictives.
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;

CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
CREATE TABLE auth.users(id uuid PRIMARY KEY, email text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;

CREATE TYPE public.app_role AS ENUM ('admin','chef_chantier','employe','chef_metier_scoped','rh','commercial','bureau_etude','atelier_chef','atelier_metier','logistique','poseur','chef_pose','ecran_atelier');
CREATE TYPE public.user_status AS ENUM ('invite','actif','desactive');
CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, email text);
CREATE TABLE public.user_roles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL, status public.user_status NOT NULL DEFAULT 'actif', UNIQUE (user_id, role));
CREATE TABLE public.role_capabilities(role public.app_role NOT NULL, capability text NOT NULL, granted boolean NOT NULL DEFAULT false,
  scope text NOT NULL DEFAULT 'all', PRIMARY KEY (role, capability));
CREATE TABLE public.feature_flags(flag_key text PRIMARY KEY, enabled_globally boolean NOT NULL DEFAULT false,
  enabled_for_user_ids uuid[] NOT NULL DEFAULT '{}', enabled_for_roles text[] NOT NULL DEFAULT '{}');
CREATE TABLE public.mcp_connections(user_id uuid NOT NULL, client_id text NOT NULL, revoked_at timestamptz, PRIMARY KEY (user_id, client_id));
