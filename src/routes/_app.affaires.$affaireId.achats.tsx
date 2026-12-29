import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { requireCapability } from "@/lib/capability-guard";
import { Dossier } from "@/components/compta/Chantiers";
import { FactureFeuille } from "@/components/compta/FactureFeuille";

export const Route = createFileRoute("/_app/affaires/$affaireId/achats")({
  beforeLoad: () => requireCapability("section.affaires"),
  head: () => ({ meta: [{ title: "Achats et factures du chantier — Setup Paris" }] }),
  component: AchatsDuChantier,
});
/** Le dossier d'achats du chantier : le même qu'en comptabilité, avec les droits de chacun. */
function AchatsDuChantier() {
  const { affaireId } = Route.useParams(), navigate = useNavigate(), [facture, setFacture] = useState<string | null>(null);
  return <div className="pt-4"><Dossier key={affaireId} id={affaireId} ouvrirDevis={(id) => void navigate({ to: "/compta", search: { vue: "devis", id } })} ouvrirFacture={setFacture} />{facture && <FactureFeuille key={facture} id={facture} onFermer={() => setFacture(null)} ouvrir={setFacture} />}</div>;
}
