# Matériaux de devis : épaisseur, longueur, largeur et unité visibles et vérifiées

Rien n'est codé ni appliqué. La migration sera montrée, testée sur base jetable, puis soumise à ton accord. Aucune publication.

## Ce que j'ai constaté (lecture seule, 04/12)

- Le catalogue connaît déjà l'épaisseur, la longueur, la largeur et l'unité de chaque article. Les lignes de devis ne gardent que la désignation (« produit — format ») et l'unité.
- « Medium M1 — 2800×2070 » : 8 articles actifs pour 7 épaisseurs (6, 10, 12, 16, 19, 22, 30 mm ; le 19 mm existe chez deux fournisseurs). Les 121 lignes de devis qui l'utilisent pointent toutes vers le 19 mm le plus récent.
- 1 460 lignes matériaux actives : 1 319 viennent du catalogue (765 avec épaisseur connue, 854 avec longueur, 875 avec largeur), 141 sont hors catalogue. Aucun article d'origine n'a disparu : la reprise est possible partout.
- 477 lignes concernent un produit qui existe en plusieurs épaisseurs au même format ; 303 d'entre elles sont dans des devis créés par Claude.
- La recherche de matériaux dans l'éditeur affiche déjà format et épaisseur, mais en fin de ligne grise, peu visible. La recherche côté Claude renvoie déjà ces champs, sans dire qu'il existe d'autres épaisseurs.
- Rien n'indique aujourd'hui, ligne par ligne, si un matériau a été ajouté par Claude ou par une personne (seul le devis entier porte « créé par Claude »).
- Le PDF client n'affiche aucune ligne matériau : rien à y changer.

## 1. Affichage

- **Éditeur, section Matériaux** : sous la désignation, une ligne « ép. 19 mm · 2800 × 2070 mm · m² », puis la ligne actuelle (fournisseur · réf · date de tarif). Un champ absent n'apparaît pas ; si rien n'est connu, la ligne n'est pas affichée. L'unité quitte la ligne fournisseur pour éviter le doublon.
- **Recherche / choix du matériau** : l'épaisseur passe en pastille bien visible à côté du nom, et une mention « existe en 6 · 10 · 12 · 16 · 19 · 22 · 30 mm » apparaît quand c'est le cas. Même pastille dans les accès rapides.
- **Fiche de calcul interne** (export Excel équipe, feuille Matériaux) : trois colonnes Épaisseur, Longueur, Largeur à côté de l'unité.
- **PDF client et export ProGBat** : inchangés.
- Une seule règle de mise en forme, partagée par ces écrans, pour que le texte soit identique partout.

## 2. Données

- Trois nouvelles informations sur chaque ligne matériau : épaisseur, longueur, largeur (mm), copiées du catalogue au moment de l'ajout et jamais recalculées ensuite.
- **Reprise des lignes existantes** depuis l'article d'origine : seules ces trois informations sont remplies. Prix, quantité, coefficient, désignation, date de tarif et date de modification du devis ne bougent pas ; contrôle par empreinte avant/après, comme pour les lots précédents.
- **Nouvelles versions et copies** (révision, devis séparé, modèle) : les trois informations suivent la ligne copiée ; si la copie reprend un prix plus récent du catalogue, elles suivent l'article retenu.
- **Désignation** : pour toute nouvelle ligne, si le produit existe en plusieurs épaisseurs au même format, la désignation enregistrée devient « Medium M1 19 mm — 2800×2070 ». « Même produit » = même nom normalisé et même format, tous fournisseurs confondus, articles actifs.
- **Lignes existantes** : désignation laissée telle quelle (elle a été reprise dans des notes de fabrication et des devis envoyés) ; la nouvelle ligne d'affichage suffit à lever le doute. Voir « À trancher ».

## 3. Contrôle de Claude

- **Recherche** : chaque résultat indique épaisseur, longueur, largeur, unité, plus la liste des autres épaisseurs disponibles pour le même produit.
- **Remplissage** : chaque matériau du catalogue accepte une épaisseur attendue. Refus avec message clair dans deux cas :
  - le produit existe en plusieurs épaisseurs et l'épaisseur attendue n'est pas donnée → « Medium M1 2800×2070 existe en 6, 10, 12, 16, 19, 22, 30 mm : précise l'épaisseur attendue » ;
  - l'épaisseur donnée ne correspond pas à l'article choisi → « L'article choisi fait 19 mm, tu as demandé 12 mm ».
  Le refus est placé dans la base, donc il vaut aussi pour le remplacement d'un matériau par un autre, et il arrive dès l'aperçu, avant toute confirmation.
- **Aperçu** : chaque matériau ajouté ou remplacé est listé avec l'épaisseur retenue.
- **Hypothèse** : Claude peut marquer l'épaisseur comme supposée ; une phrase « Épaisseur supposée : Medium M1 19 mm (objet 2.1) » est alors ajoutée à la note « À relire » par le circuit de note existant.
- Les consignes du connecteur et les descriptions des deux outils sont mises à jour. Les ajouts faits par une personne dans l'éditeur ne sont pas concernés par ce refus.

## 4. Alerte dans l'éditeur

- Pastille discrète « épaisseur à vérifier » sur une ligne quand : le produit existe en plusieurs épaisseurs, la ligne a été ajoutée par Claude, personne ne l'a encore vérifiée, et le devis est encore modifiable.
- Elle disparaît quand quelqu'un clique « Vérifié » sur la ligne, ou remplace le matériau.
- Pour les nouvelles lignes : pas de pastille si Claude a donné une épaisseur attendue sans la déclarer supposée ; pastille si elle est supposée.
- Pour les lignes déjà en base : voir « À trancher », car l'auteur réel n'est pas enregistré ligne par ligne.

## 5. Tests et vérification

- Base jetable, données fictives : reprise (empreinte inchangée), ajout avec et sans épaisseur, produit à épaisseur unique, article sans épaisseur, hors catalogue, remplacement, nouvelle version, refus et messages, note « À relire », pastille posée puis levée.
- Non-régressions rejouées : calcul des totaux, devis séparés, déplacement, refus après signature, retour en brouillon, reprise en fabrication.
- Tests des règles d'affichage (aucun « null », champs partiels) et des outils de Claude.
- Navigateur sur banc fictif à 1366 et 390 px, avec captures : éditeur, recherche, pastille. À 390 px la ligne de dimensions passe à la ligne sans rien couper.

## Détails techniques

Migration proposée dans `docs/propositions/devis-materiaux-dimensions-a-approuver.sql`, SHA-256 fourni.

Partie additive :
- `devis_materiaux` : `epaisseur_mm`, `longueur_mm`, `largeur_mm` (numeric, nullable), `ajoute_par_mcp` (boolean, défaut false), `epaisseur_supposee` (boolean, défaut false), `epaisseur_verifiee_le` / `epaisseur_verifiee_par` (nullable).
- Reprise : `UPDATE … FROM materiaux_catalogue` sur `materiau_id`, déclencheurs de garde suspendus le temps de la reprise puis réactivés (contrôle `tgenabled`), sans toucher `devis.updated_at`.
- Nouvelles fonctions : `materiaux_epaisseurs_disponibles(ids uuid[])` (liste des épaisseurs du même `produit_norm` + format, sans prix) et `devis_materiau_epaisseur_verifier(id)` (passe par `devis_assert_ecriture`).

Partie non additive (fonctions redéfinies depuis leur définition relue, corps complet) :
- `devis_materiau_enregistrer` : copie des trois dimensions, désignation avec épaisseur si plusieurs existent, `ajoute_par_mcp := mcp_dispatch_actif()`, refus si dispatch Claude sans `epaisseur_mm` ou en désaccord, lecture de `epaisseur_supposee`.
- `devis_copier_sous_arbre` : copie des nouvelles colonnes.
- `devis_remplir_lot` : transmet `epaisseur_mm` / `epaisseur_supposee` lors d'un remplacement de matériau (allow-list `c_mat`).
- `devis_lire` renvoie déjà toute la ligne (`to_jsonb`) : pas de changement. `materiaux_rechercher` garde sa signature (pas de DROP).

Code :
- `src/lib/devis/materiaux-dimensions.ts` (règle pure d'affichage + tests), `ObjetPanel.tsx`, `MateriauxRecherche.tsx`, `MateriauAjoutDialog.tsx`, `export-equipe.ts`.
- `src/lib/mcp/devis.ts` (schéma matériau, sortie de recherche, aperçu, note), descriptions de `materiaux_rechercher` / `devis_remplir`, consignes dans `index.ts`, manifest régénéré, tests SQL et outils.
- L'éditeur vérifie la présence des nouvelles colonnes avant d'afficher la pastille et le bouton « Vérifié » : une publication avant la migration reste sans effet visible.

## À trancher

1. **Pastille sur les lignes déjà en base.** Je recommande de marquer « ajoutée par Claude » les lignes créées au même instant qu'un remplissage journalisé de Claude sur ce devis, et de n'afficher la pastille que sur les devis encore en brouillon. Je te donnerai le nombre exact de lignes concernées avant application. Autre choix : ne rien marquer dans l'existant, pastille seulement pour les ajouts à venir.
2. **Désignation des lignes existantes.** Je recommande de ne pas les réécrire. Autre choix : ajouter l'épaisseur dans la désignation des seuls devis en brouillon (aucun montant touché).

## Idées en option

- Saisie manuelle de l'épaisseur et du format sur les 141 lignes hors catalogue.
- Contrôle non bloquant à la finalisation : « 3 épaisseurs à vérifier ».
