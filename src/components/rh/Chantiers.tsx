/** Les heures par chantier : le mois, le total depuis le début, le devis, et ce qui est sans contrat signé. */
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Etats, NavigationJour } from "@/components/heures-equipe/commun";
import { csv, duree } from "@/lib/heures-equipe";
import { nombre } from "@/lib/rh";
import { CHAMP, decalerMois, nomMoisAnnee, Pastille, telecharger, useRh } from "./commun";

type D = { mois: string; hors_chantier: number; chantiers: { id: string; numero: string; nom: string; validees: number; a_valider: number; prevues: number; personnes: number; cumul: number; devis: number | null; sans_contrat_personnes: number; sans_contrat_heures: number; metiers: { metier: string; heures: number; personnes: number }[]; detail: { personne: string; metier: string | null; validees: number; a_valider: number; prevues: number; jours: number }[] }[] };
export function Chantiers({ date, onDate }: { date: string; onDate: (d: string) => void }) {
  const mois = `${date.slice(0, 7)}-01`, q = useRh<D>(["chantiers", mois], "rh_heures_chantiers", { _mois: mois }), [ouvert, setOuvert] = useState<string | null>(null), [r, setR] = useState(""), L = (q.data?.chantiers ?? []).filter((c) => !r.trim() || `${c.numero} ${c.nom}`.toLowerCase().includes(r.trim().toLowerCase())), N = Number;
  const somme = (k: "validees" | "a_valider" | "prevues" | "sans_contrat_heures") => L.reduce((a, c) => a + N(c[k]), 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><NavigationJour libelle={nomMoisAnnee(mois)} precedent="Mois précédent" suivant="Mois suivant" onAvant={() => onDate(decalerMois(mois, -1))} onApres={() => onDate(decalerMois(mois, 1))} />
        <div className="flex flex-wrap gap-2"><input type="search" className={`${CHAMP} max-w-60`} aria-label="Chercher un chantier" placeholder="Chantier" value={r} onChange={(e) => setR(e.target.value)} /><Button variant="outline" className="h-11" disabled={!L.length} onClick={() => telecharger(`heures-par-chantier-${mois.slice(0, 7)}.csv`, csv([["Chantier", "Nom", "Personne", "Métier", "Jours", "Validées", "À valider", "Prévues sans saisie"], ...L.flatMap((c) => c.detail.map((x) => [c.numero, c.nom, x.personne, x.metier, x.jours, N(x.validees), N(x.a_valider), N(x.prevues)]))]))}>Exporter</Button></div></div>
      <Etats chargement={q.isLoading} erreur={q.error as Error | null} vide={q.data && !L.length ? "Aucune heure ni prévu sur un chantier ce mois-ci." : null}>
        <p className="text-[15px]"><strong className="text-lg">{nombre(L.length, "chantier")}</strong> : {duree(somme("validees"))} validées, {duree(somme("a_valider"))} à valider, {duree(somme("prevues"))} prévues sans saisie{somme("sans_contrat_heures") > 0 && <>, <strong className="text-red-800">{duree(somme("sans_contrat_heures"))} sans contrat signé</strong></>}.{N(q.data?.hors_chantier) > 0 && ` Hors chantier : ${duree(N(q.data!.hors_chantier))}.`}</p>
        <ul className="space-y-2">{L.map((c) => { const t = N(c.validees) + N(c.a_valider) + N(c.prevues), pct = c.devis ? Math.round((100 * N(c.cumul)) / N(c.devis)) : null; return (
          <li key={c.id} className="rounded-xl border border-border bg-card">
            <button type="button" aria-expanded={ouvert === c.id} className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 p-3 text-left sm:p-4" onClick={() => setOuvert(ouvert === c.id ? null : c.id)}>
              <span className="min-w-0 flex-1 basis-56"><span className="block font-semibold">{c.nom.startsWith(c.numero) ? c.nom : `${c.numero} ${c.nom}`}</span><span className="block text-sm text-muted-foreground">{nombre(c.personnes, "personne")} · {c.metiers.slice(0, 3).map((m) => `${m.metier} ${duree(N(m.heures))}`).join(", ")}</span></span>
              {c.sans_contrat_personnes > 0 && <Pastille ton="alerte">{nombre(c.sans_contrat_personnes, "personne")} sans contrat signé</Pastille>}
              <span className="text-sm tabular-nums"><strong className="text-base">{duree(t)}</strong> ce mois<span className="block text-muted-foreground">{duree(N(c.cumul))} validées en tout{pct !== null && ` sur ${duree(N(c.devis))} au devis, ${pct} %`}</span></span><ChevronDown className={`h-5 w-5 transition-transform ${ouvert === c.id ? "rotate-180" : ""}`} />
              <span aria-hidden className="flex h-2 w-full overflow-hidden rounded-full bg-muted"><span className="bg-emerald-600" style={{ width: `${(100 * N(c.validees)) / (t || 1)}%` }} /><span className="bg-sky-500" style={{ width: `${(100 * N(c.a_valider)) / (t || 1)}%` }} /><span className="bg-slate-300" style={{ width: `${(100 * N(c.prevues)) / (t || 1)}%` }} /></span>
            </button>
            {ouvert === c.id && <ul className="divide-y divide-border border-t border-border px-3 text-sm sm:px-4">{c.detail.map((x) => <li key={x.personne} className="flex flex-wrap justify-between gap-x-4 py-2"><span><strong className="font-medium">{x.personne}</strong>{x.metier && `, ${x.metier.toLowerCase()}`}</span><span className="tabular-nums">{nombre(x.jours, "jour")} · {[N(x.validees) > 0 && `${duree(N(x.validees))} validées`, N(x.a_valider) > 0 && `${duree(N(x.a_valider))} à valider`, N(x.prevues) > 0 && `${duree(N(x.prevues))} prévues`].filter(Boolean).join(", ")}</span></li>)}</ul>}
          </li>); })}</ul>
        <p className="flex flex-wrap gap-4 text-xs text-muted-foreground"><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-emerald-600" />validées</span><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-sky-500" />à valider</span><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-slate-300" />prévues, pas encore saisies</span></p>
      </Etats>
    </div>
  );
}
