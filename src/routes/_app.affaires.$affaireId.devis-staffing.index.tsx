import { DevisSigneBandeau } from "@/components/opportunites/DevisPipeline";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useDeplacementDisponible } from "@/components/devis/DeplacerDevis";
import { DevisAffaireListe, type LigneDevisAffaire } from "@/components/devis/DevisAffaireListe";
import { BonsCommandeCard } from "@/components/affaire/BonsCommandeCard";
import { supabase } from "@/integrations/supabase/client";
import { useFeatureFlag } from "@/hooks/use-feature-flag";
import { useCapability } from "@/hooks/use-capability";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

export const Route = createFileRoute("/_app/affaires/$affaireId/devis-staffing/")({
  head: () => ({ meta: [{ title: "Versions des devis de l’affaire — Staffing Setup Paris" }, { name: "description", content: "Historique des versions et états des devis de cette affaire." }, { property: "og:title", content: "Versions des devis de l’affaire — Staffing Setup Paris" }, { property: "og:description", content: "Consultation des devis et de leurs versions conservées." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: DevisListe,
});

function DevisListe() {
  const { affaireId } = Route.useParams();
  const navigate = useNavigate();
  const on = useFeatureFlag("devis_staffing_v1");
  const canWrite = useCapability("devis.rediger");
  const [open, setOpen] = useState(false);
  const [modele, setModele] = useState<string>("");

  const liste = useQuery({
    queryKey: ["devis-staffing-liste", affaireId],
    enabled: on,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("devis_lister", { _affaire_id: affaireId });
      if (error) throw error;
      return data ?? [];
    },
  });
  // Le droit de déplacer dépend de l'affaire : une seule vérification pour toute la liste ; rien n'apparaît tant que la base ne le confirme pas.
  const premierDevisId = liste.data?.[0]?.id ?? "";
  const deplacement = useDeplacementDisponible(premierDevisId, !!premierDevisId);
  const modeles = useQuery({
    queryKey: ["devis-modeles-actifs"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("devis_modeles_lister", { _actifs_seulement: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  if (!on) return <p className="p-6 text-sm text-muted-foreground">Fonction non activée.</p>;

  const creer = async () => {
    const { data, error } = await supabase.rpc("devis_creer", { _affaire_id: affaireId, _modele_id: (modele || null) as string });
    if (error) return toast.error(error.message);
    setOpen(false);
    navigate({ to: "/affaires/$affaireId/devis-staffing/$devisId", params: { affaireId, devisId: data as string } });
  };

  return (
    <div className="space-y-4">
      <DevisSigneBandeau affaireId={affaireId} />
      <DevisAffaireListe affaireId={affaireId} lignes={(liste.data ?? []) as LigneDevisAffaire[]} canWrite={canWrite} deplacement={deplacement}
        onOuvrir={(devisId) => navigate({ to: "/affaires/$affaireId/devis-staffing/$devisId", params: { affaireId, devisId } })}
        onNouveau={() => setOpen(true)} onRecharger={() => liste.refetch()} />

      <BonsCommandeCard affaireId={affaireId} />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nouveau devis</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm"><input type="radio" checked={!modele} onChange={() => setModele("")} />Devis vierge</label>
            {(modeles.data ?? []).map((m) => (
              <label key={m.id} className="flex items-start gap-2 text-sm">
                <input type="radio" className="mt-1" checked={modele === m.id} onChange={() => setModele(m.id)} />
                <span><span className="font-medium">{m.modele_nom}</span> {m.modele_categorie && <Badge variant="outline" className="ml-1">{m.modele_categorie}</Badge>}
                  {m.modele_description && <span className="block text-xs text-muted-foreground">{m.modele_description}</span>}</span>
              </label>
            ))}
          </div>
          <DialogFooter><Button onClick={creer}>Créer</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <p className="text-xs text-muted-foreground"><Link to="/affaires/$affaireId" params={{ affaireId }}>← Synthèse</Link></p>
    </div>
  );
}
