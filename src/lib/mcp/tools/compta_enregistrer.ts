import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { comptaEnregistrerSchema, comptaWriteEnabled, runCompta } from "../compta";

export default defineTool.withAppContext<McpAppContext>()({
  name: "compta_enregistrer",
  title: "Préparer un geste de comptabilité",
  description:
    "De 1 à 60 gestes de comptabilité, tout ou rien : préparer, corriger ou valider une facture, noter un règlement ou une relance, enregistrer une pièce de fournisseur, la relier à sa commande, demander ou donner un bon à payer, la bloquer, préparer une liste de paiements, contrôler une note de frais, réclamer un papier. Lire d'abord avec compta. Uniquement quand la personne le demande dans la conversation. Premier appel : aperçu joué à blanc avec la phrase de chaque geste, les alertes et confirmation_id ; après son accord, renvoyer exactement les mêmes arguments avec confirmation_id sous 10 minutes. Rien n'est envoyé au client, rien n'est payé. Se font seulement dans l'application : émettre une facture, valider ou noter un paiement groupé, valider ou rembourser une note de frais, les réglages, le dépôt dans Pennylane. mode obligatoire : autonomie est toujours refusé.",
  inputSchema: comptaEnregistrerSchema,
  enabled: ({ appContext }) => comptaWriteEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runCompta(ctx.appContext, args),
});
