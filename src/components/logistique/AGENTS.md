# Logistics form rules

- Stage ownership is edited through the existing responsable field and stage RPCs; project-team ownership is only a caller-scoped suggestion from affaire_roles/employes, so editing a stage never changes the chantier team.
- The site referent star reads/writes assignations.est_chef_jour on empty-pole terrain rows through planning_terrain_referent_definir (one per affair and day, 0167); display uses the pure estReferent helper, and no automatic message depends on it.
