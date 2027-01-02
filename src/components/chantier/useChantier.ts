/** Le lien vers « Mon chantier » depuis le planning et les heures, quand il est ouvert pour la personne. */
import { useEffect, useMemo, useRef } from "react";
import type { AccesChantier } from "@/lib/chantier/acces";
import { effacerPerimes } from "@/lib/chantier/copie";
import { preparerProches } from "@/lib/chantier/proches";
import type { LienChantier } from "./EtatChantier";

export function useChantier(
  acces: AccesChantier | null,
  ouvrir: (affaire: string) => void,
): LienChantier | undefined {
  const aller = useRef(ouvrir);
  aller.current = ouvrir;
  useEffect(() => {
    if (!acces) return;
    void effacerPerimes();
    // Le réseau revient : les nouvelles versions remplacent les anciennes.
    const retour = () => void preparerProches(acces, true);
    window.addEventListener("online", retour);
    return () => window.removeEventListener("online", retour);
  }, [acces]);
  return useMemo(
    () =>
      acces
        ? {
            qui: acces.qui,
            ouvrir: (a: string) => aller.current(a),
            preparer: () => void preparerProches(acces, true),
          }
        : undefined,
    [acces],
  );
}
