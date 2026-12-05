---
name: Numérotation des devis XXXX-YY-RN
description: Décisions de Gabin du 05/12/2026 sur le numéro des devis d'une même affaire ; remplace « numéro 9XXX partagé » et « numéro conservé au déplacement »
type: constraint
---
Numéro d'un devis = numéro de l'affaire – rang du devis dans l'affaire (01, 02…) – révision (R1, R2…). Ex. 9612-01-R1, 9612-02-R1, 9612-02-R2.

Décisions de Gabin (05/12/2026) :
1. Les devis principaux existants gardent leur numéro (9542-R2 reste tel quel) ; leur rang 01 est enregistré et 9542-01-R2 les retrouve. Les nouveaux principaux sont créés en XXXX-01-R1.
2. Un devis séparé (avenant, option, lot) prend le numéro ACTUEL de l'affaire (6094-02-R1), même si le principal porte encore l'ancien code 9529 ; lien affiché « Avenant au devis 9529 ». Un devis déjà créé ne change jamais de numéro à la signature.
3. Un devis séparé ne consomme JAMAIS de numéro dans la suite des opportunités. 9613 et 9614 sont rendus à la suite (prochaine opportunité = 9613).
4. Déplacement vers une autre affaire : numéro de l'affaire d'arrivée + rang suivant ; l'ancien numéro reste en trace, affiché « anciennement … » et trouvé par la recherche.
5. Rang sur deux chiffres, trois au-delà de 99, sans blocage. Un rang n'est jamais réutilisé (corbeille, déplacement).

Une révision n'augmente que R. La migration (renumérotation des 7 devis séparés du 04/12) ne s'applique qu'après accord explicite de Gabin sur le fichier et son SHA-256.
