/** Les machines, le tour de sécurité et l'accueil des nouveaux. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Etats } from "@/components/heures-equipe/commun";
import { Carte, Champ, CHAMP, Pastille } from "@/components/rh/commun";
import { Signature } from "@/components/rh/Signature";
import { dateCourte } from "@/lib/heures-equipe";
import { ETATS_MACHINE, METIERS, nomMetier, quand, type Machine, type Moi, type Point } from "@/lib/mon-atelier";
import { ChoixMetier, Feuille, useAtelier, useGestes, Valider } from "./commun";
import { FeuilleControle } from "./Controle";
import { FeuilleMachine } from "./feuilles";
import { Listes } from "./Listes";

type Gens = { id: string; prenom: string; nom: string; metier_id: number | null; permanent: boolean; prochain: string | null; accueil: { le: string; par: string | null; points: string[]; machines: string[]; signe_le: string | null } | null };
type Lu = { aujourdhui: string; moi: Moi; machines: Machine[]; personnes: Gens[]; rondes: { le: string; par: string | null; resultat: "bon" | "a_reprendre"; note: string | null; points: Point[] }[]; points: Record<string, string[]> };
export function Machines() {
  const q = useAtelier<Lu>(["machines"], "atelier_machines_lire"), d = q.data, [f, setF] = useState<{ t: "etat" | "fiche"; m: Machine } | { t: "neuve" | "ronde" | "listes" } | { t: "accueil"; p: Gens } | null>(null), [tous, setTous] = useState(false), fermer = () => setF(null);
  if (!d) return <Etats chargement={q.isLoading} erreur={q.error as Error | null}>{null}</Etats>;
  const aAccueillir = d.personnes.filter((p) => !p.accueil), attendus = aAccueillir.filter((p) => p.prochain).sort((a, b) => Number(a.permanent) - Number(b.permanent) || a.prochain!.localeCompare(b.prochain!)), gens = tous ? d.personnes : attendus.slice(0, 5), r = d.rondes[0], reprises = r?.points.filter((p) => p.etat === "a_reprendre") ?? [];
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Carte titre="Machines" actions={d.moi.regler ? <Button variant="outline" className="h-11" onClick={() => setF({ t: "neuve" })}>Ajouter une machine</Button> : undefined}>
        <ul className="space-y-2">{d.machines.map((m) => { const du = m.prochain !== null && m.prochain <= d.aujourdhui; return <li key={m.id}><button type="button" className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left hover:border-primary ${m.etat === "arret" ? "border-red-500/60 bg-red-500/5" : "border-border"}`} onClick={() => setF({ t: "etat", m })}>
          <span className="min-w-0"><strong className="block text-[15px]">{m.nom}</strong><span className="block text-sm text-muted-foreground">{m.etat !== "marche" ? [m.etat_note, m.retour_le ? `retour ${quand(m.retour_le, d.aujourdhui)}` : m.etat === "arret" ? "pas de date de retour" : null].filter(Boolean).join(", ") : [m.metier_id && nomMetier(m.metier_id), m.emplacement].filter(Boolean).join(", ")}{m.entretien_jours ? <span className={`block ${du ? "font-medium text-amber-900" : ""}`}>{du ? `Entretien à faire${m.entretien_quoi ? ` : ${m.entretien_quoi}` : ""}` : `Entretien ${quand(m.prochain!, d.aujourdhui)}`}</span> : null}</span></span><span className="shrink-0 whitespace-nowrap"><Pastille ton={m.etat === "arret" ? "alerte" : m.etat === "surveiller" ? "orange" : "ok"}>{ETATS_MACHINE[m.etat]}</Pastille></span></button></li>; })}</ul>
      </Carte>
      <div className="space-y-4">
        <Carte titre="Tour de sécurité" actions={d.moi.staffer ? <Button className="h-11" onClick={() => setF({ t: "ronde" })}>Faire le tour</Button> : undefined}>
          <p className="text-[15px]">{r ? `Dernier tour le ${dateCourte(r.le)}${r.par ? `, par ${r.par.split(" ")[0]}` : ""} : ${r.resultat === "bon" ? "tout était bon." : "à reprendre."}` : "Aucun tour noté pour l'instant."}</p>
          {reprises.length > 0 && <ul className="list-disc pl-5 text-[15px]">{reprises.map((p) => <li key={p.texte}>{p.texte}{p.note ? ` : ${p.note}` : ""}</li>)}</ul>}
        </Carte>
        <Carte titre="Accueil des nouveaux" actions={<Button variant="ghost" className="h-11" onClick={() => setTous(!tous)}>{tous ? "Réduire" : "Tout le monde"}</Button>}>
          <p className="text-sm text-muted-foreground">Ce qui a été expliqué, et les machines que la personne peut utiliser.</p>
          {!gens.length && <p className="text-[15px]">Personne à accueillir ces deux prochaines semaines.</p>}
          <ul className="space-y-2">{gens.map((p) => <li key={p.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3"><span className="min-w-0"><strong className="block text-[15px]">{p.prenom} {p.nom}</strong><span className="text-sm text-muted-foreground">{p.accueil ? `accueilli le ${dateCourte(p.accueil.le)}. Machines : ${d.machines.filter((m) => p.accueil!.machines.includes(m.id)).map((m) => m.nom).join(", ") || "aucune"}` : [METIERS.some((m) => m.id === p.metier_id) && nomMetier(p.metier_id), p.prochain && `à l'atelier ${quand(p.prochain, d.aujourdhui)}`].filter(Boolean).join(", ") || "Pas encore accueilli"}</span></span>{d.moi.accueillir && <Button variant={p.accueil ? "ghost" : "outline"} className="h-11" onClick={() => setF({ t: "accueil", p })}>{p.accueil ? "Changer" : "Accueillir"}</Button>}</li>)}</ul>
          {!tous && attendus.length > 5 && <p className="text-sm text-muted-foreground">Et {attendus.length - 5} autres, dans « Tout le monde ».</p>}
        </Carte>
        {d.moi.regler && <Button variant="outline" className="h-11" onClick={() => setF({ t: "listes" })}>Changer les listes de points</Button>}
      </div>
      {f?.t === "etat" && <FeuilleMachine machine={f.m} aujourdhui={d.aujourdhui} change={d.moi.staffer} onFiche={d.moi.regler ? () => setF({ t: "fiche", m: f.m }) : undefined} onFermer={fermer} />}
      {f?.t === "fiche" && <FicheMachine m={f.m} onFermer={fermer} />}
      {f?.t === "neuve" && <FicheMachine onFermer={fermer} />}
      {f?.t === "ronde" && <FeuilleControle genre="ronde" onFermer={fermer} />}
      {f?.t === "listes" && <Listes onFermer={fermer} />}
      {f?.t === "accueil" && <Accueillir p={f.p} points={d.points.accueil ?? []} machines={d.machines} onFermer={fermer} />}
    </div>
  );
}
function Accueillir({ p, points, machines, onFermer }: { p: Gens; points: string[]; machines: Machine[]; onFermer: () => void }) {
  const [ok, setOk] = useState<string[]>(p.accueil?.points ?? []), [mach, setMach] = useState<string[]>(p.accueil?.machines ?? []), [signe, setSigne] = useState<string | null>(null), g = useGestes(onFermer), bascule = (l: string[], v: string) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]), manque = points.filter((x) => !ok.includes(x)).length;
  return <Feuille titre={`Accueillir ${p.prenom}`} aide="Cochez ce que vous venez d'expliquer. Rien n'est noté sur la santé." onFermer={onFermer}>
    <ul className="space-y-2">{points.map((x) => <li key={x}><label className="flex min-h-12 items-center gap-3 rounded-lg border border-border p-3 text-[15px]"><input type="checkbox" className="h-5 w-5 flex-none" checked={ok.includes(x)} onChange={() => setOk((l) => bascule(l, x))} />{x}</label></li>)}</ul>
    <div className="space-y-2"><span className="block text-sm font-medium">Machines que {p.prenom} peut utiliser</span><div className="flex flex-wrap gap-2">{machines.map((m) => <Button key={m.id} type="button" variant={mach.includes(m.id) ? "default" : "outline"} aria-pressed={mach.includes(m.id)} className="h-11" onClick={() => setMach((l) => bascule(l, m.id))}>{m.nom}</Button>)}</div></div>
    <div className="space-y-1"><span className="block text-sm font-medium">Signature de {p.prenom} (facultatif)</span><Signature onChange={setSigne} libelle={`Signature de ${p.prenom}`} /></div>
    <Valider enCours={g.isPending} disabled={!ok.length} onClick={() => g.mutate([{ geste: "accueil", employe_id: p.id, points: ok, machines: mach, signature: signe }])}>{manque ? `Enregistrer, il reste ${manque} point${manque > 1 ? "s" : ""}` : "Enregistrer l'accueil"}</Valider>
  </Feuille>;
}
function FicheMachine({ m, onFermer }: { m?: Machine; onFermer: () => void }) {
  const [v, setV] = useState({ nom: m?.nom ?? "", metier_id: m?.metier_id ?? null as number | null, emplacement: m?.emplacement ?? "", contact: m?.contact ?? "", entretien_jours: m?.entretien_jours ? String(m.entretien_jours) : "", entretien_quoi: m?.entretien_quoi ?? "", sur_autorisation: m?.sur_autorisation ?? true }), g = useGestes(onFermer), change = (x: Partial<typeof v>) => setV((y) => ({ ...y, ...x }));
  return <Feuille titre={m ? m.nom : "Nouvelle machine"} aide="Le contact du dépanneur s'affiche quand elle est à l'arrêt." onFermer={onFermer}>
    <Champ label="Nom"><input className={CHAMP} value={v.nom} maxLength={80} onChange={(e) => change({ nom: e.target.value })} /></Champ>
    <div className="grid grid-cols-2 gap-3"><Champ label="Métier"><ChoixMetier valeur={v.metier_id} onChange={(x) => change({ metier_id: x })} tous="Tout l'atelier" /></Champ><Champ label="Où ?"><input className={CHAMP} value={v.emplacement} maxLength={60} onChange={(e) => change({ emplacement: e.target.value })} /></Champ></div>
    <Champ label="Qui appeler en cas de panne ?"><input className={CHAMP} value={v.contact} maxLength={160} onChange={(e) => change({ contact: e.target.value })} /></Champ>
    <div className="grid grid-cols-2 gap-3"><Champ label="Entretien tous les… jours"><input className={CHAMP} inputMode="numeric" value={v.entretien_jours} onChange={(e) => change({ entretien_jours: e.target.value.replace(/\D/g, "").slice(0, 4) })} placeholder="30" /></Champ><Champ label="Quoi faire ?"><input className={CHAMP} value={v.entretien_quoi} maxLength={200} onChange={(e) => change({ entretien_quoi: e.target.value })} placeholder="Aspirer, graisser" /></Champ></div>
    <label className="flex min-h-11 items-center gap-3 text-[15px]"><input type="checkbox" className="h-5 w-5" checked={v.sur_autorisation} onChange={(e) => change({ sur_autorisation: e.target.checked })} />Réservée aux personnes autorisées</label>
    <Valider enCours={g.isPending} disabled={v.nom.trim().length < 2} onClick={() => g.mutate([{ geste: "machine_fiche", id: m?.id ?? null, ...v, entretien_jours: v.entretien_jours || null }])} />
    {m && <Button variant="ghost" className="h-11" disabled={g.isPending} onClick={() => g.mutate([{ geste: "machine_fiche", id: m.id, retirer: true }])}>Retirer cette machine de la liste</Button>}
  </Feuille>;
}
