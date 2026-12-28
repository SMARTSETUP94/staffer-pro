/** Les pièces d'un chantier : cocher ce qui est fini, dire ce qui bloque, ouvrir le plan. */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, FileText, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Etats } from "@/components/heures-equipe/commun";
import { Carte, Pastille } from "@/components/rh/commun";
import { supabase } from "@/integrations/supabase/client";
import { dateCourte, pluriel } from "@/lib/heures-equipe";
import { departTexte, metiersVus, nomMetier, nomMotif, point, resteDe, titreChantier, versMetier, type Doc, type Journee, type Piece, type PiecesLues } from "@/lib/mon-atelier";
import { Barre, ChoixChantier, Feuille, trier, useAtelier, useGestes } from "./commun";
import { FeuilleControle } from "./Controle";
import { FeuilleBloquee, FeuilleDecocher, FeuilleLancer, FeuilleManque, FeuillePeriode, FeuillePrevenir, FeuilleRanger, FeuilleRefaire, FeuilleRepondre } from "./feuilles";

const ouvrirDoc = async (d: Doc) => { const w = window.open("", "_blank"), { data } = await supabase.storage.from("affaires-photos").createSignedUrl(d.chemin, 3600); if (data?.signedUrl && w) w.location.href = data.signedUrl; else { w?.close(); toast.error("Ce document ne s'ouvre pas."); } };
const Docs = ({ docs }: { docs: Doc[] }) => <span className="flex flex-wrap gap-2">{docs.map((d) => <Button key={d.chemin} type="button" variant="outline" size="sm" className="h-10 max-w-full" onClick={() => void ouvrirDoc(d)}><FileText aria-hidden="true" /><span className="truncate">{d.usage === "plan" ? "Plan" : d.usage === "photo" ? "Photo" : "Document"} : {d.nom}</span></Button>)}</span>;
type F = { t: "bloquee" | "manque" | "refaire" | "menu"; p: Piece } | { t: "decocher"; p: Piece; m: number } | { t: "debloquer"; p: Piece } | { t: "lancer" | "ranger" | "prevenir" | "depart" | "revue" | "clore" | "tout" | "periode" };
export function Pieces({ chantier, choix, onChantier }: { chantier: string | null; choix: number | "tous" | null; onChantier: (id: string | null) => void }) {
  const jq = useAtelier<Journee>(["jour", "auj"], "atelier_jour", {}), j = jq.data, [seul, setSeul] = useState(true), [plus, setPlus] = useState(false), [f, setF] = useState<F | null>(null), g = useGestes(), gf = useGestes(undefined, ([x]) => ({ label: "Annuler", onClick: () => g.mutate([{ geste: "rouvrir", piece_id: x.piece_id, metier_id: x.metier_id, annuler: true }]) }));
  const liste = j ? trier(j.chantiers) : [], miensJ = j ? metiersVus(j.moi, choix) : [], c = liste.find((x) => x.id === chantier) ?? (chantier ? undefined : (liste.find((x) => resteDe(x, miensJ) > 0) ?? liste[0])), q = useAtelier<PiecesLues>(["pieces", c?.id], "atelier_pieces", { _affaire: c?.id }, !!c), d = q.data;
  if (!j) return <Etats chargement={jq.isLoading} erreur={jq.error as Error | null}>{null}</Etats>;
  if (!c) return <Etats chargement={false} erreur={null} vide={liste.length ? "Ce chantier n'est plus dans la liste de l'atelier." : "Aucun chantier signé à fabriquer."}>{null}</Etats>;
  const metiers = metiersVus(j.moi, choix), miens = metiers.filter((m) => d?.finir.includes(m)), aFaire = (p: Piece) => p.metiers.some((m) => metiers.includes(m.metier_id) && !m.fini), concernees = d?.pieces.filter((p) => p.metiers.some((m) => metiers.includes(m.metier_id))) ?? [], vues = (seul ? concernees.filter(aFaire) : (d?.pieces ?? [])).sort((a, b) => Number(!!b.bloquee) - Number(!!a.bloquee) || Number(b.metiers.some((m) => metiers.includes(m.metier_id) && !m.fini && m.prete)) - Number(a.metiers.some((m) => metiers.includes(m.metier_id) && !m.fini && m.prete))), fermer = () => setF(null), chef = j.moi.staffer;
  const finir = (p: Piece, m: number) => gf.mutate([{ geste: "fini", piece_id: p.id, metier_id: m }]);
  const restants = miens.map((m) => ({ m, n: d?.pieces.filter((p) => p.metiers.some((x) => x.metier_id === m && !x.fini)).length ?? 0 })).filter((x) => x.n > 1);
  return (
    <div className="space-y-4">
      <ChoixChantier valeur={c.id} chantiers={liste} onChange={onChantier} />
      <Carte titre={titreChantier(c)}>
        <p className="text-[15px]">{c.priorite && <span className="mr-2"><Pastille ton="orange">Passe devant</Pastille></span>}<strong>{departTexte(c, j.aujourdhui).replace(/^./, (x) => x.toUpperCase())}</strong>{c.ouvres !== null && c.ouvres > 2 ? `, dans ${pluriel(c.ouvres, "jour")} de travail` : ""}{c.chef_projet ? `. Chef de projet : ${c.chef_projet}` : ". Pas de chef de projet noté"}{c.zone ? `. Rangé : ${c.zone}` : ""}.</p>
        {c.note && <p className="rounded-lg bg-amber-500/15 p-3 text-[15px]">{c.note}</p>}
        {c.metiers.some((m) => m.debut && metiers.includes(m.metier_id)) && <p className="text-sm text-muted-foreground">{c.metiers.filter((m) => m.debut && metiers.includes(m.metier_id)).map((m) => `${nomMetier(m.metier_id)} du ${dateCourte(m.debut!)} au ${dateCourte(m.fin!)}`).join(", ")}.</p>}
        <ul className="space-y-1.5">{c.metiers.map((m) => <Barre key={m.metier_id} m={m} mien={metiers.includes(m.metier_id)} />)}</ul>
        <div className="flex flex-wrap gap-2">
          {chef && (c.source === "devis" || (!c.lance_le && !c.metiers.some((m) => (m.finies ?? 0) > 0))) && <Button className="h-11" onClick={() => setF({ t: "lancer" })}>{c.source === "devis" ? "Créer les pièces et lancer" : "Lancer"}</Button>}
          <Button variant="outline" className="h-11" onClick={() => setF({ t: "prevenir" })}>Prévenir le projet</Button>
          {chef && <Button variant="outline" className="h-11" onClick={() => setF({ t: "depart" })}>Contrôle avant départ{c.controle ? ` (${c.controle.resultat === "bon" ? "bon" : "à reprendre"})` : ""}</Button>}
          <Button variant="ghost" className="h-11 underline" aria-expanded={plus} onClick={() => setPlus(!plus)}>{plus ? "Moins de gestes" : "Autres gestes"}</Button>
          {plus && <>{chef && <><Button variant="outline" className="h-11" disabled={g.isPending} aria-pressed={c.priorite} onClick={() => g.mutate([{ geste: "priorite", affaire_id: c.id, valeur: !c.priorite }])}>{c.priorite ? "Ne passe plus devant" : "Passe devant"}</Button><Button variant="outline" className="h-11" onClick={() => setF({ t: "periode" })}>Période</Button><Button variant="outline" className="h-11" onClick={() => setF({ t: "ranger" })}>Rangement et note</Button><Button variant="outline" className="h-11" onClick={() => setF({ t: "revue" })}>Revue de plan{c.revue ? ` (${c.revue.resultat === "bon" ? "bonne" : "à reprendre"})` : ""}</Button><Button variant="outline" className="h-11" onClick={() => setF({ t: "clore" })}>Fini pour l'atelier</Button></>}
            <Button asChild variant="outline" className="h-11"><Link to="/affaires/$affaireId" params={{ affaireId: c.id }}>Fiche du chantier</Link></Button></>}
        </div>
        {d && d.documents.length > 0 && <Docs docs={d.documents} />}
      </Carte>
      <Etats chargement={q.isLoading} erreur={q.error as Error | null}>
        {d && !d.pieces.length && <p className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-[15px]">Pas encore de pièces sur ce chantier. « Créer les pièces et lancer » les reprend du devis signé.</p>}
        {d && d.pieces.length > 0 && <>
          <div className="flex flex-wrap items-center justify-between gap-2"><div role="group" aria-label="Pièces affichées" className="flex gap-2"><Button variant={seul ? "default" : "outline"} aria-pressed={seul} className="h-11" onClick={() => setSeul(true)}>À faire chez moi ({concernees.filter(aFaire).length})</Button><Button variant={seul ? "outline" : "default"} aria-pressed={!seul} className="h-11" onClick={() => setSeul(false)}>Toutes ({d.pieces.length})</Button></div>{restants.length > 0 && <Button variant="outline" className="h-11" onClick={() => setF({ t: "tout" })}>Tout est fini</Button>}</div>
          {!vues.length && <p className="rounded-xl bg-emerald-500/10 p-4 text-[15px]">Tout est coché {metiers.length === 1 ? versMetier(metiers[0]!) : "dans ces métiers"}.</p>}
          <ul className="grid gap-3 lg:grid-cols-2">{vues.map((p) => { const mm = p.metiers.filter((m) => metiers.includes(m.metier_id)); return (
            <li key={p.id} className={`space-y-2.5 rounded-xl border bg-card p-4 ${p.bloquee ? "border-red-500/60" : "border-border"}`}>
              <div className="flex items-start justify-between gap-2"><span className="min-w-0"><strong className="block text-base leading-snug">{p.nom}{p.quantite > 1 && <span className="ml-1.5 tabular-nums">x {p.quantite}</span>}</strong><span className="block text-sm text-muted-foreground">{[p.code, p.groupe, p.dimensions, p.finition, p.emplacement].filter(Boolean).join(" · ")}</span></span>
                <Button variant="ghost" size="icon" className="h-11 w-11 flex-none" aria-label={`Autres gestes : ${p.nom}`} onClick={() => setF({ t: "menu", p })}><MoreHorizontal /></Button></div>
              {p.note && <p className="text-sm">{p.note}</p>}
              {p.bloquee && <p className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-500/10 p-3 text-sm"><span><strong>{nomMotif(p.bloquee.motif)}</strong>{p.bloquee.note ? ` : ${point(p.bloquee.note)}` : "."} Signalé le {dateCourte(p.bloquee.le)}</span><Button variant="outline" className="h-10" onClick={() => setF({ t: "debloquer", p })}>C'est réglé</Button></p>}
              <p className="flex flex-wrap gap-1.5">{p.metiers.map((m) => <Pastille key={m.metier_id} ton={m.fini ? "ok" : m.prete ? "attente" : "neutre"}>{nomMetier(m.metier_id)}{m.fini ? " : fini" : m.prete ? " : à faire" : " : attend"}</Pastille>)}{p.manques > 0 && <Pastille ton="orange">{pluriel(p.manques, "matière")} à venir</Pastille>}{p.reprises > 0 && <Pastille ton="orange">déjà reprise</Pastille>}</p>
              {p.documents.length > 0 && <Docs docs={p.documents} />}
              {mm.map((m) => m.fini ? <p key={m.metier_id} className="flex items-center justify-between gap-2 text-sm"><span className="flex items-center gap-1.5"><Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />{mm.length > 1 ? `${nomMetier(m.metier_id)} : ` : ""}fini{m.par ? ` par ${m.par.split(" ")[0]}` : ""}{m.le ? ` le ${dateCourte(m.le)}` : ""}</span>{miens.includes(m.metier_id) && <Button variant="ghost" className="h-10 underline" onClick={() => setF({ t: "decocher", p, m: m.metier_id })}>Décocher</Button>}</p>
                : miens.includes(m.metier_id) ? <Button key={m.metier_id} className="h-12 w-full text-base" variant={m.prete ? "default" : "outline"} disabled={g.isPending || gf.isPending} onClick={() => finir(p, m.metier_id)}>{mm.length > 1 ? `Fini ${versMetier(m.metier_id)}` : "Fini"}</Button> : null)}
            </li>); })}</ul>
        </>}
      </Etats>
      {f?.t === "menu" && <Feuille titre={f.p.nom} onFermer={fermer}><Button variant="outline" className="h-12 justify-start text-base" onClick={() => setF({ t: "bloquee", p: f.p })}>Elle est bloquée</Button><Button variant="outline" className="h-12 justify-start text-base" onClick={() => setF({ t: "manque", p: f.p })}>Il manque de la matière</Button>{chef && <Button variant="outline" className="h-12 justify-start text-base" onClick={() => setF({ t: "refaire", p: f.p })}>À refaire ou à réparer</Button>}</Feuille>}
      {f?.t === "bloquee" && <FeuilleBloquee piece={f.p} onFermer={fermer} />}
      {f?.t === "manque" && <FeuilleManque piece={f.p} chantier={c.id} chantiers={liste} metier={miens[0] ?? null} aujourdhui={j.aujourdhui} onFermer={fermer} />}
      {f?.t === "refaire" && <FeuilleRefaire piece={f.p} metiers={metiers} onFermer={fermer} />}
      {f?.t === "decocher" && <FeuilleDecocher piece={f.p} metier={f.m} onFermer={fermer} />}
      {f?.t === "debloquer" && f.p.bloquee && <FeuilleRepondre b={{ ...f.p.bloquee, affaire_id: c.id, numero: c.numero, chantier: c.nom, piece_id: f.p.id, piece: f.p.nom, code: f.p.code, reponse: null, traite_le: null, traite_par: null, metiers: [] }} onFermer={fermer} />}
      {f?.t === "lancer" && <FeuilleLancer chantier={c} metier={j.moi.metiers.find((m) => c.metiers.some((x) => x.metier_id === m)) ?? null} aujourdhui={j.aujourdhui} onFermer={fermer} />}
      {f?.t === "periode" && <FeuillePeriode chantier={c} metier={metiers.find((m) => c.metiers.some((x) => x.metier_id === m)) ?? c.metiers[0]?.metier_id ?? 1} aujourdhui={j.aujourdhui} onFermer={fermer} />}
      {f?.t === "ranger" && <FeuilleRanger chantier={c} onFermer={fermer} />}
      {f?.t === "prevenir" && <FeuillePrevenir chantier={c} metier={miens[0] ?? null} depart={c.depart ? "retard" : "date"} onFermer={fermer} />}
      {(f?.t === "depart" || f?.t === "revue") && <FeuilleControle genre={f.t} chantier={c} dernier={f.t === "depart" ? c.controle : c.revue} onFermer={fermer} />}
      {f?.t === "tout" && <Feuille titre="Tout est fini" aide={`Toutes les pièces de ${titreChantier(c)} seront cochées pour ce métier.`} onFermer={fermer}>{restants.map((x) => <Button key={x.m} className="h-12 text-base" disabled={g.isPending} onClick={() => { g.mutate([{ geste: "fini", affaire_id: c.id, metier_id: x.m }]); fermer(); }}>{nomMetier(x.m)} : cocher les {x.n} lignes</Button>)}</Feuille>}
      {f?.t === "clore" && <Feuille titre="Fini pour l'atelier ?" aide={`${titreChantier(c)} quitte la liste de l'atelier. Rien n'est coché à votre place, et on peut le remettre.`} onFermer={fermer}><Button className="h-12 text-base" disabled={g.isPending} onClick={() => { g.mutate([{ geste: "clore", affaire_id: c.id }]); fermer(); onChantier(null); }}>Oui, il quitte la liste</Button></Feuille>}
    </div>
  );
}
