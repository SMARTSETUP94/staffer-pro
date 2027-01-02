import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { startOfWeek } from "date-fns";
import { Clock, Loader2 } from "lucide-react";
import { WeekPicker } from "@/components/planning/WeekPicker";
import { MesHeuresGrid } from "@/components/heures/MesHeuresGrid";
import { MesHeures } from "@/components/heures/MesHeures";
import { useChantier } from "@/components/chantier/useChantier";
import { useIsMobile } from "@/hooks/use-mobile";
import { HorsLigne } from "@/components/hors-ligne/HorsLigne";
import { useAdaptateurCompte } from "@/components/hors-ligne/useCompteHorsLigne";
import { demanderJour } from "@/lib/hors-ligne/bulletin";
import { lireModuleHeures, useModuleHeures } from "@/hooks/use-module-heures";
import { useResolvedEmploye } from "@/hooks/use-resolved-employe";
import { usePreview } from "@/lib/preview-context";
import { useAuth } from "@/lib/auth-context";
import {
  ScopeSelector,
  ScopeNotImplementedBanner,
  type UrlScope,
} from "@/components/scope/ScopeSelector";
import { requireCapability, requireUneCapability } from "@/lib/capability-guard";

export const Route = createFileRoute("/_app/mes-heures")({
  // Module ouvert : la saisie personnelle suffit aussi (atelier, bureau d'études) ; fermé : règle d'origine.
  beforeLoad: async () =>
    (await lireModuleHeures())
      ? requireUneCapability(["heures.personnelles.saisir", "mes_heures.view"])
      : requireCapability("mes_heures.view"),
  validateSearch: (s: Record<string, unknown>): { scope?: UrlScope } => {
    const r = s.scope;
    return { scope: r === "team" || r === "all" ? r : "mine" };
  },
  head: () => ({ meta: [{ title: "Mes heures — Planning chantiers" }] }),
  component: MesHeuresPage,
});

function MesHeuresPage() {
  const { ouvert, chargement } = useModuleHeures();
  if (chargement)
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  return ouvert ? <MesHeuresDuModule /> : <MesHeuresGrille />;
}

function MesHeuresDuModule() {
  const { user } = useAuth();
  const { isEmployePreview } = usePreview();
  const { adaptateur, ouvert, proprio, acces } = useAdaptateurCompte();
  const mobile = useIsMobile();
  const navigate = useNavigate();
  const chantier = useChantier(acces, (affaire) => void navigate({ to: "/mon-chantier", search: { affaire } }));
  return (
    <div className="mx-auto max-w-[560px] p-4 max-md:pb-28 sm:p-6">
      {isEmployePreview ? (
        <p className="rounded-xl border border-border bg-card p-4 text-sm">
          L'aperçu « employé » ne montre pas les heures d'une autre personne.
        </p>
      ) : (
        user && (
          <>
            <HorsLigne
              ouvert={ouvert}
              proprio={proprio}
              page="compte"
              onCorriger={(x) =>
                x.donnees.genre === "equipe"
                  ? void navigate({ to: "/heures-equipe", search: { vue: "jour", date: x.donnees.jour } })
                  : demanderJour(x.donnees.jour)
              }
            />
            <MesHeures
              adaptateur={adaptateur}
              avecPiedFixe={mobile}
              allerPlanning={() => void navigate({ to: "/mon-planning" })}
              {...(chantier ? { ouvrirChantier: chantier.ouvrir } : {})}
            />
          </>
        )
      )}
    </div>
  );
}

function MesHeuresGrille() {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const { isEmployePreview, previewEmployeId } = usePreview();
  const { employeId } = useResolvedEmploye();
  const { scope = "mine" } = Route.useSearch();
  const override = isEmployePreview ? (previewEmployeId ?? employeId) : null;

  return (
    <div className="p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Clock className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">Mes heures</h1>
            <p className="text-sm text-muted-foreground">
              Saisissez vos heures réelles puis soumettez la semaine pour validation.
            </p>
          </div>
        </div>
        <WeekPicker weekStart={weekStart} onChange={setWeekStart} />
      </div>

      <div className="mb-4 space-y-2">
        <ScopeSelector capKey="mes_heures.view" routeId="/_app/mes-heures" />
        <ScopeNotImplementedBanner scope={scope} />
      </div>

      <MesHeuresGrid weekStart={weekStart} variant="desktop" employeIdOverride={override} />
    </div>
  );
}
