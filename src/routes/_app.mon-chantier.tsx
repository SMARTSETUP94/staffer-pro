import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { MonChantier } from "@/components/chantier/MonChantier";
import { useChantier } from "@/components/chantier/useChantier";
import { HorsLigne } from "@/components/hors-ligne/HorsLigne";
import { useAdaptateurCompte } from "@/components/hors-ligne/useCompteHorsLigne";
import { usePreview } from "@/lib/preview-context";
import { requireUneCapability } from "@/lib/capability-guard";
import { useIsMobile } from "@/hooks/use-mobile";
import { chantierDe, poserChantierAffiche } from "@/lib/securite/affiche";
import type { PageChantier } from "@/lib/chantier/types";

const montrer = (p: PageChantier | null) => poserChantierAffiche(chantierDe(p));

/** « Mon chantier » d'un compte, ouvert depuis « Mon planning » ; la base vérifie les droits sur l'affaire. */
export const Route = createFileRoute("/_app/mon-chantier")({
  beforeLoad: () => requireUneCapability(["heures.personnelles.saisir", "mes_heures.view"]),
  validateSearch: (s: Record<string, unknown>): { affaire?: string } => {
    const a = s["affaire"];
    return typeof a === "string" && /^[0-9a-f-]{36}$/i.test(a) ? { affaire: a } : {};
  },
  head: () => ({ meta: [{ title: "Mon chantier — Planning chantiers" }] }),
  component: MonChantierPage,
});

function MonChantierPage() {
  const { affaire } = Route.useSearch();
  const { isEmployePreview } = usePreview();
  const mobile = useIsMobile();
  const { ouvert, proprio, acces } = useAdaptateurCompte();
  const navigate = useNavigate();
  const retour = () => void navigate({ to: "/mon-planning" });
  useChantier(acces, (a) => void navigate({ to: "/mon-chantier", search: { affaire: a } }));
  return (
    <div className="mx-auto max-w-[560px] p-4 sm:p-6">
      {ouvert === null && !isEmployePreview ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : isEmployePreview || !acces || !affaire || !proprio ? (
        <p className="rounded-xl border border-border bg-card p-4 text-sm">Page introuvable.</p>
      ) : (
        <>
          <HorsLigne ouvert={ouvert} proprio={proprio} page="compte" />
          <MonChantier
            key={affaire}
            acces={acces}
            affaireId={affaire}
            proprio={proprio}
            retour={retour}
            piedFixe={mobile}
            surPage={montrer}
          />
        </>
      )}
    </div>
  );
}
