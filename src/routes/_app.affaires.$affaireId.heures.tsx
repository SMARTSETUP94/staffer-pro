import { createFileRoute } from "@tanstack/react-router";
import { requireCapability } from "@/lib/capability-guard";
import { SuiviHeures } from "@/components/heures/SuiviHeures";

export const Route = createFileRoute("/_app/affaires/$affaireId/heures")({
  beforeLoad: () => requireCapability("section.affaires"),
  head: () => ({ meta: [{ title: "Heures — Chantier — Setup Paris" }] }),
  component: HeuresDuChantier,
});

function HeuresDuChantier() {
  const { affaireId } = Route.useParams();
  return <SuiviHeures affaireId={affaireId} />;
}
