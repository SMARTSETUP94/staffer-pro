# Modèles d'IA : un modèle arrive en fin de support

**Modèle concerné : Claude Haiku 4.5** (`anthropic/claude-haiku-4-5`)

- Statut : en cours de retrait. Il fonctionne encore aujourd'hui, mais son support s'arrête le **2 décembre 2026**. Après cette date, les fonctions qui l'utilisent passeront sur le modèle de secours (Gemini) ou échoueront.
- Fonctions concernées dans Staffing : tri des mails, extraction logistique, jalonnement, import du planning hebdomadaire, assistant d'étapes, classement des images de devis, enrichissement des fiches clients, brouillons de mails clients, banc d'essai.

**Remplacement recommandé : Claude Haiku 5.5** (`anthropic/claude-haiku-5-5`)

- Même famille Claude et même mode d'appel : aucun changement de fonctionnement prévu, et cela respecte la règle « Claude partout, Gemini en secours ».
- Coût : environ 10 fois moins cher par appel pour les demandes courantes (moins de 100 000 jetons en entrée), 2 fois moins cher au-delà.
- Comportement : modèle plus récent, les réponses peuvent différer légèrement. Je relancerai le banc d'essai par champ pour vérifier qu'il égale le modèle actuel avant de conclure.

**Modèles non concernés, laissés tels quels** : Claude Sonnet 5 (documents fournisseurs, notes de frais), Gemini 3 Flash (secours) et les modèles OpenAI référencés sont tous pleinement pris en charge.

Rien ne sera publié.
