# Numérotation des devis dans une même affaire (XXXX-YY-RN)

Plan seulement : rien n'est codé, rien n'est modifié en base, rien n'est publié.

## Ce que j'ai constaté (lecture seule, 04/12)

- 230 devis rédigés dans Staffing, 173 devis distincts (familles de révisions) sur 167 affaires. Tous au format `XXXX-RN`.
- Chaque affaire a exactement un devis principal. Il existe 6 devis séparés, tous créés aujourd'hui par Claude :

```text
Affaire 9607  -> lot    9608-R1            (brouillon)
Affaire 4130  -> lot    9609-R1            (brouillon, 1 PDF généré)
Affaire 9542  -> option 9610-R1, 9610-R2   (remplacé / finalisé, 1 PDF chacun)
Affaire 6061  -> lot    9611-R1            (brouillon)
Affaire 9612  -> option 9613-R1, 9614-R1   (brouillons)
```

- Aucun de ces 7 devis n'est envoyé, signé, ni passé dans ProGBat ou Pennylane. 6 notes de suivi citent leur numéro actuel.
- Ces numéros ne créent pas de fiche d'opportunité : ils sont seulement pris dans la suite 9XXX. Le dernier numéro d'opportunité réel est 9612 ; la prochaine opportunité recevrait aujourd'hui 9615 au lieu de 9613.
- Le préfixe d'un devis est figé à sa création : 37 devis principaux portent encore l'ancien code 9XXX d'une affaire devenue 6XXX/4XXX (ex. affaire 6094, devis 9529-R2).
- 159 devis sur 230 sont déjà « sortis » (envoyés, signés, refusés, passés dans ProGBat/Pennylane ou avec un PDF généré).
- Le journal des déplacements de devis est vide.

## Règle cible

```text
XXXX - YY - RN
 |     |    +-- révision du devis (R1, R2...)
 |     +------- rang du devis dans l'affaire (01 = principal, 02, 03...)
 +------------- numéro de l'affaire
```

- « Réviser · nouvelle version » : seul R augmente.
- « Nouveau devis séparé » (avenant, option, lot), dans l'appli comme par Claude : YY = rang suivant dans l'affaire, R1. Plus aucun numéro pris dans la suite des opportunités.
- Un rang n'est jamais réutilisé, même si le devis est mis à la corbeille.
- La décision du 02/12 (« numéro pris dans la suite 9XXX ») est remplacée par celle-ci.

## Étapes

1. Vérifications avant toute écriture : confirmer que 9608 à 9611, 9613 et 9614 n'existent sur aucune fiche d'affaire ; relever si des devis Pennylane ou ProGBat déjà transférés portent le numéro Staffing dans leur contenu.
2. Proposition de migration dans `docs/propositions/`, montrée avant application, en deux parties séparées :
   - additif : rang du devis dans l'affaire, ancien numéro conservé, unicité ;
   - non additif : renumérotation des devis existants selon les décisions ci-dessous, journalisée.
3. Essai jetable avec relevé avant/après : nombre de devis, montants HT, statuts, familles, empreinte montants/affaires/chaînes de révision, déclencheurs réactivés.
4. Code : création, révision, déplacement, affichage, recherche, exports, outils Claude.
5. Tests fictifs (création de 3 devis séparés, révision, corbeille, déplacement, signature de l'affaire, recherche par ancien numéro) et captures 1366/390.

## Migration des devis existants

- Tous les devis reçoivent un rang : principal = 01, puis ordre de création.
- Les 7 devis séparés deviennent :

```text
9608-R1 -> 9607-02-R1        9611-R1 -> 6061-02-R1
9609-R1 -> 4130-02-R1        9613-R1 -> 9612-02-R1
9610-R1 -> 9542-02-R1        9614-R1 -> 9612-03-R1
9610-R2 -> 9542-02-R2
```

- L'ancien numéro reste enregistré sur le devis, affiché en petit (« anciennement 9610-R2 ») et trouvé par la recherche. Une ligne est ajoutée au journal de l'affaire ; les 6 notes existantes ne sont pas réécrites.
- Les PDF déjà générés (9609-R1, 9610-R1, 9610-R2) restent tels quels dans l'historique, avec leur ancien numéro ; le prochain PDF porte le nouveau.
- Devis principaux : voir décision 1.

## Impacts à traiter

- PDF client : référence `XXXX-YY-RN`, ligne « Chantier » qui continue d'afficher le numéro d'affaire seul (aujourd'hui elle est déduite du numéro de devis et afficherait « 9612-02 »), mention « Option du devis 9612-01 ».
- Export ProGBat et version équipe : nom de fichier et référence ; le numéro ProGBat et le numéro Pennylane restent des informations à part, inchangées.
- Rapprochement Marge chantier : il retire le « -RN » pour comparer les numéros ; à adapter pour ne pas confondre deux devis d'une même affaire.
- Recherche (liste des devis, liste par affaire, Claude) : nouveau numéro, ancien numéro, et forme courte (`9542-R2` retrouve `9542-01-R2`).
- Pipeline : la carte reste celle de l'affaire ; le devis retenu s'affiche avec son nouveau numéro. La suite 9XXX n'est plus touchée par les devis.
- Liste « Devis de l'affaire » : regroupement et tri par rang au lieu du numéro propre.
- Déplacement d'un devis vers une autre affaire : voir décision 4.
- Claude : `devis_creer_brouillon` renvoie le nouveau numéro et le rang ; `devis_lister` et `devis_lire` exposent numéro, rang, révision et ancien numéro ; instructions du serveur mises à jour ; version du manifeste augmentée.

## Décisions à valider par Gabin

1. Devis principaux existants (223 devis, dont 159 déjà sortis) :
   - A (recommandé) : numéro enregistré inchangé (`9542-R2`), rang 01 enregistré. Les nouveaux devis principaux sont créés en `XXXX-01-R1`. `9542-R2` et `9542-01-R2` désignent le même devis partout dans la recherche.
   - B : tout renommer en `XXXX-01-RN`. Uniforme, mais les numéros ne correspondent plus aux PDF, mails, ProGBat et Pennylane déjà partis ; l'ancien numéro reste cherchable.
   - C : A, plus affichage « -01 » à l'écran seulement quand l'affaire a plusieurs devis.
2. Préfixe quand l'affaire a changé de numéro à la signature (ex. 9529 devenu 6094) :
   - A (recommandé) : le devis séparé prend le numéro actuel de l'affaire (`6094-02-R1`), le principal garde `9529-R2`. Lien visible « Avenant au devis 9529 ».
   - B : il prend le préfixe du devis principal (`9529-02-R1`), pour que tous les devis d'une affaire partagent un préfixe.
   - Dans les deux cas, un devis déjà créé ne change jamais de numéro à la signature.
3. Numéros 9613 et 9614 : les rendre à la suite des opportunités (recommandé : ils n'ont jamais quitté Staffing) ou les laisser en trou. 9608 à 9611 ne peuvent plus être redistribués de toute façon.
4. Déplacement vers une autre affaire : le devis prend le numéro de l'affaire d'arrivée avec le rang suivant, l'ancien numéro reste en trace (recommandé). La règle actuelle « numéro conservé » devient impossible à tenir avec la nouvelle nomenclature.
5. Format du rang : deux chiffres (`01`…`99`) ; au-delà, trois chiffres sans blocage.

## Risques

- Un numéro déjà communiqué qui change : limité aux 7 devis séparés si décision 1-A, aucun n'ayant été envoyé.
- Numéro 9613 redonné à une nouvelle opportunité alors que des notes d'aujourd'hui citent « 9613-R1 » comme option de 9612 : la recherche renverra les deux.
- Une dizaine de fonctions de base lisent le numéro de base ou retirent « -RN » ; chacune est redéfinie en entier dans la proposition, pas de réécriture automatique.
- Deux créations simultanées sur la même affaire : verrou par affaire déjà en place, complété par l'unicité affaire + rang.
- Non vérifié à ce stade : contenu des devis déjà transférés dans Pennylane/ProGBat (étape 1).

## Détails techniques

- `devis_familles` : `rang int` (unique avec `affaire_id`), `ancien_numero_base text` ; `devis.ancien_numero text` indexé. `devis_numero_key` et l'unicité (famille, révision) conservées ; contrainte affaire + rang + révision portée par ces deux unicités.
- `devis_numero_separe_interne` remplacée par une fonction de rang par affaire sous le verrou `devis_version:<affaire>` ; `next_affaire_numero` ne compte plus `numero_base` des devis séparés (selon décision 3).
- Redéfinitions complètes : `devis_creer`, `devis_creer_separe`, `devis_nouvelle_version`, `devis_famille_defaut`, `devis_familles_infos`, `devis_lire_client`, `devis_retenus_affaire`, `devis_deplacement_consequences_interne`, `devis_deplacer`.
- Renumérotation exécutée avec le drapeau `app.devis_rpc`, sans désactiver de déclencheur ; `updated_at` préservé.
- Front : helper pur unique de lecture/écriture du numéro (`XXXX[-YY]-RN`) remplaçant les `replace(/-R\d+$/)` dans `pdf-client.ts`, `progbat-export.ts`, `separes.ts`, `mcp/devis.ts`, `marge-chantier/engine.ts`, avec tests.

## En attente par ailleurs

- Export « version équipe » avec achats, sous-traitance et location : plan déjà remis, trois choix A/B/C toujours à confirmer.
- Outil Claude `fabrication_piece_modifier` : migration proposée, accord attendu.
