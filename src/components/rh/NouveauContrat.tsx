/** Un contrat à la main : à partir d'un message collé, ou champ par champ. Sert aussi à répondre à une demande de chef. */
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { aujourdhuiParisIso } from "@/lib/heures-equipe";
import { lireDemande, type Chantier, type DemandeRh, type PersonneTexte } from "@/lib/rh";
import { Carte, rpcRh, useActionRh, useRh } from "./commun";
import { SaisieContrat, type Saisie } from "./SaisieContrat";

export type Annuaire = { personnes: PersonneTexte[]; chantiers: Chantier[] };
export const useAnnuaire = () => useRh<Annuaire>(["annuaire"], "rh_demande_chercher", { _recherche: "" });
export function NouveauContrat({ demande, onFermer, onFait }: { demande: DemandeRh | null; onFermer: () => void; onFait: () => void }) {
  const a = useAnnuaire(), action = useActionRh();
  const [s, setS] = useState<Saisie>(() => demande ? { personnes: [demande.personne.employe_id], du: demande.du, au: demande.au, chantiers: demande.chantiers.map((c) => c.id), mot: "" } : { personnes: [], du: "", au: "", chantiers: [], mot: "" });
  const prenoms = useMemo(() => new Map((a.data?.personnes ?? []).map((p) => [p.employe_id, p])), [a.data]);
  return (
    <Carte titre={demande ? `Contrat demandé pour ${demande.personne.prenom} ${demande.personne.nom}` : "Nouveau contrat"}>
      <SaisieContrat annuaire={a.data} valeur={s} onChange={setS} lire={(t) => lireDemande(t, a.data?.personnes ?? [], a.data?.chantiers ?? [], aujourdhuiParisIso())} sansTexte={!!demande} />
      <div className="flex flex-wrap gap-2">
        <Button className="h-11" disabled={!s.personnes.length || !s.du || !s.au || action.isPending} onClick={() => action.mutate({ faire: () => rpcRh("rh_contrats_preparer", { _lignes: s.personnes.map((employe_id) => ({ employe_id, du: s.du, au: s.au, chantiers: s.chantiers, source: demande ? "demande" : "main", ...(demande && { demande_id: demande.id }) })) }), ok: "Contrat préparé.", apres: onFait })}>
          {s.personnes.length > 1 ? `Préparer ${s.personnes.length} contrats` : `Préparer le contrat${s.personnes[0] && prenoms.get(s.personnes[0]) ? ` de ${prenoms.get(s.personnes[0])!.prenom}` : ""}`}
        </Button>
        <Button variant="ghost" className="h-11" onClick={onFermer}>Fermer</Button>
      </div>
    </Carte>
  );
}
