# Numérotation des devis XXXX-YY-RN — essai jetable et relevé avant / après (05/12/2026)

Proposition : `docs/propositions/devis-numerotation-a-approuver.sql` — **non appliquée** à la base réelle.
SHA-256 : `0e0c414eadbc803b6149a3c385632eab4ed32fab150df51c40f565f6dcef3989`

## Étape 1 — vérifications (lecture seule sur la base réelle)

- 9608, 9609, 9610, 9611, 9613 et 9614 ne sont portés par aucune fiche d'affaire (ni numéro, ni code d'opportunité) : 0 ligne.
- Dernier numéro d'opportunité réel : 9612.
- Les 7 devis séparés : aucun envoyé, signé, refusé ; aucun numéro ProGBat ni Pennylane ; 3 PDF déjà générés (9609-R1, 9610-R1, 9610-R2), qui restent dans l'historique avec l'ancien numéro.
- Pennylane : aucun devis Staffing transféré à ce jour (0). ProGBat : 5 devis ont un numéro ProGBat, tous des devis principaux, dont le numéro ne change pas.
- 6 notes de suivi citent un ancien numéro ; elles ne sont pas réécrites.
- Chaque numéro de devis est déjà égal à « numéro de base + -R + révision » (0 écart sur 230), aucune révision en double dans une famille.

## Relevé sur une copie locale des devis, familles, affaires et notes (base jetable, effacée ensuite)

### Avant
```text
devis (tous) = 231 ; rédigés dans Staffing = 230 ; familles = 173 ; affaires avec devis = 167
statuts : brouillon=61 refuse=49 remplace=43 signe=41 transfere=15 valide=21
types de familles : lot=3 option=3 principal=167
total HT figé ou enregistré (somme) = 2649940.08
empreinte de toutes les colonnes des devis sauf numero / anciens_numeros = a9ccb7c3b5d085cdffe4791a67973ba7
empreinte des numéros des devis principaux = 046cb8ee0c3d2713b026550b6fc66e14
empreinte des familles (affaire, type, intitulé, référence, groupe, dates) = 201a4f9296852c443ce5849ad713c4b0
empreinte des numéros de base des familles principales = bc08c818b1ca5ff5afc302e8dd6f847b
empreinte des affaires = 5ec2e41d996ae4607cc2f9556446fdc0
notes de suivi = 657 ; empreinte des notes existantes = d3ec40f71c25940b39538f0d13d84b1a
prochain numéro d'opportunité = 9615
déclencheurs des devis actifs = 12 / 12
devis séparés : 4130 → 9609-R1 [lot, brouillon] ; 6061 → 9611-R1 [lot, brouillon] ; 9542 → 9610-R1 [option, remplace] ; 9542 → 9610-R2 [option, valide] ; 9607 → 9608-R1 [lot, brouillon] ; 9612 → 9613-R1 [option, brouillon] ; 9612 → 9614-R1 [option, brouillon]
```
### Après
```text
devis (tous) = 231 ; rédigés dans Staffing = 230 ; familles = 173 ; affaires avec devis = 167
statuts : brouillon=61 refuse=49 remplace=43 signe=41 transfere=15 valide=21
types de familles : lot=3 option=3 principal=167
total HT figé ou enregistré (somme) = 2649940.08
empreinte de toutes les colonnes des devis sauf numero / anciens_numeros = a9ccb7c3b5d085cdffe4791a67973ba7
empreinte des numéros des devis principaux = 046cb8ee0c3d2713b026550b6fc66e14
empreinte des familles (affaire, type, intitulé, référence, groupe, dates) = 201a4f9296852c443ce5849ad713c4b0
empreinte des numéros de base des familles principales = bc08c818b1ca5ff5afc302e8dd6f847b
empreinte des affaires = 5ec2e41d996ae4607cc2f9556446fdc0
notes de suivi = 662 ; empreinte des notes existantes = d3ec40f71c25940b39538f0d13d84b1a
prochain numéro d'opportunité = 9613
déclencheurs des devis actifs = 12 / 12
devis séparés : 4130 → 4130-02-R1 [lot, brouillon] ; 6061 → 6061-02-R1 [lot, brouillon] ; 9542 → 9542-02-R1 [option, remplace] ; 9542 → 9542-02-R2 [option, valide] ; 9607 → 9607-02-R1 [lot, brouillon] ; 9612 → 9612-02-R1 [option, brouillon] ; 9612 → 9612-03-R1 [option, brouillon]
```
### Différences avant → après (tout le reste est identique)
```text
10,11c10,11
< notes de suivi = 657 ; empreinte des notes existantes = d3ec40f71c25940b39538f0d13d84b1a
< prochain numéro d'opportunité = 9615
---
> notes de suivi = 662 ; empreinte des notes existantes = d3ec40f71c25940b39538f0d13d84b1a
> prochain numéro d'opportunité = 9613
13c13
< devis séparés : 4130 → 9609-R1 [lot, brouillon] ; 6061 → 9611-R1 [lot, brouillon] ; 9542 → 9610-R1 [option, remplace] ; 9542 → 9610-R2 [option, valide] ; 9607 → 9608-R1 [lot, brouillon] ; 9612 → 9613-R1 [option, brouillon] ; 9612 → 9614-R1 [option, brouillon]
---
> devis séparés : 4130 → 4130-02-R1 [lot, brouillon] ; 6061 → 6061-02-R1 [lot, brouillon] ; 9542 → 9542-02-R1 [option, remplace] ; 9542 → 9542-02-R2 [option, valide] ; 9607 → 9607-02-R1 [lot, brouillon] ; 9612 → 9612-02-R1 [option, brouillon] ; 9612 → 9612-03-R1 [option, brouillon]
```
- Rangs enregistrés : 167 familles au rang 01 (tous les principaux), 5 au rang 02, 1 au rang 03.
- 7 devis portent leur ancien numéro en trace ; 5 notes ajoutées (une par affaire concernée) ; 224 devis sans ancien numéro.
- Montant : somme des totaux enregistrés sur les devis, identique avant et après ; les lignes de devis ne sont pas touchées par la proposition.
- Limite de la copie : la contrainte de format du numéro ProGBat a été retirée de la copie pour pouvoir la charger (défaut du banc local, sans rapport) ; l'auteur des 5 notes y est vide car les comptes ne sont pas copiés (en base réelle : Gabin).

## Essais fictifs (structure réelle, données 100 % fictives)

- `e2e/devis/numerotation-jetable.sql` : 50 contrôles + 4 refus attendus (création XXXX-01-R1, révision, 3 devis séparés, corbeille, ancien principal, affaire renumérotée à la signature, déplacements, recherche par ancien numéro, rang 10 et 100, unicités, droits).
- Non-régression avec la proposition chargée : déplacement 74 contrôles, signé → refusé 50, devis séparés 81. Les attentes « numéro conservé » et « numéro pris dans la suite 9XXX » de ces anciens essais ont été mises à jour selon les décisions du 05/12.
- Écran : `e2e/devis/parcours-numerotation.py` à 1 366 et 390 px, captures dans `captures-devis-numerotation/`.

## Constat hors périmètre (déjà présent aujourd'hui, non modifié)

Une famille de devis qui contient une révision « Remplacé » ne peut pas être déplacée vers une autre affaire : le garde-fou « Devis remplacé : lecture seule » arrête l'opération. Presque tout devis révisé est donc concerné. L'essai le constate (refus sans effet) ; la correction demande de modifier ce garde-fou et attend une décision.

## Application réelle (05/12/2026, accord de Gabin)

- Avant d'appliquer : empreinte du fichier identique (0e0c414e…3989) ; les 7 devis séparés toujours ni envoyés ni signés, sans numéro ProGBat ni Pennylane ; aucune migration depuis la préparation.
- Dernier essai jetable : 50 contrôles + 4 refus (numérotation), 74 (déplacement), 50 (signé → refusé), 81 (devis séparés) ; copie des devis réels : mêmes différences que ci-dessus.
- Migration `0186_devis_numerotation.sql` : même contenu que la proposition, seul le saut de ligne final diffère.
- Relevé réel (`e2e/devis/releve-numerotation.sql`), avant → après : 231 devis, 173 familles, 167 affaires, statuts, types, total 2 649 940,08, empreinte des devis hors numéro (a9ccb7c3…), des numéros principaux (c3e5c507…), des familles (201a4f92…), des affaires (5ec2e41d…), des notes existantes (d3ec40f7…) et dernière date de modification (04/12 17:47:13 UTC) : identiques. Changent : notes 657 → 662 (5 notes au nom de Gabin), prochaine opportunité 9615 → 9613, les 7 numéros. Protections des devis 12 / 12 actives.
- Rangs : 167 au rang 01, 5 au rang 02, 1 au rang 03. Recherche : 9610-R2 → 9542-02-R2, 9613-R1 → 9612-02-R1, 9542-01-R2 et 9542-R2 → 9542-R2.
