/** « Dites-le en une phrase » : on parle ou on écrit, l'IA prépare les gestes, la personne relit et confirme. Rien n'est écrit avant. */
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { direCompta } from "@/lib/server-fns/compta.functions";
import type { Prepare } from "@/lib/compta-ia";
import { insec } from "@/lib/compta";
import { Bouton, Fenetre, useGestes } from "./commun";

export function Dire({ onFermer }: { onFermer: () => void }) {
  const lire = useServerFn(direCompta), [texte, setTexte] = useState(""), [non, setNon] = useState<number[]>([]), g = useGestes(onFermer);
  const m = useMutation({ mutationFn: async (): Promise<Prepare> => { const r = await lire({ data: { texte } }); if (r.erreur || !r.prepare) throw new Error(r.erreur ?? "Rien n'est revenu. Réessayez."); return JSON.parse(r.prepare) as Prepare; }, onSuccess: () => setNon([]) });
  const p = m.data, bons = p?.lignes.filter((l, i) => l.geste && !non.includes(i)) ?? [];
  return (
    <Fenetre titre="Dites-le en une phrase" aide={p ? "Relisez, décochez ce qui est faux, puis enregistrez. Rien n'est encore écrit." : "Avec le micro du clavier ou en écrivant. L'IA prépare, vous confirmez. Les montants ne lui sont pas envoyés."} onFermer={onFermer}
      actions={p ? <><Bouton variant="outline" onClick={() => m.reset()}>Corriger la phrase</Bouton><Bouton enCours={g.isPending} disabled={!bons.length} onClick={() => g.mutate(bons.map((l) => l.geste!))}>{`Enregistrer (${bons.length})`}</Bouton></> : <Bouton enCours={m.isPending} disabled={texte.trim().length < 5} onClick={() => m.mutate()}>Préparer</Bouton>}>
      {!p && <div className="space-y-3"><textarea aria-label="Votre phrase" autoFocus className="min-h-[170px] w-full rounded-lg border border-input bg-card p-3 text-base focus-visible:outline-2 focus-visible:outline-ring" maxLength={3000} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="L'acompte du 7015 est arrivé ce matin. La facture de Bois du Canal est bonne, Lila est d'accord. Prépare les paiements pour jeudi." />{m.error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm">{(m.error as Error).message}</p>}</div>}
      {p && <div className="space-y-3"><ul className="space-y-2">{p.lignes.map((l, i) => <li key={i}><label className={`flex min-h-12 items-start gap-3 rounded-lg border p-3 text-[15px] ${l.geste ? "border-border" : "border-amber-500/60 bg-amber-500/10"}`}>{l.geste && <input type="checkbox" className="mt-0.5 h-5 w-5 flex-none" checked={!non.includes(i)} onChange={() => setNon((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i]))} />}<span>{insec(l.phrase)}{l.alertes.map((a) => <span key={a} className="block text-sm text-amber-900">Attention : {insec(a)}</span>)}</span></label></li>)}</ul>
        {!p.lignes.length && <p className="text-[15px]">Je n'ai rien trouvé à enregistrer là-dedans.</p>}{p.doutes.length > 0 && <div className="rounded-lg bg-muted p-3 text-sm"><strong>À préciser</strong><ul className="list-disc pl-5">{p.doutes.map((d) => <li key={d}>{insec(d)}</li>)}</ul></div>}</div>}
    </Fenetre>
  );
}
