import { createFileRoute } from "@tanstack/react-router";
import { requireCapability } from "@/lib/capability-guard";
import { useCapability } from "@/hooks/use-capability";
import { PageHeader } from "@/components/PageHeader";
import { ReglagesSecurite } from "@/components/securite/ReglagesSecurite";

export const Route = createFileRoute("/_app/parametres/securite")({
  // Le droit n'existe qu'une fois le SQL de la sécurité appliqué.
  beforeLoad: () => requireCapability("securite.regler"),
  head: () => ({ meta: [{ title: "Sécurité — Setup Paris" }, { name: "description", content: "Les étapes, les personnes à prévenir et le rappel du bouton « En cas d'accident »." }] }),
  component: PageSecurite,
});

function PageSecurite() {
  // Ouverte par son adresse sans le droit (ou sans le SQL) : rien à lire, rien d'appelé.
  if (!useCapability("securite.regler")) return <p className="p-6 text-sm">Page introuvable.</p>;
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <PageHeader eyebrow="Réglages" title="Sécurité" />
      <ReglagesSecurite />
    </div>
  );
}
