# Historiques de migrations — relevé en lecture seule du 2 janvier 2027

`drizzle.__drizzle_migrations` : 236 lignes. `supabase_migrations.schema_migrations` : 217 lignes. Rien écrit, supprimé ou harmonisé.

## Ce qui ne figure que dans un historique

Les identifiants et formats ne sont pas communs : Drizzle contient des empreintes et un horodatage milliseconde ; l’autre contient des versions horodatées, sans nom renseigné dans les lignes lues. L’absence d’un numéro identique ne prouve pas qu’un même effet SQL manque. Le rapprochement ci-dessous utilise les fichiers locaux et leurs empreintes exactes, jamais le contenu de commandes potentiellement confidentielles.

### Dans un seul historique

- Drizzle : les **236 fichiers `0000` à `0235`**, tous rapprochés par SHA-256 du fichier local avec leur ligne appliquée. Ils figurent seulement dans Drizzle. Les fichiers détaillés se trouvent dans `drizzle/migrations/` et leur ordre dans `meta/_journal.json` ; le premier est `0000_affaire_planning_metier_et_flag_deploiement_ca.sql`.
- Historique antérieur : **217 versions**, de **20260419125233 à 20260803052506**, seulement dans `supabase_migrations`. **20** ont un fichier local de même version ; **197** n’en ont pas. Beaucoup de fichiers locaux portent un horodatage voisin, mais ce n’est pas une preuve d’identité : ne pas marquer ces fichiers appliqués automatiquement.
- Les deux chaînes locales n’ont **aucun fichier de même SHA-256**. Ce n’est pas une preuve d’absence d’effets communs : deux migrations différentes peuvent redéfinir le même objet. Les noms des anciennes lignes sont vides en base.

Versions attestées seulement dans l’historique antérieur (les commandes ne sont pas lues) :

```text
20260419125233 20260419125247 20260419133227 20260419134534 20260419140359 20260419152552
20260419160716 20260419163901 20260419164219 20260419170217 20260420123050 20260420132709
20260420132730 20260420134547 20260420154638 20260420154830 20260420213530 20260420224106
20260421060901 20260421061640 20260421062836 20260421065125 20260421065516 20260421065623
20260421065800 20260421070236 20260421070407 20260421085232 20260421110719 20260421155847
20260421160021 20260421171840 20260421174641 20260421225929 20260422081052 20260422170113
20260422191838 20260422211040 20260422213527 20260422215412 20260425154914 20260425162354
20260425165135 20260425214555 20260425214949 20260425224144 20260428071231 20260428071641
20260428073237 20260428080450 20260428132827 20260428133018 20260428162244 20260429070911
20260429090335 20260429093928 20260429102053 20260429115053 20260429142503 20260429192359
20260429192650 20260429193610 20260429194238 20260429195103 20260430060505 20260430072441
20260430072930 20260430085426 20260430091731 20260430110352 20260430161135 20260430163315
20260430164904 20260430171147 20260430175122 20260501095230 20260501110819 20260502111738
20260502111755 20260502125322 20260503063003 20260503084822 20260503111102 20260503163908
20260503175833 20260504071909 20260504075254 20260504095335 20260504184507 20260504184626
20260504184726 20260504184815 20260505053319 20260505190624 20260505190646 20260505192542
20260505211156 20260505212331 20260509205930 20260509210538 20260509210959 20260509215701
20260509220237 20260510085742 20260510121807 20260510123134 20260510123526 20260510130129
20260510133555 20260510141033 20260510141110 20260510141233 20260510142359 20260510144944
20260510150526 20260510154838 20260510160447 20260510162853 20260510175110 20260510183042
20260510195657 20260510201602 20260510201659 20260510204745 20260510213733 20260511051820
20260511131209 20260511131912 20260511182338 20260512143627 20260512143748 20260512143905
20260512143957 20260512144041 20260512144133 20260512144238 20260512210834 20260514122015
20260514123655 20260521155348 20260523095629 20260523110859 20260523115443 20260523120235
20260523134234 20260523150933 20260523162554 20260523163706 20260523165408 20260523165431
20260524041651 20260524084427 20260524085117 20260524093021 20260524155454 20260524160819
20260524165955 20260524183021 20260524191326 20260524200607 20260525083709 20260525083733
20260525092544 20260525093526 20260525094243 20260525145416 20260526060423 20260526062537
20260526192718 20260526192850 20260526202337 20260527062830 20260527064131 20260527070201
20260527071935 20260527072336 20260528063539 20260528064345 20260528073908 20260528075710
20260528094307 20260528111501 20260528132544 20260528150745 20260528182024 20260528184249
20260528184725 20260529034619 20260529042419 20260529044740 20260529045618 20260529054931
20260529055547 20260529063052 20260529070900 20260529072100 20260530042449 20260530085503
20260531052509 20260531053237 20260531054851 20260531061531 20260531061803 20260531093425
20260531114520 20260531141201 20260607131335 20260607132411 20260801140920 20260801142928
20260801144336 20260801162623 20260802132311 20260802143705 20260802144240 20260802152233
20260803052506
```

## Risque lors d’une restauration

Rejouer seulement les migrations Drizzle sur une base vide peut oublier le socle historique. Rejouer les deux chaînes sans vérifier leur point de départ peut recréer des objets déjà présents ou écraser une fonction récente par une ancienne. Marquer arbitrairement une migration comme appliquée masque une lacune ; retirer un historique ne retire pas les tables métier mais prive la restauration de sa trace.

## Manœuvre pour n’en garder qu’un — à préparer après accord

1. Geler les changements de schéma et relever le schéma, les grants, politiques, extensions et les deux listes, sans extraire de secrets. Utiliser l’export officiel pour une copie de restauration ; ne modifier aucun historique vivant.
2. Sur une base jetable séparée, reconstruire le socle historique puis la chaîne Drizzle, dans l’ordre attesté par leurs fichiers et vérifier les définitions, contraintes et grants contre la base de référence. Les versions sans source exactement appariée bloquent cette étape : récupérer leur source ou comparer leurs définitions finales à une baseline explicitement relue, sans exporter de commandes confidentielles.
3. Choisir Drizzle comme seul moteur futur, parce que le projet garde sa chaîne et son journal. Créer une baseline autonome du schéma actuel, sans données métier ni secrets, et l’essayer sur une seconde base vide. Comparer les définitions et les tests métier, pas seulement les nombres de tables.
4. Faire valider la baseline et le plan de restauration par Gabin. Archiver le relevé ancien hors de l’historique actif ; ne pas supprimer ses lignes avant un essai complet de restauration.
5. Dans une fenêtre contrôlée et une transaction dédiée approuvée, enregistrer la baseline selon le moteur Drizzle et retirer l’ancien historique actif seulement une fois le lecteur de migrations changé. Aucune commande de suppression n’est fournie ici : le rapprochement des versions et la vérification des effets empêchent encore une manœuvre exécutable sûre.
6. Tester une migration additive, son retour, puis une restauration vide avec cette seule chaîne. Garder l’archive et les fichiers anciens pour revenir à la précédente convention.

La consolidation n’est donc pas prête à exécuter : elle attend le rapprochement des versions, la comparaison des effets et une baseline validée.
