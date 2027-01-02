import { createFileRoute } from "@tanstack/react-router";
import { DemandesAccords } from "@/components/liens/DemandesAccords";
import { useFeatureFlag } from "@/hooks/use-feature-flag";
import { requireCapability } from "@/lib/capability-guard";

export const Route = createFileRoute("/_app/affaires/$affaireId/demandes")({
  beforeLoad: () => requireCapability("section.affaires"),
  head: () => ({ meta: [{ title: "Demandes et accords — Setup Paris" }] }),
  component: Demandes,
});

/** Interrupteur éteint : rien, et aucun appel de plus. */
function Demandes() {
  const { affaireId } = Route.useParams();
  const allume = useFeatureFlag("liens_externes");
  if (!allume)
    return <p className="pt-4 text-sm text-muted-foreground">Cette page n’est pas disponible.</p>;
  return <DemandesAccords key={affaireId} affaireId={affaireId} />;
}
