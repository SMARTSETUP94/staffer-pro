import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRightLeft, Ban, Info, MoreHorizontal, Search } from "lucide-react";
import { toast } from "sonner";
import { useNumerotationDevisDisponible } from "@/components/devis/DevisSepares";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  MOTIFS_DEPLACEMENT, MOTIF_DEPLACEMENT_LABEL, MOTIF_DEPLACEMENT_TEXTE_MAX, aideArchivage, consequencesDeplacement, deplacementPossible,
  erreurMotifDeplacement, libelleAffaire,
  type AffaireCible, type ChoixClient, type ConsequencesDeplacement, type LigneHistoriqueDeplacement, type MotifDeplacement,
} from "@/lib/devis/deplacement";

// Ces fonctions arrivent avec la migration « déplacer un devis » ; le client typé ne les connaît pas avant.
type Rpc = <T>(fn: string, args: Record<string, unknown>) => Promise<{ data: T | null; error: { message: string; code?: string } | null }>;
const rpc = (supabase as unknown as { rpc: Rpc }).rpc.bind(supabase) as Rpc;
const INDISPONIBLE = "Cette action n’est pas encore disponible (mise à jour de la base en attente).";
const message = (e: { message: string; code?: string }) => (e.code === "PGRST202" ? INDISPONIBLE : e.message);

function useConsequencesDeplacement(devisId: string, cibleId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["devis-deplacement-consequences", devisId, cibleId], enabled, retry: false, staleTime: 0, gcTime: 0,
    queryFn: async () => {
      const { data, error } = await rpc<ConsequencesDeplacement>("devis_deplacement_consequences", { _devis_id: devisId, _cible: cibleId });
      if (error || !data) throw new Error(error ? message(error) : "Lecture impossible");
      return data;
    },
  });
}

/** Vrai seulement si la fonction existe ET si l'utilisateur est admin ou chargé d'affaires de l'affaire du devis : sinon, aucune action n'est proposée. */
export function useDeplacementDisponible(devisId: string, enabled: boolean) {
  return useConsequencesDeplacement(devisId, null, enabled).data != null;
}

function useRecherche(valeur: string, delai = 250) {
  const [v, setV] = useState(valeur);
  useEffect(() => { const t = setTimeout(() => setV(valeur), delai); return () => clearTimeout(t); }, [valeur, delai]);
  return v;
}

/** Fenêtre « Déplacer vers une autre affaire… » : affaire cible cherchable, motif obligatoire, conséquences et blocages avant de confirmer. */
export function DeplacerDevisDialog({ devisId, numero, open, onOpenChange, onDone }: {
  devisId: string; numero: string; open: boolean; onOpenChange: (o: boolean) => void;
  onDone: (r: { affaireCibleId: string; origineArchivee: boolean }) => void | Promise<void>;
}) {
  const [q, setQ] = useState("");
  const [cible, setCible] = useState<AffaireCible | null>(null);
  const [motif, setMotif] = useState<MotifDeplacement | "">("");
  const [texte, setTexte] = useState("");
  const [client, setClient] = useState<ChoixClient | null>(null);
  const [archiver, setArchiver] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setQ(""); setCible(null); setMotif(""); setTexte(""); setClient(null); setArchiver(true); setBusy(false); } }, [open, devisId]);
  const terme = useRecherche(q);
  const cibles = useQuery({
    queryKey: ["devis-deplacement-cibles", devisId, terme], enabled: open && !cible, retry: false, staleTime: 0,
    queryFn: async () => {
      const { data, error } = await rpc<AffaireCible[]>("devis_deplacement_cibles", { _devis_id: devisId, _recherche: terme.trim() || null });
      if (error) throw new Error(message(error));
      return data ?? [];
    },
  });
  const cons = useConsequencesDeplacement(devisId, cible?.id ?? null, open);
  const c = cons.data;
  const numerotation = useNumerotationDevisDisponible(open);
  const lignes = c ? consequencesDeplacement(c, numerotation) : [];
  const erreur = erreurMotifDeplacement(motif, texte);
  const possible = deplacementPossible(c, client) && !erreur && !busy && !cons.isFetching;
  const confirmer = async () => {
    if (!possible || !cible) return;
    setBusy(true);
    const { data, error } = await rpc<{ origine_archivee: boolean; numero?: string | null }>("devis_deplacer", {
      _devis_id: devisId, _cible: cible.id, _motif: motif, _motif_texte: texte.trim() || null, _client: c?.client.different ? client : null, _archiver_origine: archiver,
    });
    setBusy(false);
    if (error) { toast.error(message(error)); void cons.refetch(); return; }
    const archivee = data?.origine_archivee === true;
    const nouveau = data?.numero && data.numero !== numero ? ` · nouveau numéro ${data.numero}` : "";
    toast.success(`Devis ${numero} déplacé vers ${libelleAffaire(cible)}${nouveau}${archivee ? " · affaire d’origine archivée" : ""}`);
    onOpenChange(false);
    await onDone({ affaireCibleId: cible.id, origineArchivee: archivee });
  };
  return <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
    <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>Déplacer vers une autre affaire · {numero}</DialogTitle>
        <DialogDescription>{c ? `Aujourd’hui rattaché à ${libelleAffaire(c.origine)}. ` : ""}Le motif, votre nom et la date sont gardés dans l’historique du devis et notés dans les deux affaires.</DialogDescription>
      </DialogHeader>

      <section aria-label="Affaire cible" className="space-y-2">
        <Label htmlFor="deplacer-recherche">Affaire cible</Label>
        {cible ? <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-border p-2 text-sm">
          <span className="min-w-0"><strong className="block truncate">{libelleAffaire(cible)}</strong>
            <span className="block truncate text-muted-foreground">{[cible.client_nom, cible.phase === "signe" ? "Chantier signé" : "Opportunité"].filter(Boolean).join(" · ")}</span></span>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => { setCible(null); setClient(null); }}>Changer</Button>
        </div> : <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="deplacer-recherche" className="pl-8" autoComplete="off" placeholder="Numéro, nom ou client…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div role="listbox" aria-label="Affaires trouvées" className="max-h-48 overflow-y-auto rounded-md border border-border">
            {cibles.isLoading ? <p className="p-2 text-sm text-muted-foreground">Recherche…</p>
              : cibles.error ? <p role="alert" className="p-2 text-sm text-destructive">{cibles.error.message}</p>
              : !cibles.data?.length ? <p className="p-2 text-sm text-muted-foreground">Aucune affaire trouvée parmi celles dont vous êtes chargé d’affaires.</p>
              : cibles.data.map((a) => <button key={a.id} type="button" role="option" aria-selected={false} onClick={() => setCible(a)}
                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2 border-b border-border px-2 py-2 text-left text-sm last:border-b-0 hover:bg-muted focus-visible:bg-muted focus-visible:outline-hidden">
                  <span className="min-w-0"><span className="block truncate font-medium">{libelleAffaire(a)}</span>
                    <span className="block truncate text-xs text-muted-foreground">{a.client_nom ?? "Sans client"}{a.code_opportunite && a.code_opportunite !== a.numero ? ` · ex-${a.code_opportunite}` : ""}</span></span>
                  <span className="shrink-0 text-xs text-muted-foreground">{a.phase === "signe" ? "Signé" : "Opportunité"}</span>
                </button>)}
          </div>
        </>}
      </section>

      <section aria-label="Conséquences détectées" className="space-y-2">
        <p className="text-xs font-semibold uppercase text-muted-foreground">Conséquences détectées</p>
        {cons.isLoading ? <p className="text-sm text-muted-foreground">Vérification en cours…</p>
          : cons.error ? <p role="alert" className="text-sm text-destructive">{cons.error.message}</p>
          : <ul className="space-y-2">{lignes.map((l) => <li key={l.cle} data-niveau={l.niveau}
              className={`grid grid-cols-[auto_minmax(0,1fr)] gap-2 rounded-md border p-2 text-sm ${l.niveau === "bloquant" ? "border-destructive/40 bg-destructive/10 text-destructive" : l.niveau === "alerte" ? "border-warning/40 bg-warning/10 text-foreground" : "border-border text-muted-foreground"}`}>
              {l.niveau === "bloquant" ? <Ban className="mt-0.5 h-4 w-4 shrink-0" /> : l.niveau === "alerte" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}
              <span>{l.texte}</span>
            </li>)}</ul>}
        {c && !cible && <p className="text-sm text-muted-foreground">Choisissez l’affaire cible pour voir les conséquences qui en dépendent.</p>}
      </section>

      {c?.client.different && <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Client à garder sur le devis (obligatoire)</legend>
        {([["garder", `Garder le client du devis : ${c.client.devis_nom ?? "aucun client"}`], ["cible", `Prendre le client de l’affaire cible : ${c.client.cible_nom ?? "aucun client"}`]] as const).map(([v, libelle]) =>
          <label key={v} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2 text-sm">
            <input type="radio" name="deplacer-client" className="mt-1" checked={client === v} disabled={v === "cible" && c.client.cible_renseigne === false} onChange={() => setClient(v)} />
            <span>{libelle}</span>
          </label>)}
      </fieldset>}

      <div className="space-y-2">
        <Label htmlFor="motif-deplacement">Motif (obligatoire)</Label>
        <Select value={motif} onValueChange={(v) => setMotif(v as MotifDeplacement)}>
          <SelectTrigger id="motif-deplacement" aria-label="Motif du déplacement"><SelectValue placeholder="Choisir un motif" /></SelectTrigger>
          <SelectContent>{MOTIFS_DEPLACEMENT.map((m) => <SelectItem key={m} value={m}>{MOTIF_DEPLACEMENT_LABEL[m]}</SelectItem>)}</SelectContent>
        </Select>
        <Label htmlFor="motif-deplacement-texte">{motif === "autre" ? "Précision (obligatoire)" : "Précision (facultative)"}</Label>
        <Textarea id="motif-deplacement-texte" rows={2} maxLength={MOTIF_DEPLACEMENT_TEXTE_MAX} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Ex. : devis créé sur une nouvelle affaire par erreur" />
        {motif !== "" && erreur && <p role="alert" className="text-sm text-destructive">{erreur}</p>}
      </div>

      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2">
        <Checkbox id="deplacer-archiver" className="mt-0.5" checked={archiver} onCheckedChange={(v) => setArchiver(v === true)} />
        <div className="min-w-0">
          <Label htmlFor="deplacer-archiver">Archiver l’affaire d’origine si elle est vide</Label>
          {c && <p className="text-xs text-muted-foreground">{aideArchivage(c)}</p>}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Rien n’est supprimé. Rien n’est envoyé au client ni à Pennylane.</p>
      <DialogFooter className="sticky bottom-0 -mx-6 -mb-6 flex-col gap-2 border-t border-border bg-background px-6 py-3 sm:flex-row sm:justify-end">
        <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>Annuler</Button>
        <Button disabled={!possible} onClick={() => void confirmer()}>{busy ? "Déplacement…" : "Déplacer le devis"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

/** Historique des déplacements (de X vers Y, motif, auteur, date), visible depuis toutes les versions de la famille. */
export function HistoriqueDeplacementsDevis({ devisId, cle }: { devisId: string; cle?: string }) {
  const q = useQuery({
    queryKey: ["devis-deplacements-historique", devisId, cle ?? ""], retry: false,
    queryFn: async () => {
      const { data, error } = await rpc<LigneHistoriqueDeplacement[]>("devis_deplacements_historique", { _devis_id: devisId });
      if (error) { if (error.code === "PGRST202") return []; throw new Error(error.message); }
      return data ?? [];
    },
  });
  if (!q.data?.length) return null;
  return <ul aria-label="Historique des déplacements" className="space-y-1 rounded-md border border-border bg-muted/40 p-3 text-sm">
    {q.data.map((h) => <li key={h.id}>
      <strong>Déplacé de {libelleAffaire({ numero: h.origine_numero, nom: h.origine_nom })} vers {libelleAffaire({ numero: h.cible_numero, nom: h.cible_nom })}</strong>
      {" "}le {new Date(h.cree_le).toLocaleDateString("fr-FR")} à {new Date(h.cree_le).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} par {h.auteur_nom}
      {" · "}motif : {MOTIF_DEPLACEMENT_LABEL[h.motif_code as MotifDeplacement] ?? h.motif_code}{h.motif_texte ? ` — ${h.motif_texte}` : ""}
      {h.client_choix === "cible" ? " · client de l’affaire cible repris" : ""}{h.origine_archivee ? " · affaire d’origine archivée" : ""}
    </li>)}
  </ul>;
}

/** Menu « ⋯ » d'une ligne de la liste des devis d'une affaire : l'action n'apparaît qu'après vérification des droits. */
export function DevisMenuDeplacer({ devisId, numero, onDone }: {
  devisId: string; numero: string; onDone: (r: { affaireCibleId: string; origineArchivee: boolean }) => void | Promise<void>;
}) {
  const [menu, setMenu] = useState(false);
  const [dlg, setDlg] = useState(false);
  const droit = useConsequencesDeplacement(devisId, null, menu);
  return <div onClick={(e) => e.stopPropagation()}>
    <DropdownMenu open={menu} onOpenChange={setMenu}>
      <DropdownMenuTrigger asChild><Button size="sm" variant="ghost" aria-label={`Actions du devis ${numero}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {droit.data ? <DropdownMenuItem onClick={() => setDlg(true)}><ArrowRightLeft className="mr-2 h-4 w-4" />Déplacer vers une autre affaire…</DropdownMenuItem>
          : <p className="px-2 py-2 text-sm text-muted-foreground">{droit.isLoading ? "Vérification…" : "Aucune action disponible pour vous sur ce devis."}</p>}
      </DropdownMenuContent>
    </DropdownMenu>
    <DeplacerDevisDialog devisId={devisId} numero={numero} open={dlg} onOpenChange={setDlg} onDone={onDone} />
  </div>;
}
