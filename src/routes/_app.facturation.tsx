import { createFileRoute } from "@tanstack/react-router";
import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { z } from "zod";
import { requireCapability } from "@/lib/capability-guard";
import { PageFacturation } from "@/components/suivi/PageFacturation";

const searchSchema = z.object({ onglet: fallback(z.string(), "a_demander").default("a_demander") });

export const Route = createFileRoute("/_app/facturation")({
  validateSearch: zodValidator(searchSchema),
  beforeLoad: () => requireCapability("devis.view"),
  component: Facturation,
});

function Facturation() {
  const { onglet } = Route.useSearch();
  const navigate = Route.useNavigate();
  const actif = onglet === "demandees" || onglet === "facturees" ? onglet : "a_demander";
  return <PageFacturation onglet={actif} onOnglet={(o) => { void navigate({ search: { onglet: o } }); }} />;
}
