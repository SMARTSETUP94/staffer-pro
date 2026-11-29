# Étude — Contrats des intermittents générés à partir du planning

Étude seule : rien codé, rien appliqué, aucun taux ni salaire lu ou affiché (seulement des comptages « renseigné / vide »).

## A. État des lieux du module de mai

Réutilisable
- `contrat_templates` : 4 versions, modèle actif « CDDU Technicien du Spectacle v2.2 ». Champs à remplir : nom complet, adresse complète, poste, catégorie professionnelle, taux horaire brut, numéro et libellé du chantier, date de début, date de fin, heures estimées, date de signature.
- `contrats_intermittents` (0 ligne) : période, taux copié au moment de la création, modèle utilisé, empreinte SHA-256 du PDF, 3 emplacements de PDF.
- `contrats_signatures` : signataire, rôle, date posée par le serveur, IP, navigateur, empreinte.
- Fonction `contrat-pdf`, page `/rh/contrats` (liste, annulation, suppression), page « Mes contrats » du salarié, éditeur de modèle avec jeux d'essai.

Obsolète ou à corriger
- `staffing_id` : hérité de l'ancien Staffer-Pro, sans lien avec une table ; à laisser vide.
- `chantier_id` obligatoire et unique : incompatible avec « un contrat, plusieurs chantiers ».
- Aucun écran n'appelle la création de contrat : le module n'a pas de point d'entrée, d'où 0 contrat.
- Statuts actuels pensés pour la signature dans Staffing (à signer salarié, à signer employeur, signé, archivé, annulé) : pas de « validé » ni « envoyé ».
- Droits : la base ne laisse lire les contrats qu'à l'admin et au salarié concerné (le rôle RH ne passe pas). À l'inverse, `contrat-pdf` laisse tout chef d'équipe ouvrir le PDF, donc le taux : contraire au point G.
- `jours_ouvres_entre` existe en base mais ignore les fériés ; les fériés français n'existent que côté interface (`src/lib/jours-feries.ts`).

Origine des données aujourd'hui (fiche `employes`)
- Poste : `poste_principal` (catalogue des postes).
- Adresse : un seul champ libre `adresse`. Pas de code postal ni de ville séparés ; le modèle v2.2 n'utilise que l'adresse complète.
- Taux : `taux_horaire_brut`, plus la case `forfait`. Le contrat en garde une copie.
- E-mail : `email`.
- Complétude chez les actifs : les 84 fiches INTER-* sont presque complètes ; les 23 fiches « CDDU intermittent » n'ont ni adresse ni poste, et une seule a un taux.

## B. Identifier un intermittent

- Les codes INTER-* désignent le métier, pas le statut : P = peinture, CO = construction, MA = machiniste, S = métallerie (serrurier), T = tapisserie. Ils viennent de l'import du fichier du personnel.
- Mesure en base, actifs avec `type_contrat = Interim` : 84 INTER-* (42 P, 21 CO, 15 MA, 5 S, 1 T), 88 sans sous-type (61 « Intérim », 23 « CDDU intermittent », 4 sans statut) et 2 « CDIC ». Ces chiffres diffèrent des 85 et 14 annoncés : à rapprocher avant le lot 1.
- Le seul champ juridique est `statut_contrat`. Proposition : est intermittent celui dont le statut est « CDDU intermittent ». Passage préalable dans Qualité des données pour requalifier les fiches « Intérim » qui sont en réalité des CDDU. Aucune requalification automatique.
- Planning à venir : 26 personnes « Interim » staffées, 77 demi-journées, dont 2 à l'atelier, aucune refusée.
- Des affectations issues des Dispos n'ont pas de fiche salarié : pas de contrat possible tant que la fiche n'est pas rattachée ; elles apparaîtront en « fiche manquante ».

## C. Algorithme

Deux fonctions SQL pures, sans écriture :
- `est_ferie_fr(jour)` : 11 fériés nationaux, Pâques calculé ; résultat identique au calcul existant de l'interface, vérifié par test.
- `contrats_periodes_calculer(du, au)` : une ligne par personne et par période (début, fin, jours staffés, chantiers, nombre de demi-journées).

Règle
1. Jours staffés = jours distincts ayant au moins une demi-journée, atelier ou terrain, tous chantiers confondus.
2. Exclus : affectations refusées, lignes d'historique importé, lignes sans fiche salarié.
3. Entre deux jours staffés consécutifs, compter les jours du lundi au vendredi non fériés situés strictement entre les deux. Plus de 3 : nouveau contrat.
4. Début = premier jour staffé, fin = dernier jour staffé, chantiers = tous ceux de la période.

Exemples (décembre 2026)
- Enchaînement : chantier A du lun. 30/11 au mer. 02/12, chantier B du mar. 08/12 au jeu. 10/12. Entre les deux : jeu. 03, ven. 04, lun. 07 = 3. Un seul contrat du 30/11 au 10/12, chantiers A et B.
- Trou de 4 : mer. 02/12 puis mer. 09/12. Entre les deux : 03, 04, 07, 08 = 4. Deux contrats.
- Week-end : mar. 01/12, sam. 05/12, jeu. 10/12. 01→05 : 3 jours ouvrés ; 05→10 : 3. Un seul contrat du 01/12 au 10/12. Sans le samedi : 6 jours ouvrés, deux contrats.
- Férié : mar. 22/12 puis mar. 29/12. Entre les deux : 23, 24, 28 = 3 (ven. 25 férié non compté). Un seul contrat. Sans la règle des fériés : 4, deux contrats.

## D. Cycle de vie

Principe : une proposition n'est jamais enregistrée. Elle est recalculée à chaque affichage, donc toujours à jour. Seuls les contrats validés sont enregistrés, avec la liste figée de leurs jours et chantiers.

- Proposé : calculé, libre.
- Validé par RH : jours, chantiers, poste, adresse et taux figés ; PDF produit avec son empreinte.
- Envoyé : date d'envoi et auteur saisis par l'humain qui l'a déposé dans Adobe Sign.
- Signé : date saisie par un humain, PDF signé déposé en option.
- Annulé : motif obligatoire.

Planning modifié après « validé » ou « envoyé » : comparaison du calcul avec les jours figés. Le contrat n'est jamais modifié ; il porte une alerte :
- allongement ou nouveau chantier dans la période : « Avenant ou nouveau contrat nécessaire », avec les jours et chantiers en plus ;
- raccourcissement : « Période plus courte que le contrat », avec les jours retirés ;
- jours rattachés par la règle des 3 jours à un contrat déjà envoyé : même alerte, RH choisit avenant ou nouveau contrat ;
- plus aucun jour staffé : « Contrat sans planning », annulation proposée.
Tant qu'il est seulement « validé », RH peut l'annuler et revalider la nouvelle proposition.

Délai : date limite = début moins 2 jours ouvrés (début jeu. 10/12, limite mar. 08/12). Alerte « Délai de 2 jours ouvrés non respecté » si le contrat n'est pas signé à cette date, et dès la proposition si le staffing arrive après.

## E. Écran RH

`/rh/contrats` repris, quatre onglets avec compteurs : À faire, À envoyer, Envoyés, Signés, plus un filtre « Alertes ».
- Ligne : personne, période, chantiers, nombre de jours, date limite, alertes, fiche incomplète.
- Actions : aperçu, valider (seul ou en lot), télécharger le PDF, marquer envoyé, marquer signé, annuler.
- Export Adobe Sign : archive contenant les PDF « CDD_Nom_AAAA-MM-JJ.pdf » et un fichier listant nom, prénom, e-mail, période et nom du PDF. Aucun envoi automatique.
- Recherche par nom, filtre par chantier et par semaine.

## F. Plus tard : signature dans Staffing

Parcours : lien personnel à jeton unique et expirant, code à 6 chiffres envoyé par e-mail ou SMS, lecture du PDF, case de consentement, signature, copie envoyée aux deux parties.

Pour une valeur probante comparable à Adobe Sign (signature électronique simple à avancée, eIDAS) :
- identification par un canal que le salarié contrôle seul, avec trace de l'envoi et de la saisie du code ;
- empreinte du document présenté et du document signé ;
- cachet électronique et horodatage qualifié posés par un prestataire de confiance : c'est ce qui rend le PDF vérifiable hors de Staffing ;
- piste d'audit non modifiable (dates, IP, appareil, consentement) jointe au contrat ;
- conservation au moins 5 ans après la fin du contrat.
Sans cachet ni horodatage tiers, la preuve repose sur les seuls journaux de Staffing : inférieure à Adobe Sign. Recommandation : passer par un prestataire de signature piloté depuis Staffing plutôt que tout construire.

## G. Droits

- Admin et RH : tout, taux compris.
- Chefs : personne, période, chantiers, statut, alerte de délai. Jamais le taux, jamais le PDF. Lecture par une fonction dédiée sans montant.
- Salarié : ses propres contrats.
- À corriger : accès au PDF limité à admin, RH et salarié concerné.

## H. Migrations et lots

Lot 0 — Données, sans migration : rapprocher les effectifs, requalifier les statuts, compléter adresse, poste, taux, e-mail (Qualité des données).

Lot 1 — Calcul et liste « À faire » en lecture seule
- Migration additive : `est_ferie_fr`, `contrats_periodes_calculer`, lecteur réservé admin et RH.
- Tests : les 4 exemples, refus exclus, accord fériés SQL / interface.

Lot 2 — Validation, PDF figé, export Adobe Sign
- Additif : tables `contrat_jours` et `contrat_chantiers` ; colonnes de dates et d'auteurs (validé, envoyé, signé), poste et adresse figés ; statuts « validé » et « envoyé » ; fonctions valider, marquer envoyé, marquer signé ; droits RH ; modèle v2.3 avec liste de chantiers.
- Non additif, sur table vide : `chantier_id` devient facultatif.
- Hors base : restriction de l'accès au PDF.

Lot 3 — Alertes : écart avec le planning, délai de 2 jours ouvrés, lecteur sans montant pour les chefs, pastille dans le menu RH.

Lot 4 — Signature dans Staffing : jetons, codes, piste d'audit, prestataire de cachet.

Chaque SQL est montré avant application.

## Décisions attendues

1. Critère « intermittent » : statut « CDDU intermittent » après requalification, ou tout `Interim` ?
2. Contrat d'une personne dont la fiche est incomplète : validation bloquée, ou autorisée avec avertissement ?
3. Les chefs voient-ils la liste des contrats de leurs chantiers seulement, ou de tous ?
