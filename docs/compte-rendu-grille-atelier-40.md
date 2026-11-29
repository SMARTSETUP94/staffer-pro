# Grille personnes atelier — 29 novembre 2026

- Source et API écran inchangées : assignations atelier, absences validées sans motif, lecture seule.
- Métier du poste seul par défaut ; Tout l’atelier affiche l’ensemble regroupé par métier. Le bouton Qui est où – Atelier active ce mode avant le plein écran.
- Une ligne par personne ; trois jours, matin/après-midi. Codes colorés seulement dans les cases, fusion si un chantier identique occupe les deux demi-journées. Légende de la page en pied.
- Compteurs uniques sur tout le périmètre choisi, indépendamment de la page : métier ou atelier. Une personne absente une demi-journée et présente l’autre figure dans les deux compteurs.
- Lignes de 32 px, noms et codes de 20 px minimum. Pagination calculée sur la hauteur disponible ; 15 s par page. Toucher/clic/clavier suspend la rotation, bouton lecture pour la reprendre ; flèches pour le changement manuel.
- Téléphone : un jour à la fois via sélecteur, lignes toujours à 20 px, pagination sans défilement.
- Jeu local de 40 personnes fictives, cinq métiers, six chantiers, 37 présents / 3 absents par jour. 1920×1080 : deux pages ; 1366×768 : quatre pages ; 390×844 : huit pages. Toutes les personnes conservées ; aucun débordement, rotation et pause observées, captures inspectées.
- 57 tests ciblés réussis (grille 10, planning/API 18, règles écran 10, recette 6064 19). Compilation automatique OK.
- Aucun compte, poste ou affectation créé en production ; aucune migration, aucun changement de devis ; rien publié. Vérification sur banc local seulement, pas sur tablette physique.

## Fichiers
- src/components/atelier-ecran/AtelierEcran.tsx
- src/components/atelier-ecran/PlanningEcran.tsx
- src/lib/fabrication/ecran-planning-grille.ts
- src/lib/fabrication/ecran.css
- src/lib/fabrication/AGENTS.md
- src/lib/fabrication/__tests__/ecran-planning-grille.test.ts
- e2e/fabrication/isolated-app.tsx
- e2e/fabrication/planning-40-fixture.ts
- e2e/fabrication/planning-grille-40.py
- roadmap.md
- docs/compte-rendu-grille-atelier-40.md
