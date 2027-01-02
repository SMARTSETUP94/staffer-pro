# Recette Fabrication isolée

Ce banc n’utilise que PostgreSQL embarqué en mémoire (`PGlite`) et des données fictives. Il ne charge ni `.env` ni la configuration Vite de production. Les imports des fonctions écran/bureau et du contexte utilisateur sont remplacés **uniquement dans ce serveur de test**, jamais dans `src` ni dans la configuration publiée.

## Lancer

Depuis la racine du projet :

```sh
bun e2e/fabrication/isolated-server.ts
```

Dans un autre terminal :

```sh
python3 e2e/fabrication/parcours-isole.py
```

Le serveur écoute seulement `127.0.0.1:8081`. Le script navigateur refuse toute requête réseau extérieure ; les URL internes du lecteur PDF Chromium sont autorisées. Captures et résultats sont écrits dans `/tmp/browser/fabrication-isolee`.

Arrêter le serveur après chaque recette ; supprimer le dossier temporaire `runtime` s’il reste après un arrêt forcé. La base est entièrement en mémoire, donc la fin du processus détruit ses lignes, sessions et journal. Aucun poste ni document n’est créé dans Cloud.

## Correctif du banc

Les composants réels `AtelierEcran` et `FabricationBureau`, les contrats Zod, le gateway, le relais SSE et les migrations exactes sont réutilisés. Le transport local renvoie seulement la valeur JSON de la colonne `result`, pas l’objet de résultat PostgreSQL ; il n’essaie plus d’envoyer du JSON brut dans le protocole interne des fonctions TanStack. Les flux SSE ouverts ne sont pas attendus avec `networkidle` après appairage.

Les cookies de test sont HttpOnly/SameSite=Lax sur HTTP local. Cela ne teste pas le cookie Secure/SameSite=None de production, ni les handlers TanStack publiés. L’identité bureau et ses dépendances historiques de permissions sont fictives ; cette recette n’est pas un audit des droits Cloud.

## Concurrence et transport

Deux contextes Chromium indépendants appairent « Peinture 2 » et « Peinture 1 ». Une barrière laisse arriver les deux requêtes HTTP de validation avant de les exécuter : un seul premier auteur est conservé, une seule validation est journalisée, et le second poste lit « Déjà terminé par … ». **PGlite sérialise les transactions sur une instance** : ce scénario ne prouve pas une course entre deux connexions PostgreSQL indépendantes.

Le relais SSE de production est utilisé, mais ses abonnements Cloud sont remplacés par un relais local après les RPC SQL. Le transport Realtime Cloud n’est pas exercé. Un contrôle toutes les quinze secondes reste actif, et la révocation déclenche aussi le signal local. Les tests SQL séparés couvrent les politiques, l’annulation après le délai et les refus d’accès.
## Signal temps réel du planning (0168)

`python3 e2e/fabrication/temps-reel-planning-isole.py` : la migration 0168 est exécutée telle quelle ; `realtime.send` écrit dans une table de test et le relais local ne prévient l’écran que si le déclencheur a émis un signal. Le transport Realtime Cloud n’est pas exercé.
## Aperçu des écrans et champ d'appairage

`python3 e2e/fabrication/apercu-ecrans-isole.py` (banc redémarré) : la proposition `docs/propositions/ecran-apercu-a-approuver.sql` est exécutée telle quelle ; la page d'aperçu, son cadre 16:9 et l'écran en lecture seule sont les composants réels. Les liens signés des plans et l'identité Cloud ne sont pas exercés.
## Lien permanent des écrans

`python3 e2e/fabrication/lien-permanent-isole.py` (banc redémarré) : la proposition `docs/propositions/ecran-lien-permanent-a-approuver.sql` est exécutée telle quelle ; la page Comptes écran et l'écran sont les composants réels, l'ouverture par lien reprend l'enchaînement de `screenOpenLink`. Le cookie Secure de production, la route publiée et le signal Realtime Cloud ne sont pas exercés (ici le signal local coupe l'écran en moins d'une seconde ; en production le contrôle de session toutes les 15 s reste le filet).
## Vue Objets : densité des cartes

`python3 e2e/fabrication/objets-densite-isole.py` : page d'essai `/objets-demo` (composant réel `ObjetsEcran`, pièces inventées) à 1920×1080, 1366×768 et 1280×800 pour 3, 10, 24 et 60 pièces — aucune carte coupée, aucun défilement, tailles minimales, pagination, pause, validation sans saut. `python3 e2e/fabrication/taille-cartes-isole.py` (banc redémarré) : la proposition `docs/propositions/ecran-taille-cartes-a-approuver.sql` est exécutée telle quelle ; le réglage choisi dans Comptes écran atteint l'écran réel ouvert par lien.

`python3 e2e/fabrication/lisibilite-isole.py` : lisibilité des écrans (bandeau du métier collé, badges À FAIRE / TERMINÉ / EN ATTENTE, chaîne des métiers, onglets d'un poste à plusieurs métiers, thème clair imposé et thème sombre par poste, liste déroulante des chantiers à 390 px, sélecteur collé de l'aperçu) avec mesure des contrastes AA. Captures dans `/tmp/browser/lisibilite`.

## Tous les métiers sur chaque tablette

`python3 e2e/fabrication/tous-metiers-isole.py` (banc redémarré) : la proposition `docs/propositions/ecran-tous-metiers-a-approuver.sql` est exécutée telle quelle. Deux navigateurs ouvrent le même lien permanent d'un poste « Peinture » : l'un passe en Menuiserie, l'autre reste en Peinture, chacun valide une pièce, puis le journal est relu (poste et métier). L'onglet « Tous », la confirmation par pastille, le téléphone 390 px, l'aperçu et le réglage « Métier par défaut » sont parcourus. Le transport Realtime Cloud et les droits Cloud ne sont pas exercés.

## Outil Claude « modifier une pièce » (04/12)

- Proposition `docs/propositions/mcp-fabrication-piece-modifier-a-approuver.sql`, appliquée telle quelle en 0185 le 04/12 après accord de Gabin (même SHA-256). `. e2e/devis/monter-jetable.sh ; nouvelle pm1 ; $P -d pm1 -v ON_ERROR_STOP=1 -f e2e/fabrication/mcp-piece-modifier-jetable.sql` : les trois fonctions redéfinies ne diffèrent de la production que par le nom du nouvel outil, fonctions du bureau inchangées, 17 refus et 4 écritures sur données fictives.
- Limites : identité et jeton simulés ; droits d'accès par table non exercés ; aucun appel par un vrai client Claude.

## Suivi sur la tablette et plans PDF (lot 2.25)

`python3 e2e/fabrication/suivi-isole.py` (banc redémarré) : l'écran d'abord sans le SQL, puis `drizzle/migrations/0235_ecran_suivi.sql` exécutée telle quelle — prénom, « Je commence », « 2 sur 4 », deux tablettes, réponse perdue, aperçu, minuit, révocation, et des PDF fictifs (1 page, 30 pages, A0, scanné, abîmé, mot de passe). Aucune vraie tablette Android n'est exercée ; le zoom à deux doigts est simulé par Chromium. Captures dans `/tmp/browser/suivi`.

## Fiches de montage (lot 2.27)

`python3 e2e/fabrication/fiche-montage-isole.py` (banc neuf) : fonctions absentes, dépôt sur base en mémoire, Réunir et coche, Monter et signalement depuis une étape, huit images du Guide, remplacement, six tailles (1280×800 à 360×740), ouverture Réunir en Menuiserie et aperçu non modifiable, deux modules sur quatre, fixation non choisie et appareil sans 3D ni voix. Le serveur connaît les quatre lectures de fiche et les deux gestes. Seule la partie A de la proposition est exécutée dans ce parcours ; la chaîne MCP et le retour complet sont exercés dans les essais SQL séparés. Aucun compte réel, aucune vraie tablette ni transport Cloud.

## Teintes et étapes de peinture au bureau (lot 2.29)

`python3 e2e/fabrication/debit-peinture-bureau-isole.py` (banc redémarré) : les composants réels, d'abord sans le SQL (aucun onglet), puis avec les propositions des lots 2.27 (partie A) et 2.29 exécutées telles quelles en mémoire ; la sonde du connecteur est une doublure. La page Écrans atelier est montée seule (`/ecrans-demo`), sans menu ni garde d'accès, pour vérifier à 390 points que ses onglets, comme ceux de « Fabrication », tiennent sans élargir la page ; l'onglet « Étapes de peinture » est aussi affiché seul.

## Plan de débit et peinture sur la tablette (lot 2.29)

`python3 e2e/fabrication/debit-peinture-ecran-isole.py` (banc neuf) : l'écran d'abord sans le SQL, puis les propositions des lots 2.27 (partie A) et 2.29 exécutées telles quelles en mémoire — deux tablettes au Numérique (panneau, compte périmé, réponse perdue), « Découpée » dans Réunir, aperçu, référence choisie au bureau lue en Peinture, où peindre, étapes, six tailles et plan remplacé. Aucune vraie tablette ni transport Cloud.

## Carnet de teintes (lot 2.32)

`python3 e2e/fabrication/carnet-isole.py` (banc neuf) : le bureau et la tablette Peinture d'abord sans le SQL (une seule sonde de chaque côté), puis avec les propositions 2.27 (partie A), 2.29 et 2.32 exécutées telles quelles en mémoire — teinte gardée avec recette et photo, réseau coupé pendant la photo, séchage et « Ça sèche », échantillon demandé puis fait, fiche des teintes, carnet au clavier, 360 / 390 / 1366 et tablette en paysage. Le stockage est en mémoire ; aucune vraie tablette, aucun lecteur d'écran, aucun transport Cloud.
