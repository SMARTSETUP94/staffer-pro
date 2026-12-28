/** Qui fait quoi : on touche une personne, on touche un chantier, c'est enregistré. */
import { useState } from "react";
import { Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Etats } from "@/components/heures-equipe/commun";
import { Carte, CHAMP } from "@/components/rh/commun";
import { ajouterJours, lundiDe } from "@/lib/dispos";
import { dateCourte, nomJour, pluriel } from "@/lib/heures-equipe";
import { commeHier, departTexte, joursOuvres, listeNoms, METIERS, nomMetier, titreChantier, urgence, type Chantier, type Journee, type Personne } from "@/lib/mon-atelier";
import { Feuille, trier, TONS_URGENCE, useAtelier, useGestes } from "./commun";

export type Qui = { id: string; origine: "employe" | "dispos"; prenom: string; nom: string; metier_id: number | null; travail?: { affaire_id: string; numero: string }[] };
type Portee = "jour" | "semaine" | "choix";
/** Choisir le chantier d'une ou plusieurs personnes, pour un jour, le reste de la semaine ou des jours choisis. */
export function FeuilleTravail({ qui, equipe, chantiers, jour, metiers, portee: p0 = "jour", onFermer }: { qui: Qui[]; equipe: Qui[]; chantiers: Chantier[]; jour: string; metiers: readonly number[]; portee?: Portee; onFermer: () => void }) {
  const atelier = (m: number | null) => (m !== null && METIERS.some((x) => x.id === m) ? m : null), [choisis, setChoisis] = useState<string[]>(qui.map((q) => q.id)), [metier, setMetier] = useState<number>(atelier(qui[0]?.metier_id ?? null) ?? metiers[0] ?? 1), [portee, setPortee] = useState<Portee>(p0), [garder, setGarder] = useState(false), [cherche, setCherche] = useState("");
  const vendredi = ajouterJours(lundiDe(jour), 4), semaine = joursOuvres(jour, vendredi), [jours, setJours] = useState<string[]>([jour]), g = useGestes(onFermer);
  const tous = [...qui, ...equipe.filter((e) => !qui.some((q) => q.id === e.id))], noms = tous.filter((t) => choisis.includes(t.id)), dates = portee === "jour" ? [jour] : portee === "semaine" ? semaine : jours, occupe = noms.some((n) => n.travail?.length);
  const rien = (c: Chantier) => !c.metiers.some((x) => x.metier_id === metier && x.reste > 0);
  // Ce qui a du travail dans ce métier d'abord, dans l'ordre des départs.
  const visibles = trier(chantiers).filter((c) => (c.ouvres === null || c.ouvres >= 0) && (!cherche.trim() || titreChantier(c).toLowerCase().includes(cherche.trim().toLowerCase()))).sort((a, b) => Number(rien(a)) - Number(rien(b)));
  const personnes = noms.map((n) => ({ id: n.id, origine: n.origine }));
  return (
    <Feuille titre={noms.length ? `${listeNoms(noms.map((n) => n.prenom))} : quel chantier ?` : "Qui ?"} aide="Touchez un chantier : c'est enregistré." onFermer={onFermer}>
      <div role="group" aria-label="Avec qui" className="flex flex-wrap gap-2">{tous.slice(0, 14).map((t) => <Button key={t.id} type="button" size="sm" variant={choisis.includes(t.id) ? "default" : "outline"} aria-pressed={choisis.includes(t.id)} className="h-10" onClick={() => setChoisis((c) => (c.includes(t.id) ? c.filter((x) => x !== t.id) : [...c, t.id]))}>{t.prenom}</Button>)}</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Button type="button" variant={portee === "jour" ? "default" : "outline"} aria-pressed={portee === "jour"} className="h-11 px-2" onClick={() => setPortee("jour")}>{nomJour(jour).replace(/^./, (x) => x.toUpperCase())}</Button>
        {semaine.length > 1 && <Button type="button" variant={portee === "semaine" ? "default" : "outline"} aria-pressed={portee === "semaine"} className="h-11 px-2" onClick={() => setPortee("semaine")}>{jour === lundiDe(jour) ? "Toute la semaine" : "Jusqu'à vendredi"}</Button>}
        <Button type="button" variant={portee === "choix" ? "default" : "outline"} aria-pressed={portee === "choix"} className="h-11 px-2" onClick={() => setPortee("choix")}>D'autres jours</Button>
      </div>
      {portee === "choix" && <div role="group" aria-label="Jours" className="flex flex-wrap gap-2">{joursOuvres(jour, ajouterJours(lundiDe(jour), 11)).map((d) => <Button key={d} type="button" size="sm" variant={jours.includes(d) ? "default" : "outline"} aria-pressed={jours.includes(d)} className="h-10 px-2 tabular-nums" onClick={() => setJours((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d].sort()))}>{nomJour(d).slice(0, 3)} {dateCourte(d)}</Button>)}</div>}
      <div className="grid grid-cols-2 gap-2"><select aria-label="Métier" className={CHAMP} value={metier} onChange={(e) => setMetier(Number(e.target.value))}>{METIERS.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}</select>
        <label className="relative block"><span className="sr-only">Chercher un chantier</span><Search className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" aria-hidden="true" /><input className={`${CHAMP} pl-9`} placeholder="Chercher" value={cherche} onChange={(e) => setCherche(e.target.value)} /></label></div>
      {occupe && <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5" checked={garder} onChange={(e) => setGarder(e.target.checked)} />Garder aussi ce qui était prévu</label>}
      <ul className="space-y-2">{visibles.map((c) => { const m = c.metiers.find((x) => x.metier_id === metier); return <li key={c.id}><button type="button" disabled={g.isPending || !noms.length || !dates.length} className={`w-full rounded-lg border border-l-4 border-border bg-card p-3 text-left hover:border-primary disabled:opacity-60 ${TONS_URGENCE[urgence(c, [metier])]}`} onClick={() => g.mutate([{ geste: "travail", affaire_id: c.id, metier_id: metier, jours: dates, personnes, remplacer: !garder }])}><strong className="block text-[15px]">{titreChantier(c)}</strong><span className="text-sm text-muted-foreground">{departTexte(c, jour)}{m && (m.pretes ?? 0) > 0 ? `, ${pluriel(m.pretes!, "pièce")} prête${m.pretes! > 1 ? "s" : ""}` : m && m.pieces !== null && m.finies === m.pieces ? ", déjà fini dans ce métier" : !m ? ", rien de prévu dans ce métier" : ""}</span></button></li>; })}
        {!visibles.length && <li className="text-sm text-muted-foreground">Aucun chantier ne correspond.</li>}</ul>
      {occupe && <Button type="button" variant="outline" className="h-11" disabled={g.isPending} onClick={() => g.mutate([{ geste: "retirer", personnes, jours: dates }])}>Ne plus rien prévoir</Button>}
    </Feuille>
  );
}

type Libre = { id: string; prenom: string; nom: string; permanent: boolean; total: number; libre: number; pris: number; dernier: string | null };
/** Qui peut venir : ceux qui se disent libres d'abord, puis ceux qui ont travaillé ici récemment. */
export function FeuilleLibres({ metier, du, au, onChoisir, onFermer }: { metier: number; du: string; au: string; onChoisir?: (q: Qui) => void; onFermer: () => void }) {
  const [m, setM] = useState(metier), [a, setA] = useState(du), [b, setB] = useState(au), ok = !!a && !!b && b >= a, q = useAtelier<Libre[]>(["libres", m, a, b], "atelier_libres", { _metier: m, _du: a, _au: b }, ok);
  return (
    <Feuille titre="Qui est libre ?" aide="D'après les disponibilités données sur le téléphone et le planning. Un appel reste utile." onFermer={onFermer}>
      <select aria-label="Métier" className={CHAMP} value={m} onChange={(e) => setM(Number(e.target.value))}>{METIERS.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select>
      <div className="grid grid-cols-2 gap-2"><input type="date" aria-label="Du" className={CHAMP} value={a} onChange={(e) => { setA(e.target.value); if (b < e.target.value) setB(e.target.value); }} /><input type="date" aria-label="Au" className={CHAMP} value={b} min={a} onChange={(e) => setB(e.target.value)} /></div>
      <Etats chargement={q.isLoading} erreur={q.error as Error | null} vide={q.data && !q.data.length ? "Personne de libre dans ce métier." : null}>
        <ul className="space-y-2">{q.data?.map((l) => <li key={l.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3"><span><strong className="block text-[15px]">{l.prenom} {l.nom}</strong><span className="text-sm text-muted-foreground">{l.libre ? `se dit libre ${l.libre === l.total ? (l.total > 1 ? "tous les jours" : "ce jour-là") : `${l.libre} jour${l.libre > 1 ? "s" : ""} sur ${l.total}`}` : "n'a rien dit"}{l.pris ? `, déjà pris ${pluriel(l.pris, "jour")}` : ""}{l.permanent ? ", permanent" : l.dernier ? `, venu le ${dateCourte(l.dernier)}` : ", jamais venu"}</span></span>{onChoisir && <Button variant="outline" className="h-11" onClick={() => onChoisir({ id: l.id, origine: "employe", prenom: l.prenom, nom: l.nom, metier_id: m })}>Prendre</Button>}</li>)}</ul>
      </Etats>
    </Feuille>
  );
}

/** Remplacer un absent : d'abord ceux de l'équipe qui n'ont rien, puis ceux qui se disent libres. */
export function FeuilleRemplacer({ p, j, metiers, onFermer }: { p: Personne; j: Journee; metiers: readonly number[]; onFermer: () => void }) {
  const t = p.travail[0], metier = t?.metier_id ?? p.metier_id ?? metiers[0] ?? 1, q = useAtelier<Libre[]>(["libres", metier, j.jour, j.jour], "atelier_libres", { _metier: metier, _du: j.jour, _au: j.jour }), g = useGestes(onFermer), ici = j.equipe.filter((x) => !x.absent && !x.travail.length && !x.terrain && x.permanent), ailleurs = (q.data ?? []).filter((l) => l.id !== p.id && !l.pris && !ici.some((x) => x.id === l.id)).slice(0, 8);
  if (!t) return null;
  const c = j.chantiers.find((x) => x.id === t.affaire_id), prendre = (id: string, origine: string) => g.mutate([{ geste: "travail", affaire_id: t.affaire_id, metier_id: metier, jours: [j.jour], personnes: [{ id, origine }] }, { geste: "retirer", affaire_id: t.affaire_id, jours: [j.jour], personnes: [{ id: p.id, origine: p.origine }] }]);
  const ligne = (id: string, origine: string, nom: string, sous: string) => <li key={id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3"><span><strong className="block text-[15px]">{nom}</strong><span className="text-sm text-muted-foreground">{sous}</span></span><Button variant="outline" className="h-11" disabled={g.isPending} aria-label={`Prendre ${nom}`} onClick={() => prendre(id, origine)}>Prendre</Button></li>;
  return <Feuille titre={`Remplacer ${p.prenom}`} aide={`${c ? titreChantier(c) : t.numero}, ${nomMetier(metier).toLowerCase()}, aujourd'hui.`} onFermer={onFermer}>
    {ici.length > 0 && <><h3 className="text-sm font-semibold">Déjà là, sans travail prévu</h3><ul className="space-y-2">{ici.map((x) => ligne(x.id, x.origine, `${x.prenom} ${x.nom}`, nomMetier(x.metier_id)))}</ul></>}
    <Etats chargement={q.isLoading} erreur={q.error as Error | null}>{ailleurs.length > 0 && <><h3 className="text-sm font-semibold">À appeler</h3><ul className="space-y-2">{ailleurs.map((l) => ligne(l.id, "employe", `${l.prenom} ${l.nom}`, l.libre ? "se dit libre ce jour-là" : l.dernier ? `venu le ${dateCourte(l.dernier)}` : "n'a rien dit"))}</ul></>}{!ici.length && !ailleurs.length && <p className="text-[15px]">Personne de libre dans ce métier aujourd'hui.</p>}</Etats>
    <Button variant="ghost" className="h-11" disabled={g.isPending} onClick={() => g.mutate([{ geste: "retirer", personnes: [{ id: p.id, origine: p.origine }], jours: [j.jour] }])}>Personne, le travail attendra</Button>
  </Feuille>;
}

const etat = (p: Personne) => (p.absent ? "Absent" : p.terrain ? `Au montage, ${p.terrain.numero}` : null);
export function Equipe({ j, metiers }: { j: Journee; metiers: readonly number[] }) {
  const [qui, setQui] = useState<Qui[] | null>(null), [ajout, setAjout] = useState(false), g = useGestes(), hier = commeHier(j, metiers), nHier = hier.reduce((s, x) => s + (x.personnes as unknown[]).length, 0), ch = new Map(j.chantiers.map((c) => [c.id, c]));
  const eq = j.equipe.filter((p) => metiers.includes(p.metier_id ?? -1) || p.travail.some((t) => metiers.includes(t.metier_id ?? -1))), autres = eq.map((p): Qui => ({ id: p.id, origine: p.origine, prenom: p.prenom, nom: p.nom, metier_id: p.metier_id, travail: p.travail }));
  const groupes = METIERS.filter((m) => metiers.includes(m.id)).map((m) => ({ m, gens: eq.filter((p) => (p.travail.find((t) => metiers.includes(t.metier_id ?? -1))?.metier_id ?? p.metier_id) === m.id) })).filter((x) => x.gens.length), passe = j.jour < j.aujourdhui;
  return (
    <Carte id="equipe" titre="Qui fait quoi" actions={j.moi.staffer && !passe ? <>{nHier > 0 && <Button variant="outline" className="h-11" disabled={g.isPending} onClick={() => g.mutate(hier)}>Comme hier ({nHier})</Button>}<Button variant="outline" className="h-11" onClick={() => setAjout(true)}><UserPlus aria-hidden="true" />Quelqu'un d'autre</Button></> : undefined}>
      {!groupes.length && <p className="text-sm text-muted-foreground">Personne dans ce métier aujourd'hui.</p>}
      {groupes.map(({ m, gens }) => <div key={m.id} className="space-y-2">{groupes.length > 1 && <h3 className="text-sm font-semibold text-muted-foreground">{m.nom}</h3>}
        <ul className="space-y-2">{gens.map((p) => { const e = etat(p), t = p.travail; return <li key={p.id}><button type="button" disabled={!j.moi.staffer || passe || p.absent} className={`flex min-h-14 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left ${p.absent ? "border-border bg-muted text-muted-foreground" : t.length || p.terrain ? "border-border bg-card" : "border-amber-500/60 bg-amber-500/10"}`} onClick={() => setQui([{ id: p.id, origine: p.origine, prenom: p.prenom, nom: p.nom, metier_id: p.metier_id, travail: p.travail }])}>
          <span className="min-w-0 flex-1"><strong className="block text-[15px]">{p.prenom} {p.nom.slice(0, 1)}.{p.apprenti && <span className="ml-1.5 text-xs font-normal text-muted-foreground">apprenti</span>}{!p.permanent && <span className="ml-1.5 text-xs font-normal text-muted-foreground">intermittent</span>}</strong><span className="block text-sm">{e ?? (t.length ? t.map((x) => (ch.has(x.affaire_id) ? titreChantier(ch.get(x.affaire_id)!) : `${x.numero} ${x.nom ?? ""}`)).join(" + ") : p.avant.length ? `Rien de prévu. Hier : ${[...new Set(p.avant.map((x) => x.numero))].join(", ")}` : "Rien de prévu")}</span></span>
          {j.moi.staffer && !passe && !p.absent && <span className="flex-none text-sm font-medium underline">{t.length ? "Changer" : "Placer"}</span>}</button></li>; })}</ul></div>)}
      {qui && <FeuilleTravail qui={qui} equipe={autres.filter((a) => !j.equipe.find((p) => p.id === a.id)?.absent)} chantiers={j.chantiers} jour={j.jour} metiers={metiers} onFermer={() => setQui(null)} />}
      {ajout && <FeuilleLibres metier={metiers[0] ?? 1} du={j.jour} au={j.jour} onFermer={() => setAjout(false)} onChoisir={(q) => { setAjout(false); setQui([q]); }} />}
      {j.renforts.filter((r) => metiers.includes(r.metier_id)).length > 0 && <ul className="space-y-1 border-t border-border pt-3 text-sm">{j.renforts.filter((r) => metiers.includes(r.metier_id)).map((r) => <li key={r.id}><strong>Renfort {r.statut === "trouve" ? "trouvé" : "demandé"}</strong> : {pluriel(r.nombre, "personne")} en {nomMetier(r.metier_id).toLowerCase()}, du {dateCourte(r.du)} au {dateCourte(r.au)}{r.reponse ? `. ${r.reponse}` : ""}</li>)}</ul>}
    </Carte>
  );
}
