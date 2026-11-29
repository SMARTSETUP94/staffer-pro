# Switch to supported AI models?

Vérification en lecture seule du code et du catalogue officiel Lovable AI Gateway, le 29 novembre 2026.

## Modèle concerné

**Claude Haiku 4.5 (`anthropic/claude-haiku-4-5`) est en cours de retrait, mais reste soutenu aujourd'hui.** Le catalogue indique `deprecated: true` et une fin de support au **2 décembre 2026 à 00 h UTC** (`expiration_date: 1796169600`). Il n'est pas encore retiré.

Il est choisi pour le tri des demandes, l'extraction logistique, les jalonnements, l'import de planning, l'assistant d'étapes, l'enrichissement client, les brouillons de réponse client et l'association des images aux objets des devis.

## Remplacement recommandé

**Claude Haiku 5.5 (`anthropic/claude-haiku-5-5`)** : soutenu, non déprécié, aucune date de retrait annoncée. Il conserve la famille Claude et l'analyse texte/images ; son positionnement rapide pour le classement, l'extraction et l'orientation convient à ces fonctions.

Selon les tarifs actuels du catalogue, les jetons d'entrée et de sortie coûtent **10 fois moins jusqu'au palier de 100 000 jetons**, et **2 fois moins au palier supérieur**, hors recherche et autres prestations. Les réponses peuvent différer : il faudra vérifier les résultats structurés et les propositions d'images sur des cas fictifs, sans modifier les données réelles. Les limites métier et la sélection Gemini de secours seront conservées.

## Modèles préservés

Claude Sonnet 5, Gemini 3 Flash Preview, OpenAI Chat Latest et GPT-6 Astra ne sont pas dépréciés selon ce catalogue : aucun remplacement proposé pour eux. Aucun modèle retiré repéré dans les références du code inspecté.

**Aucun appel de génération, changement de modèle ou publication effectué.** Le remplacement ne sera engagé qu'après votre choix explicite.
