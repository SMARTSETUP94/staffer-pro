/** Ancienne adresse des contrats (les notifications y pointent) : renvoie vers la vue « Contrats » de la page RH. */
import { createFileRoute, redirect } from "@tanstack/react-router";
import { requireCapability } from "@/lib/capability-guard";

export const Route = createFileRoute("/_app/rh/contrats")({
  validateSearch: (s: Record<string, unknown>): { id?: string } =>
    typeof s["id"] === "string" && /^[0-9a-f-]{36}$/.test(s["id"]) ? { id: s["id"] } : {},
  beforeLoad: async ({ search }) => {
    await requireCapability("section.contrats_rh");
    throw redirect({
      to: "/rh",
      search: { vue: "contrats", ...(search.id ? { id: search.id } : {}) },
      replace: true,
    });
  },
});
