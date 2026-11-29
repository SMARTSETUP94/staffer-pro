# Fabrication + Écrans atelier — recette 6064 du 29 novembre 2026

## Résultat
- Rafraîchissement attendu après chaque écriture : liste, compteurs, panneau, historique et écrans ; collage/éclatement exercés sans rechargement dans le banc jetable.
- 6064 apparaît dans le filtre À venir même sans date de montage : fabrication restant à faire.
- Bandeau unique « Devis 6064-R1 non signé — affiché à titre indicatif » ; badges de ligne retirés.
- Repères : badge code + « Modules arrondis niveau 1 », au bureau et dans les composants écran.
- Dimensions isolées masquées ; dimensions complètes préservées.
- Historique : Créé, Éclaté, Terminé, Rouvert, Signalé… ; défaut limité aux événements terminé/rouvert/signalement, Tout afficher et export cohérents, filtrage avant pagination.
- Un seul Enregistrer pour détails, description, métiers et heures manuelles ; aucune écriture de ces champs avant le clic. Plusieurs RPC contrôlées successives (pas une transaction unique) ; erreur explicite si enregistrement partiel.
- Éclater également dans la fiche objet lorsque l’opération est autorisée ; fenêtre de hauteur fixe, pied d’actions stable.
- Marge standard sur Écrans atelier ; /fabrication redirige vers /ecrans-atelier avec les droits de la destination.

## UPDATE réellement appliqués à 6064
Aucune écriture sur les devis, aucun DELETE, aucune suppression physique. 27 lignes avant et après ; 2 deviennent logiquement supprimées. 17 entrées de journal immuable ajoutées.

| Élément | Avant | Après |
|---|---:|---:|
| Glissières | 120 pièces | 1 lot, sous-titre 120 ml |
| Lino | 180 pièces | 1 lot, sous-titre 180 m² |
| Total en-tête | 340 | 40 |
| Menuiserie | 0/338 | 0/40 |
| Numérique | 0/155 | 0/36 |
| Métallerie / Peinture / UV | 0/34, 0/37, 0/7 | inchangés |
| BE + Chef monteur | actifs, aucun métier | supprime_le renseigné le 29/11 à 13:53:29 UTC |
| Rampes niveaux 1/2 | dimensions 1850 | dimensions vides |

Les heures prévues totales ont été préservées : Glissières 60 h et Lino 54 h, en multipliant leurs heures par unité par l’ancienne quantité avant passage à 1 lot. Ces heures ne sont jamais exposées aux écrans.

Ordre des 14 objets actifs recalculé : 1 Modules arrondis N1, 2 Module 01A, 3 Modules 04A/05A, 4 Modules arrondis N2, 5 Rampes N1, 6 Rampes N2, 7 Glissières, 8 Lino, 9 Protections, 10 Arche, 11 Paddock, 12 Bar, 13 Arrière-bar, 14 Garde-corps. Repères du groupe 1 : 1.001 à 1.011, inchangés.
Le CSV avant/après détaille chaque champ ; 03-updates-appliques.sql contient le SQL exact des mises à jour et de leur journalisation.

## Migration additive appliquée séparément
0163_fabrication_quantites_sources_lecteur_additif : une nouvelle fonction bureau, aucun tableau/colonne/RPC existant redéfini, aucun devis modifié. Vérification en base : lecteur présent, anon refusé.
- SHA-256 proposition : ea1b9b25dfc92d5934e09695a85b9aa0679387e98e02c1cab995d25b90d9d743
- SHA-256 migration : b5e19d3e5d865cfaf73006f8c1cbe9985ed0db7d58fb8a66618799ae9b02b5d9
- Diff : seulement le saut de ligne terminal, absent dans la migration ; texte SQL identique hors ce caractère.

## Proposition NON appliquée — votre accord est requis
02-reprise-a-approuver.sql redéfinit explicitement fabrication_sources_interne et fabrication_heures_source_interne depuis leurs définitions courantes relues. Corrige les reprises futures : exclusion sans métier, ordre global famille/ligne, lots et heures totales, dimensions complètes. Aucun trigger existant ni droit RLS changé ; la reprise non bloquante reste intacte.

**Important : les reprises futures conservent encore les anciennes règles tant que vous n’autorisez pas cette proposition.** Les corrections 6064 sont déjà appliquées et l’interface est corrigée, mais les règles SQL générales attendent cet accord.

**Limite des unités :** devis_lignes n’a pas de colonne unité de vente. Les lecteurs et la proposition reconnaissent seulement les mentions explicites « prix au mètre linéaire », « prix au m²/m³ », « prix par heure » et « forfait » dans le libellé ; aucun amalgame avec les unités d’achat. Les lignes sans mention sont traitées comme u. Il n’est pas possible de garantir toutes les unités implicites sans une source d’unité de vente fiable ; aucun devis n’a été altéré pour la créer.

Affichage automatique : la règle existante respecte déjà le choix manuel (choix_manuel), affiche après signature/reprise avec métiers atelier, masque par défaut sans métiers ; test SQL de conservation du choix manuel passé. Aucune bascule réelle effectuée.

## Vérifications
- 105 tests réussis dans 7 fichiers, PostgreSQL embarqué jetable pour les SQL proposées, aucune connexion réelle dans ces tests.
- Session lovable auth-session --self ; 6064 lu dans le navigateur à 390/1366 px, compteur 40, sous-titres 120 ml/180 m², bandeau unique, repères nettoyés, historique filtré/Tout afficher, redirection vérifiés ; aucun compte de test créé.
- Banc isolé : collage visible sans reload, éclatement visible sans reload, reprise idempotente à 0 ajout, Enregistrer unique relu (emplacement + description + métier), erreurs navigateur absentes. Deux tailles testées pour le collage ; mesure de la fenêtre après animation : hauteur 760 → 760 px, bouton y=859 → 859.
- Captures inspectées : pages bureau/écrans, fiche et éclatement à 390/1366 ; fenêtre de codes et enregistrement sur données fictives.
- Banc arrêté ; PostgreSQL en mémoire perdu, runtime temporaire supprimé. Aucune nouvelle pièce réelle créée. Les seules écritures réelles sont les UPDATE 6064 et leur journal + migration additive 0163.
- Aucune publication. Les nouveaux composants écran sont modifiés et testés par helpers, sans appairer de poste réel pour cette recette ; le parcours tablette production n’est pas déclaré vérifié.
- Contrôle automatique : build OK.

## Fichiers modifiés/créés
- `docs/6064-fabrication-apres.json`
- `docs/6064-fabrication-avant.json`
- `docs/compte-rendu-fabrication-corrections-6064.md`
- `docs/propositions/fabrication-6064-updates.sql`
- `docs/propositions/fabrication-quantites-sources-additif.sql`
- `docs/propositions/fabrication-reprise-correction-a-approuver.sql`
- `drizzle/migrations/0163_fabrication_quantites_sources_lecteur_additif.sql`
- `drizzle/migrations/meta/0163_snapshot.json`
- `drizzle/migrations/meta/_journal.json`
- `e2e/fabrication/enregistrement-isole.py`
- `e2e/fabrication/isolated-client.ts`
- `e2e/fabrication/isolated-server.ts`
- `e2e/fabrication/recette-6064.py`
- `roadmap.md`
- `src/components/atelier-ecran/AtelierEcran.tsx`
- `src/components/fabrication-bureau/FabricationBureau.tsx`
- `src/components/fabrication-bureau/Historique.tsx`
- `src/components/fabrication-bureau/ListesDialog.tsx`
- `src/components/fabrication-bureau/PanneauPiece.tsx`
- `src/components/fabrication-bureau/use-actions.ts`
- `src/integrations/supabase/types.ts`
- `src/lib/fabrication/AGENTS.md`
- `src/lib/fabrication/__tests__/recette-6064.test.ts`
- `src/lib/fabrication/bureau.functions.ts`
- `src/lib/fabrication/contracts.ts`
- `src/lib/fabrication/excel.ts`
- `src/lib/fabrication/helpers.ts`
- `src/routes/_app.ecrans-atelier.tsx`
- `src/routes/_app.fabrication.index.tsx`
- `src/routes/_app.tsx`
