# Lot 2.38 — Le fil photo : bancs jetables

Aucun SQL n'est appliqué à Lovable Cloud. Le banc charge `fil-1-a-approuver.sql` tel quel, sur un socle minimal fictif autonome, sans aucune proposition antérieure. Les écrans sont les vrais composants du fil. Seuls l'identité et le client de données sont remplacés par des comptes inventés.

## Essais gardés

- `bun run test src/lib/fil/__tests__ src/lib/etape/__tests__ --maxWorkers=2 --minWorkers=1`
- SQL : module fermé, essai, accord, droits, anon/connecteur, compte désactivé, chantier/client interdit, refus entre préparation et dépôt, 20 par page, rejouage, retrait/remise, corbeille, retour en arrière.
- Photos : JPEG/EXIF/GPS et métadonnées entre scans retirées, HTML et 20 Mo non allégés refusés au serveur, réduction à 2048 pixels.
- Corrections : documents et pages de devis/offre exclus au dépôt/choix/lecture (catégorie réévaluée), liste vide à zéro, écran atelier exclu même avec le droit planning, copie du voyage par compte/téléphone et effacement, décalages +1/+2/-1 avec personnes/heures/référents conservés.

## Écrans

Démarrer les deux serveurs (les clés ci-dessous sont des valeurs **fictives locales**, jamais des accès réels) :

```bash
SUPABASE_URL=http://127.0.0.1:8102 SUPABASE_PUBLISHABLE_KEY=essai-anon SUPABASE_SERVICE_ROLE_KEY=essai-service bun e2e/fil/banc.ts
bunx vite --config e2e/fil/vite.config.ts
python3 e2e/fil/parcours-isole.py
```

Repartir d'un banc neuf pour `parcours-complementaire.py` : vraie image BMP de 21 Mo allégée et publiée ; anciennes adresses refusées après fermeture/retrait ; client « Pas de photo », navigation clavier. `parcours-sans-sql.py` simule l'absence des capacités et vérifie zéro écran et zéro appel métier, puis l'aperçu réel sans session. Les captures et images inventées restent sous `/tmp/browser/fil`.

Parcours principal : 360, 390, 1366 pixels, photo, clou, prénom/réponse, retrait/remise, chantier sans photo, réseau coupé et brouillon retrouvé après rechargement.

## Concurrence réelle

`concurrence.ts` se connecte exclusivement à PostgreSQL **local** (`127.0.0.1:55439`, utilisateur nobody, SSL désactivé explicitement). Il crée puis détruit sa propre base. Il ne lit aucun paramètre PG* du projet. PostgreSQL 18 complet utilisé dans ce tour.

```bash
bun e2e/fil/concurrence.ts
```

Deux publications simultanées = une seule ligne ; deux clous simultanés = un seul clou ; deux retraits simultanés = photo cachée ; retour des définitions de fonctions à l'identique. Le serveur local est arrêté et son répertoire supprimé après les essais.

## Limites

- Pas de vrai téléphone, lecteur d'écran ni audit formel de contraste ; noms accessibles, libellés et navigation clavier exercés, captures vérifiées.
- Pas de stockage Lovable Cloud réel ni de publication. Le stockage du banc est en mémoire, derrière les vraies routes de dépôt/lecture.
- Le texte est contrôlé par règles explicites : pas d'analyse sémantique universelle, pas de lecture du texte inscrit dans les images.
- La relecture indépendante a rapporté zéro défaut critique/grave. Construction de production et suite complète exécutées séparément.
- Texte à fournir par Gabin/RH : accord écrit (`src/lib/fil/textes.ts`, `A_VALIDER`, vide), saisissable dans Réglages du fil. Aucun consentement fictif créé en ligne.

## Retour en arrière

Exécuter les lignes `--RETOUR` de la proposition du fil. Saisies, accords, clous et réponses perdus ; les fichiers restent privés, sans lecteur du fil. Les enlever à la main avant le retrait si nécessaire. Les deux corrections d'étape ont leur propre retour indépendant ; aucune n'est appliquée.
