/** « Écrans atelier » : le carnet de teintes pour le chef d'atelier et ceux qui modifient la fabrication. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { chercherCarnet } from "@/lib/carnet/carnet.functions";
import { Fiches, type Ouverture } from "./Carnet";
import { ActionsFiche } from "./ActionsFiche";
import { useSourceBureau } from "./bureau";

export const direBureau = (message: string, erreur: boolean) => (erreur ? toast.error(message) : toast.success(message));

export function CarnetBureau() {
  const chercher = useServerFn(chercherCarnet);
  const droit = useQuery({ queryKey: ["carnet-bureau", "droit"], staleTime: 60_000, retry: false, queryFn: () => chercher({ data: { q: "", debut: 0 } }) });
  const ecrire = droit.data?.ecrire === true;
  const source = useSourceBureau({ ecrire });
  const [ouverture, setOuverture] = useState<Ouverture>({ mode: "liste" });
  if (droit.isPending) return <p className="text-sm text-muted-foreground">Chargement…</p>;
  if (droit.data === null) return <p className="text-sm text-muted-foreground">Le carnet se lit par ceux qui lisent la fabrication.</p>;
  return (
    <div className="max-w-5xl space-y-4">
      <p className="text-sm text-muted-foreground">Les recettes des teintes faites à l’atelier, avec leur photo. Les tablettes de la Peinture lisent et écrivent le même carnet.</p>
      <Fiches source={source} ouverture={ouverture} setOuverture={setOuverture} dire={direBureau}
        actionsFiche={(f) => <ActionsFiche fiche={f} ecrire={ecrire} cle={source.cle} onRetiree={() => setOuverture({ mode: "liste" })} />} />
    </div>
  );
}
