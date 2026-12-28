/** La paie du mois : heures validées, contrat par contrat, ce qui bloque, et les étapes jusqu'à l'AEM. */
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Etats, NavigationJour } from "@/components/heures-equipe/commun";
import { csv, duree } from "@/lib/heures-equipe";
import type { MoisHeures } from "@/lib/heures-mois";
import { bilanPaie, dateJJ, ETAPES_PAIE, euros, lignesCsvPaie, nombre, periode, type BilanPaie, type EtapePaie, type PaieLue } from "@/lib/rh";
import { Carte, decalerMois, nomMoisAnnee, Pastille, rpcRh, telecharger, useActionRh, useRh } from "./commun";

type Filtre = "intermittents" | "permanents" | "alertes";
export function Paie({ date, onDate, onContrat }: { date: string; onDate: (d: string) => void; onContrat: (id: string) => void }) {
  const mois = `${date.slice(0, 7)}-01`, q = useRh<PaieLue>(["paie", mois], "rh_paie_lire", { _mois: mois }), h = useRh<MoisHeures>(["paie-heures", mois], "heures_mois_lire", { _mois: mois }), action = useActionRh();
  const [filtre, setFiltre] = useState<Filtre>("intermittents"), [choix, setChoix] = useState<Record<string, boolean>>({}), [etape, setEtape] = useState<EtapePaie>("controle"), [montants, setMontants] = useState(false);
  const tous = useMemo(() => (q.data?.personnes ?? []).map((p) => bilanPaie(p, h.data)), [q.data, h.data]), inter = (b: BilanPaie) => b.regime === "intermittent";
  const vus = tous.filter((b) => filtre === "alertes" ? b.alertes.length > 0 : filtre === "intermittents" ? inter(b) : !inter(b)), pris = vus.filter((b) => choix[b.personne.employe_id]), fait = (e: EtapePaie, L: BilanPaie[]) => L.filter((b) => b.personne.etapes[e]).length, I = tous.filter(inter), passe = !!q.data && q.data.mois <= q.data.aujourdhui;
  const noter = (ids: string[], e: EtapePaie, f: boolean) => action.mutate({ faire: () => rpcRh("rh_paie_noter", { _mois: mois, _employes: ids, _etape: e, _fait: f }), ok: f ? "Noté." : "Retiré." });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <NavigationJour libelle={nomMoisAnnee(mois)} precedent="Mois précédent" suivant="Mois suivant" onAvant={() => onDate(decalerMois(mois, -1))} onApres={() => onDate(decalerMois(mois, 1))} />
        <div className="flex flex-wrap gap-2"><label className="flex h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={montants} onChange={(e) => setMontants(e.target.checked)} />Montrer le brut attendu</label><Button variant="outline" className="h-11" disabled={!vus.some((b) => b.lignes.length)} onClick={() => telecharger(`paie-${mois.slice(0, 7)}-${filtre}.csv`, csv(lignesCsvPaie(vus)))}>Exporter les éléments de paie</Button></div>
      </div>
      <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm font-medium">Calcul à contrôler par la RH avant la paie. Seules les heures validées comptent. Les bulletins se font dans Silae ; l'export ne contient aucun montant.</p>
      <Etats chargement={q.isLoading || h.isLoading} erreur={(q.error ?? h.error) as Error | null}>
        {h.data && !h.data.arrete && passe && <p className="text-sm">Ce mois n'est pas arrêté : les heures peuvent encore changer. On l'arrête dans « Heures de l'équipe », vue « Le mois ».</p>}
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">{ETAPES_PAIE.map((e, i) => <li key={e.cle} className="rounded-xl border border-border bg-card p-3"><span className="block text-xl font-bold tabular-nums">{fait(e.cle, I)} <span className="text-sm font-normal text-muted-foreground">sur {I.length}</span></span><span className="text-sm">{i + 1}. {e.nom}</span>{e.cle === "aem" && q.data && <span className="block text-xs text-muted-foreground">avant le {dateJJ(q.data.aem_avant)}</span>}</li>)}</ol>
        <div className="flex flex-wrap items-center gap-2">
          {([["intermittents", `Intermittents ${I.length}`], ["permanents", `Permanents et autres ${tous.length - I.length}`], ["alertes", `À vérifier ${tous.filter((b) => b.alertes.length).length}`]] as [Filtre, string][]).map(([k, t]) => <Button key={k} variant={filtre === k ? "default" : "outline"} aria-pressed={filtre === k} className="h-11" onClick={() => { setFiltre(k); setChoix({}); }}>{t}</Button>)}
        </div>
        {vus.length > 0 && passe && <div className="flex flex-wrap items-center gap-2"><Button variant="outline" className="h-11" onClick={() => setChoix(pris.length === vus.length ? {} : Object.fromEntries(vus.map((b) => [b.personne.employe_id, true])))}>{pris.length === vus.length ? "Tout décocher" : "Tout cocher"}</Button><select aria-label="Étape à noter" className="h-11 rounded-lg border border-input bg-card px-3" value={etape} onChange={(e) => setEtape(e.target.value as EtapePaie)}>{ETAPES_PAIE.map((e) => <option key={e.cle} value={e.cle}>{e.nom}</option>)}</select><Button className="h-11" disabled={!pris.length || action.isPending} onClick={() => noter(pris.map((b) => b.personne.employe_id), etape, true)}>Noter pour {nombre(pris.length, "personne")}</Button></div>}
        {vus.length ? <ul className="space-y-2">{vus.map((b) => <Ligne key={b.personne.employe_id} b={b} montants={montants} coche={!!choix[b.personne.employe_id]} actif={passe} onCoche={(v) => setChoix({ ...choix, [b.personne.employe_id]: v })} onEtape={(e, f) => noter([b.personne.employe_id], e, f)} onContrat={onContrat} />)}</ul> : <p className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">Personne dans cette liste pour {nomMoisAnnee(mois).toLowerCase()}.</p>}
      </Etats>
    </div>
  );
}
function Ligne({ b, montants, coche, actif, onCoche, onEtape, onContrat }: { b: BilanPaie; montants: boolean; coche: boolean; actif: boolean; onCoche: (v: boolean) => void; onEtape: (e: EtapePaie, f: boolean) => void; onContrat: (id: string) => void }) {
  const p = b.personne, brut = b.lignes.reduce((a, l) => a + (l.brut ?? 0), 0);
  return (
    <li className="space-y-2 rounded-xl border border-border bg-card p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><input type="checkbox" className="h-6 w-6" aria-label={`Choisir ${p.prenom} ${p.nom}`} checked={coche} onChange={(e) => onCoche(e.target.checked)} /><div className="min-w-0 flex-1 basis-44"><span className="block font-semibold">{p.prenom} {p.nom}</span><span className="text-[13px] text-muted-foreground">{[p.matricule ?? "sans matricule", p.poste, p.forfait && "au forfait"].filter(Boolean).join(" · ")}</span></div><strong className="text-base tabular-nums">{duree(b.total)}</strong>{montants && brut > 0 && <span className="text-sm tabular-nums">brut attendu {euros(brut)}</span>}</div>
      {b.lignes.length > 0 && <ul className="space-y-1 text-sm">{b.lignes.map((l) => <li key={l.cle}>{l.contrat ? <button type="button" className="underline" onClick={() => onContrat(l.contrat!.id)}>{l.contrat.numero}</button> : b.regime === "intermittent" ? <strong className="text-red-800">Sans contrat</strong> : "Mois"}, {periode(l.du, l.au)} : {nombre(l.jours, "jour")}, {duree(l.total)}{([["normales", l.normales], ["à 25 %", l.hs25], ["à 50 %", l.hs50], ["de disponibilité", l.dispo], ["de nuit", l.nuit], ["férié payé double", l.ferie100]] as const).filter(([, n]) => n > 0).map(([t, n]) => ` · ${duree(n)} ${t}`).join("")}{montants && l.brut !== null && ` · ${euros(l.brut)}`}</li>)}</ul>}
      {(b.alertes.length > 0 || b.repas > 0) && <div className="flex flex-wrap gap-1.5">{b.repas > 0 && <Pastille ton="neutre">{b.repas} repas demandé{b.repas > 1 ? "s" : ""}</Pastille>}{b.alertes.map((a) => <Pastille key={a} ton="orange">{a}</Pastille>)}</div>}
      <div className="flex flex-wrap gap-x-4 gap-y-1">{ETAPES_PAIE.map((e) => <label key={e.cle} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" disabled={!actif} checked={!!p.etapes[e.cle]} onChange={(x) => onEtape(e.cle, x.target.checked)} />{e.nom}</label>)}</div>
    </li>
  );
}
