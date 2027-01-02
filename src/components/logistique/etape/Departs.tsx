/** « Les départs des sept jours » : les étapes par date, avec ce qui manque, le plus proche d'abord. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { rpcEtape } from "@/lib/etape/client";
import { jourBref, phraseManque } from "@/lib/etape/regles";
import { ETAPE_LABELS } from "@/lib/logistique/etapes";
import { CLE_DEPART } from "./Manque";
import { DialogueListe, type CibleListe } from "./DialogueListe";
import { Reglages } from "./Reglages";

type Ligne = { id: string; date: string; fin?: string; heure?: string; type: string; affaire_id: string; numero: string; nom: string; lieu?: string; manque?: string[]; regle?: boolean; liste?: boolean };
type Lu = { aujourdhui: string; regle: boolean; departs: Ligne[]; a_rendre: { id: string; etape_id: string; quoi: string; a_qui?: string; avant: string; numero: string; nom: string }[] };
const nomType = (t: string) => (ETAPE_LABELS as Record<string, string>)[t] ?? t;

export function Departs({ modifie, onOuvrir }: { modifie: boolean; onOuvrir: (etape: string) => void }) {
  const { data, error, refetch } = useQuery({
    queryKey: [CLE_DEPART, "departs"],
    refetchInterval: 60_000,
    queryFn: () => rpcEtape<Lu>("etape_departs_lire"),
  });
  const [liste, setListe] = useState<CibleListe | null>(null);
  const [reglages, setReglages] = useState(false);
  if (error) return <p role="alert" className="text-sm text-destructive">Lecture impossible : {(error as Error).message}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Chargement…</p>;
  const jours = [...new Set(data.departs.map((d) => d.date))];
  return (
    <section aria-label="Les départs des sept jours" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Les départs des sept jours</h2>
        {data.regle && <Button size="sm" variant="outline" onClick={() => setReglages(true)}>Régler matériel et manques</Button>}
      </div>
      {data.a_rendre.length > 0 && (
        <section aria-label="À rendre bientôt" className="rounded-lg border border-destructive p-3">
          <h3 className="text-sm font-semibold">À rendre dans les deux jours</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {data.a_rendre.map((r) => (
              <li key={r.id} className="break-words">
                <button type="button" className="text-left underline" disabled={!modifie} onClick={() => onOuvrir(r.etape_id)}>
                  {r.quoi}{r.a_qui ? `, à ${r.a_qui}` : ""} · avant le {jourBref(r.avant)} · {r.numero} {r.nom}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!data.departs.length && <p className="text-sm text-muted-foreground">Aucun départ dans les sept jours.</p>}
      {jours.map((j) => (
        <section key={j} aria-label={jourBref(j)} className="space-y-1.5">
          <h3 className="font-semibold capitalize">{jourBref(j)}{j === data.aujourdhui ? " · aujourd'hui" : ""}</h3>
          <ul className="space-y-2">
            {data.departs.filter((d) => d.date === j).map((d) => {
              const phrase = phraseManque(d);
              return (
                <li key={d.id} className="rounded-lg border border-border p-3">
                  <p className="break-words text-sm font-semibold">
                    {d.heure ? `${d.heure} · ` : ""}{nomType(d.type)} · {d.numero} {d.nom}
                  </p>
                  {d.lieu && <p className="break-words text-sm text-muted-foreground">{d.lieu}</p>}
                  {phrase && <p className={`break-words text-sm font-medium ${d.manque?.length ? "text-destructive" : "text-success"}`}>{phrase}</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {modifie && <Button size="sm" variant="outline" aria-label={`Ouvrir l'étape : ${nomType(d.type)} ${d.numero}`} onClick={() => onOuvrir(d.id)}>Ouvrir l'étape</Button>}
                    {(d.liste || modifie) && (
                      <Button size="sm" variant="outline" aria-label={`À emporter : ${nomType(d.type)} ${d.numero}`}
                        onClick={() => setListe({ etape_id: d.id, titre: `${d.numero} ${nomType(d.type)}`, sousTitre: `${d.nom} · ${jourBref(d.date)}`, numero: d.numero, date: d.date })}>
                        À emporter
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {liste && <DialogueListe cible={liste} jeton={null} modifie={modifie} onFermer={() => { setListe(null); void refetch(); }} />}
      {reglages && <Reglages onFermer={() => { setReglages(false); void refetch(); }} />}
    </section>
  );
}
