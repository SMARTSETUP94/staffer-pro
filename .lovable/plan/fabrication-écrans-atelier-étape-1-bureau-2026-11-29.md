# Fabrication & écrans atelier — étape 1 : bureau

## Accord et périmètre

**Cette livraison contient uniquement le plan et la migration proposée. Rien n’est appliqué, aucune page n’est modifiée, aucune donnée réelle n’est écrite et rien n’est publié.**

- Le SQL est joint dans Files : `fabrication-etape-1/migration-proposee.sql`.
- **L’accord sur le plan et l’autorisation d’appliquer le SQL sont distincts.** Avant application, attendre l’accord explicite de Gabin sur ce fichier ; toute révision du SQL sera présentée à nouveau.
- Développer le bureau après ces accords. Écrans, sessions longues, caméra, 3D et temps réel attendent la validation de l’étape 1 et une migration séparée.
- Aucun prix, coût, marge, donnée RH ou contact client dans les nouvelles listes, synthèses, historiques ou exports. Aucun appel IA nécessaire à cette étape.

## Règles proposées, à relire

1. **Chef de projet** signifie le titulaire du rôle **Responsable projet** de l’affaire (`affaire_roles`), pas tous les membres de son équipe projet.
2. Un devis par **filiation de versions**, pas un seul par chantier : dernière version **Signé ou Finalisé/validé**, suppléments inclus ; remplacés/refusés/supprimés/modèles exclus. Transféré seul reste exclu. Options non retenues exclues ; options comprises ou retenues explicitement pour Pennylane incluses.
3. **Reprendre les objets des devis** ajoute les nouvelles sources, sans supprimer ni écraser pièces/repères/validations. Source révisée ou disparue signalée pour revue, sans doublon.
4. Quantité 11 = 11 pièces ; après éclatement, parent non compté + 11 repères de quantité 1. Nombre de repères égal à la quantité entière ; devis inchangé, codes uniques par chantier.
5. Regrouper n’est permis **qu’en l’absence de toute validation atelier enregistrée** et avec tous les repères présents et des métiers compatibles. Les anciennes pièces et leurs événements restent conservés.
6. Dupliquer crée une pièce **hors devis**, sans validation copiée. Les heures prévues peuvent être reprises comme proposition manuelle, puis modifiées par un rédacteur autorisé.
7. **Heures faites = heures prévues des pièces terminées**, pas des heures réellement travaillées. Par unité : heures × quantité ; saisie globale divisée par quantité avant répartition. Éclatement sans variation du total.
8. Aucun remplissage des chantiers existants pendant la migration : bouton humain. Signatures/validations futures : reprise additive, affichage si métier atelier ; Masqué manuel prioritaire, aucune expiration.

## Livraisons après accord

### 1A — Fabrication par chantier

Rouvrir uniquement l’onglet **Fabrication** et y remplacer l’ancienne grille d’étapes par une liste de pièces physiques.

- Cartes par métier : pièces terminées / total ; heures prévues/terminées seulement lorsque l’interrupteur **Heures du devis** est activé. Interrupteur éteint par défaut ; aucune requête d’heures pour les autres lecteurs.
- Tableau objets × métiers : vide = non concerné, rond du métier = à faire, coche = terminé. Auteur et date au clic/survol. Double clic pour rouvrir avec motif ; action équivalente accessible au toucher.
- Groupes de repères dépliables, progression « 11/11 », somme des heures sans compter deux fois le parent.
- Colonne plans/notes ; dupliquer/supprimer accessibles au survol sur ordinateur et dans le menu visible sur téléphone. Suppression logique, avertissement si validé, Annuler pendant 6 secondes.
- Ajout en pied de tableau : nom + Entrée, quantité, métiers ; heures manuelles pour les hors devis seulement.

### 1B — Repères et listes

- Éclater : préfixe/début/fin, collage BE, import CSV/Excel ou codes proposés depuis le libellé (« 02A », « 11B-bis »…). Suggestions jamais appliquées sans confirmation.
- Aperçu éditable : repère, emplacement, dimensions ; erreurs, doublons et écart au nombre attendu visibles avant enregistrement.
- Coller une liste d’objets : nom ; quantité ; dimensions, avec choix des métiers et heures hors devis.
- CSV/TSV avec guillemets ; Excel : feuille/en-têtes et colonnes par position, codes « 001 » conservés. Limites, erreurs visibles et enregistrement atomique.

### 1C — Fiche objet et documents

- Panneau à droite : emplacement, dimensions, finition, note atelier sur trois lignes, lien 3D, fichiers, photos, avancement, historique et signalements ; pleine largeur à 390 px.
- Dépôt sur l’objet ou groupé depuis toute la page/bouton : aperçu fichier → objet proposé → correction → Rattacher.
- Proposition sans IA : code repère exact, puis mots distinctifs ; ambiguïté signalée. Sans correspondance : chantier entier.
- Fichiers dans les documents privés existants de l’affaire ; lien technique vers pièce/groupe/chantier, sans duplication du fichier. Documents du groupe et du chantier hérités par ses repères.
- PDF/images affichables ; SKP/GLB/STL conservés comme fichiers techniques téléchargeables ou liens HTTPS. La visionneuse 3D sur écran relève de l’étape 2.
- Format/taille/affaire vérifiés côté serveur, chemins générés. Aucun téléchargement serveur du lien 3D, PDF commercial ou note interne joint automatiquement.
- Signalements : quatre motifs demandés, traité/non traité, auteur/date/réponse et événement immuable.

### 1D — Plannings › Écrans atelier et historique

Nouvelle page de gestion **Écrans atelier**, distincte des anciens affichages Planning atelier et Logistique, qui restent conservés.

- Chantiers signés ; date de montage, nombre de pièces, métiers et avancement.
- Types : Fabrication, Montage seul, Devis hors Staffing, Métiers à définir.
- Filtres À venir / Sur les écrans / Masqués / Montages seuls / Tous. Sur les écrans reste consultable après la date de montage : aucun retrait automatique.
- Affiché/Masqué uniquement pour CP de l’affaire, BE, chef d’atelier et admin.
- Historique des validations dans l’affaire et tous chantiers dans cette page ; filtres métier, chantier, période, pagination, export Excel autorisé, sans heures ni informations commerciales.

## Maquette texte

### Ordinateur — 1 366 px

```text
Chantier · Fabrication                [Heures du devis ○]
[Numérique 4/11] [Métal 2/6] [Menuiserie 6/11] [...]
[Reprendre les objets des devis] [Déposer des fichiers]
Objet / repère      Qté  Num  Métal Bois Peint UV Tap  Plans
▾ Modules arrondis   11  4/11       6/11              2 PDF
  02A — entrée       1   ✓          ●                Plan
  03A — podium       1   ●          ✓                Note
+ Nom d’un objet…   Qté [métiers] [Coller une liste]
                                      | Panneau objet
                                      | Cotes, fichiers
                                      | Note, historique
                                      | Signalements
```

### Téléphone — 390 px

```text
Fabrication                  [⋯]
[Numérique 4/11] [Bois 6/11] →
[Objets] [Historique des validations]
▾ Modules arrondis · 11 pièces
02A · Entrée              [⋯]
Num ●   Bois ✓   Peint ●
Plans 2 · Note
+ Nom…         [Ajouter]
Fiche objet ouverte sur toute la largeur
```

## Droits et sécurité

| Profil | Lire la liste | Éditer / rouvrir | Heures | Affiché/Masqué |
|---|---|---|---|---|
| Admin | Tous | Tous | Oui | Tous |
| BE avec droit fabrication existant | Oui | Oui | Oui | Oui |
| CP / Responsable projet | Son affaire | Son affaire | Son affaire | Son affaire |
| Chargé d’affaires titulaire | Son affaire | Non | Son affaire | Non |
| Commercial | Affaires dans son périmètre actuel | Non | Non, sauf titulaire CA | Non |
| Chef d’atelier | Page écrans et historique | Non | Jamais | Oui |
| Métier atelier / compte écran | Pas le bureau | Étape 2 uniquement | Jamais | Non |

Aucun élargissement des accès actuels aux devis/coûts. Les gardes des pages et des fonctions sont concordantes. Les comptes écran ne peuvent pas lire le bureau, même en invoquant directement ses fonctions. Les appels anonymes/OAuth métier sont refusés pour ce lot non MCP.

## Détails techniques de la migration proposée

- **7 tables, 35 fonctions nouvelles** ; aucune fonction/policy existante redéfinie, aucun compte/capacité changé. Ancien objet budgétaire intact ; pièces physiques séparées.
- `fabrication_pieces`, `fabrication_piece_metiers`, **`fabrication_piece_heures` séparée**, `fabrication_journal`, `fabrication_signalements`, `fabrication_documents`, `fabrication_affichages`.
- GRANT explicites puis RLS ; lecteurs explicites/paginés ; écritures exclusivement via fonctions contrôlées. Journal interdit en UPDATE/DELETE/TRUNCATE ; suppressions de pièces logiques.
- Verrou transactionnel par affaire et clé unique pièce × métier ; validation gagnante conservée, deuxième appel « déjà terminé par X ». Annulation liée à l’auteur, à la validation courante et aux 6 secondes, côté base.
- Deux nouveaux triggers de reprise après signature d’affaire/validation de devis. Ils ne remplacent ni signature, ni import ProGBat/Pennylane. S’ils doivent importer sans utilisateur identifié : erreur claire.
- Enregistrement groupé d’objets/collage atomique. Les rattachements vérifient le même chantier.
- Fonctions serveur authentifiées, client du demandeur ; aucun lecteur de coûts ni client privilégié pour lire les devis. Stockage privé existant.
- Aucun Realtime, cron, notification ni compte écran à l’étape 1.

## Vérification et arrêt

**22 vérifications SQL passent dans un PostgreSQL local jetable, schéma simulé et données fictives** : sources/options/suppléments, droits/heures, éclatement, états/idempotence, annulation 6 s, journal, masquage, collage, documents et pagination. Cela **ne remplace pas** la recette Cloud après accord.

Après application autorisée : tests conservés dans le projet, tests de concurrence réelle, proposition de fichier et codes importés, vérification serveur/SQL des refus d’accès, parcours bureau avec comptes autorisés, captures 390/1 366 px. Essais isolés et supprimés par rollback ou environnement de recette jetable ; aucune trace métier réelle créée. Rapport et arrêt avant l’étape 2 ; rien publié.
