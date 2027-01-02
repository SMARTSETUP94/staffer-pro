# Lot 2.39 — bancs et limites

Aucun SQL ni job réel modifié. Aucun compte, secret ou adresse de mail ajouté aux essais. Les credentials des essais d’authentification sont créées aléatoirement au seul moment du test, jamais écrites ni imprimées.

## Essais gardés

`bun run test src/lib/solidite/__tests__ src/lib/fil/__tests__ --maxWorkers=2 --minWorkers=1`

- Fil : 43 essais SQL (cotes/mots métier permis, textes sensibles refusés, signé seulement, retrait/corbeille et ancienne adresse inutilisable), 4 essais image.
- Relevé : 14 essais route/caller/verrou (sans header, ancienne voie avant/après bascule, faux/bon caller planifié avec le vrai helper, compte actif avec/sans droit, connecteur, deux appels, délai, contrôle indisponible).
- Devis et SQL : 13 essais PGlite (un devis identique octet par octet avec matières, deux versions, avenant, option choisie/non choisie, lots, refusé/supprimé/modèle, sommes, droits de prix, une anomalie par chantier signé, droits fermés des fonctions du verrou, minute et retour des définitions/grants).
- Toutes les données de ces essais vivent en mémoire et sont annulées/fermées à la fin.

## Écrans réels sur banc inventé

Les deux serveurs décrits dans `e2e/fil/README.md` utilisent le SQL exact du fil et ses vrais écrans. Repartir d’un banc neuf pour le parcours existant.

- `python3 e2e/fil/parcours-isole.py` : fermé, publication, clou/réponse, retrait/remise, Pas de photo, réseau coupé, 360/390/1366.
- `python3 e2e/solidite/fil-corrections.py` : nom et numéro du choix après recherche, texte métier et brouillon restauré, serveur muet, message et Réessayer, clavier et trois largeurs. Captures sous `/tmp/browser/solidite-fil`, jamais dans le projet.
- `python3 e2e/fil/parcours-sans-sql.py` : absence de capacité = zéro écran et appel métier.

## Concurrence PostgreSQL 18

`bun e2e/solidite/concurrence.ts` et `bun e2e/fil/concurrence.ts` visent seulement `127.0.0.1:55439` avec un PostgreSQL jetable. Le premier prouve une seule prise sur deux demandes simultanées, la minute et le retour des fonctions/grants. Le second rejoue publications/clous/retraits simultanés et retour des fonctions. Chaque script détruit sa base ; le serveur et son dossier sont ensuite retirés.

## Comparaison réelle, lecture seule

Les sélections des devis ont été comparées sur les 305 affaires. 85 ont une sélection différente en dehors ou dans les périmètres : ce n’est pas 85 changements d’écran. Six sont dans le planning ouvert : 9542, 9548, 9567, 9607, 9649, 9655. Deux changent dans le suivi : 6055 (l’anomalie demeure avec devis nul, car le refusé ne compte plus) et 9542 (l’option non choisie ne fournit plus de ligne). Sept affaires distinctes sont donc concernées par les deux lecteurs.

Le calcul interne des devis n’est pas exécutable par l’outil de lecture : les sommes réelles complètes n’ont pas été exercées en base. La comparaison réelle porte sur les identifiants et les lignes d’écart, sans montant ; les sommes et l’identité du cas simple sont exercées sur le banc inventé. Voir `docs/solidite/comparaison-devis.md`.

## À approuver / non exercé

- Microsoft et l’IA ne sont jamais appelés par les tests. Pas de vraie session métier essayée ni de migration appliquée.
- Bascule du job à faire après accord selon `docs/solidite/bascule-releve.md`. Le drapeau est volontairement faux dans le SQL tant que le callback géré n’a pas effectivement travaillé.
- Lecteur d’écran matériel, vrai téléphone et audit formel de contraste non exercés ; noms accessibles, clavier et absence de débordement contrôlés.
- Deux ménages documentés seulement. L’ancienne chaîne de migrations attend encore le rapprochement de 197 versions avec leurs sources locales.

## Résultats de ce tour

Suite complète : 378 fichiers réussis, 4 723 essais réussis, un ancien essai à faire. Construction de production `bun run build` : réussie (sortie 0, compilation serveur/client complète). Relecture indépendante : aucun constat critique ou élevé. Aucun SQL ni job réel modifié ; bancs locaux détruits après essais.
