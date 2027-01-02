// Banc jetable (PGlite) : ce que le dossier de la société lit et que la chaîne des heures n'a pas.
export const BANC_SOCIETE = `
  ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'system';
  CREATE TABLE IF NOT EXISTS public.vehicules(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nom text NOT NULL, immatriculation text,
    date_expiration_assurance date, actif boolean NOT NULL DEFAULT true);
  ALTER TABLE public.vehicules ADD COLUMN IF NOT EXISTS immatriculation text, ADD COLUMN IF NOT EXISTS date_expiration_assurance date,
    ADD COLUMN IF NOT EXISTS actif boolean NOT NULL DEFAULT true;
  ALTER TABLE public.capabilities ADD COLUMN IF NOT EXISTS label text, ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS category text, ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
  CREATE UNIQUE INDEX IF NOT EXISTS banc_capabilities_cle ON public.capabilities(key);
  CREATE UNIQUE INDEX IF NOT EXISTS banc_role_capabilities_cle ON public.role_capabilities(role, capability);
`;
