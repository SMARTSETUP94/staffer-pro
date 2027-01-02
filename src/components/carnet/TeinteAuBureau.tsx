/**
 * Sous chaque teinte d'un chantier, au bureau : le carnet, et l'échantillon (demandé, fait, envoyé, accepté ou refusé).
 * Avec l'interrupteur des liens (lot 2.30), l'accord du client se demande d'ici ; la réponse ne change pas l'état.
 */
import { lazy, Suspense, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BookOpen, Camera, Check, MessageSquare, RotateCcw, Save, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAccords } from "@/components/visuels/AccordVisuel";
import { noterDemandeAccord, noterEchantillon, servirFiche, envoyerPhotoBureau } from "@/lib/carnet/carnet.functions";
import { formulairePhoto } from "@/lib/carnet/attente";
import { depuisTeinte, gestesDepuis, NOM_ETAT, referenceLisible, type ChantierTeintes, type EtatEchantillon, type TeinteDuChantier } from "@/lib/carnet/regles";
import { blocsFiche, pdfTeintes, rangerFiche } from "@/lib/carnet/fiche-teintes";
import { Fiches, LesPlusProches, LigneFiche, ouvertureNeuve, trouverFiche, type Ouverture } from "./Carnet";
import { ActionsFiche } from "./ActionsFiche";
import { direBureau } from "./CarnetBureau";
import { useSourceBureau } from "./bureau";
import { jour, PhotoCarnet } from "./VueFiche";

const NouvelleDemande = lazy(() => import("@/components/liens/NouvelleDemande").then((m) => ({ default: m.NouvelleDemande })));
const dire = (e: unknown) => toast.error(e instanceof Error ? e.message : "Action impossible");
const GESTE: Record<EtatEchantillon, string> = { demande: "Demander un échantillon", fait: "Marquer « Fait »", envoye: "Marquer « Envoyé »", accepte: "Accepté", refuse: "Refusé", annule: "" };

export function TeinteAuBureau({ chantier, teinte, recharger }: { chantier: ChantierTeintes; teinte: TeinteDuChantier; recharger: () => Promise<unknown> }) {
  const affaireId = chantier.affaire.id;
  const source = useSourceBureau({ ecrire: chantier.ecrire, affaireId });
  const qc = useQueryClient();
  const servir = useServerFn(servirFiche);
  const [ouverture, setEtat] = useState<Ouverture>({ mode: "liste" });
  // À la fermeture, les teintes du chantier sont relues : une fiche a pu être écrite.
  const setOuverture = (o: Ouverture) => { setEtat(o); if (o.mode === "liste") void recharger(); };
  const [proches, setProches] = useState(false);
  const apres = async () => { await qc.invalidateQueries({ queryKey: source.cle }); await recharger(); };
  const garder = () => setOuverture(ouvertureNeuve(depuisTeinte(teinte), teinte.cle));
  return (
    <div className="w-full space-y-4 border-t border-border pt-3">
      <div className="space-y-2">
        {teinte.carnet.length > 0 ? (
          <>
            <p className="flex items-center gap-2 text-sm font-semibold"><BookOpen className="h-4 w-4" />Dans le carnet</p>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">{teinte.carnet.map((f) => <li key={f.id}><LigneFiche fiche={f} grand={false} onOuvrir={() => setOuverture({ mode: "fiche", fiche: f })} /></li>)}</ul>
          </>
        ) : chantier.ecrire ? <Button variant="outline" size="sm" onClick={garder}><Save />Garder cette teinte</Button> : <p className="text-sm text-muted-foreground">Pas encore dans le carnet.</p>}
        <Button variant="ghost" size="sm" aria-expanded={proches} onClick={() => setProches((p) => !p)}>Les plus proches</Button>
        {proches && <LesPlusProches source={source} couleur={teinte.ecran} onOuvrir={(p) => void trouverFiche(source, p).then((f) => { if (f) setOuverture({ mode: "fiche", fiche: f }); }).catch(dire)} />}
      </div>
      <Echantillon chantier={chantier} teinte={teinte} recharger={apres} />
      <Dialog open={ouverture.mode !== "liste"} onOpenChange={(o) => { if (!o) setOuverture({ mode: "liste" }); }}>
        <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto">
          <DialogHeader><DialogTitle>Carnet de teintes</DialogTitle><DialogDescription>{teinte.demande || teinte.finition} · {chantier.affaire.numero}</DialogDescription></DialogHeader>
          {ouverture.mode !== "liste" && (
            <Fiches source={source} ouverture={ouverture} setOuverture={setOuverture} dire={direBureau} retour="Fermer"
              actionsFiche={(f) => (
                <>
                  {chantier.ecrire && !f.chantiers.some((c) => c.id === affaireId) && (
                    <Button variant="outline" onClick={() => void servir({ data: { id: f.id, affaireId, cle: teinte.cle } }).then(apres).then(() => toast.success("Cette teinte sert sur ce chantier")).catch(dire)}><Check />Elle sert sur ce chantier</Button>
                  )}
                  <ActionsFiche fiche={f} ecrire={chantier.ecrire} cle={source.cle} onRetiree={() => setOuverture({ mode: "liste" })} />
                </>
              )} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Echantillon({ chantier, teinte, recharger }: { chantier: ChantierTeintes; teinte: TeinteDuChantier; recharger: () => Promise<unknown> }) {
  const affaireId = chantier.affaire.id;
  const e = teinte.echantillon;
  const noter = useServerFn(noterEchantillon);
  const envoyer = useServerFn(envoyerPhotoBureau);
  const lier = useServerFn(noterDemandeAccord);
  const { permis, demandes, recharger: relireAccords } = useAccords(affaireId, Boolean(e?.lien_demande));
  const [voulu, setVoulu] = useState(e?.voulu_le ?? ""); const [aQui, setAQui] = useState(e?.a_qui ?? ""); const [mot, setMot] = useState(e?.mot ?? "");
  useEffect(() => { setVoulu(e?.voulu_le ?? ""); setAQui(e?.a_qui ?? ""); setMot(e?.mot ?? ""); }, [e?.version]);
  const [occupe, setOccupe] = useState(false);
  const [preparee, setPreparee] = useState<string | null>(null);
  const version = e?.version ?? chantier.versions[teinte.cle] ?? 0;
  const champs = { voulu_le: voulu || null, a_qui: aQui, mot };
  const change = Boolean(e) && (champs.voulu_le !== e!.voulu_le || aQui !== e!.a_qui || mot !== e!.mot);
  const demande = demandes.find((d) => d.id === e?.lien_demande);
  const reponse = demande?.reponses[demande.reponses.length - 1];
  const reference = referenceLisible(teinte);

  async function geste(etat: EtatEchantillon | "retour" | null) {
    setOccupe(true);
    try {
      const r = await noter({ data: { affaireId, cle: teinte.cle, version, etat: etat as never, champs } });
      if (r.conflit) toast.error("L’échantillon a changé entre-temps : voici sa dernière version.");
      await recharger();
    } catch (x) { dire(x); } finally { setOccupe(false); }
  }
  async function ajouterPhoto(file: File) {
    if (!e) return;
    setOccupe(true);
    try {
      const { enJpeg } = await import("@/lib/chantier/photo");
      const r = await envoyer({ data: formulairePhoto({ id: crypto.randomUUID(), teinte: null, echantillon: e.id, prenom: "" }, await enJpeg(file)) }) as { refus?: string };
      if (r.refus) toast.error(r.refus); else toast.success("Photo enregistrée");
      await recharger();
    } catch (x) { dire(x); } finally { setOccupe(false); }
  }
  async function preparerAccord() {
    setOccupe(true);
    try {
      const bloc = blocsFiche([teinte], { client: true });
      const titre = `Échantillon de teinte — ${bloc[0]!.titre}`;
      const octets = await pdfTeintes(titre, [chantier.affaire.numero, chantier.affaire.nom].filter(Boolean).join(" · "), bloc);
      setPreparee(await rangerFiche(affaireId, `${titre}.pdf`, octets));
    } catch (x) { dire(x); } finally { setOccupe(false); }
  }

  if (!e && !chantier.modifier) return null;
  const nomme = teinte.demande || teinte.finition;
  return (
    <section className="space-y-2" aria-label={`Échantillon ${nomme}`}>
      <p className="text-sm font-semibold">Échantillon : {e ? NOM_ETAT[e.etat] : "pas demandé"}</p>
      {e && (
        <ul className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
          {(["demande", "fait", "envoye", "accepte", "refuse"] as const).filter((k) => e.jalons[k]).map((k) => <li key={k}>{NOM_ETAT[k]} le {jour(e.jalons[k]!.le)} par {e.jalons[k]!.par}</li>)}
        </ul>
      )}
      {e && e.photos.length > 0 && <div className="flex flex-wrap gap-2">{e.photos.map((p) => <PhotoCarnet key={p.id} source={{ photo: async (id) => (await import("./bureau")).photoAuthentifiee(id) }} id={p.id} par={p.par} le={p.le} />)}</div>}
      {chantier.modifier && (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-xs">Voulu le<Input type="date" value={voulu} onChange={(ev) => setVoulu(ev.target.value)} /></label>
            <label className="text-xs">Pour qui<Input value={aQui} maxLength={120} onChange={(ev) => setAQui(ev.target.value)} /></label>
            <label className="text-xs">Un mot<Input value={mot} maxLength={500} onChange={(ev) => setMot(ev.target.value)} /></label>
          </div>
          <div className="flex flex-wrap gap-2">
            {gestesDepuis(e?.etat ?? null).map((g) => <Button key={g} size="sm" variant={g === "refuse" ? "outline" : "default"} disabled={occupe} onClick={() => void geste(g)}>{GESTE[g]}</Button>)}
            {change && <Button size="sm" variant="outline" disabled={occupe} onClick={() => void geste(null)}>Enregistrer la date et le mot</Button>}
            {e && e.etat !== "annule" && <Button size="sm" variant="ghost" disabled={occupe} onClick={() => void geste("retour")}><RotateCcw />Revenir d’un pas</Button>}
            {e && e.photos.length < 4 && (
              <Button asChild size="sm" variant="ghost" disabled={occupe}><label className="cursor-pointer"><Camera />Photo
                <input type="file" accept="image/*" className="sr-only" aria-label={`Photo de l’échantillon ${nomme}`} onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ""; if (f) void ajouterPhoto(f); }} /></label></Button>
            )}
          </div>
        </>
      )}
      {permis && e && demande && !reponse && <p className="text-sm text-muted-foreground">Accord demandé le {jour(demande.cree_le)}, pas encore de réponse.</p>}
      {permis && e && reponse && (
        <p className="flex items-start gap-1.5 text-sm">
          {reponse.contenu["decision"] === "valide" ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-warning" />}
          <span>{reponse.contenu["decision"] === "valide" ? "Accord" : "Changement demandé"} de {String(reponse.contenu["nom"] ?? "la personne")} le {jour(reponse.cree_le)}
            {reponse.contenu["decision"] !== "valide" && reponse.contenu["mot"] ? ` : « ${String(reponse.contenu["mot"])} »` : ""}</span>
        </p>
      )}
      {permis && chantier.modifier && e && e.etat !== "annule" && (!reponse || reponse.contenu["decision"] !== "valide") && (
        <Button variant="outline" size="sm" disabled={occupe} onClick={() => void preparerAccord()}><Send />Demander l’accord du client</Button>
      )}
      {preparee && e && (
        <Suspense fallback={null}>
          <NouvelleDemande affaireId={affaireId} onFermer={() => setPreparee(null)}
            prepare={{ objet: "teinte", documents: [preparee], question: `Validez-vous la teinte « ${e.nom} » (${reference}) ?` }}
            onCree={(id) => { void lier({ data: { id: e.id, demandeId: id } }).then(recharger).then(relireAccords).catch(dire); }} />
        </Suspense>
      )}
    </section>
  );
}
