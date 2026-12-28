/** Réglages RH : signature, règles, modèles de contrat, reprise de l'ancien fichier Excel. */
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Etats } from "@/components/heures-equipe/commun";
import { dateJJ, lireHistorique, nombre, type LigneReprise, type PersonneTexte } from "@/lib/rh";
import { Carte, Champ, CHAMP, Pastille, rpcRh, useActionRh, useRh } from "./commun";
import { TexteContrat } from "./TexteContrat";

type Modele = { id: string; genre: "contrat" | "avenant"; nom: string; corps: string; statut: "brouillon" | "actif" | "ancien"; note: string | null; cree_le: string; active_le: string | null; active_par: string | null };
type R = { options: { signature_lien: "ouvert" | "ferme"; coupe_mois: boolean; delai_signature: number; certification: string; mail_rh: string; mention_signataire: string; signataires: string[] }; admin: boolean; signataires: string[]; administrateurs: { id: string; nom: string }[]; modeles: Modele[] };
export function Reglages() {
  const q = useRh<R>(["reglages"], "rh_reglages"), action = useActionRh(), d = q.data, option = (cle: string, valeur: unknown, ok = "Réglage enregistré.") => action.mutate({ faire: () => rpcRh("rh_option_definir", { _cle: cle, _valeur: valeur }), ok });
  const [certif, setCertif] = useState<string | null>(null), [mention, setMention] = useState<string | null>(null);
  return (
    <Etats chargement={q.isLoading} erreur={q.error as Error | null}>{d && (
      <div className="space-y-4">
        <Carte titre="Signature">
          <div className="flex flex-wrap items-center justify-between gap-3"><div className="max-w-xl"><strong className="font-medium">Signature par lien personnel</strong><p className="text-sm text-muted-foreground">La personne ouvre son lien, donne sa date de naissance, lit et signe au doigt. L'outil garde l'heure, l'appareil et l'empreinte du texte. C'est une signature électronique simple : à faire valider avant de remplacer Adobe Sign.</p></div><Button variant={d.options.signature_lien === "ouvert" ? "default" : "outline"} className="h-11" disabled={!d.admin} onClick={() => option("signature_lien", d.options.signature_lien === "ouvert" ? "ferme" : "ouvert")}>{d.options.signature_lien === "ouvert" ? "Ouverte. Fermer" : "Fermée. Ouvrir"}</Button></div>
          <Champ label="Qui signe pour Set Up"><select className={`${CHAMP} max-w-sm`} disabled={!d.admin} value={d.options.signataires[0] ?? ""} onChange={(e) => option("signataires", e.target.value ? [e.target.value] : [])}><option value="">Personne</option>{d.administrateurs.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}</select></Champ>
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); option("mention_signataire", (mention ?? "").trim()); }}><div className="w-full max-w-sm"><Champ label="Nom et titre imprimés sous la signature"><input className={CHAMP} disabled={!d.admin} value={mention ?? d.options.mention_signataire} onChange={(e) => setMention(e.target.value)} /></Champ></div><Button className="h-11" variant="outline" disabled={!d.admin || mention === null || mention.trim() === d.options.mention_signataire}>Enregistrer</Button></form>
          {!d.admin && <p className="text-sm text-muted-foreground">Ces réglages sont réservés aux administrateurs.</p>}
        </Carte>
        <Carte titre="Règles">
          <label className="flex min-h-11 items-center gap-3 text-[15px]"><input type="checkbox" className="h-5 w-5" checked={d.options.coupe_mois} onChange={(e) => option("coupe_mois", e.target.checked)} />Un nouveau contrat à chaque début de mois</label>
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); option("certification", certif ?? ""); }}><div className="w-full max-w-sm"><Champ label="Numéro de certification professionnelle"><input className={CHAMP} value={certif ?? d.options.certification} onChange={(e) => setCertif(e.target.value)} /></Champ></div><Button className="h-11" variant="outline" disabled={certif === null || certif === d.options.certification}>Enregistrer</Button></form>
        </Carte>
        <Carte titre="Modèles de contrat"><p className="text-sm text-muted-foreground">Le modèle actif sert à tous les nouveaux contrats. Modifier un modèle actif crée une nouvelle version : les contrats déjà validés ne changent pas.</p>{d.modeles.map((m) => <ModeleVu key={`${m.id}${m.statut}`} m={m} admin={d.admin} />)}</Carte>
        <Reprise />
      </div>)}</Etats>
  );
}
function ModeleVu({ m, admin }: { m: Modele; admin: boolean }) {
  const [vue, setVue] = useState<"" | "lire" | "ecrire">(""), [nom, setNom] = useState(m.nom), [corps, setCorps] = useState(m.corps), action = useActionRh();
  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0 flex-1 basis-60"><strong className="font-medium">{m.nom}</strong> <Pastille ton={m.statut === "actif" ? "ok" : m.statut === "brouillon" ? "orange" : "neutre"}>{m.statut === "actif" ? "Actif" : m.statut === "brouillon" ? "Brouillon" : "Ancien"}</Pastille>{m.note && <p className="text-sm text-muted-foreground">{m.note}</p>}{m.active_par && m.active_le && <p className="text-xs text-muted-foreground">Activé le {dateJJ(m.active_le)} par {m.active_par}</p>}</div>
        <div className="flex flex-wrap gap-2"><Button variant="outline" className="h-11" onClick={() => setVue(vue === "lire" ? "" : "lire")}>{vue === "lire" ? "Fermer" : "Lire"}</Button><Button variant="outline" className="h-11" onClick={() => setVue(vue === "ecrire" ? "" : "ecrire")}>Modifier</Button>{m.statut !== "actif" && admin && <Button className="h-11" disabled={action.isPending} onClick={() => { if (confirm(`Utiliser « ${m.nom} » pour tous les nouveaux contrats ?`)) action.mutate({ faire: () => rpcRh("rh_modele_activer", { _id: m.id }), ok: "Modèle activé." }); }}>Activer</Button>}</div></div>
      {vue === "lire" && <div className="max-h-[70vh] overflow-y-auto rounded-lg bg-muted/40 p-4"><TexteContrat texte={m.corps} /></div>}
      {vue === "ecrire" && <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); action.mutate({ faire: () => rpcRh("rh_modele_enregistrer", { _id: m.id, _genre: m.genre, _nom: nom, _corps: corps }), ok: m.statut === "brouillon" ? "Modèle enregistré." : "Nouvelle version enregistrée, en brouillon.", apres: () => setVue("") }); }}><Champ label="Nom"><input className={CHAMP} value={nom} onChange={(e) => setNom(e.target.value)} /></Champ><Champ label="Texte"><textarea className={`${CHAMP} h-96 py-2 font-mono text-[13px]`} value={corps} onChange={(e) => setCorps(e.target.value)} /></Champ><p className="text-sm text-muted-foreground"># pour un titre, ## pour une rubrique, un tiret pour une puce, === pour changer de page. Les blancs entre accolades se remplissent seuls : {"{{salarie}} {{adresse}} {{naissance}} {{poste}} {{categorie}} {{classification}} {{chantiers}} {{numero_objet}} {{lieu}} {{debut}} {{fin}} {{taux}} {{emission}} {{duree_travail}} {{certification}} {{mail_rh}} {{numero}}"}</p><Button className="h-11" disabled={action.isPending}>Enregistrer</Button></form>}
    </div>
  );
}
function Reprise() {
  const action = useActionRh(), champ = useRef<HTMLInputElement>(null), [lu, setLu] = useState<{ pretes: LigneReprise[]; inconnus: string[]; invalides: number; bilan: { contrats: number; deja: number; chevauchent: number } } | null>(null), [occupe, setOccupe] = useState(false);
  const lire = async (f: File) => {
    setOccupe(true);
    try {
      const X = await import("xlsx-js-style"), w = X.read(await f.arrayBuffer(), { type: "array", cellDates: true, sheets: ["Historiques"] }), s = w.Sheets.Historiques; if (!s) throw new Error("Ce fichier n'a pas de feuille « Historiques ».");
      const t = await rpcRh<{ personnes: PersonneTexte[] }>("rh_personnes", { _toutes: true }), r = lireHistorique(X.utils.sheet_to_json(s, { header: 1, raw: true }) as unknown[][], t.personnes); if (!r.pretes.length) throw new Error("Aucun contrat reconnu dans ce fichier.");
      setLu({ ...r, bilan: await rpcRh("rh_reprise", { _lignes: r.pretes, _essai: true }) });
    } catch (e) { toast.error((e as Error).message, { duration: 9000 }); } finally { setOccupe(false); if (champ.current) champ.current.value = ""; }
  };
  return (
    <Carte titre="Reprendre l'historique du générateur Excel"><p className="text-sm text-muted-foreground">Lit la feuille « Historiques » dans votre navigateur et montre ce qui sera ajouté. Ces contrats sont marqués « repris » : l'ancien fichier ne dit pas s'ils ont été signés.</p>
      <Champ label="Fichier .xlsm ou .xlsx"><input ref={champ} type="file" accept=".xlsm,.xlsx" className={`${CHAMP} max-w-md py-2`} disabled={occupe} onChange={(e) => e.target.files?.[0] && void lire(e.target.files[0])} /></Champ>{occupe && <p className="text-sm">Lecture en cours…</p>}
      {lu && <div className="space-y-2 rounded-lg bg-muted/50 p-3 text-sm"><p><strong>{nombre(lu.bilan.contrats, "contrat")} à ajouter</strong>, {lu.bilan.deja} déjà là, {lu.bilan.chevauchent} qui chevauchent un contrat fait ici, {lu.invalides} sans dates lisibles.</p>{lu.inconnus.length > 0 && <p>{nombre(lu.inconnus.length, "nom")} sans fiche dans Staffing, laissé{lu.inconnus.length > 1 ? "s" : ""} de côté : {lu.inconnus.join(", ")}.</p>}<div className="flex gap-2"><Button className="h-11" disabled={!lu.bilan.contrats || action.isPending} onClick={() => action.mutate({ faire: () => rpcRh("rh_reprise", { _lignes: lu.pretes, _essai: false }), ok: "Historique repris.", apres: () => setLu(null) })}>Ajouter {nombre(lu.bilan.contrats, "contrat")}</Button><Button variant="ghost" className="h-11" onClick={() => setLu(null)}>Ne rien faire</Button></div></div>}
    </Carte>
  );
}
