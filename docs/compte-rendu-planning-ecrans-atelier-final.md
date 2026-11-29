# Planning des personnes sur les écrans atelier — spécification finale (29 nov. 2026)

Remplace les trois comptes rendus précédents de ce lot. Rien n'est publié. Aucune migration appliquée dans ce lot.

## 1. Source confirmée
- Écriture : la page « Planning atelier » ajoute les personnes par la fonction `planning_atelier_personnes_*` (migration 0113), qui insère dans `assignations` avec `pole_planning = 'atelier'`.
- Lecture bureau : `planning_atelier_personnes_lire` (0116) lit `assignations WHERE pole_planning = 'atelier'`.
- Lecture écran : `fabrication_ecran_planning` (0164) lit la même table, même filtre, chantiers signés et affichés, absences validées retirées sans motif.
- Conclusion : même source que la page « Planning atelier ». `staffing_plan` et `atelier_planning` ne sont pas la source nominative.

## 2. Rapport « ★ chef » (`est_chef_jour`, `badge_atelier`)
- `assignations.est_chef_jour` (avril 2026, lot « Feuille de route ») : un seul chef du jour par chantier, date et demi-journée (déclencheur + index unique). Sens d'origine : responsable du chantier ce jour-là sur la feuille de route (terrain / montage).
- Seul point de saisie : la case « Désigner comme chef du jour sur ce chantier » de l'ancienne fenêtre d'affectation de la page Planning (`AssignationDialog`). Lecteurs : feuille de route, son tableur et l'export ZIP.
- La page « Planning atelier » ne propose aucune saisie de chef : sa fonction d'ajout n'écrit jamais `est_chef_jour` (toujours faux).
- Données au 29/11 : 1 seule ligne à vrai, du 09/11, sans pôle atelier. 0 ligne atelier.
- `badge_atelier` n'a rien à voir avec un chef : valeurs « interim » / « renfort », posées par le Planning atelier pour les intervenants extérieurs. 0 ligne renseignée sur les 60 derniers jours.
- Décision appliquée : pas de saisie atelier fiable, donc badge préparé mais désactivé (`PLANNING_BADGE_CHEF_ACTIF = false`). Le tri « chef en premier » est codé et testé, sans effet tant que l'information n'arrive pas.
- Pour l'activer, à décider par Gabin : (a) ajouter la désignation du chef dans la page Planning atelier en réutilisant `est_chef_jour` (aucune colonne à créer), ou (b) s'appuyer sur les rôles d'équipe projet (chef constructeur / chef finition), qui sont par chantier et non par jour.

## 3. Ce qui est livré
- Une case par personne et par jour ; numéro d'affaire en gras sur couleur stable (12 teintes, texte blanc) ; 2 affaires : case coupée en deux ; au-delà : premier numéro + « +n » ; sans affectation : pointillés.
- En-têtes : « Aujourd'hui » en noir, jours suivants atténués (blocs à 0,78), week-end travaillé en rose, « N présents » seulement.
- « Qui est où – Atelier » : 2 colonnes par métier avec pastille, « (suite) » si un métier est coupé, lignes 44 px, police 24 px, 17 lignes par colonne en 1920×1080, pages de 15 s avec barre de progression et « Page 1/2 », pause 60 s au toucher, légende « code · nom court · effectif du jour » triée par effectif, affaires visibles seulement.
- Écran métier : personnes du métier seulement, bouton « Tout l'atelier », lignes jusqu'à 74 px (police à 45 %), nom court dans la case, pas de légende, retour aux objets après 2 minutes.
- Ajout : `/atelier-ecran?vue=atelier` ouvre directement « Qui est où – Atelier » et y reste (pas de retour aux objets), pour un écran d'entrée dédié.
- Actualisation : flux temps réel existant + relecture toutes les 2 minutes ; horloge en direct.

## 4. Limites à connaître
- Couleur : calculée à partir du numéro d'affaire (unique et stable), car l'écran ne reçoit pas l'id. La proposition ci-dessous la fait calculer côté serveur à partir de l'id. Avec 12 teintes, deux affaires peuvent partager une couleur.
- Nom court : aucun champ en base ; le nom est coupé au mot (« Salle Marseille The Ring » devient « Salle Marseille… » en légende). « The Ring » demanderait un champ saisi.
- Vérifié sur banc fictif local uniquement (30 et 45 personnes) et poste fictif appairé ; aucun poste écran réel n'existe en base, donc pas d'essai sur tablette ni sur données réelles.

## 5. Migration proposée, non appliquée
`docs/propositions/fabrication-ecran-planning-couleur-chef-additif.sql` — une nouvelle fonction `fabrication_ecran_planning_couleurs`, réservée à l'API écran, identique au lecteur actuel avec deux champs en plus : `couleur` (0 à 11, dérivée de l'id d'affaire) et `chef`. Aucune table, colonne ou fonction existante modifiée. Essayée sur base jetable : même nombre de lignes que le lecteur actuel, session inconnue refusée, appel hors API écran refusé, anonyme et compte humain sans droit. Après accord, il restera à brancher l'API écran dessus.

## 6. Vérifications
- 142 tests Fabrication réussis (dont 19 pour les règles de la grille).
- Navigateur, banc fictif : 1920×1080, 1366×768, 390×844 × 3 cas (lundi normal, vendredi + samedi travaillé, 45 personnes) ; aucun débordement, aucun numéro tronqué, rotation 15 s, pause 60 s puis reprise, aucune erreur.
- Poste fictif appairé : écran métier, tout l'atelier, relecture à 2 minutes, retour aux objets, mode écran d'entrée.

## 7. Fichiers
Modifiés : `src/components/atelier-ecran/PlanningEcran.tsx`, `src/components/atelier-ecran/AtelierEcran.tsx`, `src/lib/fabrication/ecran-planning-grille.ts`, `src/lib/fabrication/ecran-planning.ts`, `src/lib/fabrication/ecran.css`, `src/lib/fabrication/AGENTS.md`, `src/lib/fabrication/__tests__/ecran-planning-grille.test.ts`, `e2e/fabrication/isolated-app.tsx`, `e2e/fabrication/planning-ecran-isole.py`, `roadmap.md`.
Ajoutés : `e2e/fabrication/planning-fictif-fixture.ts`, `e2e/fabrication/planning-final.py`, `docs/propositions/fabrication-ecran-planning-couleur-chef-additif.sql`, ce compte rendu.
Supprimés : `e2e/fabrication/planning-40-fixture.ts`, `e2e/fabrication/planning-grille-40.py`, `docs/compte-rendu-grille-atelier-40.md`.
