/** Heures et personnes sans contrat signé, sur une période. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Etats } from "@/components/heures-equipe/commun";
import { csv, duree } from "@/lib/heures-equipe";
import { ajouterJours, lundiDe } from "@/lib/dispos";
import { libelleChantiers, nombre, NOM_STATUT, periode, type Chantier, type EtatJour, type PersonneRh } from "@/lib/rh";
import { Carte, Champ, CHAMP, finMois, Pastille, PastilleStatut, telecharger, useRh } from "./commun";

type S = { du: string; au: string; aujourdhui: string; personnes_total: number; heures_total: number; heures_sans: number; jours_sans: number; sans_dpae: number; personnes: { personne: PersonneRh; du: string; au: string; jours: number; passes: number; faites: number; prevues: number; etat: EtatJour; chantiers: Chantier[] }[] };
export function SansContrat({ date, versContrats }: { date: string; versContrats: () => void }) {
  const mois = `${date.slice(0, 7)}-01`, [p, setP] = useState({ du: mois, au: finMois(date) }), q = useRh<S>(["sans", p.du, p.au], "rh_sans_contrat", { _du: p.du, _au: p.au }, !!p.du && p.au >= p.du), d = q.data;
  const raccourcis = [{ nom: "Aujourd'hui", du: date, au: date }, { nom: "Cette semaine", du: lundiDe(date), au: ajouterJours(lundiDe(date), 6) }, { nom: "Ce mois", du: mois, au: finMois(date) }];
  const part = d && d.heures_total > 0 ? Math.round((100 * d.heures_sans) / d.heures_total) : 0;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        {raccourcis.map((r) => <Button key={r.nom} variant={p.du === r.du && p.au === r.au ? "default" : "outline"} className="h-11" onClick={() => setP(r)}>{r.nom}</Button>)}
        <div className="w-40"><Champ label="Du"><input type="date" className={CHAMP} value={p.du} onChange={(e) => setP({ ...p, du: e.target.value })} /></Champ></div><div className="w-40"><Champ label="Au"><input type="date" className={CHAMP} value={p.au} onChange={(e) => setP({ ...p, au: e.target.value })} /></Champ></div>
        <Button variant="outline" className="h-11" disabled={!d?.personnes.length} onClick={() => telecharger(`sans-contrat-${p.du}-${p.au}.csv`, csv([["Nom", "Prénom", "État", "Du", "Au", "Jours", "Heures saisies", "Heures prévues", "Chantiers"], ...d!.personnes.map((x) => [x.personne.nom, x.personne.prenom, NOM_STATUT[x.etat], x.du, x.au, x.jours, x.faites, x.prevues, x.chantiers.map((c) => c.numero).join(" ")])]))}>Exporter</Button>
      </div>
      <Etats chargement={q.isLoading} erreur={q.error as Error | null}>
        {d && (<>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{([[`${d.personnes.length} sur ${d.personnes_total}`, "personnes sans contrat signé"], [duree(Number(d.heures_sans)), `sans contrat signé, ${part} % des heures`], [String(d.jours_sans), "journées concernées"], [String(d.sans_dpae), "personnes déjà venues sans déclaration notée"]] as const).map(([n, t]) => <div key={t} className="rounded-xl border border-border bg-card p-4"><dd className="text-2xl font-bold tabular-nums">{n}</dd><dt className="text-sm text-muted-foreground">{t}</dt></div>)}</dl>
          <p className="text-sm text-muted-foreground">Les heures saisies comptent quand il y en a ; sinon, le planning. Un contrat repris d'Excel compte ici tant que sa signature n'est pas confirmée.</p>
          {d.personnes.length ? <Carte actions={<Button className="h-11" onClick={versContrats}>Préparer les contrats</Button>} titre="Qui, quand, où"><ul className="divide-y divide-border">{d.personnes.map((x) => (
            <li key={x.personne.employe_id} className="flex flex-wrap items-start justify-between gap-2 py-3"><div className="min-w-0 flex-1 basis-60"><span className="block font-semibold">{x.personne.prenom} {x.personne.nom}</span><span className="block text-sm">{periode(x.du, x.au)}, {nombre(x.jours, "jour")}{x.passes > 0 && `, dont ${x.passes} passé${x.passes > 1 ? "s" : ""}`} · {[x.faites > 0 && `${duree(Number(x.faites))} saisies`, x.prevues > 0 && `${duree(Number(x.prevues))} prévues`].filter(Boolean).join(", ")}</span><span className="block text-sm text-muted-foreground">{libelleChantiers(x.chantiers)}</span></div><div className="flex flex-wrap gap-2"><PastilleStatut statut={x.etat} />{x.personne.statut === "a_preciser" && <Pastille ton="orange">Statut à préciser</Pastille>}</div></li>))}</ul></Carte>
            : <p className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">Toutes les personnes ont un contrat signé sur cette période.</p>}
        </>)}
      </Etats>
    </div>
  );
}
