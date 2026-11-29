# Fabrication — étape 2 : écrans atelier

## Accord demandé

**Plan et SQL proposés uniquement. Aucune migration appliquée, aucun compte créé, aucune donnée réelle modifiée, rien publié.**

SQL joint : `fabrication-etape-2/migration-proposee.sql`. Accord demandé sur **le plan et l’application de ce fichier exact** ; toute révision sera présentée avant application. Ensuite, réalisation et recette d’un trait.

## Choix de sécurité à valider

**Comptes de poste séparés du bureau** : le rôle historique « écran atelier » ne suffit pas à fermer toutes les anciennes fonctions. Ces postes n’auront aucune identité utilisateur ordinaire.

- **Paramètres › Comptes écran** : admin crée/renomme un poste, choisit ses métiers, génère un lien/QR d’appairage à usage unique valable **5 minutes**. Secret dans le fragment du lien, pas dans les journaux.
- Session proposée : **30 jours glissants**, renouvelée quotidiennement tant que l’écran reste connecté. Cookie sécurisé, inaccessible au JavaScript, distinct du compte bureau. Aucun changement de la durée des sessions du personnel.
- Désactivation/révocation admin : prochain appel refusé immédiatement ; écran connecté coupé par le signal de contrôle, avec recontrôle au maximum toutes les **15 secondes**. Réactivation exige un nouvel appairage ; les anciennes sessions restent révoquées.
- Plusieurs tablettes/métiers par poste, une session par tablette. « Menuiserie 1/2 » et « Peinture 2 » sont des postes. Six métiers conservés, Tapisserie comprise ; BE/Machiniste/Logistique exclus. Aucun poste précréé.
- L’écran ne reçoit **aucun jeton d’accès au bureau**, aucune clé serveur et aucun accès direct aux tables/fichiers privés. Son cookie n’est reconnu que par l’API écran. Appel direct des fonctions bureau : refus, pas simple bouton caché.
- Aucun prix, coût, marge, heure, référence de devis ou contact client dans l’API. Documents techniques sélectionnés au bureau ; aucun PDF de devis repris automatiquement.

## Réalisation après accord

### 2A — Comptes et accès

Paramètres admin : postes, métiers, création/modification, appairage, révocation/désactivation. Nouveau plein écran **`/atelier-ecran`** ; anciens affichages/URL conservés. Sans session : appairage, sans menu bureau. Titres et métadonnées propres aux nouvelles pages.

### 2B — Liste tactile et souris, 1920 × 1080

- Bandeau couleur du métier choisi, nom du poste, horloge Europe/Paris ; sélecteur de métier limité aux métiers du poste.
- Colonne gauche : chantiers affichés avec pièces actives pour ce métier, date de montage croissante, dates absentes en dernier, progression « x / y ». Rouge si montage à **7 jours calendaires ou moins**, dates dépassées comprises ; aucun retrait automatique.
- Chantiers terminés pour le métier restent accessibles sous **Tout** ; **À faire** masque ceux sans travail restant.
- À droite : cartes avec code repère, emplacement, quantité, dimensions, finition ; prêtes d’abord ; « Métier précédent ✓ » ou « Attend [métiers] ». Utiliser l’ordre déjà enregistré par pièce, puis identifiant à égalité, sans inventer de chaîne métier.
- Gros bouton ✓ sur les cartes, filtre **À faire / Tout**, états chargement/vide/erreur et zones de défilement stables. « Attend… » est une information, **pas une nouvelle interdiction de valider**.

### 2C — Fiche horizontale et interventions

- Plan aux **2/3**, informations à droite : titre, repère, quantité, dimensions, finition, description courte, note BE/atelier, chaîne métier et auteur/heure si terminé.
- Onglets **Plan / 3D / Photos**, documents hérités de la pièce, du groupe et du chantier. PDF/images consultables, zoom et plein écran ; GLB/STL dans une visionneuse 3D interactive ; liens HTTPS ouvrables. **SKP conservé et ouvrable/téléchargeable pour un logiciel compatible, sans promettre de rendu SKP natif dans le navigateur.** Pas de récupération serveur de liens externes.
- Description courte technique facultative ajoutée à la pièce, éditable au bureau avec ses droits actuels ; jamais extraite automatiquement d’un devis. La note BE correspond à la note atelier existante.
- **Terminer** : attendre la confirmation serveur puis retour liste et **Annuler 6 s** ; première validation gagnante, autre tablette : « déjà terminé par X ». Décompte fondé sur l’heure serveur, pas 6 secondes supplémentaires à la réception.
- Annuler : uniquement la session gagnante et la validation courante ; un autre écran du même poste ne peut pas annuler. Réouverture motivée au bureau seulement.
- **Photo** : caméra arrière ou choix de fichier, JPEG/PNG/WebP jusqu’à **10 Mo** ; type et octets contrôlés côté serveur, dépôt privé, enregistrement atomique du document/rattachement/journal. Nettoyage d’un upload orphelin si l’enregistrement échoue. Photo relue après confirmation.
- **Problème → BE** : plan manquant/illisible, cote à vérifier, matière manquante, pièce à refaire ; note facultative, confirmation et journal. Visible et traitable dans le panneau bureau par ses rédacteurs autorisés.
- Retour à la liste après **120 secondes sans interaction** au toucher/souris/clavier ; les événements réseau n’allongent pas ce délai. Aucun pilotage de la mise en veille. Ne pas interrompre un envoi déjà lancé.

### 2D — Plusieurs tablettes, pertes de connexion et recette

- Realtime sur validations/réouvertures, documents/photos, modifications de pièces et affichage : petits signaux privés **sans contenu métier**, puis relecture de l’API autorisée. Bandeau « En direct : [pièce] terminé sur Peinture 2 ».
- Révocation et changement des métiers d’un poste recontrôlés avant toute relecture. Rattrapage après reconnexion et relecture périodique de secours ; aucun état métier seulement en mémoire du serveur.
- **Hors ligne** ou connexion temps réel perdue : bandeau, boutons d’écriture grisés, aucune validation optimiste, aucune file de modifications à renvoyer aveuglément. Réponse perdue : relire l’état serveur avant toute nouvelle tentative.

## Maquettes 16:9

```text
PEINTURE · Peinture 2                         En direct…           09:42
Chantiers                     À faire | Tout                  Plein écran
───────────────────────       ─────────────────────────────────────────
6130 · Décor entrée            02A · Entrée          03A · Podium
Montage 4 déc. · 5 / 11        1 · 120 × 80 · Mat    1 · 90 × 60 · Mat
█████░░░░░░                   Métier précédent ✓   Attend Menuiserie
6131 · Plateau                [       ✓       ]    [       ✓       ]
```

## Migration : détails techniques et frontières

- **3 nouvelles tables** : postes, appairages, sessions ; GRANT explicites puis RLS. Postes lisibles uniquement par admin, empreintes et sessions sans policy utilisateur. Les comptes ne sont pas créés dans `auth.users` ; aucun rôle ajouté aux profils.
- Une colonne nullable `description_atelier` sur les pièces et une nouvelle fonction bureau contrôlée ; **aucune fonction/policy existante redéfinie**, aucun helper historique privé de son EXECUTE.
- Fonctions admin sous identité utilisateur vérifiée ; API écran service-only, à noms fixes, chaque transaction vérifie empreinte/session active/métier/pièce affichée. Usage privilégié limité à cette frontière de session dédiée, jamais à une fonction business bureau ou à la lecture directe d’un devis.
- Validation : même verrou par chantier et même ligne unique pièce × métier que le bureau. Auteur = identifiant de session, libellé = poste ; journal immuable partagé. Annulation séparée de la réouverture, sans paramètre contournable.
- Photos : fonctions dédiées, aucun chemin fourni par le navigateur ; fichiers servis par une URL de l’API qui **revalide la session et le rattachement à chaque requête**, avec prise en charge PDF/3D et réponses non mises en cache. Aucune URL signée durable contournant la révocation.
- Realtime : `realtime.send` privé par métier/poste, sans nouvelle policy publique. Le serveur s’abonne après vérification de session et relaie via **SSE authentifié par cookie** ; aucun jeton privilégié envoyé à la tablette. Connexions bornées, reconnexion et destruction des abonnements en fin de requête. Tous les nouveaux triggers de diffusion absorbent leurs erreurs, pour ne bloquer ni les validations ni les documents/signatures.
- Sécurité HTTP : contrôles d’origine/CSRF sur écritures, validation d’entrées, aucune empreinte/cookie dans les logs, aucune lecture écran par les fonctions protégées du bureau. Pas de serveur Node nécessaire.

## Vérifications et livraison finale

1. Avant application : empreinte SHA-256 du fichier joint ; comparaison octet pour octet du texte envoyé. Après : définitions/ACL, **3 nouvelles tables RLS actives et vides**, sept tables étape 1 toujours vides ; aucune ligne réelle créée.
2. Tests conservés : refus anon/utilisateur ordinaire/absence de cookie, appel direct bureau/heures/devis/contacts, métier différent, chantier masqué, document non rattaché, expiration/révocation, annulation 6 s, premier arrivé gagne, journal immuable, les quatre signalements, photos et erreur Realtime non bloquante.
3. **31 tests SQL de l’étape 2 + 19 tests de l’étape 1 passent** sur base jetable. Ce n’est **ni une recette de concurrence ni une validation du transport Realtime réel**.
4. Recette en **environnement isolé jetable**, deux contextes navigateur et deux connexions SQL indépendantes : appairage, course de validation et gagnant sur l’autre tablette, annulation, photo relue, signalement relu au bureau, masquage/révocation, coupure réseau/reconnexion. Transport Realtime à vérifier de bout en bout.
5. Captures peuplées **1920×1080 : liste, fiche, dialogue problème**, fichiers fictifs rendus et inspection visuelle. Détruire l’environnement, jamais effacer le journal réel. Aucun essai dans la base réelle. Toute limite d’isolement/transport sera signalée, pas présentée comme vérifiée.
6. Compte rendu unique à la fin : fichiers appliqués et comparaison, tests/échecs/limites, captures, nettoyage contrôlé ; **rien publié**.
