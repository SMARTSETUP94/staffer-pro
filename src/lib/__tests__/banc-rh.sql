-- Banc jetable uniquement (PGlite) : ce que le lot 2.19 lit et que la chaîne des heures n'avait pas.
-- Colonnes réduites à celles utilisées ; rangement de fichiers et pgcrypto remplacés par des doublures. Données fictives.
CREATE TYPE public.statut_contrat_type AS ENUM ('CDI','CDDU intermittent','CDD chantier','Intérim','Apprenti','Intermittent','Auto-entrepreneur');
ALTER TABLE public.employes ADD COLUMN IF NOT EXISTS est_cadre boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS forfait boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS taux_horaire_brut numeric, ADD COLUMN IF NOT EXISTS poste_principal text, ADD COLUMN IF NOT EXISTS adresse text, ADD COLUMN IF NOT EXISTS code_postal text,
  ADD COLUMN IF NOT EXISTS ville text, ADD COLUMN IF NOT EXISTS date_naissance date, ADD COLUMN IF NOT EXISTS telephone text, ADD COLUMN IF NOT EXISTS mobile text,
  ADD COLUMN IF NOT EXISTS email text, ADD COLUMN IF NOT EXISTS statut_contrat public.statut_contrat_type, ADD COLUMN IF NOT EXISTS agence_interim text;
ALTER TABLE public.affaires ADD COLUMN IF NOT EXISTS lieu text, ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email text;
CREATE TABLE IF NOT EXISTS public.devis_postes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), devis_id uuid, heures_prevues numeric);
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'system';

CREATE FUNCTION extensions.digest(bytea, text) RETURNS bytea LANGUAGE sql IMMUTABLE AS $$SELECT sha256($1)$$;
CREATE FUNCTION extensions.gen_random_bytes(n integer) RETURNS bytea LANGUAGE sql VOLATILE AS
  $$SELECT substring(decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex') FROM 1 FOR n)$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA extensions TO anon, authenticated;

CREATE SCHEMA storage;
CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text NOT NULL, name text NOT NULL);
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS
  $$SELECT (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]$$;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated;
-- Un autre rangement de l'application, avec sa propre règle : la mise en place RH ne doit pas le gêner.
CREATE POLICY autre_rangement ON storage.objects FOR ALL TO authenticated USING (bucket_id = 'photos') WITH CHECK (bucket_id = 'photos');
