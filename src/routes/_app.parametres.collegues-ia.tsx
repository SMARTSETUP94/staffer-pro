import { createFileRoute } from "@tanstack/react-router";
import { ColleguesIA } from "@/components/collegues-ia/ColleguesIA";
import { requireCapability } from "@/lib/capability-guard";

export const Route = createFileRoute("/_app/parametres/collegues-ia")({
  beforeLoad: () => requireCapability("section.admin"),
  head: () => ({ meta: [
    { title: "Collègues IA — Paramètres Setup Paris" },
    { name: "description", content: "Réglage des collègues IA : fiches, niveaux par tâche et travaux à valider." },
    { property: "og:title", content: "Collègues IA — Setup Paris" },
    { property: "og:description", content: "Fiches, niveaux par tâche et travaux à valider." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: ColleguesIA,
});
