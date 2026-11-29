import { createFileRoute } from "@tanstack/react-router";
import { requireCapability } from "@/lib/capability-guard";
import { useAuth } from "@/lib/auth-context";
import { PageHeader } from "@/components/PageHeader";
import { BaremeCharges } from "@/components/personnel/BaremeCharges";

export const Route = createFileRoute("/_app/parametres/charges-patronales")({
  beforeLoad: () => requireCapability("section.admin"),
  head: () => ({ meta: [
    { title: "Charges patronales — Paramètres Setup Paris" },
    { name: "description", content: "Barème des charges patronales servant au calcul du taux chargé, à valider par l'expert-comptable." },
  ] }),
  component: ChargesPatronalesPage,
});

function ChargesPatronalesPage() {
  const { roles, rolesLoaded } = useAuth();
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <PageHeader eyebrow="Paramètres" title="Charges patronales" description="Barème du technicien intermittent non cadre. Il sert à calculer un taux chargé indicatif à côté du taux constaté." />
      {!rolesLoaded ? null : roles.includes("admin")
        ? <BaremeCharges />
        : <p role="alert" className="text-sm text-destructive">Page réservée aux administrateurs.</p>}
    </main>
  );
}
