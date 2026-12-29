/** L'accueil : ce qui attend, dans l'ordre où ça presse. Le projet, lui, ne voit que ce qu'on lui demande. */
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Etats } from "@/components/heures-equipe/commun";
import { CHAMP } from "@/components/rh/commun";
import { Button } from "@/components/ui/button";
import { euros, eurosCourt, insec, jourCourt, jourFr, n, nature, TACHES, titre, type Accueil, type Manque, type Piece } from "@/lib/compta";
import { Bouton, EtatF, useCompta, useGestes, Vide, Visionneuse } from "./commun";

export type Aller = (vue: string, plus?: { sous?: string; id?: string; chantier?: string }) => void;
export function Aujourdhui({ aller, deposer }: { aller: Aller; deposer: (m?: Manque) => void }) {
  const q = useCompta<Accueil>(["accueil"], "compta_accueil"), a = q.data, c = a?.chiffres, m = a?.moi, prets = a?.taches.find((t) => t.cle === "facturer");
  // À gauche ce qui avance de votre main, à droite ce qu'on attend des autres.
  const presse = (t: Accueil["taches"][number]) => ["facturer", "valider", "emettre", "relancer", "controler", "payer", "lots_payer", "lots_valider"].includes(t.cle);
  const tache = (t: Accueil["taches"][number]) => {
    const d = TACHES[t.cle]; if (!d || !m) return null; const mien = !d.direction || m.direction; return (
      <li key={t.cle} className={`rounded-xl border border-l-4 bg-card p-4 ${t.presse && mien ? "border-l-amber-500" : "border-l-slate-300"} border-border`}>
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><strong className="text-[17px] leading-tight"><span className="tabular-nums">{t.nombre}</span> {d.titre[t.nombre > 1 ? 1 : 0]}</strong>{t.montant !== null && <span className="block text-sm tabular-nums text-muted-foreground">{eurosCourt(t.montant)}{["facturer", "valider", "emettre"].includes(t.cle) ? " HT" : ""}</span>}</div><Button variant={mien && t.presse ? "default" : "outline"} className="h-11 flex-none" onClick={() => aller(d.vue, { sous: d.sous })}>{mien ? d.action : "Voir"}<ArrowRight /></Button></div>
        {t.exemples.length > 0 && <ul className="mt-2 divide-y divide-border">{t.exemples.map((e, i) => <li key={e.id + i} className="flex items-baseline justify-between gap-3 py-1.5 text-sm"><span className="min-w-0"><strong className="font-medium">{e.titre}</strong>{e.detail && <span className="text-muted-foreground"> · {insec(e.detail)}</span>}</span>{e.montant !== null && e.montant !== undefined && <span className="flex-none tabular-nums">{eurosCourt(e.montant)}</span>}</li>)}</ul>}
        {!mien && <p className="mt-1 text-[13px] text-muted-foreground">C'est la direction qui valide.</p>}
      </li>);
  };
  return (
    <Etats chargement={q.isLoading} erreur={q.error as Error | null}>
      {a && m && <div className="space-y-5">
        <AMoi a={a} deposer={deposer} />
        {c && <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Chiffre nom="À encaisser" valeur={c.encaisser} sous={n(c.factures, "facture émise", "factures émises")} onClick={() => aller("factures", { sous: "suivre" })} /><Chiffre nom="En retard" valeur={c.retard} alerte={c.retard > 0} sous={c.en_retard ? n(c.en_retard, "client à suivre", "factures à suivre") : "Personne n'est en retard"} onClick={() => aller("factures", { sous: "retard" })} />
          <Chiffre nom="Prêt à facturer, HT" valeur={prets?.montant ?? 0} sous={prets ? n(prets.nombre, "facture à préparer", "factures à préparer") : "Tout est préparé"} onClick={() => aller("factures", { sous: "preparer" })} /><Chiffre nom="À payer d'ici 30 jours" valeur={c.payer} sous={c.payer_retard > 0 ? `dont ${eurosCourt(c.payer_retard)} en retard` : n(c.a_payer, "facture reçue", "factures reçues")} onClick={() => aller("achats", { sous: "payer" })} />
        </dl>}
        {m.gere && (a.taches.length ? <div className="grid items-start gap-5 lg:grid-cols-2">
          <section aria-label="À faire" className="space-y-3"><h2 className="text-lg font-semibold">À faire</h2><ul className="space-y-3">{a.taches.filter(presse).map(tache)}</ul></section>
          <div className="space-y-5"><Semaines s={a.semaines} />{a.taches.some((t) => !presse(t)) && <section aria-label="À suivre" className="space-y-3"><h2 className="text-lg font-semibold">À suivre</h2><ul className="space-y-3">{a.taches.filter((t) => !presse(t)).map(tache)}</ul></section>}</div>
        </div> : <><Vide>Rien n'attend. Les prochaines factures arriveront ici toutes seules : à la signature, à la livraison, et quand un fournisseur est déposé.</Vide><Semaines s={a.semaines} /></>)}
        {!m.gere && <MesFactures a={a} aller={aller} />}
      </div>}
    </Etats>
  );
}
const Chiffre = ({ nom, valeur, sous, alerte, onClick }: { nom: string; valeur: number; sous: string; alerte?: boolean; onClick: () => void }) => (
  <div className={`relative rounded-xl border bg-card p-4 hover:border-primary ${alerte ? "border-red-500/60" : "border-border"}`}><dt className="text-sm text-muted-foreground"><button type="button" onClick={onClick} className="text-left after:absolute after:inset-0 after:content-['']">{nom}</button></dt><dd className={`text-[22px] font-bold leading-tight tabular-nums sm:text-[28px] ${alerte ? "text-red-700" : ""}`}>{euros(valeur, false)}</dd><dd className="text-[13px] text-muted-foreground">{sous}</dd></div>
);
/** Ce qu'on me demande : dire si une facture se paie, retrouver un papier, répondre sur une note de frais. */
function AMoi({ a, deposer }: { a: Accueil; deposer: (m?: Manque) => void }) {
  const { accords, manques } = a.a_moi; if (!accords.length && !manques.length) return a.moi.gere ? null : <Vide>Personne n'attend votre réponse.</Vide>;
  return <section aria-label="On attend votre réponse" className="space-y-3"><h2 className="text-lg font-semibold">On attend votre réponse</h2><ul className="grid gap-3 lg:grid-cols-2">{accords.map((p) => <Accord key={p.id} p={p} />)}{manques.map((m) => <LigneManque key={m.id} m={m} deposer={deposer} />)}</ul></section>;
}
export function Accord({ p }: { p: Piece }) {
  const g = useGestes(), [non, setNon] = useState(false), [t, setT] = useState(""), [voir, setVoir] = useState(false), e = p.ecart;
  return (
    <li className="space-y-3 rounded-xl border border-l-4 border-border border-l-sky-600 bg-card p-4">
      <div className="flex items-start justify-between gap-3"><div className="min-w-0"><strong className="text-[17px]">{p.fournisseur.nom}</strong><span className="block text-sm text-muted-foreground">{p.chantiers.map(titre).join(", ") || "Sans chantier"}{p.objet ? ` · ${p.objet}` : ""}</span></div><strong className="flex-none text-[17px] tabular-nums">{euros(p.ht)} HT</strong></div>
      <p className="text-[15px]">Facture {p.numero ?? "sans numéro"} du {jourFr(p.le)}{p.echeance ? `, à payer le ${jourFr(p.echeance)}` : ""}. {e ? (e.ht > 0.01 ? <strong className="text-amber-900">{euros(e.ht)} de plus que la commande.</strong> : "Elle correspond à la commande.") : "Aucune commande n'est enregistrée en face."}</p>
      {p.accord?.mot && <p className="rounded-lg bg-muted px-3 py-2 text-[15px]"><span className="text-muted-foreground">{p.accord.demande_par ?? "La comptabilité"} :</span> {insec(p.accord.mot)}</p>}
      {p.fichier && <button type="button" aria-expanded={voir} className="min-h-11 text-sm underline" onClick={() => setVoir((v) => !v)}>{voir ? "Cacher la facture" : "Voir la facture"}</button>}{voir && <Visionneuse genre="piece" id={p.id} haut="max-h-[60dvh]" />}
      {non ? <div className="space-y-2"><textarea aria-label="Pourquoi ne pas la payer" autoFocus className={`${CHAMP} h-auto min-h-20 py-2`} maxLength={500} value={t} onChange={(x) => setT(x.target.value)} placeholder="Ce qui ne va pas : prix, quantité, livraison…" /><div className="flex flex-wrap gap-2"><Bouton variant="outline" onClick={() => setNon(false)}>Retour</Bouton><Bouton enCours={g.isPending} disabled={!t.trim()} onClick={() => g.mutate([{ geste: "accord_repondre", id: p.id, ok: false, texte: t }])}>Ne pas la payer</Bouton></div></div>
        : <div className="grid grid-cols-2 gap-2"><Bouton enCours={g.isPending} onClick={() => g.mutate([{ geste: "accord_repondre", id: p.id, ok: true }])}>Bon à payer</Bouton><Bouton variant="outline" onClick={() => setNon(true)}>Non, il y a un problème</Bouton></div>}
    </li>
  );
}
export function LigneManque({ m, deposer, suivi }: { m: Manque; deposer?: (m: Manque) => void; suivi?: boolean }) {
  const g = useGestes(), [t, setT] = useState(""), [rep, setRep] = useState(false);
  return (
    <li className="space-y-3 rounded-xl border border-l-4 border-border border-l-violet-600 bg-card p-4">
      <div className="flex items-start justify-between gap-3"><div className="min-w-0"><strong className="text-[17px]">{m.texte}</strong><span className="block text-sm text-muted-foreground">{[m.fournisseur, m.achat_le && `le ${jourFr(m.achat_le)}`, m.affaire && titre(m.affaire)].filter(Boolean).join(" · ")}</span></div>{m.montant !== null && <strong className="flex-none tabular-nums">{euros(m.montant)}</strong>}</div>
      <p className="text-sm text-muted-foreground">{suivi ? `Demandé à ${m.a.nom}` : `Demandé par ${m.par ?? "la comptabilité"}`}{m.jours > 0 ? `, il y a ${n(m.jours, "jour")}` : ", aujourd'hui"}.{m.reponse ? ` Réponse : ${m.reponse}` : ""}</p>
      {rep ? <div className="flex flex-wrap gap-2"><input aria-label="Votre réponse" autoFocus className={`${CHAMP} sm:flex-1`} maxLength={500} value={t} onChange={(e) => setT(e.target.value)} /><Bouton enCours={g.isPending} disabled={!t.trim()} onClick={() => g.mutate([{ geste: "manque_repondre", id: m.id, texte: t }], { onSuccess: () => setRep(false) })}>Envoyer</Bouton></div>
        : <div className="flex flex-wrap gap-2">{deposer && <Bouton onClick={() => deposer(m)}>Déposer le papier</Bouton>}{m.a_moi && <Bouton variant="outline" onClick={() => setRep(true)}>Je ne l'ai pas</Bouton>}{suivi && <><Bouton variant="outline" enCours={g.isPending} onClick={() => g.mutate([{ geste: "manque_rappeler", id: m.id }])}>Rappeler</Bouton><Bouton variant="ghost" onClick={() => g.mutate([{ geste: "manque_repondre", id: m.id, statut: "sans_suite" }])}>Sans suite</Bouton></>}</div>}
    </li>
  );
}
function MesFactures({ a, aller }: { a: Accueil; aller: Aller }) {
  if (!a.mes_factures.length) return null;
  return <section aria-label="Vos clients" className="space-y-3"><h2 className="text-lg font-semibold">Vos clients</h2><ul className="divide-y divide-border rounded-xl border border-border bg-card">{a.mes_factures.map((f) => <li key={f.id}><button type="button" className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-accent" onClick={() => aller("chantiers", { chantier: f.affaire.id })}><span className="min-w-0"><strong className="font-medium">{titre(f.affaire)}</strong><span className="block text-sm text-muted-foreground">{nature(f)} · {f.client.nom}{f.etat === "payee" ? "" : ` · pour le ${jourCourt(f.echeance, a.aujourdhui)}`}</span></span><span className="flex-none text-right"><span className="block tabular-nums">{euros(f.etat === "payee" ? f.ttc : f.reste)}</span><EtatF etat={f.etat} plus={f.retard ? `${f.retard} j` : undefined} /></span></button></li>)}</ul></section>;
}
/** Huit semaines, deux barres : ce qui rentre, ce qui sort. D'après les seules factures connues ici, donc sans le solde de la banque ni les salaires. */
function Semaines({ s }: { s: Accueil["semaines"] }) {
  const [vu, setVu] = useState<number | null>(null), max = Math.max(1, ...s.flatMap((x) => [x.entrees, x.sorties])), H = 150, h = (v: number) => (v > 0 ? Math.max(3, (v / max) * H) : 0), t = s.reduce((a, x) => ({ e: a.e + x.entrees, o: a.o + x.sorties }), { e: 0, o: 0 }), x = vu === null ? null : s[vu];
  if (!s.length) return null;
  return (
    <section aria-label="Ce qui rentre et ce qui sort" className="space-y-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-lg font-semibold">Les huit prochaines semaines</h2>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm"><span className="flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 rounded-sm bg-su-bleu" />Rentrées {eurosCourt(t.e)}</span><span className="flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 rounded-sm bg-su-orange" />Sorties {eurosCourt(t.o)}</span></div>
      <p className="min-h-10 text-sm" aria-live="polite">{x ? <>Semaine du {jourFr(x.du)} : <strong className="tabular-nums">{euros(x.entrees)}</strong> à recevoir, <strong className="tabular-nums">{euros(x.sorties)}</strong> à payer.</> : <span className="text-muted-foreground">Touchez une semaine pour lire ses montants.</span>}</p>
      <div className="grid grid-cols-8 items-end gap-1.5" onMouseLeave={() => setVu(null)}>{s.map((w, i) => (
        <button key={w.du} type="button" aria-label={`Semaine du ${jourFr(w.du)} : ${euros(w.entrees)} à recevoir, ${euros(w.sorties)} à payer`} className={`flex flex-col items-center gap-1 rounded-md pb-1 pt-2 ${vu === i ? "bg-muted" : ""}`} onMouseEnter={() => setVu(i)} onFocus={() => setVu(i)} onClick={() => setVu(i)}>
          <span className="flex items-end justify-center gap-[2px] border-b border-border" style={{ height: H + 2, width: "100%" }}><span className="w-[38%] max-w-4 rounded-t bg-su-bleu" style={{ height: h(w.entrees) }} /><span className="w-[38%] max-w-4 rounded-t bg-su-orange" style={{ height: h(w.sorties) }} /></span><span className="text-[11px] tabular-nums text-muted-foreground">{jourCourt(w.du)}</span>
        </button>))}</div>
      <p className="text-[13px] text-muted-foreground">D'après les factures connues ici ; ce qui est en retard compte dans la première semaine. Ni le solde de la banque, ni les salaires, ni les charges.</p>
      <details className="text-sm"><summary className="flex min-h-11 cursor-pointer items-center underline">Lire en tableau</summary><table className="w-full tabular-nums"><thead><tr className="text-left text-muted-foreground"><th className="py-1 font-medium">Semaine du</th><th className="text-right font-medium">Rentrées</th><th className="text-right font-medium">Sorties</th></tr></thead><tbody>{s.map((w) => <tr key={w.du} className="border-t border-border"><td className="py-1">{jourFr(w.du)}</td><td className="text-right">{eurosCourt(w.entrees)}</td><td className="text-right">{eurosCourt(w.sorties)}</td></tr>)}</tbody></table></details>
    </section>
  );
}
