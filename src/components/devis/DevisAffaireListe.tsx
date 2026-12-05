import { Fragment, useMemo, useState } from "react";
import { FilePlus2, FileText, Plus } from "lucide-react";
import { toast } from "sonner";
import { useDevisClaude, BadgeClaude } from "@/components/devis/RedactionClaude";
import { DevisStatutBadge } from "@/components/devis/DevisStatutBadge";
import { BadgeARelire, BadgesReferencesDevis, useInfosStatutDevis } from "@/components/devis/StatutsDevis";
import { DevisMenuDeplacer } from "@/components/devis/DeplacerDevis";
import { AncienNumeroDevis, BadgeTypeDevis, NouveauDevisSepareDialog, TotauxAffaireDevis, useFamillesDevis, useNumerosDevis } from "@/components/devis/DevisSepares";
import { grouperParFamille, libelleNonRetenue } from "@/lib/devis/separes";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { STATUT_LABEL, eur, type DevisStatut } from "@/components/devis/editeur/api";
import { libelleStatutDevis } from "@/lib/devis/progbat-export";

export type LigneDevisAffaire = {
  id: string; numero: string; version: number; statut_redaction: DevisStatut; total_ht: number | null; date_devis: string | null;
  auteur: string | null; modele_origine: string | null; numero_progbat: string | null; date_envoi: string | null;
};

/** Liste « Devis de l'affaire (n) » : une entrée par devis (famille de versions) avec son type, son intitulé et sa référence,
 *  puis ses révisions. Tant que la base ne fournit pas les familles, la liste garde sa forme d'avant (une seule suite de versions). */
export function DevisAffaireListe({ affaireId, lignes, canWrite, deplacement, onOuvrir, onNouveau, onRecharger }: {
  affaireId: string; lignes: LigneDevisAffaire[]; canWrite: boolean; deplacement: boolean;
  onOuvrir: (devisId: string) => void; onNouveau: () => void; onRecharger: () => Promise<unknown> | void;
}) {
  const [separe, setSepare] = useState(false);
  const ids = lignes.map((r) => r.id);
  const etat = lignes.map((r) => `${r.id}${r.statut_redaction}`).join("|");
  const claude = useDevisClaude(ids);
  const infos = useInfosStatutDevis(ids, lignes.map((r) => `${r.statut_redaction}${r.numero_progbat ?? ""}`).join("|"));
  const familles = useFamillesDevis(ids, etat);
  const numeros = useNumerosDevis(ids, lignes.map((r) => r.numero).join("|"));
  const groupes = useMemo(() => grouperParFamille(lignes, familles.data), [lignes, familles.data]);
  const separes = !!familles.data;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{separes ? `Devis de l’affaire (${groupes.length})` : "Devis"}</h2>
        {canWrite && <div className="flex flex-wrap justify-end gap-2">
          {separes && lignes.length > 0 && <Button variant="outline" onClick={() => setSepare(true)}><FilePlus2 className="mr-1 h-4 w-4" />Nouveau devis séparé…</Button>}
          <Button onClick={onNouveau}><Plus className="mr-1 h-4 w-4" />Nouveau devis</Button>
        </div>}
      </div>
      {separes && <TotauxAffaireDevis affaireId={affaireId} etat={etat} />}
      <Table>
        <TableHeader><TableRow>
          <TableHead>Numéro</TableHead><TableHead>Version</TableHead><TableHead>Statut</TableHead><TableHead className="text-right">Total HT</TableHead>
          <TableHead>Date du devis</TableHead><TableHead>Auteur</TableHead><TableHead>Modèle d'origine</TableHead>{deplacement && <TableHead><span className="sr-only">Actions</span></TableHead>}
        </TableRow></TableHeader>
        <TableBody>
          {lignes.length === 0 && (
            <TableRow><TableCell colSpan={8} className="text-center text-sm text-muted-foreground">Aucun devis pour l'instant.</TableCell></TableRow>
          )}
          {groupes.map((g) => (<Fragment key={g.cle}>
            {separes && <TableRow className="bg-muted/40 hover:bg-muted/40" aria-label={`Devis ${g.numero_base}`}>
              <TableCell colSpan={8} className="py-2"><div className="sticky left-2 flex w-fit max-w-[calc(100vw-4rem)] flex-wrap items-center gap-x-2 gap-y-1 text-sm"><BadgeTypeDevis type={g.type} /><span className="font-semibold">{g.numero_base}</span>
                {g.intitule && <span className="min-w-0">« {g.intitule} »</span>}
                {g.mention && g.mention !== "Lot" && <span className="text-xs text-muted-foreground">{g.mention}</span>}
                {g.groupe_options_id && <span className="text-xs text-muted-foreground">· choix entre options</span>}</div></TableCell>
            </TableRow>}
            {g.lignes.map((d) => (
              <TableRow key={d.id} className="cursor-pointer" onClick={() => onOuvrir(d.id)}>
                <TableCell className="font-medium"><FileText className="mr-1 inline h-4 w-4" /><span className="whitespace-nowrap">{d.numero}</span><AncienNumeroDevis anciens={numeros.data?.get(d.id)?.anciens_numeros} />{claude.data?.has(d.id) && <BadgeClaude />}{infos.data?.get(d.id)?.aRelire && <BadgeARelire />}</TableCell>
                <TableCell>R{d.revision}</TableCell>
                <TableCell><div className="flex flex-wrap items-center gap-1"><DevisStatutBadge statut={d.statut_redaction} label={libelleNonRetenue(d.statut_redaction, d.non_retenue, libelleStatutDevis(d.statut_redaction, d.numero_progbat, d.date_envoi, STATUT_LABEL))} /><BadgesReferencesDevis references={infos.data?.get(d.id)?.references ?? []} /></div></TableCell>
                <TableCell className="text-right">{eur(d.total_ht)}</TableCell>
                <TableCell>{d.date_devis ? new Date(d.date_devis).toLocaleDateString("fr-FR") : "—"}</TableCell>
                <TableCell>{d.auteur ?? "—"}</TableCell>
                <TableCell>{d.modele_origine ?? "—"}</TableCell>
                {deplacement && <TableCell className="text-right"><DevisMenuDeplacer devisId={d.id} numero={d.numero} onDone={async ({ origineArchivee }) => {
                  window.dispatchEvent(new Event("affaire-updated"));
                  await onRecharger();
                  if (origineArchivee) toast.info("Cette affaire n’a plus de devis : elle a été archivée (réversible depuis la liste des chantiers).");
                }} /></TableCell>}
              </TableRow>
            ))}</Fragment>))}
        </TableBody>
      </Table>
      <NouveauDevisSepareDialog affaireId={affaireId} open={separe} onOpenChange={setSepare} onCreated={(id) => { void onRecharger(); onOuvrir(id); }} />
    </>
  );
}
