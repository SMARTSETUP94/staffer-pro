/** Les contrats : ce que le planning demande, puis chaque contrat jusqu'à sa signature. */
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Etats, NavigationJour } from "@/components/heures-equipe/commun";
import { dateJJ, jourCourt, libelleChantiers, messageEnvoi, messageRelance, nombre, periode, type ContratRh, type ContratsLus, type DemandeRh, type Envoi, type Proposition, type StatutContrat } from "@/lib/rh";
import { CHAMP, Carte, copier, decalerMois, finMois, nomMoisAnnee, Pastille, PastilleStatut, rpcRh, useActionRh, useRh } from "./commun";
import { DetailContrat } from "./DetailContrat";
import { Fiche } from "./Fiche";
import { NouveauContrat } from "./NouveauContrat";
import { Signature } from "./Signature";

type Etape = "preparer" | "brouillon" | "pret" | "attente" | "signe" | "tous";
const ETAPES: { cle: Etape; nom: string; statuts: StatutContrat[] }[] = [
  { cle: "preparer", nom: "À préparer", statuts: [] }, { cle: "brouillon", nom: "À vérifier", statuts: ["brouillon", "refuse"] }, { cle: "pret", nom: "À envoyer", statuts: ["pret"] },
  { cle: "attente", nom: "En attente de signature", statuts: ["envoye", "a_contresigner"] }, { cle: "signe", nom: "Signés", statuts: ["signe"] }, { cle: "tous", nom: "Tous", statuts: ["brouillon", "refuse", "pret", "envoye", "a_contresigner", "signe", "reprise", "remplace", "annule"] },
];
const cleP = (p: Proposition) => `${p.genre}|${p.personne.employe_id}|${p.du}|${p.contrat_id ?? ""}`;
const VERBE: Record<Proposition["genre"], string> = { creer: "Contrat à faire", allonger: "Le planning s'est allongé", raccourcir: "Le planning s'est raccourci", chantier: "Chantier absent du contrat", inutile: "Plus aucun jour prévu" };

export function Contrats({ date, id, onDate, onOuvrir }: { date: string; id?: string; onDate: (d: string) => void; onOuvrir: (id?: string) => void }) {
  const du = `${date.slice(0, 7)}-01`, au = finMois(date), q = useRh<ContratsLus>(["contrats", du], "rh_contrats_lire", { _du: du, _au: au }), action = useActionRh();
  const [etape, setEtape] = useState<Etape>("preparer"), [choix, setChoix] = useState<Record<string, boolean>>({}), [recherche, setRecherche] = useState(""), [fiche, setFiche] = useState<string | null>(null), [nouveau, setNouveau] = useState<false | "main" | DemandeRh>(false);
  const [envois, setEnvois] = useState<Envoi[] | null>(null), [bloques, setBloques] = useState<{ id: string; numero: string; personne: string; manques: string[] }[]>([]), [signer, setSigner] = useState(false), [signature, setSignature] = useState<string | null>(null);
  const d = q.data, filtre = (x: { personne: { nom: string; prenom: string }; chantiers: { numero: string; nom: string }[] }) => !recherche.trim() || `${x.personne.prenom} ${x.personne.nom} ${x.chantiers.map((c) => `${c.numero} ${c.nom}`).join(" ")}`.toLowerCase().includes(recherche.trim().toLowerCase());
  const props = useMemo(() => (d?.a_faire ?? []).filter(filtre), [d, recherche]); // eslint-disable-line react-hooks/exhaustive-deps
  const statuts = ETAPES.find((e) => e.cle === etape)!.statuts, liste = (d?.contrats ?? []).filter((c) => statuts.includes(c.statut) && filtre(c)), compte = (e: (typeof ETAPES)[number]) => e.cle === "preparer" ? (d?.a_faire.length ?? 0) + (d?.demandes.length ?? 0) : (d?.contrats ?? []).filter((c) => e.statuts.includes(c.statut)).length;
  const aCreer = props.filter((p) => p.genre === "creer"), pris = aCreer.filter((p) => choix[cleP(p)] ?? true), coches = liste.filter((c) => choix[c.id]), sansSignature = (d?.contrats ?? []).filter((c) => ["pret", "envoye", "a_contresigner"].includes(c.statut) && !c.signe_employeur_le);

  if (id) return <DetailContrat id={id} lien={d?.signature_lien === "ouvert"} signataire={d?.signataire ?? false} onRetour={() => onOuvrir()} onOuvrir={onOuvrir} onEnvois={setEnvois} envois={envois} />;
  const preparer = (ps: Proposition[]) => action.mutate({ faire: () => rpcRh("rh_contrats_preparer", { _lignes: ps.map((p) => ({ employe_id: p.personne.employe_id, du: p.du, au: p.au, chantiers: p.chantiers.map((c) => c.id), source: "planning" })) }), ok: `${nombre(ps.length, "contrat")} préparé${ps.length > 1 ? "s" : ""}.`, apres: () => { setChoix({}); setEtape("brouillon"); } });
  const figer = (ids: string[]) => action.mutate({ faire: () => rpcRh<{ figes: number; bloques: typeof bloques }>("rh_contrats_figer", { _ids: ids }), apres: (r: { figes: number; bloques: typeof bloques }) => { setBloques(r.bloques); if (r.figes) toast.success(`${nombre(r.figes, "texte")} validé${r.figes > 1 ? "s" : ""}.`); setChoix({}); if (!r.bloques.length) setEtape("pret"); } });
  const envoyer = (ids: string[], mode: "lien" | "adobe") => action.mutate({ faire: () => rpcRh<{ envois: Envoi[] }>("rh_contrats_envoyer", { _ids: ids, _mode: mode }), ok: mode === "adobe" ? "Envoi noté." : undefined, apres: (r: { envois: Envoi[] }) => { setChoix({}); if (mode === "lien") setEnvois(r.envois); setEtape("attente"); } });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <NavigationJour libelle={nomMoisAnnee(date)} precedent="Mois précédent" suivant="Mois suivant" onAvant={() => onDate(decalerMois(date, -1))} onApres={() => onDate(decalerMois(date, 1))} />
        <div className="flex flex-wrap gap-2">
          {d?.signataire && sansSignature.length > 0 && <Button variant="outline" className="h-11" onClick={() => setSigner(!signer)}>Signer pour Set Up ({sansSignature.length})</Button>}
          <Button className="h-11" onClick={() => setNouveau("main")}>Nouveau contrat</Button>
        </div>
      </div>
      {nouveau && <NouveauContrat key={nouveau === "main" ? "main" : nouveau.id} demande={nouveau === "main" ? null : nouveau} onFermer={() => setNouveau(false)} onFait={() => { setNouveau(false); setEtape("brouillon"); }} />}
      {signer && (
        <Carte titre={`Signer ${nombre(sansSignature.length, "contrat")} au nom de Set Up`}>
          <ul className="text-sm">{sansSignature.map((c) => <li key={c.id}>{c.numero}, {c.personne.prenom} {c.personne.nom}, {periode(c.du, c.au)}, {libelleChantiers(c.chantiers)}</li>)}</ul>
          <Signature libelle="Signature de l'employeur" onChange={setSignature} />
          <div className="flex flex-wrap gap-2">
            <Button className="h-11" disabled={!signature || action.isPending} onClick={() => action.mutate({ faire: () => rpcRh("rh_contrats_signer_employeur", { _ids: sansSignature.map((c) => c.id), _signature: signature }), ok: "Signé.", apres: () => { setSigner(false); setSignature(null); } })}>Signer {nombre(sansSignature.length, "contrat")}</Button>
            <Button variant="ghost" className="h-11" onClick={() => setSigner(false)}>Fermer</Button>
          </div>
        </Carte>
      )}
      {envois && envois.length > 0 && <Liens envois={envois} onFermer={() => setEnvois(null)} />}
      {bloques.length > 0 && <div role="alert" className="space-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm"><strong>Il manque quelque chose sur {nombre(bloques.length, "contrat")} :</strong>{bloques.map((b) => <p key={b.id}><button type="button" className="underline" onClick={() => onOuvrir(b.id)}>{b.numero}, {b.personne}</button> : {b.manques.join(", ")}</p>)}</div>}

      <nav aria-label="Étape" className="flex flex-wrap gap-2">{ETAPES.map((e) => <Button key={e.cle} variant={etape === e.cle ? "default" : "outline"} aria-pressed={etape === e.cle} className="h-11 flex-none" onClick={() => { setEtape(e.cle); setChoix({}); }}>{e.nom} <span className="tabular-nums opacity-75">{compte(e)}</span></Button>)}</nav>
      <input className={`${CHAMP} max-w-md`} type="search" placeholder="Personne ou chantier" aria-label="Chercher une personne ou un chantier" value={recherche} onChange={(e) => setRecherche(e.target.value)} />

      <Etats chargement={q.isLoading} erreur={q.error as Error | null}>
        {etape === "preparer" ? (
          <div className="space-y-4">
            {(d?.demandes ?? []).length > 0 && <Carte titre="Demandés par les chefs"><ul className="divide-y divide-border">{d!.demandes.map((x) => <Demande key={x.id} x={x} onFaire={() => setNouveau(x)} />)}</ul></Carte>}
            {!props.length ? <p className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">Rien à préparer : chaque intermittent prévu en {nomMoisAnnee(date).toLowerCase()} a un contrat.</p> : (
              <Carte titre="Ce que le planning demande" actions={aCreer.length > 0 && <Button className="h-11" disabled={!pris.length || action.isPending} onClick={() => preparer(pris)}>Préparer {nombre(pris.length, "contrat")}</Button>}>
                <p className="text-sm text-muted-foreground">Déjà rempli avec la fiche, les dates et les chantiers du planning. Un écart de plus de trois jours ouvrés donne un nouveau contrat.</p>
                <ul className="divide-y divide-border">{props.map((p) => <Ligne key={cleP(p)} p={p} coche={choix[cleP(p)] ?? true} onCoche={(v) => setChoix({ ...choix, [cleP(p)]: v })} fiche={fiche === cleP(p)} onFiche={(v) => setFiche(v ? cleP(p) : null)} onOuvrir={onOuvrir} />)}</ul>
              </Carte>
            )}
          </div>
        ) : !liste.length ? <p className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">Aucun contrat à cette étape en {nomMoisAnnee(date).toLowerCase()}.</p> : (
          <div className="space-y-3">
            {["brouillon", "pret", "attente"].includes(etape) && (
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" className="h-11" onClick={() => setChoix(coches.length === liste.length ? {} : Object.fromEntries(liste.map((c) => [c.id, true])))}>{coches.length === liste.length ? "Tout décocher" : "Tout cocher"}</Button>
                {etape === "brouillon" && <Button className="h-11" disabled={!coches.length || action.isPending} onClick={() => figer(coches.map((c) => c.id))}>Valider {nombre(coches.length, "texte")}</Button>}
                {etape === "pret" && d?.signature_lien === "ouvert" && <Button className="h-11" disabled={!coches.length || action.isPending} onClick={() => envoyer(coches.map((c) => c.id), "lien")}>Créer {nombre(coches.length, "lien")} à envoyer</Button>}
                {etape === "pret" && <Button variant={d?.signature_lien === "ouvert" ? "outline" : "default"} className="h-11" disabled={!coches.length || action.isPending} onClick={() => envoyer(coches.map((c) => c.id), "adobe")}>Noter {nombre(coches.length, "envoi")} par Adobe Sign</Button>}
                {etape === "attente" && <Button className="h-11" disabled={!coches.length} onClick={() => void copier(coches.filter((c) => c.statut === "envoye").map(messageRelance).join("\n\n"), "Relances copiées.")}>Copier {nombre(coches.length, "relance")}</Button>}
              </div>
            )}
            <ul className="space-y-2">{liste.map((c) => <LigneContrat key={c.id} c={c} auj={d!.aujourdhui} coche={["brouillon", "pret", "attente"].includes(etape) ? !!choix[c.id] : undefined} onCoche={(v) => setChoix({ ...choix, [c.id]: v })} onOuvrir={() => onOuvrir(c.id)} />)}</ul>
          </div>
        )}
      </Etats>
    </div>
  );
}

function Ligne({ p, coche, onCoche, fiche, onFiche, onOuvrir }: { p: Proposition; coche: boolean; onCoche: (v: boolean) => void; fiche: boolean; onFiche: (v: boolean) => void; onOuvrir: (id?: string) => void }) {
  const action = useActionRh(), [ecarter, setEcarter] = useState(false), [motif, setMotif] = useState(""), nom = `${p.personne.prenom} ${p.personne.nom}`, signe = p.contrat_statut === "signe";
  return (
    <li className="space-y-3 py-3">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        {p.genre === "creer" ? <input type="checkbox" className="mt-1 h-6 w-6 flex-none" aria-label={`Préparer le contrat de ${nom}`} checked={coche} onChange={(e) => onCoche(e.target.checked)} /> : <span className="w-6 flex-none" />}
        <div className="min-w-0 flex-1 basis-56">
          <span className="block font-semibold">{nom}</span>
          <span className="block text-sm">{periode(p.du, p.au)}{p.jours > 0 && `, ${nombre(p.jours, "jour")} au planning`}{p.personne.poste && ` · ${p.personne.poste}`}</span>
          {p.chantiers.length > 0 && <span className="block text-sm text-muted-foreground">{libelleChantiers(p.chantiers)}</span>}
          {p.genre !== "creer" && <span className="block text-sm font-medium text-amber-900">{VERBE[p.genre]} : {p.contrat}, {periode(p.contrat_du!, p.contrat_au!)}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {p.urgence === "retard" && <Pastille ton="alerte">Déjà commencé</Pastille>}{p.urgence === "urgent" && <Pastille ton="orange">Commence {jourCourt(p.du)}</Pastille>}
          {p.personne.manques.length > 0 && <Button variant="outline" className="h-auto min-h-11 whitespace-normal py-2 text-left border-amber-500 text-amber-900" onClick={() => onFiche(!fiche)}>Il manque : {p.personne.manques.join(", ")}</Button>}
          {p.genre === "creer" && <Button variant="ghost" className="h-11" onClick={() => setEcarter(!ecarter)}>Pas de contrat</Button>}
          {(p.genre === "allonger" || p.genre === "raccourcir" || (p.genre === "chantier" && p.contrat_statut === "brouillon")) && <Button className="h-11" disabled={action.isPending} onClick={() => action.mutate({ faire: () => rpcRh("rh_contrat_ajuster", { _id: p.contrat_id, _du: p.genre === "chantier" ? p.contrat_du : p.du, _au: p.genre === "chantier" ? p.contrat_au : p.au, _ajouter: p.chantiers.map((c) => c.id) }), ok: "Contrat ajusté au planning." })}>Ajuster le contrat</Button>}
          {p.genre === "chantier" && signe && <Button className="h-11" disabled={action.isPending} onClick={() => action.mutate({ faire: () => rpcRh("rh_contrat_avenant", { _id: p.contrat_id, _du: null, _au: null, _ajouter: p.chantiers.map((c) => c.id) }), ok: "Avenant préparé." })}>Faire un avenant</Button>}
          {p.genre !== "creer" && <Button variant="outline" className="h-11" onClick={() => onOuvrir(p.contrat_id!)}>Ouvrir</Button>}
        </div>
      </div>
      {fiche && <Fiche personne={p.personne} onFermer={() => onFiche(false)} />}
      {ecarter && <form className="flex flex-wrap gap-2 pl-9" onSubmit={(e) => { e.preventDefault(); action.mutate({ faire: () => rpcRh("rh_ecarter", { _employe: p.personne.employe_id, _du: p.du, _au: p.au, _motif: motif }), ok: "Noté : pas de contrat pour ces jours." }); }}><input className={`${CHAMP} max-w-sm`} aria-label="Pourquoi" placeholder="Pourquoi ? (facture, agence…)" value={motif} onChange={(e) => setMotif(e.target.value)} /><Button className="h-11" disabled={motif.trim().length < 3 || action.isPending}>Enregistrer</Button></form>}
    </li>
  );
}
function Demande({ x, onFaire }: { x: DemandeRh; onFaire: () => void }) {
  const action = useActionRh(), [refus, setRefus] = useState(false), [mot, setMot] = useState("");
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><span className="block font-semibold">{x.personne.prenom} {x.personne.nom}</span><span className="block text-sm">{periode(x.du, x.au)} · {libelleChantiers(x.chantiers)}</span><span className="block text-sm text-muted-foreground">{x.par ?? "Un chef"}, {jourCourt(x.le)}{x.mot && ` : « ${x.mot} »`}</span></div>
        <div className="flex flex-wrap gap-2"><Button className="h-11" onClick={onFaire}>Préparer</Button><Button variant="ghost" className="h-11" onClick={() => setRefus(!refus)}>Refuser</Button></div></div>
      {refus && <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); action.mutate({ faire: () => rpcRh("rh_demande_refuser", { _id: x.id, _reponse: mot }), ok: "Réponse enregistrée." }); }}><input className={`${CHAMP} max-w-sm`} aria-label="Réponse au chef" placeholder="Réponse au chef" value={mot} onChange={(e) => setMot(e.target.value)} /><Button className="h-11" disabled={mot.trim().length < 3}>Envoyer la réponse</Button></form>}
    </li>
  );
}
function LigneContrat({ c, auj, coche, onCoche, onOuvrir }: { c: ContratRh; auj: string; coche?: boolean; onCoche: (v: boolean) => void; onOuvrir: () => void }) {
  const retard = ["brouillon", "pret", "envoye", "refuse"].includes(c.statut) && c.du <= auj;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-card p-3">
      {coche !== undefined && <input type="checkbox" className="h-6 w-6 flex-none" aria-label={`Choisir ${c.numero}, ${c.personne.prenom} ${c.personne.nom}`} checked={coche} onChange={(e) => onCoche(e.target.checked)} />}
      <button type="button" className="min-w-0 flex-1 basis-56 text-left" onClick={onOuvrir}><span className="block font-semibold">{c.personne.prenom} {c.personne.nom} <span className="text-sm font-normal text-muted-foreground">{c.numero}{c.genre === "avenant" && ", avenant"}</span></span><span className="block text-sm">{periode(c.du, c.au)}{c.poste && ` · ${c.poste}`}</span><span className="block text-sm text-muted-foreground">{c.chantiers.length ? libelleChantiers(c.chantiers) : (c.chantier_texte ?? "Aucun chantier")}</span></button>
      <div className="flex flex-wrap items-center gap-2">
        <PastilleStatut statut={c.statut} />{retard && <Pastille ton="alerte">Déjà commencé</Pastille>}{c.envoye_le && c.statut === "envoye" && <span className="text-xs text-muted-foreground">le {jourCourt(c.envoye_le)}{c.ouvert_le ? ", ouvert" : ""}</span>}
        {!["reprise", "annule", "remplace"].includes(c.statut) && (c.dpae_le ? <Pastille ton="ok">DPAE {dateJJ(c.dpae_le).slice(0, 5)}</Pastille> : <Pastille ton={c.du <= auj ? "alerte" : "orange"}>DPAE à faire</Pastille>)}
        <Button variant="outline" className="h-11" onClick={onOuvrir}>Ouvrir</Button>
      </div>
    </li>
  );
}
/** Les liens ne sont montrés qu'une fois : la base n'en garde que l'empreinte. */
export function Liens({ envois, onFermer }: { envois: Envoi[]; onFermer: () => void }) {
  const avec = envois.filter((e) => e.jeton);
  return (
    <Carte titre={`${nombre(avec.length, "message")} à envoyer`} actions={<Button variant="ghost" className="h-11" onClick={onFermer}>Fermer</Button>}>
      <p className="text-sm text-muted-foreground">Rien ne part tout seul. Ces liens ne s'affichent qu'une fois : si vous fermez avant d'envoyer, il faudra en créer d'autres.</p>
      <ul className="divide-y divide-border">{avec.map((e) => { const m = messageEnvoi(e); return (
        <li key={e.id} className="space-y-2 py-3"><strong>{e.prenom} {e.nom}</strong><p className="select-all break-words text-[15px]">{m}</p>
          <div className="flex flex-wrap gap-2"><Button variant="outline" className="h-11" onClick={() => void copier(m)}>Copier</Button>{e.telephone && <Button asChild variant="outline" className="h-11"><a href={`sms:${e.telephone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(m)}`}>Ouvrir un SMS</a></Button>}{e.email && <Button asChild variant="outline" className="h-11"><a href={`mailto:${e.email}?subject=${encodeURIComponent(`Votre contrat Set Up ${e.numero}`)}&body=${encodeURIComponent(m)}`}>Ouvrir un mail</a></Button>}{!e.telephone && !e.email && <Pastille ton="alerte">Ni téléphone ni e-mail</Pastille>}</div></li>); })}</ul>
    </Carte>
  );
}
