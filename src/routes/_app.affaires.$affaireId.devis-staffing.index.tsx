import { DevisSigneBandeau } from "@/components/opportunites/DevisPipeline";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Plus, FileText } from "lucide-react";
import { toast } from "sonner";
import { useDevisClaude, BadgeClaude } from "@/components/devis/RedactionClaude";
import { DevisStatutBadge } from "@/components/devis/DevisStatutBadge";
import { BadgeARelire, BadgesReferencesDevis, useInfosStatutDevis } from "@/components/devis/StatutsDevis";
import { DevisMenuDeplacer, useDeplacementDisponible } from "@/components/devis/DeplacerDevis";
import { supabase } from "@/integrations/supabase/client";
import { useFeatureFlag } from "@/hooks/use-feature-flag";
import { useCapability } from "@/hooks/use-capability";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { STATUT_LABEL, eur, type DevisStatut } from "@/components/devis/editeur/api";
import { libelleStatutDevis } from "@/lib/devis/progbat-export";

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
  const claude = useDevisClaude(((liste.data ?? []) as { id: string }[]).map((r) => r.id));
  const infos = useInfosStatutDevis(((liste.data ?? []) as { id: string }[]).map((r) => r.id), ((liste.data ?? []) as { statut_redaction: string; numero_progbat: string | null }[]).map((r) => `${r.statut_redaction}${r.numero_progbat ?? ""}`).join("|"));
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
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Devis</h2>
        {canWrite && <Button onClick={() => setOpen(true)}><Plus className="mr-1 h-4 w-4" />Nouveau devis</Button>}
      </div>
      <Table>
        <TableHeader><TableRow>
          <TableHead>Numéro</TableHead><TableHead>Version</TableHead><TableHead>Statut</TableHead><TableHead className="text-right">Total HT</TableHead>
          <TableHead>Date du devis</TableHead><TableHead>Auteur</TableHead><TableHead>Modèle d'origine</TableHead>{deplacement && <TableHead><span className="sr-only">Actions</span></TableHead>}
        </TableRow></TableHeader>
        <TableBody>
          {(liste.data ?? []).length === 0 && (
            <TableRow><TableCell colSpan={8} className="text-center text-sm text-muted-foreground">Aucun devis pour l'instant.</TableCell></TableRow>
          )}
          {(liste.data ?? []).map((d) => (
            <TableRow key={d.id} className="cursor-pointer" onClick={() => navigate({ to: "/affaires/$affaireId/devis-staffing/$devisId", params: { affaireId, devisId: d.id } })}>
              <TableCell className="font-medium"><FileText className="mr-1 inline h-4 w-4" />{d.numero}{claude.data?.has(d.id) && <BadgeClaude />}{infos.data?.get(d.id)?.aRelire && <BadgeARelire />}</TableCell>
              <TableCell>R{d.version}</TableCell>
              <TableCell><div className="flex flex-wrap items-center gap-1"><DevisStatutBadge statut={d.statut_redaction} label={libelleStatutDevis(d.statut_redaction, d.numero_progbat, d.date_envoi, STATUT_LABEL)} /><BadgesReferencesDevis references={infos.data?.get(d.id)?.references ?? []} /></div></TableCell>
              <TableCell className="text-right">{eur(d.total_ht)}</TableCell>
              <TableCell>{d.date_devis ? new Date(d.date_devis).toLocaleDateString("fr-FR") : "—"}</TableCell>
              <TableCell>{d.auteur ?? "—"}</TableCell>
              <TableCell>{d.modele_origine ?? "—"}</TableCell>
              {deplacement && <TableCell className="text-right"><DevisMenuDeplacer devisId={d.id} numero={d.numero} onDone={async ({ origineArchivee }) => {
                window.dispatchEvent(new Event("affaire-updated"));
                await liste.refetch();
                if (origineArchivee) toast.info("Cette affaire n’a plus de devis : elle a été archivée (réversible depuis la liste des chantiers).");
              }} /></TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>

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
