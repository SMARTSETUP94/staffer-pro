/**
 * « Pas encore vu : Mila, Théo », « A dit non » : au Planning logistique, sur les étapes que la personne peut modifier.
 * La base choisit les étapes et les noms (repond_etapes). Le droit « planning.retours.voir » n'existe qu'une fois la
 * proposition appliquée : avant, aucun appel.
 */
import { createContext, useContext, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCapability } from "@/hooks/use-capability";
import { lignesRetour, type RetourEtape } from "@/lib/planning-repond";

const Retours = createContext<Record<string, RetourEtape>>({});
type EtapeVue = { id: string; date_debut?: string; date_fin?: string | null; updated_at?: string };

export function RetoursPlanning({ etapes, children }: { etapes: EtapeVue[]; children: ReactNode }) {
  const droit = useCapability("planning.retours.voir");
  const modifie = useCapability("logistique.etape.edit");
  const aujourdhui = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());
  // Les étapes pas encore finies ; leur version fait relire après un déplacement.
  const suivies = [
    ...new Map(
      etapes
        .filter((e) => !e.date_debut || (e.date_fin ?? e.date_debut) >= aujourdhui)
        .map((e) => [e.id, `${e.id}|${e.updated_at ?? e.date_debut ?? ""}`]),
    ).values(),
  ].sort();
  const { data } = useQuery({
    queryKey: ["planning-retours", suivies],
    enabled: droit && modifie && suivies.length > 0,
    staleTime: 30_000,
    placeholderData: (avant) => avant,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as unknown as (
        n: string,
        a: Record<string, unknown>,
      ) => Promise<{ data: unknown; error: { message: string } | null }>).call(supabase, "repond_etapes", {
        _etapes: suivies.map((s) => s.split("|")[0]),
      });
      if (error) throw error;
      return data as Record<string, RetourEtape>;
    },
  });
  return <Retours.Provider value={data ?? {}}>{children}</Retours.Provider>;
}

const TON: Partial<Record<keyof RetourEtape, string>> = {
  pas_vu: "text-foreground font-medium",
  non: "text-destructive font-medium",
  souci: "text-destructive font-medium",
  redemander: "text-foreground font-medium",
};

/** Les lignes d'une étape ; « mots » ajoute le mot écrit par la personne (dans la fiche de l'étape). */
export function RetoursEtape({ id, mots = false, className = "" }: { id: string; mots?: boolean; className?: string }) {
  const r = useContext(Retours)[id];
  if (!r) return null;
  const lignes = lignesRetour(r);
  return (
    <ul aria-label="Réponses au planning" className={`space-y-0.5 ${className}`}>
      {lignes.map((l) => (
        <li key={l.cle} className={`break-words ${TON[l.cle] ?? "text-muted-foreground"}`}>
          {l.libelle} :{" "}
          {mots
            ? l.noms.map((n, i) => (r[l.cle][i]?.mot ? `${n} (« ${r[l.cle][i]!.mot} »)` : n)).join(", ")
            : l.noms.join(", ")}
        </li>
      ))}
    </ul>
  );
}
