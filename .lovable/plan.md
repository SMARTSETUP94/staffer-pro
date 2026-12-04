# Version équipe : liste complète des fournitures par objet

Plan uniquement. Aucun code, aucune donnée modifiée, rien publié. Aucune migration nécessaire.

## 1. Ce qui existe aujourd'hui

Un seul export « équipes » : la fenêtre **« Version équipe (PDF ou Excel) »**, ouverte depuis le menu « ⋯ » de la liste des devis et depuis le menu d'export de l'éditeur de devis.

| Sortie | Contenu actuel |
|---|---|
| Excel, 5 feuilles | Synthèse, Descriptions objets, Heures par objet, Détail heures, **Matériaux** |
| PDF | Le devis sans aucun montant (lignes, descriptifs, images, heures). Les matériaux n'y figurent pas : seulement « N lignes (voir export Excel) » |

La feuille **Matériaux** ne lit que les matériaux du catalogue (N°, objet, désignation, fournisseur, réf, unité, épaisseur, longueur, largeur, quantité). Les lignes « Achats spécifiques, sous-traitance, location, forfaits » sont bien chargées par l'export, mais servent uniquement à reprendre leurs heures : leur désignation et leur quantité ne sortent nulle part.

Ampleur : 156 devis ont au moins un achat, une sous-traitance ou une location qui manque aujourd'hui à la liste des équipes.

Un ancien générateur de PDF équipe avec tableau des matériaux existe dans le code mais n'est branché sur aucun bouton ; il ne sera pas réutilisé.

## 2. Ce que la liste contiendra

Feuille renommée **« Fournitures »** (Excel) et nouvelle section **« Fournitures par objet »** en fin de PDF, groupée par objet dans l'ordre du devis :

| N° | Objet | Catégorie | Désignation | Fournisseur | Réf | Unité | Ép. | Long. | Larg. | Quantité | Inclus |
|---|---|---|---|---|---|---|---|---|---|---|---|

- Catégorie : Matériau / Achat / Sous-traitance / Location. Dans chaque objet : matériaux d'abord, puis achats, sous-traitance, location.
- Dimensions et fournisseur : repris pour les matériaux du catalogue. Les achats, sous-traitances et locations n'ont ni champ fournisseur ni champ dimensions en base : colonnes à « — » (le fournisseur est souvent déjà écrit dans la désignation). Ajouter ces champs demanderait une migration : hors lot, voir « Idées facultatives ».
- La fenêtre affiche le décompte par catégorie et le nombre de lignes écartées, avec leur motif.

## 3. Aucun prix

- Aucune colonne de prix d'achat, forfait, prix de vente, coefficient ou marge. Le calcul n'utilise le prix de vente que pour connaître son signe (ligne négative), jamais pour l'afficher.
- **Point trouvé en base** : certaines désignations contiennent elles-mêmes un montant (« Vernis (matière) – 15 €/m² », « nuit d'hôtel ≈ £150 », « achat 10 €/m² au lieu de… »). L'export retire de la désignation tout fragment chiffré en €/£ et les mentions « prix à confirmer ». La désignation en base n'est pas modifiée.
- Le contrôle automatique existant (aucune cellule ne parle de prix, coût, marge…) est conservé et adapté : le mot « Achat » est autorisé uniquement comme valeur de la colonne Catégorie.

## 4. Règle de tri (valeurs réelles en base)

Il n'existe que 4 catégories et 4 clés de forfait.

| Catégorie / clé | Lignes | Décision |
|---|---|---|
| `achat` | 1 019 | **Dedans**, sauf exclusions ci-dessous |
| `sous_traitance` | 103 | **Dedans**, sauf exclusions ci-dessous |
| `location` | 24 | **Dedans** (y compris « livraison + reprise nacelle ») |
| `forfait` / `repas` | 216 | Dehors |
| `forfait` / `frais_horaire` | 239 | Dehors |
| `forfait` / `coursier_22m3` | 250 | Dehors (transport facturé) |
| `forfait` / `semi_remorque` | 136 | Dehors (transport facturé) |
| `forfait` sans clé | 386 | Dehors par défaut (stockage mensuel, PU BPU, délais serrés, majoration de nuit, coefficient, régularisation, montage/démontage, plus/moins-value…) — voir décision A |

Exclusions appliquées à tout, dans cet ordre :
1. ligne ou objet à la corbeille ;
2. quantité à 0 (17 achats concernés, plus les forfaits) ;
3. montant négatif (18 lignes : régularisations, moins-values, « ligne libre ») ;
4. désignation vide ou « Ligne libre » ;
5. dans `achat` et `sous_traitance`, lignes purement financières ou de déplacement, repérées par la désignation ou l'unité : train, hôtel, hébergement, repas, indemnités, parking, frais techniques, frais horaires, plus-value, moins-value, régularisation, provision, formalités douanières, semi-remorque, camion, coursier, transport ; unités nuit, nuitée, chambre-nuit, repas, pers., AR, vacation. Environ 30 lignes.

**Décisions à prendre par Gabin**
- **A. Forfaits sans clé décrivant de la matière** (environ 30 lignes : « Papier peint imprimable M1, colle », « Liste de matière bois, quincaillerie », « Fournitures, finitions et mise au point », « Rouleau moquette », « Location 12 praticables »). Recommandation : les reprendre en catégorie Achat quand la désignation contient un mot de matière (liste de matière, fournitures, matériel, papier peint, moquette, peinture, location), les autres restent dehors. Alternative : tout forfait dehors, sans exception.
- **B. « Budget matériaux »** (environ 50 lignes en achat, souvent avec le détail entre parenthèses : « châssis bois, MDF 6 mm… »). Recommandation : dedans, car c'est souvent la seule trace des matières de l'objet ; quantité affichée telle quelle.
- **C. Transport** : exclu partout sauf dans les locations (livraison de nacelle). À confirmer.

## 5. Options non retenues

Même règle que les heures : les lignes d'une option non incluse restent listées, avec « non (option) » dans la colonne Inclus, et ne comptent pas dans les décomptes de la synthèse. Cette colonne n'existe pas aujourd'hui sur la feuille Matériaux : elle est ajoutée pour toutes les lignes.

## 6. Vérifications

- Tests automatiques de la règle : un cas par ligne du tableau ci-dessus, par exclusion, option non retenue, désignation avec montant, et contrôle « aucun prix ».
- Lecture seule sur des devis réels qui mélangent tout : **9505-R1** (7 matériaux, 6 achats, 2 sous-traitances, 1 location), 9472-R1 et 9591-R2 (aucun matériau catalogue : liste vide aujourd'hui). Comparaison ligne à ligne avec la base, sans rien écrire.
- Fenêtre à 1366 et 390 px, Excel ouvert, PDF généré et aperçu d'impression A4 ; captures sur données fictives.
- Vérifié avec un compte sans droit sur les coûts : même liste, même tri.

## Détails techniques

- Règle dans un module pur partagé (`src/lib/devis/fournitures-equipe.ts`) : classement, exclusions, nettoyage des désignations ; utilisé par `export-equipe.ts` (Excel) et par la section PDF dans `pdf-client.ts` (option `equipe`).
- `lireDonneesEquipe` transmet en plus `categorie`, `forfait_cle` et le signe du prix de vente des lignes libres ; première étape : confirmer que `devis_lire` renvoie ces trois champs à un compte sans `devis.couts`. Si ce n'est pas le cas, une migration serait à montrer avant tout.
- `LibreEquipe` étendu ; feuille `materiaux` → `fournitures` dans `ResultatEquipe` ; `nb_materiaux` complété par un décompte par catégorie et `nb_ecartes`.
- Indépendant de la migration « dimensions des matériaux », toujours en attente d'accord : les colonnes de dimensions restent vides tant qu'elle n'est pas appliquée.
- Règle ajoutée à `AGENTS.md` et décision enregistrée en mémoire une fois A, B, C tranchées.

## Idées facultatives (hors lot)

- Champs fournisseur et dimensions sur les achats / sous-traitances / locations (migration additive).
- Même liste dans l'outil de lecture du connecteur Claude.
