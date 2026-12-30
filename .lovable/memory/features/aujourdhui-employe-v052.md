---
name: Aujourdhui employé v0.52
description: Refonte /aujourdhui pour employés livrée en v0.52 — 3 blocs (planning semaine, mes heures, mon atelier) branchés sur la home `/` via cap-driven routing
type: feature
---

# Refonte page d'accueil employés — livrée v0.52

## Branchement

- **Route** : pas de `/aujourdhui` dédiée. Le rendu est fait sur `_app.index.tsx` (la home `/`) via cap-driven routing : si l'utilisateur n'a PAS `dashboard.team.view`, on rend `EmployeAujourdhuiView` au lieu de l'Inbox+widgets admin/chef.
- **Alias** : `src/routes/_app.aujourdhui.tsx` redirige `/aujourdhui` → `/` (bookmarks externes, anciens liens notifs/emails).
- **Routing post-login** : `post-login-routing.ts` envoie déjà tout employé vers `/` → cohérent.

## Composants livrés

`src/components/aujourdhui/EmployeAujourdhuiView.tsx` (490 lignes, orchestrateur unique — pas de découpage en 4 sous-fichiers comme prévu initialement, simplicité retenue).

3 blocs :
1. **Mon planning** (`MonPlanningCarte`, lot 2.23) : prochaines journées lues par `planning_moi`, comme `/mon-planning` ; clic chantier → `MonEquipeSheet`, qui lit la même source (`equipeDuChantier`).
2. **Mes heures** (lignes 312-392) : compteur 39h via `useMesHeures`, bouton "Saisir" + lien "Voir historique" (tous deux → `/mes-heures`, pas de query param `?vue=historique` — l'historique vit dans la même page).
3. **Mon atelier** (lignes 393-470) : liste objets fab via `getMesObjetsAtelier()`, masqué automatiquement si 0 objet (couvre poseurs ET tout métier sans objet en cours).

## Server fns

`src/lib/aujourdhui-employe.functions.ts` :
- `getMonEquipeChantier({ affaireId, date })` — mêmes étapes, mêmes personnes et même adresse que `planning_moi` ; un jour d'atelier rend l'adresse de l'atelier (`planning.atelier`, « À l'atelier » si elle manque), un jour mêlant les deux rend les deux adresses ; rien pour un chantier où le compte n'est pas prévu ce jour-là (audit B3). `assignations` ne sert qu'au métier et au numéro de la fiche ; deux personnes du même nom : aucun numéro, et pas de numéro sans la ligne de la fiche sur le travail même où le planning la nomme (une personne des dispos n'a pas de fiche). Les numéros restent affichés.
- `getMesObjetsAtelier()` — objets fab via `fabrication_objet_equipe`

## Test E2E

`e2e/aujourdhui-multirole.spec.ts` couvre admin/chef/employé.

## Écarts vs plan initial

| Plan | Réalité | Raison |
|------|---------|--------|
| Route `/aujourdhui` dédiée | Branchement sur `/` + alias redirect | Cohérent avec `post-login-routing.ts` qui pointe vers `/` |
| 4 sous-composants séparés | 1 orchestrateur de 490 lignes | Simplicité, sections clairement délimitées |
| Détection poseur via `metier_principal` | Masquage auto si 0 objet | Plus robuste (couvre peintre sans objet en cours aussi) |
| Lien `?vue=historique` | Lien simple vers `/mes-heures` | L'historique est intégré à la grille semaine, pas d'onglet séparé |

## Responsive

- Mobile (<768px) : 3 blocs empilés, Planning en premier
- Desktop (≥768px) : grille 2 colonnes — Planning à gauche, Heures+Atelier empilés à droite
