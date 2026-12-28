/** La journée du chef d'atelier : ce qu'il faut régler, qui fait quoi, ce qui est arrivé, ce qui part. */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { MessageSquareText, Mic, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Etats, NavigationJour } from "@/components/heures-equipe/commun";
import { Carte, copier } from "@/components/rh/commun";
import { ajouterJours } from "@/lib/dispos";
import { dateCourte, jourLong, pluriel } from "@/lib/heures-equipe";
import { aRegler, arriveChezMoi, departTexte, heureLue, insec, metiersVus, pointDuMatin, quand, titreChantier, toutFini, urgence, versMetier, type ARegler, type Journee } from "@/lib/mon-atelier";
import { Barre, Feuille, trier, TONS_URGENCE, useAtelier, useGestes } from "./commun";
import { FeuilleControle } from "./Controle";
import { Equipe, FeuilleRemplacer } from "./Equipe";
import { FeuilleCommander, FeuilleLancer, FeuilleMachine, FeuillePrevenir, FeuilleRecevoir, FeuilleRepondre } from "./feuilles";
import { Raconter } from "./Raconter";

const VERBES: Record<ARegler["faire"]["type"], string> = { repondre: "Répondre", voir: "Voir", commander: "Commander", recevoir: "Arrivé ?", machine: "Changer", entretien: "C'est fait", controler: "Contrôler", clore: "Répondre", date: "Demander", lancer: "Lancer", remplacer: "Remplacer", equipe: "Placer", heures: "Ouvrir", semaine: "Voir", vu: "Voir" };
export function Aujourdhui({ jour, choix, aller, onJour }: { jour: string | null; choix: number | "tous" | null; aller: (vue: "pieces" | "matieres" | "machines" | "semaine", chantier?: string) => void; onJour: (j: string | null) => void }) {
  const q = useAtelier<Journee>(["jour", jour ?? "auj"], "atelier_jour", jour ? { _jour: jour } : {}), j = q.data, [f, setF] = useState<ARegler["faire"] | null>(null), [tout, setTout] = useState(false), [point, setPoint] = useState(false), [tour, setTour] = useState(false), g = useGestes();
  if (!j) return <Etats chargement={q.isLoading} erreur={q.error as Error | null}>{null}</Etats>;
  const metiers = metiersVus(j.moi, choix), items = aRegler(j, metiers), vus = tout ? items : items.slice(0, 6), arr = arriveChezMoi(j.chantiers, metiers), c = (id: string) => j.chantiers.find((x) => x.id === id);
  const partent = trier(j.chantiers).filter((x) => (x.ouvres !== null && x.ouvres >= 0 && x.ouvres <= 10) || (x.priorite && (x.ouvres ?? 0) >= 0)), fermer = () => setF(null), texte = point ? pointDuMatin(j, metiers) : "";
  const agir = (x: ARegler) => {
    if (x.faire.type === "voir") return aller("pieces", x.faire.chantier); if (x.faire.type === "semaine") return aller("semaine");
    if (x.faire.type === "equipe") return document.getElementById("equipe")?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (x.faire.type === "entretien") return g.mutate([{ geste: "entretien", id: x.faire.machine.id }]); setF(x.faire);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <NavigationJour libelle={j.jour === j.aujourdhui ? `Aujourd'hui, ${jourLong(j.jour)}` : jourLong(j.jour)} precedent="Jour précédent" suivant="Jour suivant" onAvant={() => onJour(ajouterJours(j.jour, -1))} onApres={() => onJour(ajouterJours(j.jour, 1))} />
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">{j.jour !== j.aujourdhui && <Button variant="outline" className="h-12 flex-1" onClick={() => onJour(null)}>Aujourd'hui</Button>}<Button variant="outline" className="h-12 flex-1" onClick={() => setPoint(true)}><MessageSquareText aria-hidden="true" />Point du matin</Button>{j.moi.staffer && <Button className="h-12 flex-1" onClick={() => setTour(true)}><Mic aria-hidden="true" />Raconter mon tour</Button>}</div>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Carte titre={items.length ? `À régler (${items.length})` : "À régler"}>
            {!items.length && <p className="rounded-lg bg-emerald-500/10 p-3 text-[15px]">Rien ne bloque et rien ne presse.</p>}
            <ul className="space-y-2">{vus.map((x) => <li key={x.cle} className={`flex items-center gap-3 rounded-lg border border-l-4 border-border p-3 ${TONS_URGENCE[x.ton]}`}><span className="min-w-0 flex-1"><strong className="block text-[15px] leading-snug">{insec(x.phrase)}</strong>{x.detail && <span className="block text-sm text-muted-foreground">{insec(x.detail)}</span>}</span>
              {x.faire.type === "heures" ? <Button asChild variant="outline" className="h-11"><Link to="/heures-equipe">Valider</Link></Button> : <Button variant="outline" className="h-11" disabled={g.isPending} aria-label={`${VERBES[x.faire.type]} : ${x.phrase}`} onClick={() => agir(x)}>{VERBES[x.faire.type]}</Button>}</li>)}</ul>
            {items.length > 6 && <Button variant="ghost" className="h-11 w-full" onClick={() => setTout(!tout)}>{tout ? "Réduire" : items.length === 7 ? "Voir l'autre" : `Voir les ${items.length - 6} autres`}</Button>}
          </Carte>
          <Carte titre="Prêt chez vous">
            {!arr.length && <p className="text-sm text-muted-foreground">Aucune pièce n'attend {metiers.length === 1 ? versMetier(metiers[0]!) : "dans ces métiers"}.</p>}
            <ul className="space-y-2">{arr.slice(0, 8).map((a) => <li key={a.chantier.id + a.metier_id}><button type="button" className={`w-full rounded-lg border border-l-4 border-border p-3 text-left hover:border-primary ${TONS_URGENCE[urgence(a.chantier, [a.metier_id])]}`} onClick={() => aller("pieces", a.chantier.id)}><strong className="block text-[15px]">{titreChantier(a.chantier)}</strong><span className="text-sm">{pluriel(a.pretes, "pièce")} {versMetier(a.metier_id)}{a.reste > a.pretes ? `, ${a.reste - a.pretes} à venir` : ""}. {departTexte(a.chantier, j.aujourdhui).replace(/^./, (x) => x.toUpperCase())}{a.arrivee ? `, arrivé${a.pretes > 1 ? "es" : "e"} ${a.arrivee.slice(0, 10) === j.aujourdhui ? "aujourd'hui" : `le ${dateCourte(a.arrivee)}`}` : ""}</span></button></li>)}</ul>
          </Carte>
        </div>
        <div className="space-y-4">
          <Equipe j={j} metiers={metiers} />
          <Carte titre="Ce qui part dans les dix jours">
            {!partent.length && <p className="text-sm text-muted-foreground">Aucun départ prévu.</p>}
            <ul className="space-y-3">{partent.map((x) => <li key={x.id} className={`space-y-2 rounded-lg border border-l-4 border-border p-3 ${TONS_URGENCE[urgence(x)]}`}><div className="flex flex-wrap items-start justify-between gap-2"><button type="button" className="min-h-11 text-left" onClick={() => aller("pieces", x.id)}><strong className="block text-[15px] underline">{titreChantier(x)}</strong><span className="text-sm text-muted-foreground">{x.priorite && <strong className="text-foreground">Passe devant, </strong>}{departTexte(x, j.aujourdhui)}{x.zone ? `, rangé ${x.zone}` : ""}</span></button>
              {j.moi.staffer && ((x.ouvres !== null && x.ouvres <= 3) || toutFini(x)) && <Button variant={x.controle?.resultat === "bon" ? "ghost" : "outline"} className="h-11" onClick={() => setF({ type: "controler", chantier: x.id })}>{x.controle?.resultat === "bon" ? "Contrôlé, bon" : "Contrôler"}</Button>}</div>
              <ul className="space-y-1">{x.metiers.map((m) => <Barre key={m.metier_id} m={m} mien={metiers.includes(m.metier_id)} />)}</ul></li>)}</ul>
          </Carte>
          <Carte titre="Ce qui arrive" actions={<Button variant="outline" className="h-11" onClick={() => aller("matieres")}>Toutes les matières</Button>}>
            {!j.arrivages.length && !j.matieres.some((m) => m.statut === "commande") && <p className="text-sm text-muted-foreground">Rien d'annoncé cette semaine.</p>}
            <ul className="space-y-1 text-[15px]">{j.matieres.filter((m) => m.statut === "commande").map((m) => <li key={m.id} className="flex items-center justify-between gap-2"><span>{m.texte}{m.affaire ? ` (${m.affaire.numero})` : ""} : {m.promis_le ? quand(m.promis_le, j.aujourdhui) : "sans date"}</span><Button variant="outline" className="h-11" aria-label={`Arrivé : ${m.texte}`} onClick={() => setF({ type: "recevoir", ligne: m })}>Arrivé</Button></li>)}{j.arrivages.map((a) => <li key={a.id}>{a.contenu ?? "Livraison"} ({a.numero}) : {quand(a.le, j.aujourdhui)}{a.heure ? ` à ${heureLue(a.heure)}` : ""}</li>)}</ul>
          </Carte>
        </div>
      </div>
      {f?.type === "repondre" && <FeuilleRepondre b={f.signalement} onFermer={fermer} />}
      {f?.type === "commander" && <FeuilleCommander ligne={f.ligne} aujourdhui={j.aujourdhui} onFermer={fermer} />}
      {f?.type === "recevoir" && <FeuilleRecevoir ligne={f.ligne} chantiers={j.chantiers} onFermer={fermer} />}
      {f?.type === "remplacer" && <FeuilleRemplacer p={f.personne} j={j} metiers={metiers} onFermer={fermer} />}
      {f?.type === "machine" && <FeuilleMachine machine={f.machine} aujourdhui={j.aujourdhui} onFermer={fermer} />}
      {f?.type === "controler" && c(f.chantier) && <FeuilleControle genre="depart" chantier={c(f.chantier)!} dernier={c(f.chantier)!.controle} onFermer={fermer} />}
      {f?.type === "lancer" && c(f.chantier) && <FeuilleLancer chantier={c(f.chantier)!} metier={j.moi.metiers.find((m) => c(f.chantier)!.metiers.some((x) => x.metier_id === m)) ?? null} aujourdhui={j.aujourdhui} onFermer={fermer} />}
      {f?.type === "date" && c(f.chantier) && <FeuillePrevenir chantier={c(f.chantier)!} metier={null} depart="date" onFermer={fermer} />}
      {f?.type === "clore" && c(f.chantier) && <FeuilleParti titre={titreChantier(c(f.chantier)!)} onParti={() => { g.mutate([{ geste: "clore", affaire_id: f.chantier }]); fermer(); }} onDate={() => setF({ type: "date", chantier: f.chantier })} onFermer={fermer} />}
      {point && <Feuille titre="Le point du matin" aide="À lire à l'équipe, ou à envoyer. Il se refait tout seul chaque jour." onFermer={() => setPoint(false)}><p className="whitespace-pre-line rounded-lg border border-border bg-card p-4 text-[15px] leading-relaxed">{texte}</p><div className="grid grid-cols-2 gap-2"><Button variant="outline" className="h-12" onClick={() => void copier(texte)}>Copier</Button><Button className="h-12" onClick={() => { if (navigator.share) void navigator.share({ text: texte }).catch(() => undefined); else void copier(texte); }}><Share2 aria-hidden="true" />Envoyer</Button></div></Feuille>}
      {tour && <Raconter jour={j.jour} onFermer={() => setTour(false)} />}
    </div>
  );
}
const FeuilleParti = ({ titre, onParti, onDate, onFermer }: { titre: string; onParti: () => void; onDate: () => void; onFermer: () => void }) => (
  <Feuille titre={titre} aide="La date de montage est passée. S'il est parti, il quitte la liste de l'atelier ; rien n'est coché à votre place." onFermer={onFermer}><Button className="h-12 text-base" onClick={onParti}>Il est parti</Button><Button variant="outline" className="h-12 text-base" onClick={onDate}>Demander la nouvelle date</Button></Feuille>
);
