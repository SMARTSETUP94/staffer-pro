/** Chez la RH et la direction : un accident signalé reste en tête, avec le rappel de la RH, jusqu'à « C'est traité ». */
import { useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Siren } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCapability } from "@/hooks/use-capability";
import { rpcSecurite, useSecurite } from "@/lib/securite/client";

type Ouverts = { rappel: string; lignes: { id: string; phrase: string; le: string }[] };

export function BandeauAccidents() {
  // Le droit n'existe que si le SQL est appliqué : sinon aucun appel.
  const actif = useCapability("securite.regler");
  const qc = useQueryClient();
  const q = useSecurite<Ouverts>(["accidents"], "securite_accidents_ouverts", undefined, actif);
  const traiter = useMutation({
    mutationFn: (id: string) => rpcSecurite<Ouverts>("securite_accident_traiter", { _id: id }),
    onSuccess: (r) => qc.setQueryData(["securite", "accidents"], r),
  });
  // Relue toutes les minutes tant que la page est ouverte.
  useRelecture(actif, () => void q.refetch());
  const lignes = q.data?.lignes ?? [];
  if (!actif || !lignes.length) return null;
  return (
    <section aria-label="Accident signalé" className="border-b-2 border-red-700 bg-red-50 px-4 py-3 text-red-950">
      <ul className="space-y-2">
        {lignes.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center justify-between gap-2">
            <p role="alert" className="flex min-w-0 flex-1 basis-64 items-start gap-2 text-base font-bold">
              <Siren className="mt-0.5 h-5 w-5 flex-none" aria-hidden />
              <span className="break-words">{l.phrase}</span>
            </p>
            <Button className="h-11" disabled={traiter.isPending} onClick={() => traiter.mutate(l.id)}>C'est traité</Button>
          </li>
        ))}
      </ul>
      {q.data?.rappel && <p className="mt-2 whitespace-pre-line break-words text-sm">{q.data.rappel}</p>}
      {traiter.isError && <p role="status" className="mt-1 text-sm font-semibold">Pas enregistré : réessayez.</p>}
    </section>
  );
}

function useRelecture(actif: boolean, relire: () => void) {
  const f = useRef(relire);
  f.current = relire;
  useEffect(() => {
    if (!actif) return;
    const t = setInterval(() => { if (document.visibilityState === "visible") f.current(); }, 60_000);
    return () => clearInterval(t);
  }, [actif]);
}
