/**
 * « Il manque : le contact sur place, le camion » sur les étapes du Planning logistique. Ne bloque jamais rien. Le droit
 * « logistique.depart.voir » n'existe qu'une fois la proposition appliquée : avant, aucun appel.
 */
import { createContext, useContext, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { rpcEtape, useDepartEnPlace } from "@/lib/etape/client";
import { phraseManque, type Depart } from "@/lib/etape/regles";

const Manques = createContext<Record<string, Depart>>({});
type EtapeVue = { id: string; date_debut?: string; updated_at?: string };
export const CLE_DEPART = "etape-depart";

export function ManquesPlanning({ etapes, children }: { etapes: EtapeVue[]; children: ReactNode }) {
  const enPlace = useDepartEnPlace();
  const suivies = [...new Map(etapes.map((e) => [e.id, `${e.id}|${e.updated_at ?? e.date_debut ?? ""}`])).values()].sort().slice(0, 600);
  const { data } = useQuery({
    queryKey: [CLE_DEPART, suivies],
    enabled: enPlace && suivies.length > 0,
    staleTime: 30_000,
    placeholderData: (avant) => avant,
    queryFn: () => rpcEtape<Record<string, Depart>>("etape_depart_lire", { _etapes: suivies.map((s) => s.split("|")[0]) }),
  });
  return <Manques.Provider value={data ?? {}}>{children}</Manques.Provider>;
}

export function ManqueEtape({ id, className = "" }: { id: string; className?: string }) {
  const d = useContext(Manques)[id];
  const phrase = phraseManque(d);
  if (!phrase) return null;
  return <p className={`break-words font-medium ${d?.manque?.length ? "text-destructive" : "text-success"} ${className}`}>{phrase}</p>;
}
