/** « Dossier de la société » : les papiers que tout le monde réclame, leur échéance, et « Préparer un envoi ». */
import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Download, FileArchive, Plus } from "lucide-react";
import { toast } from "sonner";
import { Bouton, Champ, Fenetre, Mot, Recherche, Texte, Vide } from "@/components/compta/commun";
import { Etats } from "@/components/heures-equipe/commun";
import { CHAMP } from "@/components/rh/commun";
import { depose, fichierSociete, rpcSociete, telecharger, useRafraichir, useSociete, zipper } from "@/lib/societe/client";
import { deposerSociete } from "@/lib/societe/societe.functions";
import { GENRES, JAMAIS, motEtat, nomGenre, tonEtat, type Dossier, type EnvoiPret, type Papier, type Version } from "@/lib/societe/types";
import { jourFr } from "@/lib/compta";

const nomPapier = (p: Pick<Papier, "genre" | "intitule">) => (p.genre === "autre" && p.intitule ? p.intitule : [nomGenre(p.genre), p.intitule].filter(Boolean).join(", "));
const quand = (iso: string) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" }).format(new Date(iso));
const erreur = (e: unknown) => toast.error((e as Error).message, { duration: 10_000 });

export function DossierSociete() {
  const q = useSociete<Dossier>(["lire"], "societe_lire"), d = q.data;
  const [coches, setCoches] = useState<string[]>([]), [depot, setDepot] = useState<{ papier?: Papier } | null>(null), [fiche, setFiche] = useState<Papier | null>(null), [envoi, setEnvoi] = useState(false), [perime, setPerime] = useState<{ v: Version; nom: string } | null>(null);
  const courants = new Map((d?.papiers ?? []).flatMap((p) => (p.versions[0] ? [[p.versions[0].id, p] as const] : [])));
  const choisis = coches.filter((id) => courants.has(id));
  const obtenir = async (v: Version) => { try { telecharger(await fichierSociete("papier", v.id), v.fichier); } catch (e) { erreur(e); } };
  const demander = (v: Version, p: Papier) => (v.etat === "perime" ? setPerime({ v, nom: nomPapier(p) }) : void obtenir(v));
  const alertes = (d?.papiers ?? []).filter((p) => p.versions[0] && (p.versions[0].etat === "perime" || p.versions[0].etat === "bientot"));
  return (
    <Etats chargement={q.isLoading} erreur={q.error as Error | null}>{d && (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-bold">Dossier de la société</h2>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Bouton className="flex-1 sm:flex-none" disabled={!choisis.length} onClick={() => setEnvoi(true)}><FileArchive aria-hidden="true" />Préparer un envoi{choisis.length ? ` (${choisis.length})` : ""}</Bouton>
            {d.depose && <Bouton className="flex-1 sm:flex-none" variant="outline" onClick={() => setDepot({})}><Plus aria-hidden="true" />Ajouter un papier</Bouton>}
          </div>
        </div>
        {alertes.length > 0 && (
          <section aria-label="À renouveler" className="rounded-xl border border-amber-500/60 bg-amber-500/10 p-4">
            <ul className="space-y-1.5 text-[15px]">{alertes.map((p) => <li key={p.id} className="flex flex-wrap items-center gap-2"><Mot ton={tonEtat(p.versions[0]!.etat)}>{motEtat(p.versions[0]!.etat)}</Mot><span><strong className="font-medium">{nomPapier(p)}</strong> de {p.societe}, {p.versions[0]!.etat === "perime" ? "depuis le" : "le"} {jourFr(p.versions[0]!.valable_jusquau)}{p.responsable?.nom ? ` · ${p.responsable.nom} s'en occupe` : ""}</span></li>)}</ul>
          </section>
        )}
        {!d.papiers.length ? <Vide>Rangez ici le Kbis, les attestations et les assurances que les clients redemandent.</Vide> : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {d.papiers.map((p) => {
              const v = p.versions[0], nom = nomPapier(p);
              return (
                <li key={p.id} aria-label={`${nom}, ${p.societe}`} className="flex flex-col gap-3 p-4 md:flex-row md:items-start">
                  <label className="flex min-w-0 flex-1 gap-3">
                    <input type="checkbox" className="mt-1 h-6 w-6 flex-none" disabled={!v} checked={!!v && choisis.includes(v.id)} aria-label={`Joindre ${nom} de ${p.societe} à l'envoi`} onChange={(e) => v && setCoches((c) => (e.target.checked ? [...c, v.id] : c.filter((x) => x !== v.id)))} />
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2"><strong className="font-semibold">{nom}</strong>{v && <Mot ton={tonEtat(v.etat)}>{motEtat(v.etat)}</Mot>}</span>
                      <span className="block text-[15px] text-muted-foreground">{[p.societe, v?.valable_jusquau ? `valable jusqu'au ${jourFr(v.valable_jusquau)}` : "sans date de fin", p.responsable?.nom ? `${p.responsable.nom} s'en occupe` : null].filter(Boolean).join(" · ")}</span>
                      {p.mot && <span className="block text-sm">{p.mot}</span>}
                      {v && <span className="block break-words text-[13px] text-muted-foreground">{v.fichier}</span>}
                    </span>
                  </label>
                  <div className="flex flex-wrap items-start gap-2 md:justify-end">
                    {v && <Bouton variant="outline" aria-label={`Télécharger ${nom} de ${p.societe}`} onClick={() => demander(v, p)}><Download aria-hidden="true" />Télécharger</Bouton>}
                    {d.depose && <><Bouton variant="outline" aria-label={`Remplacer le fichier : ${nom} de ${p.societe}`} onClick={() => setDepot({ papier: p })}>Remplacer</Bouton>
                      <Bouton variant="ghost" aria-label={`Modifier ${nom} de ${p.societe}`} onClick={() => setFiche(p)}>Modifier</Bouton></>}
                    {p.versions.length > 1 && <details className="w-full text-sm md:text-right"><summary className="min-h-11 cursor-pointer py-3 underline">Anciens fichiers ({p.versions.length - 1})</summary>
                      <ul className="space-y-1">{p.versions.slice(1).map((a) => <li key={a.id}><button type="button" className="min-h-11 break-all text-left underline" onClick={() => void obtenir(a)}>Version {a.numero} : {a.fichier}</button> <span className="text-muted-foreground">{a.valable_jusquau ? `jusqu'au ${jourFr(a.valable_jusquau)}` : ""}, déposé le {quand(a.depose_le)}</span></li>)}</ul></details>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {d.vehicules.length > 0 && (
          <section aria-label="Assurance des véhicules, d'après la flotte" className="space-y-2">
            <h3 className="text-lg font-semibold">Les véhicules, d'après la flotte</h3>
            <ul className="divide-y divide-border rounded-xl border border-border bg-card">{d.vehicules.map((x) => <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[15px]"><span>{x.nom}{x.immatriculation ? ` · ${x.immatriculation}` : ""}</span><span className="flex items-center gap-2 text-sm">{x.jusquau ? `Assuré jusqu'au ${jourFr(x.jusquau)}` : "Pas de date d'assurance"}{x.jusquau && <Mot ton={tonEtat(x.etat)}>{motEtat(x.etat)}</Mot>}</span></li>)}</ul>
          </section>
        )}
        {d.envois.length > 0 && (
          <section aria-label="Envois préparés" className="space-y-2">
            <h3 className="text-lg font-semibold">Envois préparés</h3>
            <ul className="divide-y divide-border rounded-xl border border-border bg-card">{d.envois.map((e) => <li key={e.id} className="px-4 py-2.5 text-[15px]"><strong className="font-medium">{e.destinataire}</strong><span className="block text-sm text-muted-foreground">{quand(e.le)}, par {e.par ?? "?"}{e.chantier ? ` · ${e.chantier}` : ""}</span><ul className="text-sm">{e.pieces.map((x) => <li key={x.version_id} className="break-words">{x.nom} (version {x.numero}){x.perime ? " · périmé ce jour-là" : ""}</li>)}</ul></li>)}</ul>
          </section>
        )}
        {depot && <Depot dossier={d} papier={depot.papier} onFermer={() => setDepot(null)} />}
        {fiche && <Fiche dossier={d} papier={fiche} onFermer={() => setFiche(null)} />}
        {envoi && <Envoi dossier={d} versions={choisis} courants={courants} onFermer={() => setEnvoi(false)} />}
        {perime && <Fenetre titre="Ce papier est périmé" onFermer={() => setPerime(null)} actions={<><Bouton variant="outline" onClick={() => setPerime(null)}>Annuler</Bouton><Bouton onClick={() => { void obtenir(perime.v); setPerime(null); }}>Télécharger quand même</Bouton></>}><p role="alert">{perime.nom} : périmé depuis le {jourFr(perime.v.valable_jusquau)}. Le destinataire risque de le refuser.</p></Fenetre>}
      </div>
    )}</Etats>
  );
}

type Saisie = { genre: string; societe: string; intitule: string; responsable: string; mot: string; valable_jusquau: string };
function Champs({ d, v, set }: { d: Dossier; v: Saisie; set: (x: Partial<Saisie>) => void }) {
  return <>
    <Champ label="Société concernée"><input className={CHAMP} list="societes-dossier" value={v.societe} maxLength={120} onChange={(e) => set({ societe: e.target.value })} /></Champ>
    <datalist id="societes-dossier">{d.societes.map((s) => <option key={s} value={s} />)}</datalist>
    <Champ label={v.genre === "autre" ? "Nom du papier" : "Précision (facultatif)"}><Texte valeur={v.intitule} onChange={(x) => set({ intitule: x })} maxLength={120} /></Champ>
    <Champ label="Qui s'en occupe"><select className={CHAMP} value={v.responsable} onChange={(e) => set({ responsable: e.target.value })}>{!d.personnes.some((p) => p.id === v.responsable) && <option value={v.responsable}>{v.responsable ? "La même personne" : "Moi"}</option>}{d.personnes.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}</select></Champ>
    <Champ label="Un mot (facultatif)" large><Texte valeur={v.mot} onChange={(x) => set({ mot: x })} maxLength={500} /></Champ>
  </>;
}

function Depot({ dossier, papier, onFermer }: { dossier: Dossier; papier?: Papier | undefined; onFermer: () => void }) {
  const envoyer = useServerFn(deposerSociete), rafraichir = useRafraichir(), cle = useRef(crypto.randomUUID()), [f, setF] = useState<File | null>(null);
  const [v, setV] = useState<Saisie>({ genre: "kbis", societe: dossier.societes[0] ?? "", intitule: "", responsable: "", mot: "", valable_jusquau: "" }), set = (x: Partial<Saisie>) => setV((o) => ({ ...o, ...x }));
  const g = useMutation({
    mutationFn: async () => {
      if (!f) throw new Error("Choisissez le fichier.");
      const { preparerFichier, enBase64 } = await import("@/lib/compta-pdf"), b = await preparerFichier(f);
      const x = papier ? { cle: cle.current, papier_id: papier.id, valable_jusquau: v.valable_jusquau } : { cle: cle.current, ...v };
      return depose(await envoyer({ data: { quoi: "papier", x, fichier: { nom: b.name, base64: await enBase64(b) } } }));
    },
    onSuccess: async () => { toast.success(papier ? "Fichier remplacé. L'ancien reste dans l'historique." : "Papier ajouté au dossier."); await rafraichir(); onFermer(); },
  });
  return (
    <Fenetre titre={papier ? `Remplacer : ${nomPapier(papier)}` : "Ajouter un papier"} aide={JAMAIS} onFermer={onFermer} actions={<><Bouton variant="outline" onClick={onFermer}>Annuler</Bouton><Bouton enCours={g.isPending} onClick={() => g.mutate()}>Enregistrer</Bouton></>}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); g.mutate(); }}>
        {!papier && <Champ label="Quel papier"><select className={CHAMP} value={v.genre} onChange={(e) => set({ genre: e.target.value })}>{GENRES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Champ>}
        <Champ label="Valable jusqu'au"><Texte type="date" valeur={v.valable_jusquau} onChange={(x) => set({ valable_jusquau: x })} /></Champ>
        {!papier && <Champs d={dossier} v={v} set={set} />}
        <Champ label="Le fichier (PDF ou photo)" large aide="10 Mo au plus."><input type="file" accept="application/pdf,image/jpeg,image/png,image/heic,image/webp" className="block w-full py-2 text-sm" onChange={(e) => setF(e.target.files?.[0] ?? null)} /></Champ>
        {g.error && <p role="alert" className="text-[15px] font-medium text-red-700 sm:col-span-2">{(g.error as Error).message}</p>}
      </form>
    </Fenetre>
  );
}

function Fiche({ dossier, papier, onFermer }: { dossier: Dossier; papier: Papier; onFermer: () => void }) {
  const rafraichir = useRafraichir(), [sur, setSur] = useState(false);
  const [v, setV] = useState<Saisie>({ genre: papier.genre, societe: papier.societe, intitule: papier.intitule ?? "", responsable: papier.responsable?.id ?? "", mot: papier.mot ?? "", valable_jusquau: papier.versions[0]?.valable_jusquau ?? "" }), set = (x: Partial<Saisie>) => setV((o) => ({ ...o, ...x }));
  const g = useMutation({
    mutationFn: (retirer: boolean) => (retirer ? rpcSociete("societe_papier_retirer", { _id: papier.id }) : rpcSociete("societe_papier_modifier", { _id: papier.id, _x: { societe: v.societe, intitule: v.intitule, responsable: v.responsable, mot: v.mot, valable_jusquau: v.valable_jusquau } })),
    onSuccess: async () => { await rafraichir(); onFermer(); },
  });
  return (
    <Fenetre titre={`Modifier : ${nomPapier(papier)}`} aide={JAMAIS} onFermer={onFermer} actions={<><Bouton variant="ghost" onClick={() => (sur ? g.mutate(true) : setSur(true))}>{sur ? "Confirmer le retrait" : "Retirer du dossier"}</Bouton><Bouton variant="outline" onClick={onFermer}>Annuler</Bouton><Bouton enCours={g.isPending} onClick={() => g.mutate(false)}>Enregistrer</Bouton></>}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); g.mutate(false); }}>
        <Champ label="Valable jusqu'au"><Texte type="date" valeur={v.valable_jusquau} onChange={(x) => set({ valable_jusquau: x })} /></Champ>
        <Champs d={dossier} v={v} set={set} />
        {g.error && <p role="alert" className="text-[15px] font-medium text-red-700 sm:col-span-2">{(g.error as Error).message}</p>}
      </form>
    </Fenetre>
  );
}

function Envoi({ dossier, versions, courants, onFermer }: { dossier: Dossier; versions: string[]; courants: Map<string, Papier>; onFermer: () => void }) {
  const rafraichir = useRafraichir(), [qui, setQui] = useState(""), [chantier, setChantier] = useState<string | null>(null), [mot, setMot] = useState("");
  const cle = useRef<{ pour: string; id: string }>({ pour: "", id: "" }), [pret, setPret] = useState<{ url: string; message: string } | null>(null);
  useEffect(() => () => { if (pret) URL.revokeObjectURL(pret.url); }, [pret]);
  const perimes = versions.filter((id) => courants.get(id)?.versions[0]?.etat === "perime");
  const g = useMutation({
    mutationFn: async () => {
      const x = { destinataire: qui, affaire_id: chantier, mot, versions }, pour = JSON.stringify(x);
      if (cle.current.pour !== pour) cle.current = { pour, id: crypto.randomUUID() };
      const r = await rpcSociete<EnvoiPret>("societe_envoyer", { _cle: cle.current.id, _x: x });
      const fichiers = await Promise.all(r.fichiers.map(async (f) => ({ nom: f.nom, blob: await fichierSociete("papier", f.version_id) })));
      return { url: URL.createObjectURL(await zipper(fichiers)), message: r.message };
    },
    onSuccess: async (r) => { setPret(r); await rafraichir(); },
    onError: () => void rafraichir(),
  });
  const copier = async () => { try { await navigator.clipboard.writeText(pret!.message); toast.success("Message copié."); } catch { toast.error("Sélectionnez le message et copiez-le."); } };
  return (
    <Fenetre titre="Préparer un envoi" aide="Un seul fichier ZIP et un message à copier. Staffing n'envoie rien." onFermer={onFermer} actions={pret ? <Bouton variant="outline" onClick={onFermer}>Fermer</Bouton> : <><Bouton variant="outline" onClick={onFermer}>Annuler</Bouton><Bouton enCours={g.isPending} onClick={() => g.mutate()}>Préparer le fichier ZIP</Bouton></>}>
      {perimes.length > 0 && <p role="alert" className="mb-3 rounded-lg border border-red-600/50 bg-red-500/10 p-3 text-[15px]">Attention, périmé : {perimes.map((id) => nomPapier(courants.get(id)!)).join(", ")}.</p>}
      {!pret ? (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); g.mutate(); }}>
          <p className="text-[15px]">{versions.map((id) => { const p = courants.get(id)!; return `${nomPapier(p)} (${p.societe})`; }).join(" · ")}</p>
          <Champ label="À qui"><Texte valeur={qui} onChange={setQui} maxLength={200} placeholder="Nom de la personne et de l'entreprise" /></Champ>
          <div className="space-y-1 text-sm"><span className="block font-medium">Pour quel chantier (facultatif)</span><Recherche label="Pour quel chantier" placeholder="Numéro ou nom du chantier" valeur={chantier} options={dossier.chantiers.map((c) => ({ id: c.id, texte: c.nom }))} onChange={(id) => setChantier(id)} /></div>
          <Champ label="Un mot dans le message (facultatif)"><Texte valeur={mot} onChange={setMot} maxLength={500} /></Champ>
          {g.error && <p role="alert" className="text-[15px] font-medium text-red-700">{(g.error as Error).message}</p>}
        </form>
      ) : (
        <div className="grid gap-4" role="status">
          <a className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-primary px-4 font-medium text-primary-foreground" href={pret.url} download={`Documents ${dossier.aujourdhui}.zip`}><Download aria-hidden="true" className="h-5 w-5" />Télécharger le ZIP</a>
          <label className="block space-y-1 text-sm"><span className="font-medium">Message à copier</span><textarea readOnly rows={12} className={`${CHAMP} h-auto py-2`} value={pret.message} /></label>
          <Bouton variant="outline" onClick={() => void copier()}><Copy aria-hidden="true" />Copier le message</Bouton>
        </div>
      )}
    </Fenetre>
  );
}
