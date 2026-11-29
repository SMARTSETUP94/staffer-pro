-- Droits sur les fiches du personnel — étape 2 (appliquée après la publication du 29/11/2026).
-- Effet : plus personne ne lit taux_horaire_brut, taux_horaire_charge ni forfait dans la table ;
--         admin et RH passent par employes_remuneration_lire(). Aucune donnée modifiée.
-- Toute colonne ajoutée ensuite à employes doit recevoir son propre GRANT SELECT.
REVOKE SELECT ON public.employes FROM authenticated, anon;
GRANT SELECT (id, profile_id, prenom, nom, email, telephone, type_contrat, agence_interim, metier_principal_id, actif,
  date_entree, date_sortie, notes, created_at, updated_at, is_apprenti, non_staffing, sous_type_contrat, date_naissance,
  adresse, mobile, est_livreur, categories_permis, metiers_secondaires, competences_polyvalentes, niveau_seniorite,
  statut_contrat, poste_principal, est_cadre, matricule_silae, est_chef_equipe_terrain, caces, fusionne_dans, fusionne_le,
  historique_qualite, code_postal, ville, a_completer) ON public.employes TO authenticated;
