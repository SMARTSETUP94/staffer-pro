/** Ce qui manque, ce qui est en route, ce qui est arrivé. Le bureau d'études et le chargé d'affaires commandent. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Etats } from "@/components/heures-equipe/commun";
import { Carte, Pastille } from "@/components/rh/commun";
import { dateCourte } from "@/lib/heures-equipe";
import { heureLue, metiersVus, nomMetier, quand, type Arrivage, type Chantier, type Matiere, type Moi } from "@/lib/mon-atelier";
import { useAtelier, useGestes } from "./commun";
import { FeuilleCommander, FeuilleManque, FeuilleRecevoir } from "./feuilles";

type Lu = { aujourdhui: string; moi: Moi; chantiers: Pick<Chantier, "id" | "numero" | "nom" | "depart">[]; lignes: Matiere[]; arrivages: Arrivage[] };
export function Matieres({ choix }: { choix: number | "tous" | null }) {
  const q = useAtelier<Lu>(["matieres"], "atelier_matieres_lire"), d = q.data, [f, setF] = useState<{ t: "manque" | "arrive" } | { t: "commander" | "recevoir"; l: Matiere } | null>(null), g = useGestes(), fermer = () => setF(null);
  if (!d) return <Etats chargement={q.isLoading} erreur={q.error as Error | null}>{null}</Etats>;
  const metiers = metiersVus(d.moi, choix), vues = d.lignes.filter((m) => m.metier_id === null || metiers.includes(m.metier_id) || m.mien || d.moi.commander), demandes = vues.filter((m) => m.statut === "demande").sort((a, b) => Number(b.bloque) - Number(a.bloque) || (a.pour_le ?? "9").localeCompare(b.pour_le ?? "9")), route = vues.filter((m) => m.statut === "commande").sort((a, b) => (a.promis_le ?? "9").localeCompare(b.promis_le ?? "9")), recus = vues.filter((m) => m.statut === "recu").sort((a, b) => (b.recu_le ?? "").localeCompare(a.recu_le ?? "")).slice(0, 15);
  const ligne = (m: Matiere) => <li key={m.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 ${m.bloque && m.statut !== "recu" ? "border-red-500/60" : "border-border"}`}><span className="min-w-0 flex-1 basis-[220px]"><strong className="block text-[15px]">{m.texte}{m.quantite ? `, ${m.quantite}` : ""}</strong><span className="block text-sm text-muted-foreground">{[m.affaire ? m.affaire.numero : "Atelier", m.piece && `« ${m.piece} »`, m.metier_id && nomMetier(m.metier_id).toLowerCase(), m.statut === "demande" && m.pour_le && `pour ${quand(m.pour_le, d.aujourdhui)}`, m.fournisseur, m.par && `demandé par ${m.par.split(" ")[0]}`, m.statut === "recu" && m.recu_le && `reçu le ${dateCourte(m.recu_le)}`, m.place && `rangé ${m.place}`].filter(Boolean).join(", ")}</span>{m.reponse && <span className="block text-sm">{m.reponse}</span>}
      <span className="mt-1 flex flex-wrap gap-1.5">{m.bloque && m.statut !== "recu" && <Pastille ton="alerte">Bloque le travail</Pastille>}{m.etat === "abime" && m.statut === "demande" && <Pastille ton="alerte">Reçu abîmé, à recommander</Pastille>}{m.etat === "partiel" && m.statut === "commande" && <Pastille ton="orange">Reçu en partie</Pastille>}{m.statut === "commande" && <Pastille ton={m.promis_le && m.promis_le < d.aujourdhui ? "alerte" : "attente"}>{m.promis_le ? (m.promis_le < d.aujourdhui ? `En retard, promis le ${dateCourte(m.promis_le)}` : `Arrive ${quand(m.promis_le, d.aujourdhui)}`) : "Commandé, sans date"}</Pastille>}</span></span>
    {m.statut !== "recu" && <span className="flex gap-2">{d.moi.commander && m.statut === "demande" && <Button className="h-11" onClick={() => setF({ t: "commander", l: m })}>Commander</Button>}{m.statut === "commande" && <Button variant={d.moi.commander ? "outline" : "default"} className="h-11" onClick={() => setF({ t: "recevoir", l: m })}>Arrivé</Button>}{m.statut === "commande" && d.moi.commander && <Button variant="ghost" className="h-11" onClick={() => setF({ t: "commander", l: m })}>Changer</Button>}{(m.mien || d.moi.commander) && m.statut === "demande" && <Button variant="ghost" className="h-11" disabled={g.isPending} aria-label={`Annuler : ${m.texte}`} onClick={() => g.mutate([{ geste: "matiere_annuler", id: m.id }])}>Annuler</Button>}</span>}</li>;
  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:flex"><Button className="h-12 text-base" onClick={() => setF({ t: "manque" })}>Il manque quelque chose</Button><Button variant="outline" className="h-12 text-base" onClick={() => setF({ t: "arrive" })}>Quelque chose est arrivé</Button></div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Carte titre={`À commander (${demandes.length})`}>{demandes.length ? <ul className="space-y-2">{demandes.map(ligne)}</ul> : <p className="text-sm text-muted-foreground">Rien à commander.</p>}</Carte>
        <Carte titre={`En route (${route.length + d.arrivages.length})`}>{route.length + d.arrivages.length ? <ul className="space-y-2">{route.map(ligne)}{d.arrivages.map((a) => <li key={a.id} className="rounded-lg border border-border p-3"><strong className="block text-[15px]">{a.contenu ?? "Livraison"}</strong><span className="text-sm text-muted-foreground">{a.numero}, {quand(a.le, d.aujourdhui)}{a.heure ? ` à ${heureLue(a.heure)}` : ""}, au planning logistique</span></li>)}</ul> : <p className="text-sm text-muted-foreground">Aucune livraison annoncée.</p>}</Carte>
        {recus.length > 0 && <Carte titre="Arrivé ces trois dernières semaines"><ul className="space-y-2">{recus.map(ligne)}</ul></Carte>}
      </div>
      {f?.t === "manque" && <FeuilleManque chantiers={d.chantiers} metier={d.moi.metiers.length === 1 ? d.moi.metiers[0]! : null} aujourdhui={d.aujourdhui} onFermer={fermer} />}
      {f?.t === "arrive" && <FeuilleRecevoir chantiers={d.chantiers} onFermer={fermer} />}
      {f?.t === "commander" && <FeuilleCommander ligne={f.l} aujourdhui={d.aujourdhui} onFermer={fermer} />}
      {f?.t === "recevoir" && <FeuilleRecevoir ligne={f.l} chantiers={d.chantiers} onFermer={fermer} />}
    </div>
  );
}
