# Devis séparés sur une même affaire — état des lieux, plan et migration proposée

Demande de Gabin du 02/12/2026. Rien appliqué, rien publié. Ce lot vient APRÈS
`devis-statuts-simplification-a-approuver.sql` (non appliquée) et ne redéfinit aucune des trois
fonctions qu'elle modifie (`devis_statut_changer`, `devis_soumettre`, `devis_enregistrer_transfert`).

## 1. État des lieux (lu en base le 02/12/2026, lecture seule)

Comptes : 195 devis Staffing (189 non supprimés) sur 150 affaires ; 150 familles (une par affaire,
aucune affaire avec deux numéros de base) ; statuts non supprimés : brouillon 45, à valider 2,
finalisé 18, envoyé 9, signé 38, refusé 46, remplacé 31.

- **Le numéro d'un devis n'est pas une suite propre aux devis.** C'est le numéro de l'affaire (ou son
  code d'opportunité 9XXX) suivi de `-R<version>` (`devis_creer`, `devis_nouvelle_version`).
  Il n'existe aucune « suite normale des devis » ; les 9XXX sont la suite des opportunités
  (`next_affaire_numero(9)`, dernier numéro utilisé : 9591).
- **La version est unique par affaire**, pas par famille : index `devis_staffing_version_uq
  (affaire_id, version)`. Depuis le lot 0179 elle sert déjà de rang interne (décalée en cas de
  collision, numéro conservé). Pour les 195 devis, rang = révision du numéro.
- **La famille n'est pas stockée** : elle est recalculée par la chaîne `version_precedente_id`
  (`devis_deplacement_famille_interne`, `fabrication_famille_interne`). 3 devis sont des « R2/R3 »
  sans lien vers leur version précédente (créés par `devis_creer` et non par « nouvelle version »).
- **Le refus « un seul devis » n'est pas dans `devis_creer`** : il est dans l'outil Claude
  (`devis_mcp_appliquer` / `devis_mcp_existants`) et dans `devis_creer_depuis_pipeline` (rouvre
  l'existant). `devis_creer` lui-même ajoute une version non chaînée.
- **Signature : elle écrase aujourd'hui tous les autres devis de l'affaire.**
  `devis_signer_version` passe en « Remplacé » et `devis_marquer_signe` en « Refusé » tout devis
  ouvert de l'affaire. Avec des devis séparés, signer un avenant détruirait un lot en cours.
- **Totaux : un seul devis retenu par affaire** (`devis_retenu_pipeline`, repris par
  `pipeline_indicateurs`, `relances_a_faire`, `devis_derniers_par_affaire`, `devis_charge_be`).
  `pipeline_indicateurs` renvoie déjà des champs `supplements` vides, prévus pour ce besoin.
- **Relances : opportunités seulement** (`phase='opportunite'`). Un avenant envoyé sur un chantier
  signé n'y apparaît pas aujourd'hui.
- **Fabrication : raisonne déjà par famille** (racine de la chaîne) : un devis séparé y est donc déjà
  un devis à part entière. Seul défaut : elle reprend tout devis « Finalisé » ou « Signé », donc deux
  options concurrentes finalisées seraient reprises toutes les deux.
- **Qualité « chantier signé sans devis signé »** : déjà « au moins un devis signé suffit »
  (`qualite-listes.ts`). Rien à changer.
- **Refus après signature (0177)** : compte déjà les autres devis signés de l'affaire. Compatible.
- **Déplacement (0179)** : déplace la chaîne ; ne connaît pas les liens avenant/option → à compléter.
- Cas existant à connaître : l'affaire 6088 a deux versions signées de la même famille
  (9525-R1 et 9525-R2). Non modifié par ce lot.

## 2. Plan

### Modèle
- Nouvelle table `devis_familles` : type (`principal`, `avenant`, `option`, `lot`), intitulé court,
  famille de référence, groupe d'options, numéro de base. Sans politique de lecture directe
  (lue par les fonctions gardées, comme les lignes de devis).
- `devis.famille_id` et `devis.revision` (révision affichée, propre à la famille). `devis.version`
  reste le rang interne par affaire : l'index existant n'est pas touché.
- Reprise : une famille « Principal » par affaire existante (150), `revision` = révision du numéro.
  Aucun numéro, montant, statut ni rattachement modifié.

### Création
- Nouvelle fonction `devis_creer_separe(affaire, type, devis de référence, intitulé, option
  « la référence fait partie du choix », modèle)`. Mêmes droits que `devis_creer`.
  Avenant : la référence doit avoir une version signée. Option : rejoint (ou crée) le groupe
  d'options de la référence. Lot : référence facultative. Intitulé obligatoire (3 à 80 caractères).
- `devis_nouvelle_version` : conserve la famille, numérote par révision de la famille.

### Numérotation (point à arbitrer, voir § 4)
- Nouveau numéro pris dans la suite 9XXX, partagée avec les opportunités, attribué au moment de la
  création sous verrou ; `next_affaire_numero` tient compte des numéros pris par les devis séparés.

### Signature et options
- Signer ne touche plus que la famille du devis signé, plus son groupe d'options.
- Option signée : les autres devis ouverts du groupe passent en `remplace` (aucune valeur d'enum
  ajoutée), affichés « Non retenue », avec une ligne au journal des statuts (motif « option non
  retenue », devis signé cité). Automatique, dans la même transaction.

### Totaux
- Nouvelle fonction `devis_retenus_affaire` : un devis retenu par famille (même règle qu'aujourd'hui
  dans la famille). `devis_retenu_pipeline` garde sa forme (une ligne par affaire = le principal) et
  gagne le total cumulé.
- Signé : principal + avenants + lots signés + l'option signée. Potentiel : même somme sur les devis
  ouverts, avec une seule valeur par groupe d'options (voir § 4).
- Charge BE et charge fabrication : somme par famille, options non signées exclues.

### Relances, déplacement, refus
- Relances : ajout des avenants, lots et options envoyés et non signés sur chantier signé.
- Déplacement : un avenant ou une option ne se déplace pas sans sa référence ; déplacer une référence
  propose d'emmener ses avenants et options (sinon refus avec message). Un lot se déplace seul.
- Refus après signature : inchangé, vérifié au banc avec plusieurs familles.

### Interface
- Affaire : liste « Devis de l'affaire (n) » groupée par famille : type, intitulé, « Avenant au devis
  9570 », statut, montant (masqué sans le droit de voir les prix, donc jamais pour l'atelier).
- Action « Nouveau devis séparé… » à côté de « Réviser · nouvelle version… ».
- Éditeur, liste générale et PDF client : mention du type et de la référence.

### Outils Claude
- `devis_creer_brouillon` : `type` (principal par défaut), `devis_reference_id`, `intitule`. Refus
  maintenu si l'affaire a déjà un devis ET type principal. Brouillon seulement, mêmes modes.
- `devis_lister`, `devis_lire` : type, intitulé, référence. Descriptions mises à jour.

## 3. Migration proposée (à écrire et tester après arbitrage du § 4)

### Additif
1. Table `devis_familles` + droits + RLS sans politique.
2. Colonnes `devis.famille_id`, `devis.revision` (nullables), index.
3. Reprise : 150 familles « Principal », `famille_id` et `revision` remplis.
4. Déclencheur d'insertion : un devis créé sans famille rejoint celle de sa version précédente, sinon
   la famille principale de l'affaire (les chemins existants restent valides sans les réécrire).
5. Fonctions nouvelles : `devis_creer_separe`, `devis_numero_separe_interne`,
   `devis_retenus_affaire`, `devis_famille_lire`.

### Non additif (fonctions existantes redéfinies à partir de leur définition lue en base)
| Fonction | Changement |
| --- | --- |
| `devis_nouvelle_version` | famille conservée, numéro par révision de famille |
| `devis_signer_version`, `devis_marquer_signe` | n'agissent plus que sur la famille et le groupe d'options |
| `devis_retenu_pipeline`, `pipeline_indicateurs` | total cumulé par famille, options concurrentes non additionnées |
| `relances_a_faire` | avenants / lots / options envoyés sur chantier signé |
| `devis_charge_be` | somme par famille |
| `fabrication_sources_interne` | une option non signée n'est pas reprise |
| `devis_lister`, `devis_lister_global`, `devis_lire`, `devis_lire_client` | type, intitulé, référence, révision |
| `devis_mcp_appliquer`, `devis_mcp_existants` | paramètres type / référence / intitulé |
| `devis_deplacement_famille_interne`, `devis_deplacement_consequences_interne` | liens avenant / option |
| `next_affaire_numero` | ignore les numéros déjà pris par un devis séparé |

Aucune suppression, aucun changement de type, aucune valeur d'enum ajoutée ou retirée.
Non touchées : `devis_statut_changer`, `devis_soumettre`, `devis_enregistrer_transfert`, `devis_creer`.

### Contrôles prévus
- Avant / après : comptes par statut, 195 numéros, montants et familles identiques.
- Base jetable : avenant, deux options (une signée → l'autre « Non retenue »), lot, nouvelle version
  d'un devis séparé, totaux signés et potentiels, relances, déplacement, refus après signature,
  non-régressions 0177 (50) et 0179 (74).
- Banc navigateur fictif à 1 366 et 390 px.

## 4. Décisions de Gabin (02/12/2026) et migration écrite
1. Numérotation : suite 9XXX partagée avec les opportunités (trous acceptés), révisions propres.
2. Groupe d'options : valeur basse comptée, fourchette affichée.
3. Option écartée : affichée « Non retenue », enregistrée `remplace` avec une ligne au journal des statuts.
4. Déplacement : avenants et options suivent leur référence ; un lot se déplace seul.

Migration appliquée telle quelle en 0181 le 02/12/2026 : `docs/propositions/devis-separes-a-approuver.sql` (additif en partie A, non additif en partie B).
Écarts avec le § 3, pour redéfinir moins de fonctions :
- `devis_lister`, `devis_lister_global`, `devis_lire`, `devis_mcp_existants` ne sont PAS redéfinies ; deux lecteurs nouveaux
  (`devis_familles_infos`, `devis_affaire_totaux`) donnent type, intitulé, référence, révision et totaux.
- `devis_creer` EST redéfinie (le principal suit la révision de sa famille, sinon il sauterait un numéro après un devis séparé).
- `devis_deplacer` n'est pas redéfinie : un déclencheur fait suivre la famille.
- Colonne `devis.non_retenue_le` ajoutée pour distinguer « Non retenue » de « Remplacé ».
Essais : `e2e/devis/README.md`, section « Devis séparés ».
