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

---

# Suite du 29 nov. 2026 — décisions validées et migrations appliquées

Les sections 4 et 5 ci-dessus sont remplacées par ce qui suit. Rien n'est publié.

## A. Migrations appliquées (SHA-256 du fichier)
- `0165_fabrication_reprise_lots_ordre_metiers_atelier.sql` : `783fc0fa763c4f01f6ece2074ebaa5b6a79676c3d7e06a9e74f2d3ac4b447f46`. Identique à la proposition approuvée (`9f7642da…`), hors première ligne de commentaire et saut de ligne final.
- `0166_fabrication_ecran_planning_couleurs.sql` : `6ab324f4c71832b94ab4a7a3f30586123f1ab42e02c0809fa44890185b035b67`. Identique à `docs/propositions/fabrication-ecran-planning-couleur-chef-additif.sql` (`4f84570d…`), hors saut de ligne final.

## B. Simulation de la reprise sur 6064
Copie locale jetable en mémoire : lignes réelles du chantier lues en lecture seule (1 devis, 32 lignes, 88 heures, 27 pièces), migration 0165 exacte, puis « Reprendre les objets des devis » lancé deux fois. La base réelle n'a reçu aucune écriture.

| | Avant | Après 2 reprises |
|---|---|---|
| Lignes de pièces | 27 | 27 |
| Pièces masquées (BE, Chef monteur) | 2 | 2, non recréées |
| Groupe éclaté / repères | 1 / 11 | 1 / 11 |
| Objets simples | 13 | 13 |
| Pièces comptées | 40 | 40 |
| Ajouts annoncés | — | 0 puis 0 |
| Quantités, ordre, dimensions, heures | — | identiques ligne à ligne |
| Entrées de journal créées | — | 0 |

Les nouvelles règles produisent 14 sources, dans l'ordre 1 à 14 déjà en place, Glissières et Lino en lot de 1, sans la ligne BE ni le Chef monteur.

## C. Correction de données sur 6064
« Garde-corps 01, 02 et 03 » : dimensions « 1000 » → vide. Tracé au journal (« Gabin — correction recette 6064 », « Dimensions incomplètes retirées : « 1000 » → vide »). Après correction : 27 lignes, 2 masquées, 40 pièces comptées.

## D. Planning écran : solution retenue
L'écran lit exclusivement la nouvelle fonction `fabrication_ecran_planning_couleurs` ; celle de 0164 reste en place, inutilisée. Aucune fonction appliquée n'a été redéfinie.
- Filtres : pôle atelier, fenêtre de dates, confirmations refusées exclues, affaire non archivée. Plus de filtre de signature ni d'affichage des objets.
- Une ligne par personne, par jour et par affaire ; plus de matin / après-midi ni d'indicateur d'absence dans la sortie.
- Absences : une affectation disparaît quand une absence validée couvre toutes ses demi-journées. Une absence d'une demi-journée sur une affectation à la journée laisse la personne présente.
- Couleur : rang du numéro parmi les affaires des 3 jours affichés, modulo 12 au-delà de 12.
- Droits vérifiés en base : anonyme non, compte humain non, API écran oui.
- Affaire sans numéro : affichée « Interne ».

## E. Vérifications
- 146 tests Fabrication réussis.
- Banc fictif : 3 formats × 3 cas, poste fictif appairé (écran métier, tout l'atelier, relecture 2 min, retour aux objets, mode écran d'entrée).
- Données réelles du 30/11 au 2/12 : 5 personnes le lundi 30/11 sur 6064 (3 en menuiserie, 2 en métallerie), personne les 1er et 2 décembre. Capture obtenue en lisant la base en lecture seule avec la même requête que la fonction, puis en affichant le résultat dans le composant réel sur le banc local : aucun poste écran réel n'existe, donc pas de passage par une tablette appairée. Le bandeau de la capture porte la mention du banc.
