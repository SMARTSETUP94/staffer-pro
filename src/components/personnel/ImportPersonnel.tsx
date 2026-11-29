// Import du personnel depuis le classeur Excel : aperçu par catégorie, rien n'est écrit sans confirmation d'un admin.
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Eye, EyeOff, FileUp, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { analyserClasseurPersonnel } from "@/lib/personnel/import.functions";
import type { AnalysePersonnel } from "@/lib/personnel/import.server";
import {
  candidatsArchivage, lignesAAppliquer, metierSuggere, propositionCreation, propositions, propositionsAbsent, rapprocher,
  type Categorie, type Fiche, type LigneBdd, type Proposition, type Rapprochement,
} from "@/lib/personnel/import-excel";

type MetierChoix = { id: number; libelle: string };
const CATEGORIES: { id: Categorie; titre: string; aide: string }[] = [
  { id: "creation", titre: "Fiches à créer", aide: "Personnes de l'Excel sans fiche. Choisir le métier avant de cocher." },
  { id: "statut", titre: "Statut à corriger", aide: "Intermittent : statut seul. Permanent : CDI. Auto-entrepreneur : indépendant." },
  { id: "taux_brut", titre: "Taux brut à créer ou à modifier", aide: "" },
  { id: "taux_charge", titre: "Taux chargé constaté", aide: "" },
  { id: "forfait", titre: "Forfait", aide: "" },
  { id: "poste", titre: "Poste", aide: "" },
  { id: "coordonnees", titre: "E-mail, adresse, date de naissance manquants", aide: "Seuls les champs vides de la fiche sont complétés." },
  { id: "a_completer", titre: "Fiches à compléter", aide: "" },
];
const LIBELLES: Record<string, string> = {
  nom: "Nom", prenom: "Prénom", email: "E-mail", adresse: "Adresse", code_postal: "Code postal", ville: "Ville", date_naissance: "Date de naissance",
  poste_principal: "Poste", type_contrat: "Type", statut_contrat: "Statut", forfait: "Forfait", taux_horaire_brut: "Taux brut",
  taux_horaire_charge: "Taux chargé", a_completer: "À compléter", metier_principal_id: "Métier",
};
const SENSIBLES = new Set(["taux_horaire_brut", "taux_horaire_charge", "forfait"]);
const TYPES: Record<string, string> = { Interim: "Intermittent / intérim", Independant: "Indépendant" };

export function messageImport(message: string): string {
  if (message.includes("FICHE_MODIFIEE_DEPUIS_APERCU")) return "Une fiche a changé depuis l'aperçu. Relancez l'analyse : rien n'a été appliqué.";
  if (message.includes("ACCES_REFUSE")) return "Réservé aux administrateurs.";
  if (message.includes("FICHE_STAFFEE_NON_ARCHIVABLE")) return "Une fiche sélectionnée a une affectation : rien n'a été archivé.";
  if (message.includes("CREATION_INCOMPLETE")) return "Une fiche à créer n'a pas de métier. Rien n'a été appliqué.";
  if (message.includes("SELECTION_INVALIDE")) return "Sélection vide ou trop grande (600 fiches au plus par application).";
  return "Opération refusée. Rien n'a été appliqué.";
}

function valeur(champ: string, v: unknown, afficherTaux: boolean, metiers: MetierChoix[]): string {
  if (SENSIBLES.has(champ) && !afficherTaux) return "••••";
  if (v == null || v === "") return "—";
  if (typeof v === "boolean") return v ? "Oui" : "Non";
  if (champ.startsWith("taux_") && typeof v === "number") return `${v.toFixed(2).replace(".", ",")} €`;
  if (champ === "date_naissance" && typeof v === "string") return v.split("-").reverse().join("/");
  if (champ === "type_contrat") return TYPES[String(v)] ?? String(v);
  if (champ === "metier_principal_id") return metiers.find((m) => m.id === v)?.libelle ?? "—";
  return String(v);
}

type Choix = string; // identifiant de fiche, "creer" ou "ignorer"

export function ImportPersonnel({ metiers }: { metiers: MetierChoix[] }) {
  const analyser = useServerFn(analyserClasseurPersonnel);
  const qc = useQueryClient();
  const champFichier = useRef<HTMLInputElement>(null);
  const [fichier, setFichier] = useState<File | null>(null);
  const [analyse, setAnalyse] = useState<AnalysePersonnel | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [afficherTaux, setAfficherTaux] = useState(false);
  const [coches, setCoches] = useState<Set<string>>(new Set());
  const [arbitrages, setArbitrages] = useState<Record<number, Choix>>({});
  const [metiersCreation, setMetiersCreation] = useState<Record<number, number>>({});
  const [confirmer, setConfirmer] = useState<"import" | "archivage" | null>(null);
  const [aArchiver, setAArchiver] = useState<Set<string>>(new Set());

  async function lancer(f: File) {
    setOccupe(true); setErreur(null);
    try {
      const fd = new FormData(); fd.append("fichier", f);
      setAnalyse(await analyser({ data: fd }));
      setCoches(new Set()); setAArchiver(new Set()); setArbitrages({}); setMetiersCreation({});
    } catch (e) {
      setAnalyse(null);
      setErreur(e instanceof Error && e.message ? e.message : "Analyse impossible");
    } finally { setOccupe(false); }
  }

  const calcul = useMemo(() => {
    if (!analyse) return null;
    const brut = rapprocher(analyse.bdd, analyse.fiches);
    // Arbitrages manuels : une fiche choisie pour deux lignes reste à trancher.
    const choisies = new Map<string, number>();
    for (const a of brut.ambigus) { const c = arbitrages[a.ligne.ligne]; if (c && c !== "creer" && c !== "ignorer") choisies.set(c, (choisies.get(c) ?? 0) + 1); }
    const eff: Rapprochement = { paires: [...brut.paires], aCreer: [...brut.aCreer], absents: brut.absents, ambigus: [] };
    const conflits = new Set<number>();
    for (const a of brut.ambigus) {
      const c = arbitrages[a.ligne.ligne];
      const fiche = a.candidats.find((f) => f.id === c);
      if (c === "creer") eff.aCreer.push(a.ligne);
      else if (fiche && choisies.get(fiche.id) === 1) eff.paires.push({ ligne: a.ligne, fiche, par: "nom" });
      else { if (fiche) conflits.add(a.ligne.ligne); eff.ambigus.push(a); }
    }
    const metierDe = (l: LigneBdd) => metiersCreation[l.ligne] ?? metierSuggere(l.poste);
    const toutes: Proposition[] = [
      ...eff.aCreer.map((l) => propositionCreation(l, metierDe(l))),
      ...eff.paires.flatMap((p) => propositions(p.ligne, p.fiche)),
      ...eff.absents.flatMap((f) => propositionsAbsent(f)),
    ];
    const restantes = brut.ambigus.filter((a) => !arbitrages[a.ligne.ligne] || conflits.has(a.ligne.ligne)).length;
    return { brut, eff, toutes, conflits, restantes, archivage: candidatsArchivage(eff, new Set(analyse.historiques), new Set(analyse.staffes)) };
  }, [analyse, arbitrages, metiersCreation]);

  const cochable = (p: Proposition) => p.categorie !== "creation" || p.apres["metier_principal_id"] != null;
  const choisies = calcul?.toutes.filter((p) => coches.has(p.cle) && cochable(p)) ?? [];
  const fichesTouchees = new Set(choisies.map((p) => p.employeId ?? p.cle)).size;
  const basculer = (cles: string[], oui: boolean) => setCoches((s) => { const n = new Set(s); for (const c of cles) { if (oui) n.add(c); else n.delete(c); } return n; });

  async function appliquer() {
    if (!analyse || !choisies.length) return;
    setOccupe(true);
    const r = await supabase.rpc("personnel_import_appliquer", { _lignes: lignesAAppliquer(choisies) as unknown as Json, _fichier_nom: analyse.fichier.nom, _fichier_sha256: analyse.fichier.sha256 });
    setOccupe(false); setConfirmer(null);
    if (r.error) { toast.error("Import non appliqué", { description: messageImport(r.error.message) }); return; }
    const bilan = r.data as { creees?: number; modifiees?: number } | null;
    toast.success("Sélection appliquée", { description: `${bilan?.creees ?? 0} fiche(s) créée(s), ${bilan?.modifiees ?? 0} modifiée(s). Journal enregistré.` });
    if (fichier) await lancer(fichier);
  }

  const archivees = useQuery({
    queryKey: ["personnel-archivees"],
    queryFn: async () => {
      const j = await supabase.from("employes_modifications_journal").select("employe_id, action, cree_le").in("action", ["archivage", "restauration"]).order("cree_le", { ascending: false }).limit(1000);
      if (j.error) throw new Error("Journal indisponible");
      const dernier = new Map<string, { action: string; cree_le: string }>();
      for (const l of j.data ?? []) if (!dernier.has(l.employe_id)) dernier.set(l.employe_id, l);
      const ids = [...dernier].filter(([, l]) => l.action === "archivage").map(([id]) => id);
      if (!ids.length) return [];
      const e = await supabase.from("employes").select("id, nom, prenom, actif").in("id", ids).eq("actif", false).order("nom");
      if (e.error) throw new Error("Fiches indisponibles");
      return (e.data ?? []).map((f) => ({ id: f.id, personne: `${f.nom} ${f.prenom}`.trim(), le: dernier.get(f.id)!.cree_le }));
    },
  });
  async function archiver(ids: string[], archiverOui: boolean) {
    if (!ids.length) return;
    setOccupe(true);
    const r = await supabase.rpc("personnel_archiver", { _ids: ids, _archiver: archiverOui });
    setOccupe(false); setConfirmer(null);
    if (r.error) { toast.error(archiverOui ? "Archivage refusé" : "Restauration refusée", { description: messageImport(r.error.message) }); return; }
    const n = (r.data as { fiches?: number } | null)?.fiches ?? 0;
    toast.success(archiverOui ? `${n} fiche(s) archivée(s)` : `${n} fiche(s) restaurée(s)`, { description: "Journal enregistré." });
    setAArchiver(new Set());
    await qc.invalidateQueries({ queryKey: ["personnel-archivees"] });
    if (fichier) await lancer(fichier);
  }

  const ligneProposition = (p: Proposition) => {
    const ok = cochable(p);
    return (
      <li key={p.cle} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 px-3 py-2.5">
        <Checkbox className="mt-0.5" aria-label={`${p.personne} — ${CATEGORIES.find((c) => c.id === p.categorie)?.titre ?? ""}`} disabled={!ok} checked={ok && coches.has(p.cle)} onCheckedChange={(v) => basculer([p.cle], v === true)} />
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium text-foreground">{p.personne}{p.ligne > 0 && <span className="ml-2 text-xs font-normal text-muted-foreground">ligne {p.ligne} de l'Excel</span>}</p>
          <dl className="grid gap-x-4 gap-y-0.5 text-xs sm:grid-cols-2">
            {Object.keys(p.apres).filter((k) => k !== "metier_principal_id").map((k) => (
              <div key={k} className="flex min-w-0 flex-wrap gap-x-1.5">
                <dt className="text-muted-foreground">{LIBELLES[k] ?? k} :</dt>
                <dd className="min-w-0 break-words text-foreground">
                  {p.categorie !== "creation" && <><span className="text-muted-foreground">{valeur(k, p.avant[k], afficherTaux, metiers)}</span>{" → "}</>}
                  <span className="font-medium">{valeur(k, p.apres[k], afficherTaux, metiers)}</span>
                </dd>
              </div>
            ))}
          </dl>
          {p.categorie === "creation" && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-muted-foreground">Métier :</span>
              <Select value={p.apres["metier_principal_id"] != null ? String(p.apres["metier_principal_id"]) : ""} onValueChange={(v) => setMetiersCreation((m) => ({ ...m, [p.ligne]: Number(v) }))}>
                <SelectTrigger aria-label={`Métier de ${p.personne}`} className="h-8 w-48 rounded-lg text-xs"><SelectValue placeholder="À choisir…" /></SelectTrigger>
                <SelectContent>{metiers.map((m) => <SelectItem key={m.id} value={String(m.id)}>{m.libelle}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          {p.note && <p className="text-xs text-amber-700 dark:text-amber-400">{p.note}</p>}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <input ref={champFichier} type="file" accept=".xlsm,.xlsx" className="sr-only" aria-label="Classeur Excel du personnel"
            onChange={(e) => { const f = e.target.files?.[0] ?? null; e.target.value = ""; if (f) { setFichier(f); void lancer(f); } }} />
          <Button onClick={() => champFichier.current?.click()} disabled={occupe} className="rounded-xl">
            {occupe ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileUp className="mr-2 h-4 w-4" />}
            {analyse ? "Choisir un autre classeur" : "Choisir le classeur (.xlsm ou .xlsx)"}
          </Button>
          {fichier && analyse && <Button variant="outline" className="rounded-xl" disabled={occupe} onClick={() => void lancer(fichier)}><RotateCcw className="mr-2 h-4 w-4" />Relancer l'analyse</Button>}
          <label className="ml-auto flex items-center gap-2 text-sm">
            <Switch checked={afficherTaux} onCheckedChange={setAfficherTaux} aria-label="Afficher les taux" />
            {afficherTaux ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />} Afficher les taux
          </label>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Le fichier est lu puis oublié : il n'est pas conservé. Rien n'est modifié tant que vous n'avez pas confirmé « Appliquer la sélection ».</p>
        {erreur && <p role="alert" className="mt-2 text-sm text-destructive">{erreur}</p>}
        {analyse && calcul && (
          <p className="mt-2 text-sm text-foreground" data-testid="resume-analyse">
            <span className="font-medium">{analyse.fichier.nom}</span> — {analyse.bdd.length} personnes lues · {calcul.eff.paires.length} rapprochées · {calcul.eff.aCreer.length} à créer · {calcul.restantes} à trancher · {calcul.eff.absents.length} absentes de l'Excel
          </p>
        )}
      </section>

      {analyse && calcul && (
        <Tabs defaultValue="import">
          <TabsList>
            <TabsTrigger value="import">Import ({calcul.toutes.length})</TabsTrigger>
            <TabsTrigger value="archivage">Archivage ({calcul.archivage.candidats.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="import" className="space-y-4">
            {calcul.brut.ambigus.length > 0 && (
              <section aria-label="Ambiguïtés à trancher" className="rounded-xl border border-amber-500/40 bg-amber-500/5">
                <h2 className="border-b border-amber-500/30 px-3 py-2 text-sm font-semibold">Ambiguïtés à trancher ({calcul.restantes} restante{calcul.restantes > 1 ? "s" : ""})</h2>
                <ul className="divide-y divide-border">
                  {calcul.brut.ambigus.map((a) => (
                    <li key={a.ligne.ligne} className="grid gap-2 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{a.ligne.nom}<span className="ml-2 text-xs font-normal text-muted-foreground">ligne {a.ligne.ligne} de l'Excel</span></p>
                        <p className="text-xs text-muted-foreground">{a.candidats.length > 1 ? "Plusieurs fiches possibles" : "Fiche réclamée par plusieurs lignes de l'Excel"}{a.ligne.email ? ` · ${a.ligne.email}` : ""}</p>
                        {calcul.conflits.has(a.ligne.ligne) && <p className="text-xs text-destructive">Cette fiche est déjà choisie pour une autre ligne.</p>}
                      </div>
                      <Select value={arbitrages[a.ligne.ligne] ?? ""} onValueChange={(v) => setArbitrages((s) => ({ ...s, [a.ligne.ligne]: v }))}>
                        <SelectTrigger aria-label={`Décision pour ${a.ligne.nom}`} className="h-9 w-full rounded-lg text-sm sm:w-72"><SelectValue placeholder="À trancher…" /></SelectTrigger>
                        <SelectContent>
                          {a.candidats.map((f: Fiche) => <SelectItem key={f.id} value={f.id}>Fiche : {f.nom} {f.prenom}{f.email ? ` (${f.email})` : ""}{f.actif ? "" : " — inactive"}</SelectItem>)}
                          <SelectItem value="creer">Créer une nouvelle fiche</SelectItem>
                          <SelectItem value="ignorer">Ignorer cette ligne</SelectItem>
                        </SelectContent>
                      </Select>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {CATEGORIES.map((c) => {
              const liste = calcul.toutes.filter((p) => p.categorie === c.id);
              if (!liste.length) return null;
              const cochables = liste.filter(cochable).map((p) => p.cle);
              const nb = cochables.filter((k) => coches.has(k)).length;
              return (
                <section key={c.id} aria-label={c.titre} className="rounded-xl border border-border bg-card">
                  <header className="flex flex-wrap items-center gap-3 border-b border-border px-3 py-2">
                    <Checkbox aria-label={`Tout cocher : ${c.titre}`} disabled={!cochables.length} checked={cochables.length > 0 && nb === cochables.length ? true : nb > 0 ? "indeterminate" : false} onCheckedChange={(v) => basculer(cochables, v === true)} />
                    <h2 className="text-sm font-semibold">{c.titre} <span className="font-normal text-muted-foreground">({nb} / {liste.length})</span></h2>
                    {c.aide && <p className="basis-full text-xs text-muted-foreground sm:basis-auto">{c.aide}</p>}
                  </header>
                  <ul className="divide-y divide-border">{liste.map(ligneProposition)}</ul>
                </section>
              );
            })}
            {calcul.toutes.length === 0 && <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">Aucune différence entre l'Excel et les fiches.</p>}

            <details className="rounded-xl border border-border bg-card">
              <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">Absents de l'Excel ({calcul.eff.absents.length}) — aucune action</summary>
              <ul className="grid gap-x-4 px-3 pb-3 text-sm text-muted-foreground sm:grid-cols-2 lg:grid-cols-3">
                {calcul.eff.absents.map((f) => <li key={f.id} className="truncate">{f.nom} {f.prenom}{f.actif ? "" : " (inactive)"}</li>)}
              </ul>
            </details>

            <div className="sticky bottom-0 z-20 -mx-1 rounded-t-xl border border-border bg-background px-4 py-3 shadow-sm">
              <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
                <p className="text-sm" data-testid="selection-import">{choisies.length} modification{choisies.length > 1 ? "s" : ""} cochée{choisies.length > 1 ? "s" : ""} sur {fichesTouchees} fiche{fichesTouchees > 1 ? "s" : ""}</p>
                <Button className="rounded-xl" disabled={occupe || !choisies.length} onClick={() => setConfirmer("import")}>Appliquer la sélection</Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="archivage" className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Candidats : fiche active, intermittente après l'import, sans contrat dans la feuille « Historiques » et sans aucune affectation, passée ou future.
              L'archivage rend la fiche inactive ; il est réversible et journalisé.
              {calcul.archivage.staffesExclus > 0 && ` ${calcul.archivage.staffesExclus} fiche(s) sans contrat mais déjà staffée(s) ne sont jamais proposées.`}
              {calcul.archivage.aTrancher > 0 && ` ${calcul.archivage.aTrancher} fiche(s) en attente d'arbitrage sont exclues.`}
            </p>
            <section aria-label="Candidats à l'archivage" className="rounded-xl border border-border bg-card">
              <header className="flex flex-wrap items-center gap-3 border-b border-border px-3 py-2">
                <Checkbox aria-label="Tout cocher : candidats à l'archivage" disabled={!calcul.archivage.candidats.length}
                  checked={calcul.archivage.candidats.length > 0 && aArchiver.size === calcul.archivage.candidats.length ? true : aArchiver.size > 0 ? "indeterminate" : false}
                  onCheckedChange={(v) => setAArchiver(v === true ? new Set(calcul.archivage.candidats.map((c) => c.id)) : new Set())} />
                <h2 className="text-sm font-semibold">Candidats à l'archivage <span className="font-normal text-muted-foreground">({aArchiver.size} / {calcul.archivage.candidats.length})</span></h2>
                <Button size="sm" className="ml-auto rounded-lg" disabled={occupe || !aArchiver.size} onClick={() => setConfirmer("archivage")}>Archiver la sélection</Button>
              </header>
              <ul className="divide-y divide-border">
                {calcul.archivage.candidats.map((c) => (
                  <li key={c.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 px-3 py-2">
                    <Checkbox className="mt-0.5" aria-label={`Archiver ${c.personne}`} checked={aArchiver.has(c.id)} onCheckedChange={(v) => setAArchiver((s) => { const n = new Set(s); if (v === true) n.add(c.id); else n.delete(c.id); return n; })} />
                    <div className="min-w-0"><p className="text-sm font-medium">{c.personne}</p><p className="text-xs text-muted-foreground">{c.motif}</p></div>
                  </li>
                ))}
                {!calcul.archivage.candidats.length && <li className="px-3 py-3 text-sm text-muted-foreground">Aucun candidat.</li>}
              </ul>
            </section>
            <section aria-label="Fiches de remplacement" className="rounded-xl border border-border bg-card">
              <h2 className="border-b border-border px-3 py-2 text-sm font-semibold">Fiches de remplacement ({calcul.archivage.remplacement.length}) — à décider par Gabin, jamais archivées d'office</h2>
              <ul className="grid gap-x-4 px-3 py-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {calcul.archivage.remplacement.map((f) => <li key={f.id} className="truncate">{f.personne}</li>)}
                {!calcul.archivage.remplacement.length && <li className="text-muted-foreground">Aucune.</li>}
              </ul>
            </section>
          </TabsContent>
        </Tabs>
      )}

      <section aria-label="Fiches archivées" className="rounded-xl border border-border bg-card">
        <h2 className="border-b border-border px-3 py-2 text-sm font-semibold">Fiches archivées depuis cet écran ({archivees.data?.length ?? 0})</h2>
        <ul className="divide-y divide-border">
          {(archivees.data ?? []).map((f) => (
            <li key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2">
              <div className="min-w-0"><p className="truncate text-sm font-medium">{f.personne}</p><p className="text-xs text-muted-foreground">Archivée le {new Date(f.le).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</p></div>
              <Button size="sm" variant="outline" className="rounded-lg" disabled={occupe} onClick={() => void archiver([f.id], false)}>Restaurer</Button>
            </li>
          ))}
          {archivees.isError && <li className="px-3 py-3 text-sm text-destructive">Journal indisponible.</li>}
          {!archivees.isError && !(archivees.data ?? []).length && <li className="px-3 py-3 text-sm text-muted-foreground">Aucune fiche archivée.</li>}
        </ul>
      </section>

      <AlertDialog open={confirmer !== null} onOpenChange={(o) => { if (!o && !occupe) setConfirmer(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmer === "archivage" ? `Archiver ${aArchiver.size} fiche(s) ?` : `Appliquer ${choisies.length} modification(s) sur ${fichesTouchees} fiche(s) ?`}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              {confirmer === "archivage"
                ? <p>Les fiches deviennent inactives. Vous pourrez les restaurer depuis cet écran. L'opération est journalisée à votre nom.</p>
                : <div className="space-y-1">
                    <p>Tout est appliqué en une seule fois, ou rien. Les valeurs d'avant et d'après sont journalisées à votre nom.</p>
                    <ul className="list-disc pl-5">{CATEGORIES.map((c) => { const n = choisies.filter((p) => p.categorie === c.id).length; return n ? <li key={c.id}>{c.titre} : {n}</li> : null; })}</ul>
                  </div>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={occupe}>Annuler</AlertDialogCancel>
            <AlertDialogAction disabled={occupe} onClick={(e) => { e.preventDefault(); void (confirmer === "archivage" ? archiver([...aArchiver], true) : appliquer()); }}>
              {occupe && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
