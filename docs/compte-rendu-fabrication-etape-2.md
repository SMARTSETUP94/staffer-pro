# Fabrication — étape 2 : compte rendu consolidé

29 novembre 2026 — vérification complémentaire après l’accord renouvelé de 09:23 UTC.

## Résultat et réserve de réception

Les développements 2A à 2D et la migration exacte étaient déjà présents au début de cette demande. Aucune réapplication, aucune nouvelle migration et aucune publication n’ont été effectuées. Les tests jetables ont été complétés et relancés. La recette intégrale sur deux tablettes reste non réalisée : le code ne doit pas être considéré comme réceptionné pour une utilisation opérationnelle.

Conformément à votre solution de repli, aucun essai n’a été lancé dans la base réelle et aucun poste réel n’a été créé. L’environnement isolé complet de recette n’est pas disponible en état de fonctionnement : l’ancien banc a échoué sur la sérialisation de l’appairage puis a été arrêté et détruit. Il n’a pas été reconstruit pendant cette vérification. PostgreSQL embarqué jetable reste disponible pour les tests SQL, sans connexion à la base réelle.

## Identité exacte du SQL et preuve d’application

Le fichier joint autorisé, la proposition conservée dans le projet et le fichier de migration déjà appliqué sont identiques octet pour octet. Le contrôle actuel retrouve la même empreinte que celle enregistrée avant/après l’application dans le compte rendu initial :

| Élément comparé | SHA-256 |
| --- | --- |
| Fichier autorisé `fabrication-etape-2/migration-proposee.sql` | `73bc72e348b5ef5913f021b5aee7262e9fc3e4edf597ecb7a0a9485058385b1b` |
| Proposition du projet `docs/propositions/fabrication-etape-2.sql` | `73bc72e348b5ef5913f021b5aee7262e9fc3e4edf597ecb7a0a9485058385b1b` |
| Migration `0162_fabrication_ecrans_etape_2.sql` | `73bc72e348b5ef5913f021b5aee7262e9fc3e4edf597ecb7a0a9485058385b1b` |
| Empreinte relue dans l’historique de la base réelle | `73bc72e348b5ef5913f021b5aee7262e9fc3e4edf597ecb7a0a9485058385b1b` |

Diff : **aucune différence**. L’inspection de l’historique confirme l’entrée 0162 et ne signale aucune incohérence. Cette preuve évite de réappliquer un fichier qui crée des objets déjà existants.

Périmètre inchangé : trois tables, une colonne nullable `description_atelier`, 23 nouvelles fonctions, huit triggers ; aucune redéfinition de fonction ou policy existante.

## 2A — postes et sécurité, déjà développés

- Paramètres › Comptes écran atelier : création/modification des postes et métiers, QR/lien d’appairage cinq minutes à usage unique, désactivation/révocation et réactivation.
- Identité de poste indépendante des utilisateurs du bureau ; cookie sécurisé et sessions révocables à renouvellement glissant de trente jours.
- API dédiée avec contrôles de session, métier et pièce affichée dans chaque opération. Aucun accès direct des écrans aux devis, prix, coûts, heures ou contacts.
- Plans/documents privés servis après revalidation de session et rattachement, sans exposer le chemin de stockage ni une URL signée durable.

## 2B — liste et fiche, déjà développées

- Bandeau métier, horloge, chantiers triés par montage et signal rouge à sept jours, progression, filtres À faire/Tout.
- Cartes des pièces, repères, emplacement, quantité, cotes, finition, pièces prêtes en premier.
- « Attend … » purement informatif : la validation reste possible avant les métiers précédents, désormais vérifiée par un test SQL explicite.
- Fiche horizontale avec plan, chaîne des métiers, description technique et note du bureau d’études ; onglets Plan/3D/Photos, GLB/STL en visionneuse et SKP ouvrable/téléchargeable sans rendu natif.

## 2C — actions atelier, déjà développées

- Terminer avec confirmation serveur, retour liste et annulation dans la fenêtre serveur de six secondes. Une deuxième validation conserve le premier auteur ; pas de réouverture depuis l’écran.
- Quatre motifs de signalement vers le bureau d’études, caméra arrière/choix photo et rattachement aux documents de la pièce.
- Les actions ne sont pas présentées comme réussies sans confirmation du serveur.

## 2D — plusieurs tablettes, déjà développé

- Diffusion privée relayée par SSE sous cookie et bandeau de validations récentes.
- Recontrôle de session toutes les quinze secondes, fermeture sur révocation ou panne, boutons bloqués hors ligne.
- Retour à la liste après deux minutes d’inactivité ; aucune gestion de mise en veille.

## Vérifications de cette demande

**88 tests passent dans six fichiers**, exécutés à 09:25 UTC :

| Groupe | Tests |
| --- | ---: |
| SQL écran étape 2, migration exacte sur PostgreSQL jetable | 36 |
| Régressions SQL étape 1 | 19 |
| Règles écran : délais, urgence, jetons, photos | 10 |
| Relais SSE local : quinze secondes, panne et nettoyage | 3 |
| Helpers fabrication | 17 |
| Cohérence navigation/capacités | 3 |

Les cinq tests SQL ajoutés vérifient : validation malgré l’attente d’un métier précédent ; priorité aux pièces prêtes indépendamment de leur ordre ; exclusion des terminées dans À faire et conservation de l’auteur dans Tout ; refus immédiat après retrait du métier ; refus des documents et événements après révocation. Les trois tests SSE utilisent un transport fictif local : ils ne constituent pas une recette du service Realtime Cloud.

Chaque scénario SQL est exécuté dans une transaction annulée ; les instances PostgreSQL jetables sont fermées après les tests. Aucun essai ne se connecte à la base réelle. Les deux validations avec deux identités restent séquentielles : elles ne prouvent pas une course entre connexions simultanées.

Dernier contrôle automatique relu : **build OK** (09:25:16 UTC). Aucun parcours navigateur peuplé supplémentaire n’a été exercé.

## Contrôles en base réelle, lecture seule

- RLS active sur les trois nouvelles tables : postes, appairages et sessions.
- Colonne `description_atelier` présente et nullable.
- Zéro fonction `fabrication_ecran_*` accessible au rôle anonyme.
- Les dix tables du lot sont toujours vides : pièces, métiers, heures, journal, documents, signalements, affichages, postes, appairages et sessions, chacune à **0 ligne**.
- Aucune écriture, aucun poste ni document réel créé par cette demande ; rien publié.

## Ce qui reste à vérifier avant réception

Le blocage est l’absence d’un banc isolé complet opérationnel. Restent ouverts : appairage/cookie de bout en bout, vraie concurrence entre deux sessions, révocation observée sur deux tablettes, Realtime Cloud, photo relue dans la fiche, signalement relu au bureau, visionneuse 3D effectivement rendue, pertes réseau et retour inactif dans l’interface.

Les trois captures peuplées demandées — **liste, fiche, dialogue problème à 1920×1080** — ne sont donc pas fournies. La capture historique sans session n’est pas comptée comme une capture de recette. Aucun résultat visuel simulé ou transport local n’est présenté comme une validation de production.

**Conclusion : SQL exact déjà appliqué et vérifié, 2A–2D déjà développés, 88 tests relancés avec succès ; réception complète en attente du banc isolé, sans essai réel ni publication.**
