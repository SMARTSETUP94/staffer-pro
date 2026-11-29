# Fabrication — recette isolée complémentaire

29 novembre 2026, 09:44 UTC — données entièrement fictives, aucune publication.

**Banc réparé et parcours exercé** : PostgreSQL embarqué en mémoire, migrations exactes, deux contextes Chromium indépendants (« Peinture 2 » et « Peinture 1 »), deux chantiers et huit pièces dont 02A/03A/06A. Le transport local retourne désormais un DTO JSON simple ; aucun appel brut au protocole TanStack ni aucune connexion à la base réelle.

- Appairages réussis ; cookie HttpOnly conservé après rechargement, durée de trente jours.
- Liste, fiche avec PDF fictif effectivement rendu et dialogue Problème inspectés à **1920 × 1080** ; Fabrication bureau peuplée inspectée à **1366 × 1080**. Aucun chevauchement ni texte coupé constaté.
- Deux requêtes navigateur de validation arrivées simultanément : **Peinture 2 gagne**, Peinture 1 affiche l’auteur et « Déjà terminé par Peinture 2 » ; une seule validation journalisée. L’annulation dans six secondes est relue sur les deux écrans. Une autre validation reste terminée après disparition du bouton à six secondes.
- Signalement « Cote à vérifier » transmis puis relu **dans la fiche bureau**, depuis le même PostgreSQL jetable.
- Révocation de Peinture 2 observée en **0,39 s**, retour à l’appairage ; Peinture 1 reste active.
- **86 tests ciblés passent** (six fichiers). Aucune erreur JavaScript observée, aucune requête réseau extérieure ; dernier contrôle automatique : build OK.

**Limites explicites** : relais SSE local uniquement, **Realtime Cloud non exercé**. PGlite sérialise les transactions : les deux requêtes HTTP sont simultanées, mais ce n’est pas une course entre deux connexions PostgreSQL indépendantes. Les composants, contrats, gateway, SQL et relais SSE sont réutilisés ; les handlers TanStack, les cookies Secure de production, l’identité bureau réelle et le stockage Cloud ne sont pas testés ici. Photos/3D et minuterie d’inactivité ne faisaient pas partie de cette recette complémentaire.

**Destruction** : processus du banc arrêté, PostgreSQL en mémoire détruit avec toutes ses lignes fictives, sessions et journal ; dossier runtime supprimé. Seuls le code reproductible de recette et les captures/constats sont conservés. **Aucun accès à la base réelle, aucun poste réel créé, aucune migration appliquée, rien publié.**

Les limites Cloud/concurrence multi-connexion restent à vérifier dans un environnement isolé adapté, jamais avec des données réelles.