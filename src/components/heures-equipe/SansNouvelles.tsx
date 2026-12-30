/** « Pas prévus, et rien reçu » : le planning n'attendait rien d'eux. Leur chef, la RH et les administrateurs lisent leurs noms : eux savent s'ils ont travaillé. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { HEURES_URL_PUBLIQUE, MES_HEURES_URL } from "@/lib/dispos";
import {
  derniereTrace,
  messageSansNouvelles,
  pluriel,
  type SansNouvelles as Lecture,
} from "@/lib/heures-equipe";
import { MessagesACopier, useLectureHeures } from "./commun";

const COURT = 6;

export function SansNouvelles({ du, au, quand }: { du: string; au: string; quand: string }) {
  const q = useLectureHeures<Lecture>(["sans-nouvelles", du, au], "heures_sans_nouvelles", {
    _du: du,
    _au: au,
  });
  const [tous, setTous] = useState(false);
  const [relance, setRelance] = useState(false);
  const personnes = q.data?.personnes ?? [];
  if (!personnes.length) return null;
  const visibles = tous ? personnes : personnes.slice(0, COURT);
  return (
    <section
      aria-label="Pas prévus, et rien reçu"
      className="space-y-3 rounded-xl border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-base font-semibold">
            Pas prévus, et rien reçu : {pluriel(personnes.length, "personne")}
          </h2>
          <p className="text-[15px] text-muted-foreground">
            Le planning n'attendait rien d'eux {quand}. S'ils ont travaillé, notez-les dans « La
            journée », « Ajouter une personne », ou demandez-leur.
          </p>
        </div>
        {!relance && (
          <Button variant="outline" className="h-11" onClick={() => setRelance(true)}>
            {personnes.length > 1 ? "Leur demander" : "Lui demander"}
          </Button>
        )}
      </div>
      <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {visibles.map((p) => (
          <li key={p.employe_id} className="min-w-0">
            <span className="block truncate text-[15px] font-medium">{p.personne}</span>
            <span className="block truncate text-[13px] text-muted-foreground">
              {[p.metier, derniereTrace(p), q.data!.total && p.chef ? `chef : ${p.chef}` : ""]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </li>
        ))}
      </ul>
      {personnes.length > COURT && (
        <Button variant="ghost" className="h-11 px-2" onClick={() => setTous((v) => !v)}>
          {tous ? "Réduire" : `Voir les ${personnes.length} noms`}
        </Button>
      )}
      {relance && (
        <MessagesACopier
          titre="Les messages à envoyer"
          messages={personnes.map((p) =>
            messageSansNouvelles(p.prenom, quand, p.compte ? MES_HEURES_URL : HEURES_URL_PUBLIQUE),
          )}
          destinataires={personnes.map((p) => ({ prenom: p.prenom, telephone: p.telephone }))}
          onFermer={() => setRelance(false)}
        />
      )}
    </section>
  );
}
