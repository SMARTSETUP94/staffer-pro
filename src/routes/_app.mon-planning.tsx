import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { MonPlanning } from "@/components/heures/MonPlanning";
import { useChantier } from "@/components/chantier/useChantier";
import { HorsLigne } from "@/components/hors-ligne/HorsLigne";
import { useAdaptateurCompte } from "@/components/hors-ligne/useCompteHorsLigne";
import { usePreview } from "@/lib/preview-context";
import { useAuth } from "@/lib/auth-context";
import { requireUneCapability } from "@/lib/capability-guard";
import { useState } from "react";
import { PermisFeuDialogue, type Depart } from "@/components/securite/PermisFeu";
import { useSecuriteEnPlace } from "@/lib/securite/client";
import { useDepartEnPlace } from "@/lib/etape/client";

/** Chacun lit son planning à soi : la base ne rend que la fiche reliée au compte. */
export const Route = createFileRoute("/_app/mon-planning")({
  beforeLoad: () => requireUneCapability(["heures.personnelles.saisir", "mes_heures.view"]),
  head: () => ({ meta: [{ title: "Mon planning — Planning chantiers" }] }),
  component: MonPlanningPage,
});

function MonPlanningPage() {
  const { user } = useAuth();
  const { isEmployePreview } = usePreview();
  const { adaptateur, ouvert, proprio, acces } = useAdaptateurCompte();
  const navigate = useNavigate();
  const chantier = useChantier(acces, (affaire) => void navigate({ to: "/mon-chantier", search: { affaire } }));
  const securite = useSecuriteEnPlace();
  const departs = useDepartEnPlace();
  const [permis, setPermis] = useState<{ affaire: string; depart: Depart } | null>(null);
  return (
    <div className="mx-auto max-w-[560px] p-4 sm:p-6 lg:max-w-5xl">
      {isEmployePreview ? (
        <p className="rounded-xl border border-border bg-card p-4 text-sm">
          L'aperçu « employé » ne montre pas le planning d'une autre personne : il se lit dans
          Planning logistique, « Par employé ».
        </p>
      ) : (
        user && (
          <>
            <HorsLigne
              ouvert={ouvert}
              proprio={proprio}
              page="compte"
              onCorriger={() => void navigate({ to: "/mes-heures" })}
            />
            <MonPlanning adaptateur={adaptateur} large {...(chantier ? { chantier } : {})} {...(departs ? { depart: { jeton: null } } : {})}
              {...(securite ? { permis: (affaire: string, depart: Depart) => setPermis({ affaire, depart }) } : {})} />
            {permis && <PermisFeuDialogue jeton={null} affaireId={permis.affaire} depart={permis.depart} onFermer={() => setPermis(null)} />}
          </>
        )
      )}
    </div>
  );
}
