---
name: RH contrats, signatures et paie — qui voit quoi
description: RH et administrateurs seulement, connecteur refusé, les chefs voient des états jamais des taux
type: constraint
---

Lot 2.19, demandé par Gabin le 28/12/2026.

- Contrats, signatures et paie : RH et administrateurs uniquement, par les fonctions rh_* / contrat_public_* ; tables rh_* fermées (aucune politique, aucun droit).
- Un jeton de connecteur Claude est toujours refusé ; aucun outil Claude, rien sur les écrans d'atelier.
- Les chefs voient des états (contrat fait ou non), jamais un taux, un montant ni une date de naissance.
- L'ancien module contrats_intermittents reste en place, gelé ; ne rien supprimer.
- Heures du devis par chantier : devis signés rédigés dans Staffing uniquement, une seule version par devis (la plus haute) ; avenants, lots et option retenue s'ajoutent, un brouillon ne compte pas.
- Signature par lien fermée tant que Gabin ne l'ouvre pas.
- Modèle 2027 et avenant : à valider par la RH ou un conseil avant activation.

**Why:** données salariales et contractuelles. **How to apply:** toute règle est en base ; les écrans n'appellent jamais les tables rh_*.

Une règle de rangement de fichiers ne doit appeler que des fonctions ouvertes aux comptes connectés : sinon tous les fichiers de l'application deviennent illisibles (constaté sur rh-5.sql le 28/12/2026).
