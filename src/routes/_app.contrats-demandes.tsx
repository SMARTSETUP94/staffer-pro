/** Pour les chefs : demander un contrat, et voir qui n'en a pas dans les deux semaines à venir. Aucun taux ici. */
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { requireCapability } from "@/lib/capability-guard";
import { aujourdhuiParisIso } from "@/lib/heures-equipe";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Etats } from "@/components/heures-equipe/commun";
import { Carte, Pastille, PastilleStatut, rpcRh, useActionRh, useRh } from "@/components/rh/commun";
import { useAnnuaire } from "@/components/rh/NouveauContrat";
import { SaisieContrat, type Saisie } from "@/components/rh/SaisieContrat";
import { libelleChantiers, lireDemande, periode, type Chantier, type EtatJour } from "@/lib/rh";

type D = { demandes: { id: string; personne: string; du: string; au: string; chantiers: Chantier[]; mot: string | null; statut: "a_traiter" | "faite" | "refusee"; reponse: string | null; par: string | null; contrat: EtatJour | null }[]; prevus: { employe_id: string; personne: string; du: string; au: string; jours: number; chantiers: Chantier[]; etat: EtatJour }[] };
export const Route = createFileRoute("/_app/contrats-demandes")({
  beforeLoad: () => requireCapability("action.validate_hours"),
  head: () => ({ meta: [{ title: "Demander un contrat — Setup Paris" }] }),
  component: Demandes,
});
const VIDE: Saisie = { personnes: [], du: "", au: "", chantiers: [], mot: "" };
function Demandes() {
  const q = useRh<D>(["demandes"], "rh_demandes_lire", {}), a = useAnnuaire(), action = useActionRh(), [s, setS] = useState<Saisie>(VIDE);
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      <PageHeader eyebrow="Équipes" title="Demander un contrat" description="Une personne posée au planning est déjà proposée à la RH : inutile de la demander." />
      <Carte titre="Pour qui, quand, sur quoi">
        <SaisieContrat annuaire={a.data} valeur={s} onChange={setS} avecMot lire={(t) => lireDemande(t, a.data?.personnes ?? [], a.data?.chantiers ?? [], aujourdhuiParisIso())} />
        <Button className="h-11" disabled={!s.personnes.length || !s.du || !s.au || !s.chantiers.length || action.isPending} onClick={() => action.mutate({ faire: () => rpcRh("rh_demander", { _lignes: s.personnes.map((employe_id) => ({ employe_id, du: s.du, au: s.au, chantiers: s.chantiers, mot: s.mot })) }), ok: "Demande envoyée à la RH.", apres: () => setS(VIDE) })}>{s.personnes.length > 1 ? `Demander ${s.personnes.length} contrats` : "Demander le contrat"}</Button>
      </Carte>
      <Etats chargement={q.isLoading} erreur={q.error as Error | null}>{q.data && (<>
        <Carte titre="Prévus dans les deux semaines">{q.data.prevus.length ? <ul className="divide-y divide-border">{q.data.prevus.map((p) => <li key={p.employe_id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div className="min-w-0 flex-1 basis-56"><span className="block font-semibold">{p.personne}</span><span className="block text-sm text-muted-foreground">{periode(p.du, p.au)} · {libelleChantiers(p.chantiers)}</span></div><PastilleStatut statut={p.etat} /></li>)}</ul> : <p className="text-sm text-muted-foreground">Aucun intermittent au planning.</p>}</Carte>
        {q.data.demandes.length > 0 && <Carte titre="Demandes">{<ul className="divide-y divide-border">{q.data.demandes.map((d) => <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div className="min-w-0 flex-1 basis-56"><span className="block font-semibold">{d.personne}</span><span className="block text-sm text-muted-foreground">{periode(d.du, d.au)} · {libelleChantiers(d.chantiers)}{d.par && ` · ${d.par}`}</span>{d.reponse && <span className="block text-sm">RH : {d.reponse}</span>}</div>{d.contrat ? <PastilleStatut statut={d.contrat} /> : <Pastille ton={d.statut === "refusee" ? "alerte" : "attente"}>{d.statut === "refusee" ? "Refusée" : "Chez la RH"}</Pastille>}</li>)}</ul>}</Carte>}
      </>)}</Etats>
    </div>
  );
}
