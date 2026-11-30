# Banc avant / après : Claude Haiku 4.5 → Claude Haiku 5.5 (30 novembre 2026)

Lancé par `bun e2e/ia/banc-modeles.ts`, en lecture seule (aucune écriture en base, journal `ia_appels` inchangé : 282 lignes avant et après). Sonnet 5 et le secours Gemini ne sont pas modifiés.

| Usage | Cas | Avant | Après | Remarque |
| --- | --- | --- | --- | --- |
| Tri des mails (devis@, mails réels validés) | 30 | 30/30 | 24/30 | **Écart** : 21/21 opportunités dans les deux cas ; sur les 9 mails « autre » ou « logistique », 5 passent en « opportunité » et 1 « autre » en « logistique ». La référence avait été proposée par l'ancien modèle. Sonnet 5 montre le même penchant (24/30 sur un premier échantillon). |
| Extraction logistique (log@, étapes retenues) | 30 | nb 20, date 19, type 16, heures 12, lieu 17 | nb 20, date 19, type 16, heures 11, lieu 17 | Un cas d'écart sur les heures, dans la tolérance d'un cas. Sans pièces jointes ni exemples proches pour les deux modèles. |
| Jalonnement (2 cas inventés) | 2 | 2/2 partout | 2/2 partout | Identique. |
| Import du planning (1 cas inventé) | 1 | 3/4 contrôles | 4/4 | Mieux : le montant interne n'est plus recopié dans la note. |
| Assistant d'étapes (6 consignes inventées) | 6 | 6/6 | 6/6 | Identique. |
| Images des devis (18 images réelles, classement) | 18 | — | 15 à 16 mêmes catégories sur 18 | Différences plan / esquisse commerciale / visuel ; l'ancien modèle varie lui aussi d'un passage à l'autre. La proposition d'images par objet n'a pas été rejouée. |
| Enrichissement client (société inventée) | 2 | 5/5 champs | 5/5 champs | Identique, pièges d'homonyme évités. |
| Réponse à une demande client (3 mails inventés) | 3 | langue 2/3, reste 3/3 | tout 3/3 | Mieux sur la langue du client. |
| Relance (2 cas inventés) | 2 | signe « Claire Exemple » | signe « Claire Exemple / Set Up Paris » | Différence de forme : le nom de la société est ajouté sous le signataire. Montant, dates et longueur conformes. |

Durée par appel : plus courte ou égale sur tous les usages sauf les images (inchangée).

Effet de bord du prix : le plafond de 0,10 € des images de devis est inchangé, mais le modèle étant moins cher, une boîte de 80 images passe désormais sous le plafond (refus à partir de 120 images environ, et toujours 4 appels au plus).
