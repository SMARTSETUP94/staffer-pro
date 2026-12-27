import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { readSuivi, suiviReadEnabled, suiviReadSchemas } from "../suivi";

export default defineTool.withAppContext<McpAppContext>()({
  name: "clients_suivi", title: "Suivi des clients",
  description: "Une ligne par client actif (non fusionné) : identité, ville, secteur, domaines d'e-mail, nombre d'opportunités / signées / perdues / en cours, dernière affaire, dernière commande, dernier échange (date seulement), premier contact, informations manquantes (siret, adresse, mail_facturation, contact), importé de la comptabilité, doublons possibles (meme_siren, meme_nom, nom_inclus, meme_domaine). vue = tous, a_recontacter (rappel échu, ou plus rien depuis 6 mois sans opportunité en cours), a_completer, sans_affaire. Synthèse des nombres. Aucun montant. Droit Clients, périmètre global.",
  inputSchema: suiviReadSchemas.clients_suivi, enabled: ({ appContext }) => suiviReadEnabled(appContext, "clients_suivi"),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readSuivi(ctx.appContext, "clients_suivi", args),
});
