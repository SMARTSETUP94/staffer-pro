import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { MonPlanning } from "@/components/heures/MonPlanning";
import { adaptateurCompte } from "@/components/heures/adaptateurs-heures";
import { usePreview } from "@/lib/preview-context";
import { useAuth } from "@/lib/auth-context";
import { requireUneCapability } from "@/lib/capability-guard";

/** Chacun lit son planning à soi : la base ne rend que la fiche reliée au compte. */
export const Route = createFileRoute("/_app/mon-planning")({
  beforeLoad: () => requireUneCapability(["heures.personnelles.saisir", "mes_heures.view"]),
  head: () => ({ meta: [{ title: "Mon planning — Planning chantiers" }] }),
  component: MonPlanningPage,
});

function MonPlanningPage() {
  const { user } = useAuth();
  const { isEmployePreview } = usePreview();
  const adaptateur = useMemo(() => adaptateurCompte(user?.id ?? ""), [user?.id]);
  return (
    <div className="mx-auto max-w-[560px] p-4 sm:p-6 lg:max-w-5xl">
      {isEmployePreview ? (
        <p className="rounded-xl border border-border bg-card p-4 text-sm">
          L'aperçu « employé » ne montre pas le planning d'une autre personne : il se lit dans
          Planning logistique, « Par employé ».
        </p>
      ) : (
        user && <MonPlanning adaptateur={adaptateur} large />
      )}
    </div>
  );
}
