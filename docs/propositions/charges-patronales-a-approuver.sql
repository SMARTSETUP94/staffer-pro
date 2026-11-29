-- PROPOSITION — NON APPLIQUÉE. Lot 3 : charges patronales versionnées.
-- Additif. Les taux initiaux sont ceux transmis par Gabin, tous marqués « à valider ».

CREATE TABLE public.charges_patronales_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  libelle text NOT NULL,
  date_effet date NOT NULL,
  source text NOT NULL,
  smic_horaire numeric(8,4),            -- saisi par un admin, sert aux seuils
  plafond_horaire_ss numeric(8,4),      -- plafond horaire de la sécurité sociale
  validee_expert_comptable boolean NOT NULL DEFAULT false,
  validee_par uuid, validee_le timestamptz,
  cree_par uuid, cree_le timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.charges_patronales_lignes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES public.charges_patronales_versions(id) ON DELETE CASCADE,
  organisme text NOT NULL,              -- URSSAF, France Travail, Audiens, Congés Spectacles, Thalie Santé, AFDAS
  code text NOT NULL,
  libelle text NOT NULL,
  taux numeric(7,4),                    -- en %, vide = à saisir (AT/MP, versement mobilité)
  taux_reduit numeric(7,4),             -- appliqué si le brut ≤ seuil_smic × SMIC
  seuil_smic numeric(5,2),
  plafonnee boolean NOT NULL DEFAULT false,
  a_confirmer boolean NOT NULL DEFAULT true,
  ordre int NOT NULL DEFAULT 0,
  UNIQUE (version_id, code)
);
CREATE INDEX charges_patronales_lignes_version_idx ON public.charges_patronales_lignes (version_id, ordre);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.charges_patronales_versions, public.charges_patronales_lignes TO authenticated;
GRANT ALL ON public.charges_patronales_versions, public.charges_patronales_lignes TO service_role;
ALTER TABLE public.charges_patronales_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.charges_patronales_lignes ENABLE ROW LEVEL SECURITY;
CREATE POLICY charges_versions_admin ON public.charges_patronales_versions FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY charges_lignes_admin ON public.charges_patronales_lignes FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- Version initiale (non validée).
WITH v AS (
  INSERT INTO public.charges_patronales_versions (libelle, date_effet, source)
  VALUES ('Technicien intermittent non cadre — 2026', DATE '2026-01-01',
          'Valeurs transmises par Gabin le 29/11/2026, à valider par l''expert-comptable')
  RETURNING id
)
INSERT INTO public.charges_patronales_lignes (version_id, organisme, code, libelle, taux, taux_reduit, seuil_smic, plafonnee, ordre)
SELECT v.id, x.* FROM v, (VALUES
  ('URSSAF','maladie','Maladie',13.00,7.00,2.25,false,10),
  ('URSSAF','vieillesse_plafonnee','Vieillesse plafonnée',8.55,NULL,NULL,true,20),
  ('URSSAF','vieillesse_deplafonnee','Vieillesse déplafonnée',2.11,NULL,NULL,false,30),
  ('URSSAF','allocations_familiales','Allocations familiales',5.25,3.45,3.30,false,40),
  ('URSSAF','fnal','FNAL (moins de 50 salariés)',0.10,NULL,NULL,true,50),
  ('URSSAF','csa','Contribution solidarité autonomie',0.30,NULL,NULL,false,60),
  ('URSSAF','dialogue_social','Dialogue social',0.016,NULL,NULL,false,70),
  ('URSSAF','at_mp','AT/MP (taux propre à Set Up)',NULL,NULL,NULL,false,80),
  ('URSSAF','versement_mobilite','Versement mobilité (94)',NULL,NULL,NULL,false,90),
  ('France Travail','chomage_intermittents','Assurance chômage intermittents',9.05,NULL,NULL,false,100),
  ('France Travail','majoration_cddu','Majoration CDDU de 3 mois au plus',0.50,NULL,NULL,false,110),
  ('France Travail','ags','AGS',0.25,NULL,NULL,false,120),
  ('Audiens','retraite_t1','Retraite complémentaire T1',3.94,NULL,NULL,true,130),
  ('Audiens','ceg','CEG',1.29,NULL,NULL,true,140),
  ('Audiens','prevoyance_sante','Prévoyance et santé non cadre',1.11,NULL,NULL,false,150),
  ('Congés Spectacles','conges_spectacles','Congés Spectacles',15.50,NULL,NULL,false,160),
  ('Thalie Santé','medecine_travail','Médecine du travail',0.35,NULL,NULL,false,170),
  ('AFDAS','formation','Formation',2.10,NULL,NULL,false,180),
  ('AFDAS','taxe_apprentissage','Taxe d''apprentissage',0.68,NULL,NULL,false,190)
) AS x(organisme, code, libelle, taux, taux_reduit, seuil_smic, plafonnee, ordre);

-- Interrupteur : coupé par défaut, rien ne change dans les coûts.
INSERT INTO public.feature_flags (flag_key, enabled_globally, description)
SELECT 'taux_charge_calcule', false, 'Utiliser le taux chargé calculé à la place du taux chargé saisi'
WHERE NOT EXISTS (SELECT 1 FROM public.feature_flags WHERE flag_key = 'taux_charge_calcule');
