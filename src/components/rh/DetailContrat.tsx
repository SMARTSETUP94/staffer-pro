/** Un contrat : son texte, ses champs tant qu'il n'est pas figé, ses signatures, sa déclaration d'embauche et son journal. */
import { useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { Etats } from "@/components/heures-equipe/commun";
import { aujourdhuiParisIso } from "@/lib/heures-equipe";
import { dateJJ, libelleChantiers, messageRelance, NOM_ACTION, periode, texteDpae, type ContratDetail, type Envoi } from "@/lib/rh";
import { nomFichierContrat } from "@/lib/rh-pdf";
import { Carte, Champ, CHAMP, copier, Pastille, PastilleStatut, rpcRh, telecharger, useActionRh, useRh } from "./commun";
import { Liens } from "./Contrats";
import { Fiche } from "./Fiche";
import { TexteContrat } from "./TexteContrat";
import { useAnnuaire } from "./NouveauContrat";

const heure = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
export async function telechargerContrat(c: ContratDetail) {
  const { pdfContrat } = await import("@/lib/rh-pdf");
  const d = pdfContrat({ numero: c.numero, texte: c.texte!, empreinte: c.empreinte, nom: `${c.personne.nom} ${c.personne.prenom}`, brouillon: !c.fige_le, signature_salarie: c.signature_salarie, signe_salarie_le: c.signe_salarie_le, signature_employeur: c.signature_employeur, signe_employeur_le: c.signe_employeur_le, mention_employeur: c.mention_employeur });
  telecharger(nomFichierContrat(`${c.personne.nom} ${c.personne.prenom}`, c.du, c.numero), d.output("blob"), "application/pdf");
}
export function DetailContrat({ id, lien, signataire, onRetour, onOuvrir, envois, onEnvois }: { id: string; lien: boolean; signataire: boolean; onRetour: () => void; onOuvrir: (id?: string) => void; envois: Envoi[] | null; onEnvois: (e: Envoi[] | null) => void }) {
  const q = useRh<ContratDetail>(["contrat", id], "rh_contrat_lire", { _id: id }), c = q.data;
  return (
    <div className="space-y-4">
      <Button variant="ghost" className="h-11 px-2" onClick={onRetour}><ArrowLeft /> Tous les contrats</Button>
      {envois && envois.length > 0 && <Liens envois={envois} onFermer={() => onEnvois(null)} />}
      <Etats chargement={q.isLoading} erreur={q.error as Error | null}>{c && <Contenu key={`${c.id}${c.statut}${c.du}${c.au}`} c={c} lien={lien} signataire={signataire} onOuvrir={onOuvrir} onEnvois={onEnvois} />}</Etats>
    </div>
  );
}
type Champs = { du: string; au: string; poste: string; cadre: boolean; classification: string; taux: string; forfait: boolean; numero_objet: string; lieu: string; chantier_texte: string; chantiers: string[] };
function Contenu({ c, lien, onOuvrir, onEnvois }: { c: ContratDetail; lien: boolean; signataire: boolean; onOuvrir: (id?: string) => void; onEnvois: (e: Envoi[] | null) => void }) {
  const action = useActionRh(), annuaire = useAnnuaire(), fichier = useRef<HTMLInputElement>(null), depart: Champs = { du: c.du, au: c.au, poste: c.poste ?? "", cadre: c.cadre, classification: c.classification ?? "", taux: c.taux === null ? "" : String(c.taux), forfait: c.forfait, numero_objet: c.numero_objet ?? "", lieu: c.lieu ?? "", chantier_texte: c.chantier_texte ?? "", chantiers: c.chantiers.map((x) => x.id) };
  const [v, setV] = useState<Champs>(depart), [fiche, setFiche] = useState(false), [annuler, setAnnuler] = useState(false), [motif, setMotif] = useState(""), [signeLe, setSigneLe] = useState(aujourdhuiParisIso()), [dpae, setDpae] = useState({ le: aujourdhuiParisIso(), ref: "" });
  const brouillon = c.statut === "brouillon", change = (Object.keys(v) as (keyof Champs)[]).filter((k) => JSON.stringify(v[k]) !== JSON.stringify(depart[k])), M = <K extends keyof Champs>(k: K, x: Champs[K]) => setV({ ...v, [k]: x }), manqueFiche = c.personne.manques.filter((m) => m !== "taux horaire" && m !== "poste");
  const faire = (nom: string, args: Record<string, unknown>, ok?: string, apres?: (r: never) => void) => action.mutate({ faire: () => rpcRh(nom, { _id: c.id, ...args }), ok, apres });
  const enregistrer = () => faire("rh_contrat_modifier", { _champs: Object.fromEntries(change.map((k) => [k, k === "taux" ? (v.taux ? Number(v.taux.replace(",", ".")) : null) : v[k]])) }, "Contrat corrigé.");
  const noterSigne = async () => {
    const f = fichier.current?.files?.[0]; let chemin: string | null = null;
    if (f) {
      if (f.type !== "application/pdf" || f.size > 15e6) { toast.error("Un PDF de 15 Mo au plus."); return; }
      chemin = `rh/${c.id}/signe-${Date.now()}.pdf`; const { error } = await supabase.storage.from("contrats-intermittents").upload(chemin, f, { contentType: "application/pdf" }); if (error) { toast.error(`Le fichier n'a pas pu être rangé : ${error.message}`); return; }
    }
    faire("rh_contrat_note_signe", { _le: signeLe, _fichier: chemin }, "Noté signé.");
  };
  const ouvrirFichier = async () => { const { data, error } = await supabase.storage.from("contrats-intermittents").download(c.fichier!); if (error || !data) toast.error("Fichier introuvable."); else telecharger(c.fichier!.split("/").pop()!, data, "application/pdf"); };
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="space-y-4">
        <Carte>
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-xl font-semibold">{c.personne.prenom} {c.personne.nom}</h2><p className="text-sm text-muted-foreground">{c.numero}{c.genre === "avenant" && ", avenant"} · {periode(c.du, c.au)}</p></div><PastilleStatut statut={c.statut} /></div>
          {c.refus_mot && <p className="rounded-lg bg-red-500/10 p-3 text-sm">La personne écrit : « {c.refus_mot} »</p>}{c.annule_motif && <p className="text-sm">Annulé : {c.annule_motif}</p>}
          {brouillon && c.manques.length > 0 && <p role="alert" className="rounded-lg bg-amber-500/15 p-3 text-sm font-medium text-amber-950">Il manque : {c.manques.join(", ")}.</p>}
          <div className="flex flex-wrap gap-2">
            {brouillon && <Button className="h-11" disabled={action.isPending || change.length > 0 || c.manques.length > 0} onClick={() => action.mutate({ faire: () => rpcRh("rh_contrats_figer", { _ids: [c.id] }), ok: "Texte validé : prêt à envoyer." })}>Valider le texte</Button>}
            {(c.statut === "pret" || c.statut === "envoye") && lien && <Button className="h-11" disabled={action.isPending} onClick={() => action.mutate({ faire: () => rpcRh<{ envois: Envoi[] }>("rh_contrats_envoyer", { _ids: [c.id], _mode: "lien" }), apres: (r: { envois: Envoi[] }) => onEnvois(r.envois) })}>{c.statut === "pret" ? "Créer le lien à envoyer" : "Créer un nouveau lien"}</Button>}
            {c.statut === "pret" && <Button variant={lien ? "outline" : "default"} className="h-11" disabled={action.isPending} onClick={() => action.mutate({ faire: () => rpcRh("rh_contrats_envoyer", { _ids: [c.id], _mode: "adobe" }), ok: "Envoi noté." })}>Noter l'envoi par Adobe Sign</Button>}
            {c.statut === "envoye" && <Button variant="outline" className="h-11" onClick={() => void copier(messageRelance(c), "Relance copiée.")}>Copier une relance</Button>}
            {c.texte && <Button variant="outline" className="h-11" onClick={() => void telechargerContrat(c).catch(() => toast.error("Le PDF n'a pas pu être fait."))}>Télécharger le PDF</Button>}
            {c.fichier && <Button variant="outline" className="h-11" onClick={() => void ouvrirFichier()}>Le fichier signé</Button>}
            {["pret", "envoye", "refuse"].includes(c.statut) && <Button variant="ghost" className="h-11" onClick={() => faire("rh_contrat_rouvrir", {}, "Contrat rouvert.")}>Rouvrir pour corriger</Button>}
            {c.statut === "signe" && c.genre === "contrat" && <Button variant="ghost" className="h-11" onClick={() => faire("rh_contrat_avenant", { _du: null, _au: null, _ajouter: null }, "Avenant préparé.", (r: { id: string }) => onOuvrir(r.id))}>Faire un avenant</Button>}
            {!["annule", "remplace"].includes(c.statut) && <Button variant="ghost" className="h-11 text-destructive" onClick={() => setAnnuler(!annuler)}>Annuler</Button>}
          </div>
          {annuler && <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); faire("rh_contrat_annuler", { _motif: motif }, "Contrat annulé."); }}><input className={`${CHAMP} max-w-sm`} aria-label="Pourquoi annuler" placeholder="Pourquoi annuler ce contrat ?" value={motif} onChange={(e) => setMotif(e.target.value)} /><Button variant="destructive" className="h-11" disabled={motif.trim().length < 3}>Annuler le contrat</Button></form>}
        </Carte>
        {brouillon && manqueFiche.length > 0 && !fiche && <Button variant="outline" className="h-11 border-amber-500" onClick={() => setFiche(true)}>Compléter la fiche : {manqueFiche.join(", ")}</Button>}
        {fiche && <Fiche personne={{ ...c.personne, manques: manqueFiche }} onFermer={() => setFiche(false)} />}
        {brouillon && (
          <Carte titre="Ce qui est écrit dans le contrat">
            <div className="grid gap-3 sm:grid-cols-2">
              <Champ label="Du"><input type="date" className={CHAMP} value={v.du} onChange={(e) => M("du", e.target.value)} /></Champ><Champ label="Au"><input type="date" className={CHAMP} value={v.au} onChange={(e) => M("au", e.target.value)} /></Champ>
              <Champ label="Poste"><input className={CHAMP} value={v.poste} onChange={(e) => M("poste", e.target.value)} /></Champ><Champ label="Taux horaire brut (€)"><input className={CHAMP} inputMode="decimal" value={v.taux} onChange={(e) => M("taux", e.target.value)} /></Champ>
              <Champ label="Catégorie"><select className={CHAMP} value={v.cadre ? "1" : ""} onChange={(e) => M("cadre", !!e.target.value)}><option value="">Non-cadre</option><option value="1">Cadre</option></select></Champ><Champ label="Classification"><input className={CHAMP} value={v.classification} onChange={(e) => M("classification", e.target.value)} /></Champ>
              <Champ label="Numéro d'objet"><input className={CHAMP} value={v.numero_objet} onChange={(e) => M("numero_objet", e.target.value)} /></Champ><Champ label="Paiement"><select className={CHAMP} value={v.forfait ? "1" : ""} onChange={(e) => M("forfait", !!e.target.value)}><option value="">À l'heure</option><option value="1">Au forfait, 8 h par jour</option></select></Champ>
              <Champ label="Lieu de travail" large><input className={CHAMP} value={v.lieu} onChange={(e) => M("lieu", e.target.value)} /></Champ>
              <Champ label="Chantiers" large><select className={CHAMP} value="" onChange={(e) => e.target.value && !v.chantiers.includes(e.target.value) && M("chantiers", [...v.chantiers, e.target.value])}><option value="">Ajouter un chantier</option>{(annuaire.data?.chantiers ?? []).map((x) => <option key={x.id} value={x.id}>{x.nom.startsWith(x.numero) ? x.nom : `${x.numero} ${x.nom}`}</option>)}</select></Champ>
              <div className="flex flex-wrap gap-2 sm:col-span-2">{v.chantiers.map((x) => { const k = annuaire.data?.chantiers.find((y) => y.id === x) ?? c.chantiers.find((y) => y.id === x); return <button key={x} type="button" className="min-h-9 rounded-full bg-primary/10 px-3 text-sm" aria-label={`Retirer ${k?.numero ?? "ce chantier"}`} onClick={() => M("chantiers", v.chantiers.filter((y) => y !== x))}>{k ? libelleChantiers([k]) : "…"} ×</button>; })}</div>
              <Champ label="Nom écrit dans le contrat, s'il doit être différent" large><input className={CHAMP} value={v.chantier_texte} onChange={(e) => M("chantier_texte", e.target.value)} /></Champ>
            </div>
            <Button className="h-11" disabled={!change.length || action.isPending} onClick={enregistrer}>Enregistrer</Button>
          </Carte>
        )}
        {["pret", "envoye", "reprise"].includes(c.statut) && (
          <Carte titre="Signé ailleurs">
            <p className="text-sm text-muted-foreground">Contrat signé avec Adobe Sign ou sur papier : notez la date et rangez le PDF signé.</p>
            <div className="grid items-end gap-3 sm:grid-cols-2"><Champ label="Signé le"><input type="date" className={CHAMP} max={aujourdhuiParisIso()} value={signeLe} onChange={(e) => setSigneLe(e.target.value)} /></Champ><Champ label="PDF signé, si vous l'avez"><input ref={fichier} type="file" accept="application/pdf" className={`${CHAMP} py-2`} /></Champ></div>
            <Button className="h-11" variant="outline" disabled={action.isPending} onClick={() => void noterSigne()}>Noter signé</Button>
          </Carte>
        )}
        {!["annule", "remplace", "reprise"].includes(c.statut) && (
          <Carte titre="Déclaration d'embauche (DPAE)">
            {c.dpae_le ? <div className="flex flex-wrap items-center gap-3"><Pastille ton="ok">Faite le {dateJJ(c.dpae_le)}{c.dpae_ref && `, ${c.dpae_ref}`}</Pastille><Button variant="ghost" className="h-11" onClick={() => action.mutate({ faire: () => rpcRh("rh_dpae_noter", { _ids: [c.id], _le: null, _ref: null }), ok: "Retiré." })}>Retirer</Button></div> : (
              <><p className="text-sm text-muted-foreground">À faire à l'URSSAF avant la prise de poste. L'outil ne l'envoie pas : il prépare les informations et garde la date.</p>
                <div className="grid items-end gap-3 sm:grid-cols-2"><Champ label="Faite le"><input type="date" className={CHAMP} max={aujourdhuiParisIso()} value={dpae.le} onChange={(e) => setDpae({ ...dpae, le: e.target.value })} /></Champ><Champ label="Référence"><input className={CHAMP} value={dpae.ref} onChange={(e) => setDpae({ ...dpae, ref: e.target.value })} /></Champ></div>
                <div className="flex flex-wrap gap-2"><Button variant="outline" className="h-11" onClick={() => void copier(texteDpae(c, c.naissance))}>Copier les informations</Button><Button className="h-11" disabled={action.isPending} onClick={() => action.mutate({ faire: () => rpcRh("rh_dpae_noter", { _ids: [c.id], _le: dpae.le, _ref: dpae.ref }), ok: "Déclaration notée." })}>Noter la déclaration</Button></div></>
            )}
          </Carte>
        )}
        <Carte titre="Journal"><ul className="space-y-1 text-sm">{c.journal.map((j, i) => <li key={i}><span className="text-muted-foreground">{heure(j.le)}</span> {NOM_ACTION[j.action] ?? j.action}{j.par && `, ${j.par}`}</li>)}{c.signe_salarie_ip && <li className="text-muted-foreground">Signé depuis l'adresse {c.signe_salarie_ip}{c.signe_salarie_appareil && `, ${c.signe_salarie_appareil.slice(0, 80)}`}</li>}{c.empreinte && <li className="break-all text-xs text-muted-foreground">Empreinte du texte : {c.empreinte}</li>}</ul></Carte>
      </div>
      <Carte titre="Le texte">{c.texte ? <TexteContrat texte={c.texte} /> : <p className="text-sm text-muted-foreground">Contrat repris du générateur Excel : le texte est dans l'ancien fichier.</p>}</Carte>
    </div>
  );
}
