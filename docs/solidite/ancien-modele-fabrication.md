# Ancien modèle de fabrication — 2 janvier 2027, lecture seule

Aucune table ni donnée retirée. Le modèle pièces et métiers coexiste avec les anciens objets ; « ancien » ne signifie donc pas inutilisé. Dernière écriture ci-dessous : maximum de la date conservée par les lignes, pas un journal complet des suppressions.

| Table | Lignes | Dernière écriture conservée UTC | Lecteurs / effets encore présents |
|---|---:|---|---|
| `fabrication_objets` | 128 | 29/12/2026 11:43:56 | `use-fabrication`, `use-objets-affaire-light`, `use-atelier-board`, `use-charge-atelier`, grille, kanban ; dialogues objets, casting et planning ; Claude `fiche_affaire` |
| `objet_heures_metier` | 198 | 29/12/2026 11:43:56 | Charge et grille atelier, `use-planning-atelier`, `use-atelier-board`, synchronisation des colonnes objets ; Claude `fiche_affaire` |
| `fabrication_etapes` | 640 | 29/12/2026 11:43:56 | `use-fabrication`, dashboard, kanban, grille, `ObjetEtapesGrid`, `EtapeDialog`, widgets objets en retard / chef projet |
| `fabrication_etapes_historique` | 640 | 29/12/2026 11:43:56 | `EtapeDialog` lit l’historique ; conserver sa trace avant tout retrait |
| `fabrication_objet_equipe` | 0 | aucune ligne | `ObjetEquipeSection`, retrait casting, héritage des heures ; validation d’étape et synchronisation des équipes |
| `assignation_objets` | 0 | aucune ligne | Planning par objet, dialogues d’affectation / cellule / édition groupée, `use-bulk-assign-objet`, audit de divergence |
| `fabrication_objets_photos` | 0 | aucune ligne | Journal photos, `objet-photos.functions`, `objet-feed.functions`, récupération des anciennes photos dans l’éditeur devis |
| `objet_commentaires` | 0 | aucune ligne | `objet-commentaires.functions`, `objet-feed.functions`, fusion du fil objet |
| `objet_journal_events` | 0 | aucune ligne | `objet-journal.functions`, `objet-feed.functions`, événements des déclencheurs |

Autres tables de l’ancien planning, toutes **vides**, sans dernière écriture conservée :

| Table | Fonctions directes | Écrans / outils qui l’utilisent encore |
|---|---|---|
| `fabrication_lots` | `guard_objet_lot_meme_affaire` | grille fabrication, `use-planning-atelier`, `use-charge-atelier` ; pas de lecteur direct Claude |
| `staffing_plan` | audit divergence, détection d’écarts d’équipe, deux `sync_equipes_from_plan` | Gantt et fonctions serveur staffing / création / publication / suppression / résolution ; pas de lecteur direct Claude |
| `staffing_plan_step` | audit/détection/synchronisation, conséquences de déplacement, deux journaux de plan | mêmes fonctions staffing, étapes Gantt ; pas de lecteur direct Claude |
| `staffing_plan_object` | nettoyage orphelins, conséquences de déplacement | création, résolution, publication/restauration de plan ; pas de lecteur direct Claude |
| `staffing_plan_assignment` | audit/détection/synchronisation, fusion d’employés | disponibilités de ressources et publication/restauration ; pas de lecteur direct Claude |
| `staffing_plan_snapshot` | aucune fonction SQL directe trouvée | `staffing-publish.functions` : historique et restauration ; pas de lecteur direct Claude |
| `atelier_planning` | conséquences de déplacement, `get_inbox_items` | ancien planning/charge, `use-qui-est-ou` ; Claude `fiche_affaire` et `charge_atelier` |

Ne pas supprimer `atelier_planning` au motif qu’elle est vide : ses deux outils Claude et les lecteurs de charge sont encore présents. Les plans/snapshots se retireraient ensemble après retrait de toutes les fonctions de création, publication et restauration, avant les tables objets parentes ; garder une archive des snapshots si des lignes apparaissent avant la manœuvre.

`fabrication_documents` appartient au nouveau modèle (`piece_id`), pas à la liste des tables à retirer. Les écrans modernes lisent `fabrication_pieces`, `fabrication_piece_metiers`, et `fabrication_piece_heures` ; ne pas les confondre avec les lignes ci-dessus.

## Fonctions encore liées, par table

Inventaire direct de `pg_proc.prosrc` (les dépendances indirectes doivent être vérifiées ensuite) :

- Objets : `cleanup_fabrication_orphelins`, `delete_devis_atomique`, `detect_equipe_overrides`, `devis_deplacement_consequences_interne`, `devis_deplacer`, `devis_refus_signe_consequences_interne`, `devis_signer_vers_fabrication`, `enforce_objet_equipe_strict`, `etape_prete`, `fab_objet_affaire_id`, `get_inbox_items`, `import_devis_atomique_v2/v3`, `import_progbat_atomique`, `invalider_etape`, `notify_affaire_pret_livraison`, `notify_fabrication_etape_assignation`, `objet_journal_log`, `objet_matches_user_metier`, `preflight_delete_devis`, `sync_objet_heures_colonnes`, `terminer_etape`, `update_objet_statut_chef`, `valider_etape`.
- Étapes : `cleanup_fabrication_orphelins`, `create_fabrication_etapes_for_objet`, `etape_prete`, `etapes_pretes_batch`, `get_inbox_items`, `import_devis_atomique_v3`, `invalider_etape`, `notify_affaire_pret_livraison`, `sync_etape_from_heures_metier`, `sync_fabrication_etapes_on_flags_change`, `terminer_etape`, `trg_fab_photos_journal`, `valider_etape`.
- Équipe objet : `detect_equipe_overrides`, `qualite_fusionner_employes`, `resolve_saisie_heures`, deux surcharges de `sync_equipes_from_plan`, `terminer_etape`, `user_is_on_fab_objet`.
- Liens affectation : `audit_staffing_divergence`, `cleanup_fabrication_orphelins`, `devis_deplacement_consequences_interne`.
- Photos : `devis_deplacement_consequences_interne`, `soft_delete_objet_photo`.
- Heures métier : `devis_signer_vers_fabrication`, `sync_objet_heures_colonnes`.
- Commentaires / journal / historique : fonctions serveur citées dans le tableau ; leurs déclencheurs et dépendances indirectes restent à cartographier avant retrait.

Connecteur : seule lecture directe trouvée dans son code actuel, `fiche_affaire` (`src/lib/mcp/read-data.ts`, lignes 215–221), sous `objet.view`, objets et heures métier. Pas de lecture directe des sept autres tables dans les outils ; cela ne dispense pas de vérifier les fonctions partagées qu’ils appellent. `atelier_planning.objet_id` reste aussi un lien ancien à résoudre, même si la table n’est pas à supprimer.

## Ordre possible, après décision distincte

1. Arrêter la création d’anciens objets lors de signatures/imports, uniquement après avoir prouvé que pièces, devis déplacés et refus signés restent cohérents. Sinon on retire une table encore alimentée (dernière écriture le 29 décembre).
2. Remplacer `fiche_affaire`, l’héritage des heures et les lecteurs de charge / objets par des projections du nouveau modèle, avec essais de comparaison. Retirer les usages et droits des pages anciennes bloquées ; vérifier les widgets et dialogues réutilisés sur d’autres pages.
3. Délier `atelier_planning.objet_id`, les saisies, plans et relations historiques ; cartographier les FK et les politiques avant toute suppression. Garder l’historique en archive consultable plutôt qu’en cascade.
4. Retirer les tables feuilles vides journal/commentaires/photos, équipe objet et liens d’affectation, après suppression de leurs seuls lecteurs et déclencheurs. Sauvegarder malgré le nombre zéro : il peut changer avant la manœuvre.
5. Retirer heures métier, étapes/historique puis objets en dernier, sans `CASCADE` aveugle. Vérifier restauration, imports historiques, signature, déplacement, refus, planning, heures et Claude après chaque étape.

Aujourd’hui, retirer les objets casserait notamment `fiche_affaire`, les imports/signatures, les dialogues d’affectation et les lecteurs de charge. Une suppression des tables vides casserait déjà leurs lecteurs. Ce document ne prépare aucune suppression ni migration de ce ménage.
