# Fabrication — étape 2 : compte rendu provisoire

## État : code livré, réception non acquise

Le plan a été approuvé et la migration 0162 appliquée. Le développement prévu est présent, mais la recette complète des deux tablettes n’a pas abouti ; cette étape ne doit pas être considérée comme validée pour utilisation opérationnelle. Rien publié.

## Migration et données
- Fichier appliqué `drizzle/migrations/0162_fabrication_ecrans_etape_2.sql` strictement identique au fichier proposé et joint : comparaison octet pour octet réussie.
- SHA-256 : `73bc72e348b5ef5913f021b5aee7262e9fc3e4edf597ecb7a0a9485058385b1b`.
- Trois tables supplémentaires, 23 fonctions, huit triggers ; description technique nullable ajoutée à la pièce. Aucune redéfinition de fonction/policy existante.
- Trois nouvelles tables avec RLS active ; dix tables du lot vides après application et après les essais. Aucun compte écran réel créé, aucun chantier/document/devis réel modifié.
- Avertissement de performance du vérificateur sur la policy admin des postes : sans impact de sécurité démontré ; pas de migration corrective improvisée sans présentation préalable.

## Code présent
- Paramètres › Comptes écran atelier : création/modification des postes et métiers, appairage lien/QR cinq minutes, désactivation/révocation et réactivation.
- `/atelier-ecran` : identité distincte du bureau, cookie sécurisé, sessions 30 jours glissants ; liste chantiers/pièces, À faire/Tout, état des métiers, horloge, fiche horizontale, plans/images, 3D GLB/STL, lien ou téléchargement SKP.
- Validation confirmée puis annulation pendant la fenêtre serveur de six secondes, signalements aux quatre motifs, caméra arrière/choix photo, description technique éditable au bureau.
- API dédiée, fonctions à noms fixes service-only vérifiant session/métier/pièce affichée, aucun jeton privilégié côté écran ni lecture directe des devis/heures/contacts.
- Documents privés servis par un proxy revérifiant session et rattachement, sans URL signée durable. Realtime privé relayé par SSE serveur ; contrôle de révocation quinze secondes, retour fiche après deux minutes, boutons bloqués hors ligne.

## Vérifications effectuées
- 92 tests ciblés réussis : 31 SQL étape 2, 19 régressions SQL étape 1, 10 règles écran, 17 helpers fabrication, 15 navigation/capacités.
- SQL exact exécuté sur PostgreSQL jetable : droits, RLS, expiration/appairage, état/idempotence, annulation, signalements, rattachement photo et notifications privées/non bloquantes. Les deux appels séquentiels avec deux identités ne sont pas présentés comme une vraie concurrence.
- Dernier contrôle automatique : build OK.
- Navigateur 1920×1080 : écran sans session ouvert, champs d’appairage visibles, aucune erreur JavaScript observée sur ce parcours. Cette capture vide n’est pas une capture de liste/fiche peuplée.

## Blocage de recette et limites
- Une base PostgreSQL locale séparée a été créée, avec six pièces/plans entièrement fictifs. Le contrôleur écran partagé a été branché sur un transport HTTP jetable pour deux contextes navigateur.
- L’appairage de ce transport de recette échoue sur la sérialisation des appels : les deux sessions n’ont pas atteint la liste. Il s’agit d’un échec du banc de recette, pas d’une preuve que l’appairage déployable fonctionne ou échoue.
- Les captures peuplées demandées **liste, fiche, dialogue problème en 1920×1080 ne sont pas fournies** : les produire à partir d’une maquette ou d’une identité injectée aurait contourné le parcours à vérifier.
- Restent non vérifiés bout en bout : appairage réel, session longue/cookie en aperçu intégré, révocation, course entre tablettes/connexions indépendantes, photo relue, signalement relu au bureau, visionneuse 3D rendue, pertes réseau, transport Realtime Cloud et retour inactif.
- Aucun résultat simulé de Realtime n’est présenté comme un résultat Cloud. Aucun dépôt ni événement immuable d’essai n’a été laissé dans la base réelle.

## Nettoyage
Base locale arrêtée, répertoire de données/sessions/fichiers fictifs détruit et utilisateur système temporaire retiré. Les tables réelles restent à zéro ligne. Les tests conservés utilisent des transactions annulées et une base embarquée jetable.

**À terminer avant réception : réparer le banc isolé, exercer les deux sessions et le transport réel, inspecter les trois captures demandées, puis compléter ce compte rendu.**
