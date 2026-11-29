// Matching columns only, in disposable PostgreSQL; no production identity or data.
export const PLANNING_FIXTURE_SQL = `
CREATE TYPE public.confirmation_status AS ENUM ('non_requise','en_attente','confirmee','refusee');
ALTER TABLE public.employes ADD COLUMN metier_principal_id integer;
CREATE TABLE public.dispos_intervenants(id uuid PRIMARY KEY,employe_id uuid,prenom text,nom text);
CREATE TABLE public.assignations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),employe_id uuid,dispos_intervenant_id uuid,affaire_id uuid,metier_id integer,date date,demi_journee text,pole_planning text,est_chef_jour boolean NOT NULL DEFAULT false,statut_confirmation public.confirmation_status DEFAULT 'non_requise');
CREATE TABLE public.absences(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),employe_id uuid,date_debut date,date_fin date,demi_journee text,valide boolean,motif text);
`;
export const PLANNING_SEED_SQL = `
INSERT INTO employes(id,prenom,nom,metier_principal_id) VALUES
 ('00000000-0000-0000-0000-000000000101','Alice','Martin',3),
 ('00000000-0000-0000-0000-000000000102','Bruno','Dupont',1),
 ('00000000-0000-0000-0000-000000000103','Camille','Robert',3);
INSERT INTO assignations(employe_id,affaire_id,metier_id,date,demi_journee,pole_planning)
 SELECT e.id,'00000000-0000-0000-0000-000000000010',e.metier_principal_id,
 (clock_timestamp() AT TIME ZONE 'Europe/Paris')::date+j,
 CASE WHEN e.prenom='Alice' THEN 'AM' WHEN e.prenom='Bruno' THEN 'PM' ELSE 'JOURNEE' END,'atelier'
 FROM employes e CROSS JOIN generate_series(0,4)j WHERE e.prenom IN ('Alice','Bruno','Camille');
INSERT INTO absences(employe_id,date_debut,date_fin,demi_journee,valide,motif) VALUES
 ('00000000-0000-0000-0000-000000000103',(clock_timestamp() AT TIME ZONE 'Europe/Paris')::date,(clock_timestamp() AT TIME ZONE 'Europe/Paris')::date,'PM',true,'MOTIF_SECRET');
`;