import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Loader2, PauseCircle, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { ResponsableCombobox } from "@/components/affaire/ResponsableCombobox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { tableAbsente } from "@/lib/bons-commande";
import { CODE_AGENT, etatTravail, LIBELLE_TRAVAIL, libelleTache, NIVEAUX_IA, peutFaireSeul, STATUTS_AGENT, TACHES_SEULES, decrireJournal, type LigneJournal, type StatutAgent } from "@/lib/agents-ia";

/** Tables et fonctions de la partie A, pas encore dans les types générés. */
const db = supabase as unknown as {
  from: (t: string) => any;
  rpc: (f: string, a?: Record<string, unknown>) => PromiseLike<{ data: any; error: { message: string; code?: string } | null }>;
};
type Agent = { id: string; code: string; nom: string; metier: string; description: string; statut: StatutAgent; responsable_id: string | null; adresse_mail: string | null };
type Tache = { agent_id: string; tache: string; niveau: number; plafond_jour: number };
type Travail = { id: string; agent_id: string; affaire_id: string | null; tache: string; titre: string; statut: string; prepare_le: string; expire_le: string;
  decide_par: string | null; decide_le: string | null; motif: string | null };
type Donnees = { absent: true } | { absent: false; allumes: boolean; agents: Agent[]; taches: Tache[]; travaux: Travail[]; noms: Record<string, string>; affaires: Record<string, string> };
const CLE = ["collegues-ia"];

async function charger(): Promise<Donnees> {
  const a = await db.from("agents_ia").select("id,code,nom,metier,description,statut,responsable_id,adresse_mail").order("nom");
  if (a.error) { if (tableAbsente(a.error)) return { absent: true }; throw new Error(a.error.message); }
  const [t, w, f] = await Promise.all([
    db.from("agents_ia_taches").select("agent_id,tache,niveau,plafond_jour").order("tache"),
    db.from("agents_ia_travaux").select("id,agent_id,affaire_id,tache,titre,statut,prepare_le,expire_le,decide_par,decide_le,motif").order("prepare_le", { ascending: false }).limit(30),
    db.from("feature_flags").select("enabled_globally").eq("flag_key", "agents_ia_v1").maybeSingle(),
  ]);
  for (const r of [t, w, f]) if (r.error) throw new Error(r.error.message);
  const travaux = (w.data ?? []) as Travail[];
  const personnes = [...new Set(travaux.map((x) => x.decide_par).filter(Boolean))] as string[];
  const ids = [...new Set(travaux.map((x) => x.affaire_id).filter(Boolean))] as string[];
  const [p, af] = await Promise.all([
    personnes.length ? db.from("profiles").select("id,full_name").in("id", personnes) : Promise.resolve({ data: [], error: null }),
    ids.length ? db.from("affaires").select("id,numero,nom").in("id", ids) : Promise.resolve({ data: [], error: null }),
  ]);
  return {
    absent: false, allumes: f.data?.enabled_globally === true, agents: (a.data ?? []) as Agent[], taches: (t.data ?? []) as Tache[], travaux,
    noms: Object.fromEntries((p.data ?? []).map((x: { id: string; full_name: string | null }) => [x.id, x.full_name ?? "Personne sans nom"])),
    affaires: Object.fromEntries((af.data ?? []).map((x: { id: string; numero: string | null; nom: string | null }) => [x.id, [x.numero, x.nom].filter(Boolean).join(" · ")])),
  };
}

function useAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ fonction, args }: { fonction: string; args?: Record<string, unknown>; message?: string }) => {
      const r = await db.rpc(fonction, args);
      if (r.error) throw new Error(r.error.message);
      return r.data;
    },
    onSuccess: (_d, v) => { if (v.message) toast.success(v.message); },
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: CLE }),
  });
}

const dateFr = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const couleurStatut: Record<StatutAgent, "default" | "secondary" | "destructive"> = { en_service: "default", projet: "secondary", suspendu: "destructive" };

export function ColleguesIA() {
  const q = useQuery({ queryKey: CLE, queryFn: charger, retry: false });
  const action = useAction();
  const [choisi, setChoisi] = useState<string | "nouveau" | null>(null);
  const [toutSuspendre, setToutSuspendre] = useState(false);

  if (q.isLoading) return <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin" aria-label="Chargement" /></div>;
  if (q.isError || !q.data) return <div className="p-4 sm:p-6"><Alert variant="destructive"><AlertDescription>Chargement impossible : {q.error?.message}</AlertDescription></Alert></div>;
  const d = q.data;
  const entete = <PageHeader eyebrow="Paramètres" title="Collègues IA"
    description="Des personnages IA préparent des tâches ; une personne décide. Accepter un travail n'exécute rien."
    actions={d.absent ? undefined : <div className="flex flex-wrap gap-2">
      <Button size="sm" onClick={() => setChoisi("nouveau")}><Plus className="mr-1 h-4 w-4" />Nouveau collègue</Button>
      <Button size="sm" variant="destructive" disabled={!d.allumes || action.isPending} onClick={() => setToutSuspendre(true)}><PauseCircle className="mr-1 h-4 w-4" />Tout suspendre</Button>
    </div>} />;
  if (d.absent) return <div className="space-y-6 p-4 sm:p-6">{entete}<Alert><AlertDescription>Cette page attend une mise à jour de la base.</AlertDescription></Alert></div>;

  const agent = d.agents.find((a) => a.id === choisi) ?? null;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      {entete}
      <Alert>
        <AlertDescription>
          {d.allumes ? "Les collègues IA sont allumés : des travaux peuvent être déposés et décidés."
            : <>Les collègues IA sont éteints : aucun dépôt ni décision. Pour les allumer, activer « agents_ia_v1 » dans les <Link to="/admin/feature-flags" className="underline">Feature flags</Link>.</>}
        </AlertDescription>
      </Alert>

      <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <ul className="space-y-2" aria-label="Collègues IA">
          {!d.agents.length && <li className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Aucun collègue pour l'instant.</li>}
          {d.agents.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => setChoisi(a.id)} aria-pressed={choisi === a.id}
                className={`flex w-full items-center gap-3 rounded-md border p-3 text-left hover:bg-muted ${choisi === a.id ? "border-primary bg-muted" : ""}`}>
                <Bot className="h-5 w-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">{a.nom}</span>
                  <span className="block break-words text-xs text-muted-foreground">{a.metier || "Métier à préciser"}</span>
                </span>
                <Badge variant={couleurStatut[a.statut]} className="shrink-0">{STATUTS_AGENT[a.statut]}</Badge>
              </button>
            </li>
          ))}
        </ul>
        <div className="min-w-0">
          {choisi === "nouveau" ? <Fiche key="nouveau" agent={null} onCree={setChoisi} />
            : agent ? <div className="space-y-4" key={agent.id}><Fiche agent={agent} onCree={setChoisi} /><Niveaux agent={agent} taches={d.taches.filter((t) => t.agent_id === agent.id)} /><Journal agentId={agent.id} /></div>
            : <p className="text-sm text-muted-foreground">Choisir un collègue pour voir sa fiche et ses niveaux.</p>}
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Travaux récents</CardTitle></CardHeader>
        <CardContent>
          {!d.travaux.length ? <p className="text-sm text-muted-foreground">Aucun travail déposé.</p> : (
            <ul className="divide-y">
              {d.travaux.map((w) => {
                const etat = etatTravail(w.statut, w.expire_le);
                return (
                  <li key={w.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <div className="min-w-0">
                      <p className="break-words font-medium">{w.titre}</p>
                      <p className="text-xs text-muted-foreground">
                        {d.agents.find((a) => a.id === w.agent_id)?.nom ?? "Agent"} · {libelleTache(w.tache)} · {w.affaire_id ? d.affaires[w.affaire_id] ?? "Affaire" : "Sans affaire"} · préparé le {dateFr(w.prepare_le)}
                      </p>
                      <p className="text-xs">
                        {w.decide_par ? `Décidé par ${d.noms[w.decide_par] ?? "une personne"}${w.decide_le ? ` le ${dateFr(w.decide_le)}` : ""}` : etat === "expire" ? "Expiré sans décision" : "En attente d'une personne"}
                        {w.motif ? ` — ${w.motif}` : ""}
                      </p>
                    </div>
                    <Badge variant={etat === "refuse" ? "destructive" : etat === "a_valider" ? "default" : "secondary"} className="w-fit shrink-0">{LIBELLE_TRAVAIL[etat]}</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={toutSuspendre} onOpenChange={setToutSuspendre}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Tout suspendre ?</AlertDialogTitle>
            <AlertDialogDescription>Plus aucun dépôt ni décision tant que les collègues IA ne sont pas rallumés. Les fiches et les travaux sont conservés.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={() => action.mutate({ fonction: "agents_ia_tout_suspendre", message: "Collègues IA éteints" })}>Tout suspendre</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Fiche({ agent, onCree }: { agent: Agent | null; onCree: (id: string) => void }) {
  const action = useAction();
  const [f, setF] = useState({ code: agent?.code ?? "", nom: agent?.nom ?? "", metier: agent?.metier ?? "", description: agent?.description ?? "", adresse: agent?.adresse_mail ?? "" });
  const [responsable, setResponsable] = useState<string | null>(agent?.responsable_id ?? null);
  const champ = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  const valide = f.nom.trim() !== "" && CODE_AGENT.test(f.code);
  const enregistrer = () => action.mutate({ fonction: "agent_ia_enregistrer", message: agent ? "Fiche enregistrée" : "Collègue créé, en projet",
    args: { _id: agent?.id ?? null, _code: f.code, _nom: f.nom, _metier: f.metier, _description: f.description, _responsable_id: responsable, _adresse_mail: f.adresse } },
    { onSuccess: (id) => { if (!agent) onCree(id as string); } });
  const statut = (s: StatutAgent, message: string) => action.mutate({ fonction: "agent_ia_statut", args: { _id: agent!.id, _statut: s }, message });
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">{agent ? agent.nom : "Nouveau collègue"}</CardTitle>
        {agent && <div className="flex flex-wrap items-center gap-2">
          <Badge variant={couleurStatut[agent.statut]}>{STATUTS_AGENT[agent.statut]}</Badge>
          {agent.statut !== "en_service" && <Button size="sm" variant="outline" disabled={action.isPending} onClick={() => statut("en_service", "Mis en service")}>Mettre en service</Button>}
          {agent.statut === "en_service" && <Button size="sm" variant="destructive" disabled={action.isPending} onClick={() => statut("suspendu", "Suspendu : plus aucun dépôt")}>Suspendre</Button>}
        </div>}
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        <div><Label htmlFor="ia-nom">Nom</Label><Input id="ia-nom" maxLength={80} {...champ("nom")} /></div>
        <div><Label htmlFor="ia-code">Code (minuscules et _)</Label><Input id="ia-code" maxLength={40} disabled={!!agent} {...champ("code")} /></div>
        <div><Label htmlFor="ia-metier">Métier</Label><Input id="ia-metier" maxLength={80} {...champ("metier")} /></div>
        <div><Label htmlFor="ia-mail">Adresse mail</Label><Input id="ia-mail" type="email" maxLength={200} {...champ("adresse")} /></div>
        <div className="sm:col-span-2">
          <Label>Personne qui en répond</Label>
          <ResponsableCombobox label="Personne qui en répond" value={responsable} onChange={setResponsable} />
          {!responsable && <p className="mt-1 text-xs text-muted-foreground">Obligatoire pour la mise en service.</p>}
        </div>
        <div className="sm:col-span-2"><Label htmlFor="ia-desc">Description</Label><Textarea id="ia-desc" rows={3} maxLength={2000} {...champ("description")} /></div>
        <div className="sm:col-span-2 flex justify-end"><Button onClick={enregistrer} disabled={!valide || action.isPending}>{agent ? "Enregistrer" : "Créer"}</Button></div>
      </CardContent>
    </Card>
  );
}

function Niveaux({ agent, taches }: { agent: Agent; taches: Tache[] }) {
  const action = useAction();
  const [nouvelle, setNouvelle] = useState("");
  const regler = (tache: string, niveau: number, plafond: number, message = "Niveau enregistré") =>
    action.mutate({ fonction: "agent_ia_tache_regler", args: { _agent: agent.id, _tache: tache, _niveau: niveau, _plafond: plafond }, message });
  const manquantes = TACHES_SEULES.filter((t) => !taches.some((x) => x.tache === t.code));
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Niveaux par tâche</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">Aujourd'hui, aucun niveau ne déclenche d'action : tout travail reste à valider par une personne.</p>
        {!taches.length && <p className="text-sm text-muted-foreground">Aucune tâche : ce collègue ne peut rien déposer.</p>}
        {taches.map((t) => (
          <div key={t.tache} className="grid gap-2 border-b pb-3 last:border-0 sm:grid-cols-[minmax(0,1fr)_12rem_7rem] sm:items-start">
            <div className="min-w-0">
              <p className="break-words font-medium">{libelleTache(t.tache)}</p>
              <p className="text-xs text-muted-foreground">{NIVEAUX_IA[t.niveau]?.phrase}</p>
            </div>
            <Select value={String(t.niveau)} onValueChange={(v) => regler(t.tache, Number(v), t.plafond_jour)} disabled={action.isPending}>
              <SelectTrigger aria-label={`Niveau : ${libelleTache(t.tache)}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {NIVEAUX_IA.map((n) => <SelectItem key={n.niveau} value={String(n.niveau)} disabled={n.niveau === 3 && !peutFaireSeul(t.tache)}>{n.niveau} · {n.court}</SelectItem>)}
              </SelectContent>
            </Select>
            <label className="flex items-center gap-2 text-xs text-muted-foreground sm:flex-col sm:items-stretch sm:gap-1">
              <span className="shrink-0">Maximum par jour</span>
              <Input type="number" min={0} max={500} className="h-9" defaultValue={t.plafond_jour} key={t.plafond_jour} aria-label={`Maximum par jour : ${libelleTache(t.tache)}`}
                onBlur={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 0 && n <= 500 && n !== t.plafond_jour) regler(t.tache, t.niveau, n, "Maximum enregistré"); }} />
            </label>
          </div>
        ))}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input value={nouvelle} onChange={(e) => setNouvelle(e.target.value)} maxLength={80} placeholder="Nouvelle tâche (texte court)" aria-label="Nouvelle tâche" />
          <Button variant="outline" disabled={nouvelle.trim().length < 2 || action.isPending || taches.some((t) => t.tache === nouvelle.trim())}
            onClick={() => { regler(nouvelle.trim(), 1, 20, "Tâche ajoutée, niveau 1"); setNouvelle(""); }}>Ajouter</Button>
        </div>
        {manquantes.length > 0 && <div className="flex flex-wrap gap-2">
          {manquantes.map((t) => <Button key={t.code} size="sm" variant="ghost" disabled={action.isPending} onClick={() => regler(t.code, 1, 20, "Tâche ajoutée, niveau 1")}><Plus className="mr-1 h-3 w-3" />{t.libelle}</Button>)}
        </div>}
      </CardContent>
    </Card>
  );
}

/** Les 20 derniers réglages du collègue, « Tout suspendre » compris (il les concerne tous). */
async function chargerJournal(agentId: string) {
  const r = await db.from("agents_ia_journal").select("id,agent_id,evenement,avant,apres,fait_par,fait_le")
    .or(`agent_id.eq.${agentId},agent_id.is.null`).order("fait_le", { ascending: false }).order("id").limit(20);
  if (r.error) throw new Error(r.error.message);
  const lignes = (r.data ?? []) as LigneJournal[];
  const ids = [...new Set(lignes.flatMap((l) => [l.fait_par, l.avant?.["responsable_id"], l.apres?.["responsable_id"]]).filter(Boolean))] as string[];
  const p = ids.length ? await db.from("profiles").select("id,full_name").in("id", ids) : { data: [], error: null };
  if (p.error) throw new Error(p.error.message);
  return { lignes, noms: Object.fromEntries((p.data ?? []).map((x: { id: string; full_name: string | null }) => [x.id, x.full_name ?? "Personne sans nom"])) as Record<string, string> };
}

function Journal({ agentId }: { agentId: string }) {
  const q = useQuery({ queryKey: [...CLE, "journal", agentId], queryFn: () => chargerJournal(agentId), retry: false });
  const nom = (id: string) => q.data?.noms[id] ?? "une personne";
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Derniers réglages</CardTitle></CardHeader>
      <CardContent>
        {q.isError ? <p className="text-sm text-destructive">Chargement impossible : {q.error.message}</p>
          : !q.data ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Chargement du journal" />
          : !q.data.lignes.length ? <p className="text-sm text-muted-foreground">Aucun réglage enregistré.</p>
          : <ul className="divide-y" aria-label="Derniers réglages">
              {q.data.lignes.map((l) => (
                <li key={l.id} className="py-2">
                  <p className="break-words text-sm">{decrireJournal(l, nom)}</p>
                  <p className="text-xs text-muted-foreground">{nom(l.fait_par)}, le {new Date(l.fait_le).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}</p>
                </li>
              ))}
            </ul>}
      </CardContent>
    </Card>
  );
}
