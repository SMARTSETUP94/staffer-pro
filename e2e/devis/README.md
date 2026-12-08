# Essais « devis signé → refusé » sur base jetable

Rien ici ne touche la base réelle. La base jetable est un PostgreSQL local (socket `/tmp/jetable`, port 5544) qui contient **la structure seule** de l'application (tables, fonctions et déclencheurs réels, aucune ligne réelle), plus des comptes, chantiers et devis fictifs.

1. Structure : `pg_dump --schema-only -n public` (lecture seule), chargée après quelques bouchons (`auth.uid()`, `auth.jwt()`, rôles).
2. Proposition : `docs/propositions/devis-signe-refuse-a-approuver.sql` exécutée telle quelle.
3. Essais SQL : `psql -d banc -f e2e/devis/refus-signe-jetable.sql` (50 contrôles : droits, motif, quatre cas, phase du chantier inchangée, chiffre signé sans le devis refusé, reprise sans doublon).
4. Banc navigateur : `bun e2e/devis/banc-server.ts` (127.0.0.1:8084) puis `python3 e2e/devis/parcours.py`. La fenêtre de confirmation, l'historique et la règle du bandeau Fabrication sont les composants réels ; l'éditeur de devis et la liste des devis ne sont pas chargés dans ce banc (leur branchement est seulement compilé). Le paramètre `?fonction=absente` simule la base avant migration pour vérifier que le bouton reste masqué ; le banc normal vérifie sa réapparition.

Montage : PostgreSQL local lancé sous le compte `lovable` (il refuse le compte root), `bouchons-jetable.sql`, puis la structure, les 7 métiers et les droits de référence (`capabilities`, `role_capabilities`, sans donnée personnelle). La base réelle accorde par défaut les droits de table aux rôles connectés : c'est l'absence de règle d'écriture qui protège le journal, l'essai le vérifie par une écriture réelle refusée.

Décision de Gabin (01/12) : le chantier reste « signé » quand son dernier devis signé est refusé ; les essais vérifient que phase et statut du chantier ne bougent dans aucun des quatre cas.

Limites : les droits d'accès par table (RLS) ne sont pas exercés ; l'identité est simulée par `request.jwt.claim.sub`.

## Droits du journal et page Qualité (01/12)

- `docs/propositions/devis-journal-droits-a-approuver.sql` (appliquée en 0178) puis `psql -d banc2 -f e2e/devis/journal-droits-jetable.sql` : droits retirés, lecture conservée, 6 écritures directes refusées ; les 50 contrôles « signé → refusé » repassent ensuite.
- Page Qualité réelle sur données fictives : `psql -d banc3 -f e2e/devis/qualite-jetable.sql`, puis `BANC_BASE=banc3 bun e2e/devis/banc-qualite-server.ts` (127.0.0.1:8085, lecture seule ; lecture admin, identité et liens remplacés par `banc-qualite-stubs.tsx`).
- Sans `su` dans le bac à sable, PostgreSQL local se lance avec `setpriv --reuid=1000 --regid=1000 --clear-groups`.

## Déplacer un devis vers une autre affaire (02/12)

- Proposition `docs/propositions/devis-deplacer-affaire-a-approuver.sql` (appliquée telle quelle en 0179 le 02/12, même SHA-256), chargée telle quelle dans une base jetable, puis `psql -d essai -f e2e/devis/deplacer-jetable.sql` : 74 contrôles (droits sur les deux affaires, motif, brouillon, signé avec 2 versions, objets de fabrication, Pennylane et client différent, origine vidée et archivée, blocages). Les 50 contrôles « signé → refusé » repassent ensuite.
- Banc navigateur : `psql -d banc4 -f e2e/devis/deplacer-banc-donnees.sql`, puis `BANC_BASE=banc4 BANC_PAGE=banc-deplacer-app.tsx bun e2e/devis/banc-server.ts` et `python3 e2e/devis/parcours-deplacer.py` (1 366 et 390 px). La fenêtre, le menu de ligne et l'historique sont les composants réels ; l'éditeur et la liste réels ne sont pas chargés dans ce banc.
- Limites : les droits d'accès par table (RLS) ne sont pas exercés ; identité simulée.

## Simplification des statuts (02/12)

- Proposition `docs/propositions/devis-statuts-simplification-a-approuver.sql` (appliquée telle quelle en 0180 le 02/12, même SHA-256). `. e2e/devis/monter-jetable.sh ; nouvelle st1 ; $P -d st1 -v ON_ERROR_STOP=1 -f e2e/devis/statuts-jetable.sql` : le script crée des devis fictifs « à valider » et « transféré », charge la proposition au milieu, puis joue 58 contrôles (comptes par statut avant / après, montants et familles inchangés, « À relire », numéro ProGBat sans changement de statut, retour en brouillon). Les 50 contrôles « signé → refusé » et les 74 « déplacer » repassent sur des bases neuves avec la proposition chargée.
- Banc navigateur : `bash e2e/devis/banc-statuts.sh` (base banc5 remise à zéro, 127.0.0.1:8084) puis `python3 e2e/devis/parcours-statuts.py` (1 366 et 390 px, captures dans `captures-devis-statuts/`). Le menu de statut de la liste, les pastilles, les fenêtres et l'historique sont les composants réels ; l'éditeur de devis et les pages de liste ne sont pas chargés. `?fonction=absente` simule la base avant migration.
- Limites : droits d'accès par table (RLS) non exercés ; identité simulée ; outils Claude non appelés par un vrai client.

## Devis séparés sur une même affaire (02/12)

- Proposition `docs/propositions/devis-separes-a-approuver.sql` (appliquée telle quelle en 0181 le 02/12, même SHA-256). `. e2e/devis/monter-jetable.sh ; nouvelle s1 ; $P -d s1 -v ON_ERROR_STOP=1 -f e2e/devis/separes-jetable.sql` : le script crée des devis fictifs, charge la proposition au milieu, puis joue 95 contrôles (81 égalités, 14 refus) : reprise sans aucun changement (numéros, montants, statuts, dates de modification), création avenant / option / lot, numérotation 9XXX partagée, signature sans toucher aux autres devis, options « Non retenue » avec journal, totaux et fourchette, pipeline, relances, charge BE, fabrication, déplacement, refus après signature, retour en brouillon, outil Claude, droits.
- Non-régressions sur bases neuves avec la proposition chargée : `refus-signe-jetable.sql` (50), `deplacer-jetable.sql` (74, dont un attendu adapté : après un déplacement avec rang décalé, la version suivante prend la révision suivante de sa famille et non plus le rang), `statuts-jetable.sql` (sur une structure qui contient déjà 0180, seule sa reprise de données est rejouée).
- Banc navigateur : `bash e2e/devis/banc-separes.sh` (base banc6 remise à zéro, 127.0.0.1:8084) puis `python3 e2e/devis/parcours-separes.py` (1 366 et 390 px, captures dans `captures-devis-separes/`). La liste « Devis de l'affaire », les totaux, la fenêtre « Nouveau devis séparé… », la mention de l'éditeur et l'historique sont les composants réels ; la page d'affaire, l'éditeur et le menu de signature réels ne sont pas chargés (la signature y est déclenchée par un bouton du banc qui appelle la fonction réelle). `?fonction=absente` simule la base avant migration.
- Limites : droits d'accès par table (RLS) non exercés ; identité simulée ; outils Claude appelés en base seulement, pas par un vrai client ; PDF client vérifié par ses tests unitaires, pas par une capture.

## Dimensions des matériaux de devis (04/12)

- Proposition `docs/propositions/devis-materiaux-dimensions-a-approuver.sql` (appliquée le 04/12 après accord de Gabin : migration 0184, même contenu, seul le saut de ligne final du fichier diffère). `. e2e/devis/monter-jetable.sh ; nouvelle m1 ; $P -d m1 -v ON_ERROR_STOP=1 -f e2e/devis/materiaux-dimensions-jetable.sql` : le script crée un catalogue et des lignes fictives avec les fonctions actuelles (ajout humain, remplissages de Claude journalisés, devis déjà envoyé), charge la proposition au milieu, puis joue 55 contrôles (45 égalités, 10 refus) : reprise sans aucun changement de prix, quantité, coefficient, désignation ni date de modification ; lignes de Claude repérées ; pastille uniquement en brouillon ; désignation avec épaisseur pour les nouvelles lignes ; refus de Claude sans épaisseur ou avec une épaisseur différente, dès l'aperçu ; phrase dans la note ; bouton « Vérifié » et ses droits ; copies, nouvelle version et mise à jour de prix ; lecture des épaisseurs sans prix ; droits des fonctions.
- Garde-fou : jouée avec un utilisateur connecté, la proposition s'annule d'elle-même (« un devis a été modifié ») et ne laisse aucune colonne.
- Non-régressions sur bases neuves avec la proposition chargée : `refus-signe-jetable.sql` (50), `deplacer-jetable.sql` (74), `statuts-jetable.sql` (39, comme sans la proposition), `separes-jetable.sql` sans sa propre proposition déjà contenue dans la structure (81, comme sans la proposition).
- Banc navigateur : `bash e2e/devis/banc-materiaux.sh` (base banc7 remise à zéro, 127.0.0.1:8084) puis `python3 e2e/devis/parcours-materiaux.py` (1 366 et 390 px, captures dans `captures-devis-materiaux/`). Le panneau d'objet de l'éditeur, la fenêtre « Ajouter un matériau » et la recherche sont les composants réels ; l'éditeur complet (arbre, en-tête) n'est pas chargé. `?fonction=absente` simule la base avant migration, `?devis=envoye` ouvre le devis déjà envoyé.
- Limites : droits d'accès par table (RLS) non exercés ; identité simulée ; outils Claude appelés en base seulement, pas par un vrai client ; export Excel interne vérifié par ses tests unitaires, pas par un fichier ouvert.

## Export équipe : fournitures par objet (04/12)

- Aucune migration. `bash e2e/devis/banc-equipe.sh` (base banc8 remise à zéro, 127.0.0.1:8084, devis fictif avec matériaux, achats, sous-traitance, location, forfaits et prix tapés dans les désignations), puis un parcours navigateur à 1 366 et 390 px : fenêtre « Version équipe » réelle, Excel et PDF téléchargés puis relus (aucun €, £, $ ; aucune valeur de prix). Captures dans `captures-export-equipe/`.
- Devis réels 9505-R1, 9472-R1 et 9591-R2 : lus en lecture seule (lignes, heures, matériaux, lignes libres, signe du montant seulement), passés dans le vrai constructeur Excel et PDF hors application ; fichiers relus, non conservés dans le dépôt.
- Limites : la lecture par un compte connecté (droits) n'est pas exercée ; l'impression de l'Excel n'est pas vérifiée (seules les pages du PDF ont été rendues en image). `banc-materiaux.sh` rejouait la base d'avant la migration 0184 et ne se monte plus depuis qu'elle est appliquée.

## Numérotation XXXX-YY-RN (05/12)

- Proposition `docs/propositions/devis-numerotation-a-approuver.sql` (appliquée le 05/12 en 0186, même contenu, seul le saut de ligne final diffère), chargée telle quelle dans une base jetable, puis `psql -d essai -f e2e/devis/numerotation-jetable.sql` : 50 contrôles et 4 refus attendus.
- Les essais `deplacer-jetable.sql` (74), `refus-signe-jetable.sql` (50) et `separes-jetable.sql` (81) repassent avec la proposition chargée ; leurs attentes sur le numéro suivent les décisions du 05/12 (numéro de l'affaire + rang, suite 9XXX non touchée). `separes-jetable.sql` ne recharge plus l'ancienne proposition, déjà dans la structure depuis 0181.
- Relevé avant / après sur une copie locale des devis réels : `docs/compte-rendu-numerotation-devis.md`.
- Banc navigateur : `bash e2e/devis/banc-separes.sh` (charge désormais la proposition de numérotation), puis `python3 e2e/devis/parcours-numerotation.py` (1 366 et 390 px).
- Limite connue du banc local : `statuts-jetable.sql` s'arrête sur la contrainte de format du numéro ProGBat, mal reprise dans la structure locale ; sans rapport avec cette proposition.
- Relevé réel : `e2e/devis/releve-numerotation.sql` (une seule requête en lecture seule, jouée avant et après sur la base réelle et sur la copie jetable).

## Déplacer un devis déjà révisé (05/12)

- Proposition `docs/propositions/devis-deplacer-revise-a-approuver.sql` (appliquée le 08/12 en 0187 après accord de Gabin : même contenu, précédé d'une garde MD5 sur les deux fonctions ; seul le saut de ligne final diffère). Sur une structure qui contient déjà 0187, retirer du script le bloc « AVANT la proposition » et le chargement de la proposition : 28 contrôles et 12 refus attendus passent, ainsi que `deplacer-jetable.sql` et `numerotation-jetable.sql`. `. e2e/devis/monter-jetable.sh ; nouvelle r1 ; $P -d r1 -v ON_ERROR_STOP=1 -f e2e/devis/deplacer-revise-jetable.sql` : le script constate le refus actuel, charge la proposition au milieu, puis joue 29 contrôles et 13 refus attendus (famille de 3 révisions et son option révisée déplacées, devis remplacés inchangés hors champs du déplacement, lecture seule conservée pour tout le reste, droits, devis signé révisé avec fabrication, protections 12/12).
- Non-régressions avec la proposition chargée : numérotation (49, le refus constaté disparaît), déplacement (74), signé → refusé (50), devis séparés (81).
- Limites : droits d'accès par table (RLS) non exercés ; identité simulée ; fenêtre de déplacement non rejouée dans le navigateur (aucun changement d'écran).
