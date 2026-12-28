/** « Raconter mon tour » : on parle ou on écrit, l'IA prépare les gestes, la personne relit et confirme. Rien n'est écrit avant. */
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { raconterTour } from "@/lib/server-fns/mon-atelier.functions";
import type { Prepare } from "@/lib/mon-atelier-ia";
import { insec } from "@/lib/mon-atelier";
import { Feuille, useGestes, Valider } from "./commun";

export function Raconter({ jour, onFermer }: { jour: string; onFermer: () => void }) {
  const lire = useServerFn(raconterTour), [texte, setTexte] = useState(""), [non, setNon] = useState<number[]>([]), g = useGestes(onFermer);
  const m = useMutation({ mutationFn: async (): Promise<Prepare> => { const r = await lire({ data: { texte, jour } }); if (r.erreur || !r.prepare) throw new Error(r.erreur ?? "Rien n'est revenu. Réessayez."); return JSON.parse(r.prepare) as Prepare; }, onSuccess: () => setNon([]) });
  const p = m.data, bons = p?.lignes.filter((l, i) => l.geste && !non.includes(i)) ?? [];
  return (
    <Feuille titre="Raconter mon tour" aide={p ? "Relisez, décochez ce qui est faux, puis enregistrez. Rien n'est encore écrit." : "Dites ce que vous avez vu, avec le micro du clavier ou en écrivant. L'IA prépare, vous confirmez."} onFermer={onFermer}>
      {!p && <><textarea aria-label="Mon tour" autoFocus className="min-h-[180px] w-full rounded-lg border border-input bg-card p-3 text-base focus-visible:outline-2 focus-visible:outline-ring" maxLength={3000} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Bruno et Malo sur le 7018 jusqu'à vendredi. Les poteaux sont finis. Il manque six plaques de contreplaqué pour mercredi. La CNC est en panne, retour demain." />
        {m.error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm">{(m.error as Error).message}</p>}
        <Valider enCours={m.isPending} disabled={texte.trim().length < 5} onClick={() => m.mutate()}>{m.isPending ? "Lecture…" : "Préparer"}</Valider></>}
      {p && <><ul className="space-y-2">{p.lignes.map((l, i) => <li key={i}><label className={`flex min-h-12 items-start gap-3 rounded-lg border p-3 text-[15px] ${l.geste ? "border-border" : "border-amber-500/60 bg-amber-500/10"}`}>{l.geste && <input type="checkbox" className="mt-0.5 h-5 w-5 flex-none" checked={!non.includes(i)} onChange={() => setNon((n) => (n.includes(i) ? n.filter((x) => x !== i) : [...n, i]))} />}<span>{insec(l.phrase)}{l.alertes.map((a) => <span key={a} className="block text-sm text-amber-900">Attention : {a}</span>)}</span></label></li>)}</ul>
        {!p.lignes.length && <p className="text-[15px]">Je n'ai rien trouvé à enregistrer là-dedans.</p>}
        {p.doutes.length > 0 && <div className="rounded-lg bg-muted p-3 text-sm"><strong>À préciser</strong><ul className="list-disc pl-5">{p.doutes.map((d) => <li key={d}>{d}</li>)}</ul></div>}
        <div className="grid gap-2 sm:grid-cols-2"><Button variant="outline" className="h-12" onClick={() => m.reset()}>Corriger le texte</Button><Valider enCours={g.isPending} disabled={!bons.length} onClick={() => g.mutate(bons.map((l) => l.geste!))}>{`Enregistrer (${bons.length})`}</Valider></div></>}
    </Feuille>
  );
}
