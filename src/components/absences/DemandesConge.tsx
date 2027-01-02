/**
 * Les demandes de congé de « Mon planning », pour la RH et les administrateurs. « Accepter » crée l'absence dans la base,
 * avec ses règles ; « Refuser » demande un mot. Le droit « conges.repondre » n'existe qu'une fois la proposition
 * appliquée : avant, aucun appel.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useCapability } from "@/hooks/use-capability";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { phraseDemande } from "@/lib/planning-repond";
import { jourCourt } from "@/lib/heures-equipe";

export type ATraiter = {
  id: string;
  personne: string;
  metier?: string;
  du: string;
  au: string;
  demi?: "AM" | "PM";
  type: "conges" | "rtt";
  mot?: string;
  peut_repondre: boolean;
  deja: boolean;
  places: { jour: string; numero: string; nom: string; titre: string }[];
  absents: { nom: string; du: string; au: string; demi?: "AM" | "PM" }[];
};
type Rpc = (n: string, a?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc: Rpc = (n, a) => (supabase.rpc as unknown as Rpc).call(supabase, n, a);
const CLE = ["demandes-conge"];

const periode = (x: { du: string; au: string; demi?: "AM" | "PM" }) =>
  `${x.du === x.au ? jourCourt(x.du) : `${jourCourt(x.du)} au ${jourCourt(x.au)}`}${x.demi === "AM" ? " (matin)" : x.demi === "PM" ? " (après-midi)" : ""}`;

export function DemandesConge({ onDecision }: { onDecision: () => void }) {
  const droit = useCapability("conges.repondre");
  const qc = useQueryClient();
  const { data, error } = useQuery({
    queryKey: CLE,
    enabled: droit,
    queryFn: async () => {
      const { data, error } = await rpc("repond_conges_a_traiter");
      if (error) throw new Error(error.message);
      return data as ATraiter[];
    },
  });
  if (!droit) return null;
  if (error)
    return (
      <p role="alert" className="mb-4 text-sm text-destructive">
        Demandes de congé illisibles : {(error as Error).message}
      </p>
    );
  if (!data?.length) return null;
  return (
    <section aria-label="Demandes de congé" className="mb-6 space-y-3">
      <h2 className="text-lg font-semibold">Demandes de congé · {data.length}</h2>
      <ul className="grid gap-3 lg:grid-cols-2">
        {data.map((d) => (
          <li key={d.id}>
            <Demande
              d={d}
              onFait={(suite) => {
                qc.setQueryData(CLE, suite);
                onDecision();
              }}
              onPerimee={() => void qc.invalidateQueries({ queryKey: CLE })}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Demande({ d, onFait, onPerimee }: { d: ATraiter; onFait: (suite: ATraiter[]) => void; onPerimee: () => void }) {
  const [refus, setRefus] = useState(false);
  const [mot, setMot] = useState("");
  const [encours, setEncours] = useState(false);
  const decider = async (accepter: boolean) => {
    setEncours(true);
    const { data, error } = await rpc("repond_conge_decider", { _id: d.id, _accepter: accepter, _mot: accepter ? null : mot });
    setEncours(false);
    if (error) {
      toast.error(error.message);
      // Retirée ou déjà traitée entre-temps : la liste se relit.
      onPerimee();
      return;
    }
    toast.success(accepter ? "Congé accepté : l'absence est créée" : "Demande refusée");
    onFait(data as ATraiter[]);
  };
  return (
    <article aria-label={`${d.personne}, ${phraseDemande(d)}`} className="h-full space-y-2 rounded-lg border border-border bg-card p-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <strong className="text-base">{d.personne}</strong>
        {d.metier && <span className="text-muted-foreground">{d.metier}</span>}
      </div>
      <p className="font-medium">{phraseDemande(d)}</p>
      {d.mot && <p className="break-words text-muted-foreground">« {d.mot} »</p>}
      <div>
        <span className="text-muted-foreground">Déjà au planning : </span>
        {d.places.length
          ? [...d.places]
              .sort((a, b) => a.jour.localeCompare(b.jour))
              .map((p) => `${jourCourt(p.jour)}, ${p.titre} ${p.numero}`)
              .join(" ; ")
          : "rien"}
      </div>
      <div>
        <span className="text-muted-foreground">Absents du même métier : </span>
        {d.absents.length ? d.absents.map((a) => `${a.nom}, ${periode(a)}`).join(" ; ") : "personne"}
      </div>
      {d.deja && <p className="font-medium text-destructive">Une absence est déjà notée sur ces jours-là.</p>}
      {!d.peut_repondre ? (
        <p className="text-muted-foreground">La direction répond à cette demande.</p>
      ) : refus ? (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void decider(false);
          }}
        >
          <Input aria-label="Mot du refus" placeholder="Un mot pour la personne" required maxLength={200} value={mot} onChange={(e) => setMot(e.target.value)} className="min-w-40 flex-1" autoFocus />
          <Button type="submit" size="sm" variant="destructive" disabled={encours || !mot.trim()}>
            Refuser la demande
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setRefus(false)}>
            Annuler
          </Button>
        </form>
      ) : (
        <div className="flex gap-2">
          <Button size="sm" disabled={encours || d.deja} onClick={() => void decider(true)}>
            Accepter
          </Button>
          <Button size="sm" variant="outline" disabled={encours} onClick={() => setRefus(true)}>
            Refuser
          </Button>
        </div>
      )}
    </article>
  );
}
