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

## Précision de la consigne de tri de devis@ (30 novembre 2026, après le banc ci-dessus)

Le tableau ci-dessus est conservé tel quel : c'est l'ancien banc, avec l'ancienne consigne. La consigne de tri de devis@ a ensuite été précisée (`REGLES_TRI_DEVIS` dans `src/lib/shared-inbox-classify.ts`), avec les six cas changés pris comme exemples négatifs anonymisés. Banc dédié : `bun e2e/ia/banc-tri-devis.ts [passages] [reserve]`, lecture seule, mêmes 30 mails figés par identifiant (`e2e/ia/banc-tri-devis.cas.json`).

| Jeu | Ancienne consigne, Haiku 5.5 | Nouvelle consigne, Haiku 5.5 |
| --- | --- | --- |
| Référence (30 mails du banc) | 24/30, opportunités 21/21 | 29/30 sur 6 passages de suite, opportunités 21/21 à chaque passage |
| Contrôle : 60 autres opportunités validées | 58/60 gardées | 54 à 55/60 gardées |
| Réserve : 60 opportunités validées plus anciennes | 59/60 gardées | 56 à 58/60 gardées |
| Mails de devis@ écartés par l'équipe (autre, logistique, pub), indicatif | 11/18 hors « opportunité » | 12 à 13/18 |

Ancien banc repassé avec la nouvelle consigne (`banc-modeles.ts`, tri seul) : Haiku 4.5 28/30, Haiku 5.5 29/30.

Le seul écart restant sur la référence est un mail interne « devis signé à facturer », classé « autre » au lieu de « logistique » : il ne redevient pas une opportunité.

Limite à connaître : la référence n'est pas cohérente avec elle-même. Un devis envoyé par SETUP (« Ci-joint le devis ») y est tantôt « autre » (les exemples négatifs), tantôt « opportunité » (contrôle et réserve). En apprenant les exemples négatifs, le modèle classe donc en « autre » ou « logistique » trois ou quatre mails de plus sur 60 que l'équipe avait gardés en « opportunité ». Tous ceux relevés sont des devis ou suites de devis envoyés par SETUP à un client ou à un collègue, sauf un fil d'organisation d'intervention datée ; aucun n'est une première demande d'un client. Les versions intermédiaires de la consigne, plus larges, perdaient jusqu'à la moitié des opportunités : elles ont été écartées.
