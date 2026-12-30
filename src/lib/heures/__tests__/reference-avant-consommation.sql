-- Les deux vues telles qu'elles étaient dans la base avant la migration 0220 (pg_get_viewdef), pour comparer.
CREATE VIEW public.v_devis_consommation WITH (security_invoker = true) AS
 WITH first_devis_par_metier AS (
         SELECT DISTINCT ON (d_1.affaire_id, dp_1.metier_id) d_1.affaire_id,
            dp_1.metier_id,
            d_1.id AS first_devis_id
           FROM (devis d_1
             JOIN devis_postes dp_1 ON ((dp_1.devis_id = d_1.id)))
          ORDER BY d_1.affaire_id, dp_1.metier_id, d_1.created_at, d_1.id
        )
 SELECT d.id AS devis_id,
    d.affaire_id,
    d.numero AS devis_numero,
    m.id AS metier_id,
    m.libelle AS metier,
    m.couleur,
    m.ordre,
    dp.heures_prevues,
    COALESCE(( SELECT sum(a.heures) AS sum
           FROM (assignations a
             LEFT JOIN first_devis_par_metier fd ON (((fd.affaire_id = a.affaire_id) AND (fd.metier_id = a.metier_id))))
          WHERE ((a.metier_id = m.id) AND ((a.devis_id = d.id) OR ((a.devis_id IS NULL) AND (a.affaire_id = d.affaire_id) AND (fd.first_devis_id = d.id))))), (0)::numeric) AS heures_assignees,
    COALESCE(( SELECT sum(hs.heures_reelles) AS sum
           FROM ((heures_saisies hs
             LEFT JOIN assignations a ON ((a.id = hs.assignation_id)))
             LEFT JOIN first_devis_par_metier fd ON (((fd.affaire_id = hs.affaire_id) AND (fd.metier_id = a.metier_id))))
          WHERE ((hs.statut = 'valide'::heures_statut) AND (((a.devis_id = d.id) AND (a.metier_id = m.id)) OR (hs.devis_id = d.id) OR ((a.devis_id IS NULL) AND (hs.devis_id IS NULL) AND (hs.affaire_id = d.affaire_id) AND (a.metier_id = m.id) AND (fd.first_devis_id = d.id))))), (0)::numeric) AS heures_reelles_validees,
    COALESCE(( SELECT sum(hs.heures_reelles) AS sum
           FROM ((heures_saisies hs
             LEFT JOIN assignations a ON ((a.id = hs.assignation_id)))
             LEFT JOIN first_devis_par_metier fd ON (((fd.affaire_id = hs.affaire_id) AND (fd.metier_id = a.metier_id))))
          WHERE ((hs.statut = 'soumis'::heures_statut) AND (((a.devis_id = d.id) AND (a.metier_id = m.id)) OR (hs.devis_id = d.id) OR ((a.devis_id IS NULL) AND (hs.devis_id IS NULL) AND (hs.affaire_id = d.affaire_id) AND (a.metier_id = m.id) AND (fd.first_devis_id = d.id))))), (0)::numeric) AS heures_reelles_soumises,
    (dp.heures_prevues - COALESCE(( SELECT sum(a.heures) AS sum
           FROM (assignations a
             LEFT JOIN first_devis_par_metier fd ON (((fd.affaire_id = a.affaire_id) AND (fd.metier_id = a.metier_id))))
          WHERE ((a.metier_id = m.id) AND ((a.devis_id = d.id) OR ((a.devis_id IS NULL) AND (a.affaire_id = d.affaire_id) AND (fd.first_devis_id = d.id))))), (0)::numeric)) AS heures_restantes,
    (dp.heures_prevues - COALESCE(( SELECT sum(hs.heures_reelles) AS sum
           FROM ((heures_saisies hs
             LEFT JOIN assignations a ON ((a.id = hs.assignation_id)))
             LEFT JOIN first_devis_par_metier fd ON (((fd.affaire_id = hs.affaire_id) AND (fd.metier_id = a.metier_id))))
          WHERE ((hs.statut = 'valide'::heures_statut) AND (((a.devis_id = d.id) AND (a.metier_id = m.id)) OR (hs.devis_id = d.id) OR ((a.devis_id IS NULL) AND (hs.devis_id IS NULL) AND (hs.affaire_id = d.affaire_id) AND (a.metier_id = m.id) AND (fd.first_devis_id = d.id))))), (0)::numeric)) AS heures_restantes_vs_validees,
        CASE
            WHEN (dp.heures_prevues = (0)::numeric) THEN (0)::numeric
            ELSE round(((COALESCE(( SELECT sum(a.heures) AS sum
               FROM (assignations a
                 LEFT JOIN first_devis_par_metier fd ON (((fd.affaire_id = a.affaire_id) AND (fd.metier_id = a.metier_id))))
              WHERE ((a.metier_id = m.id) AND ((a.devis_id = d.id) OR ((a.devis_id IS NULL) AND (a.affaire_id = d.affaire_id) AND (fd.first_devis_id = d.id))))), (0)::numeric) / dp.heures_prevues) * (100)::numeric), 1)
        END AS pct_consomme,
        CASE
            WHEN (dp.heures_prevues = (0)::numeric) THEN (0)::numeric
            ELSE round(((COALESCE(( SELECT sum(hs.heures_reelles) AS sum
               FROM ((heures_saisies hs
                 LEFT JOIN assignations a ON ((a.id = hs.assignation_id)))
                 LEFT JOIN first_devis_par_metier fd ON (((fd.affaire_id = hs.affaire_id) AND (fd.metier_id = a.metier_id))))
              WHERE ((hs.statut = 'valide'::heures_statut) AND (((a.devis_id = d.id) AND (a.metier_id = m.id)) OR (hs.devis_id = d.id) OR ((a.devis_id IS NULL) AND (hs.devis_id IS NULL) AND (hs.affaire_id = d.affaire_id) AND (a.metier_id = m.id) AND (fd.first_devis_id = d.id))))), (0)::numeric) / dp.heures_prevues) * (100)::numeric), 1)
        END AS pct_consomme_reel
   FROM ((devis d
     JOIN devis_postes dp ON ((dp.devis_id = d.id)))
     JOIN metiers m ON ((m.id = dp.metier_id)));
GRANT ALL ON public.v_devis_consommation TO anon, authenticated, service_role;
CREATE VIEW public.v_affaire_consommation WITH (security_invoker = true) AS
 SELECT id AS affaire_id,
    numero,
    nom,
    COALESCE(( SELECT sum(dp.heures_prevues) AS sum
           FROM (devis d
             JOIN devis_postes dp ON ((dp.devis_id = d.id)))
          WHERE (d.affaire_id = aff.id)), (0)::numeric) AS total_heures_prevues,
    COALESCE(( SELECT sum(a.heures) AS sum
           FROM assignations a
          WHERE (a.affaire_id = aff.id)), (0)::numeric) AS total_heures_assignees,
    COALESCE(( SELECT sum(hs.heures_reelles) AS sum
           FROM heures_saisies hs
          WHERE ((hs.affaire_id = aff.id) AND (hs.statut = 'valide'::heures_statut))), (0)::numeric) AS total_heures_reelles_validees,
    COALESCE(( SELECT sum(hs.heures_reelles) AS sum
           FROM heures_saisies hs
          WHERE ((hs.affaire_id = aff.id) AND (hs.statut = 'soumis'::heures_statut))), (0)::numeric) AS total_heures_reelles_soumises
   FROM affaires aff;
GRANT ALL ON public.v_affaire_consommation TO anon, authenticated, service_role;
