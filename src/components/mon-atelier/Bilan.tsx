/** Ce qu'on apprend des chantiers finis : le temps du devis était-il juste, et qu'a-t-il fallu refaire ? Aucun nom, aucun prix. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Etats } from "@/components/heures-equipe/commun";
import { Carte, Champ, CHAMP, Pastille } from "@/components/rh/commun";
import { dateCourte, duree } from "@/lib/heures-equipe";
import { AVIS, CAUSES, metiersVus, nomMetier, titreChantier, verdict, type Bilan as Lu, type MetierBilan } from "@/lib/mon-atelier";
import { Choix, Feuille, useAtelier, useGestes, Valider } from "./commun";

export function Bilan({ choix }: { choix: number | "tous" | null }) {
  const q = useAtelier<Lu>(["bilan"], "atelier_bilan_lire"), d = q.data, [f, setF] = useState<{ id: string; nom: string; m: MetierBilan } | null>(null);
  if (!d) return <Etats chargement={q.isLoading} erreur={q.error as Error | null}>{null}</Etats>;
  const metiers = metiersVus(d.moi, choix), ch = d.chantiers.map((c) => ({ ...c, metiers: c.metiers.filter((m) => metiers.includes(m.metier_id)) })).filter((c) => c.metiers.length), peut = (m: number) => d.moi.admin || d.moi.metiers.includes(m), rep = d.reprises.filter((r) => metiers.includes(r.metier_id));
  const causes = CAUSES.map(([k, n]) => { const l = rep.filter((r) => r.cause === k); return { k, n, nb: l.length, h: l.reduce((s, r) => s + (r.heures ?? 0), 0) }; }).filter((x) => x.nb).sort((a, b) => b.h - a.h || b.nb - a.nb);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Carte titre="Le temps du devis était-il juste ?">
        <p className="text-sm text-muted-foreground">Les heures faites sont celles qui sont validées dans Staffing, toutes personnes ensemble. Votre avis sert au prochain devis.</p>
        {!ch.length && <p className="text-[15px]">Aucun chantier parti ces quatre derniers mois avec des heures au devis.</p>}
        <ul className="space-y-3">{ch.map((c) => <li key={c.id} className="space-y-2 rounded-lg border border-border p-3"><strong className="block text-[15px]">{titreChantier(c)}{c.le ? <span className="font-normal text-muted-foreground">, {dateCourte(c.le)}</span> : null}</strong>
          <ul className="space-y-2">{c.metiers.map((m) => { const v = verdict(m); return <li key={m.metier_id} className="flex flex-wrap items-center justify-between gap-2 text-[15px]"><span className="min-w-0"><strong className="font-medium">{nomMetier(m.metier_id)}</strong> : {duree(m.devis)} au devis, {m.faites ? `${duree(m.faites)} faites` : "aucune heure validée"}{m.note ? <span className="block text-sm text-muted-foreground">{m.note}</span> : null}</span>{m.avis ? <span className="flex items-center gap-1"><Pastille ton={m.avis === "juste" ? "ok" : "orange"}>{AVIS[m.avis]}</Pastille>{peut(m.metier_id) && <Button variant="ghost" className="h-11" onClick={() => setF({ id: c.id, nom: titreChantier(c), m })}>Changer</Button>}</span> : peut(m.metier_id) ? <Button variant="outline" className="h-11" onClick={() => setF({ id: c.id, nom: titreChantier(c), m: { ...m, avis: v } })}>Donner mon avis</Button> : null}</li>; })}</ul></li>)}</ul>
      </Carte>
      <Carte titre="Ce qu'il a fallu refaire">
        {!rep.length && <p className="text-[15px]">Aucune reprise notée ces six derniers mois.</p>}
        {causes.length > 0 && <ul className="space-y-1 text-[15px]">{causes.map((x) => <li key={x.k} className="flex justify-between gap-3 border-b border-border py-2"><span>{x.n}</span><strong className="tabular-nums">{x.nb} fois{x.h ? `, ${duree(x.h)}` : ""}</strong></li>)}</ul>}
        <ul className="space-y-1 text-sm text-muted-foreground">{rep.slice(0, 12).map((r) => <li key={r.id}>{dateCourte(r.le)}, {r.numero} : {r.piece ? `« ${r.piece} »` : "une pièce"} {r.decision === "refaire" ? "refaite" : "réparée"} en {nomMetier(r.metier_id).toLowerCase()}{r.note ? `. ${r.note}` : ""}</li>)}</ul>
      </Carte>
      {f && <Avis {...f} onFermer={() => setF(null)} />}
    </div>
  );
}
function Avis({ id, nom, m, onFermer }: { id: string; nom: string; m: MetierBilan; onFermer: () => void }) {
  const [a, setA] = useState(m.avis), [t, setT] = useState(m.note ?? ""), g = useGestes(onFermer);
  return <Feuille titre={`${nomMetier(m.metier_id)} : le temps était…`} aide={`${nom}. ${duree(m.devis)} au devis${m.faites ? `, ${duree(m.faites)} faites` : ""}.`} onFermer={onFermer}>
    <Choix label="Votre avis" valeur={a} options={[["court", "Trop court"], ["juste", "Juste"], ["long", "Trop long"]]} onChange={setA} />
    <Champ label="Pourquoi ? (facultatif)"><input className={CHAMP} value={t} maxLength={300} onChange={(e) => setT(e.target.value)} placeholder="Les courbes prennent deux fois plus de temps" /></Champ>
    <Valider enCours={g.isPending} disabled={!a} onClick={() => g.mutate([{ geste: "temps", affaire_id: id, metier_id: m.metier_id, avis: a!, texte: t }])} />
  </Feuille>;
}
