/** Ancienne page d'heures : intacte tant que le module est fermé, sinon renvoi vers « Heures de l'équipe ». */
import type { ReactNode } from "react";
import { Navigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useModuleHeures } from "@/hooks/use-module-heures";

export function SiModuleFerme({ children }: { children: ReactNode }) {
  const { ouvert, chargement } = useModuleHeures();
  if (chargement)
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Chargement" />
      </div>
    );
  if (ouvert) return <Navigate to="/heures-equipe" replace />;
  return <>{children}</>;
}
