/** « Déclarer un sinistre » : noter vite, joindre les photos, sortir un PDF à relire. Rien sur la santé de personne. */
import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, FileText } from "lucide-react";
import { toast } from "sonner";
import { Bouton, Champ, Fenetre, Recherche, Texte, Vide } from "@/components/compta/commun";
import { Etats } from "@/components/heures-equipe/commun";
import { CHAMP } from "@/components/rh/commun";
import { jourFr } from "@/lib/compta";
import { depose, fichierSociete, rpcSociete, useRafraichir, useSociete } from "@/lib/societe/client";
import { deposerSociete } from "@/lib/societe/societe.functions";
import { BLESSE, DELAI, JAMAIS, type PhotoChantier, type Sinistre, type Sinistres } from "@/lib/societe/types";

const erreur = (e: unknown) => toast.error((e as Error).message, { duration: 10_000 });
const Rappel = () => <p className="rounded-xl border border-red-600/50 bg-red-500/10 p-4 text-[15px] font-medium">{DELAI}</p>;

export function SinistresSociete() {
  const q = useSociete<Sinistres>(["sinistres"], "societe_sinistres_lire"), d = q.data, [declarer, setDeclarer] = useState(false);
  return (
    <Etats chargement={q.isLoading} erreur={q.error as Error | null}>{d && (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-bold">Sinistres</h2>
          {d.tout && <Bouton onClick={() => setDeclarer(true)}>Déclarer un sinistre</Bouton>}
        </div>
        <Rappel />
        <p className="text-sm text-muted-foreground">{BLESSE}</p>
        {!d.rows.length ? <Vide>{d.tout ? "Aucun sinistre noté." : "Aucun sinistre sur vos chantiers."}</Vide> : <ul className="space-y-3">{d.rows.map((s) => <Carte key={s.id} s={s} tout={d.tout} />)}</ul>}
        {declarer && <Declarer d={d} onFermer={() => setDeclarer(false)} />}
      </div>
    )}</Etats>
  );
}

function Carte({ s, tout }: { s: Sinistre; tout: boolean }) {
  const envoyer = useServerFn(deposerSociete), rafraichir = useRafraichir(), [chantier, setChantier] = useState(false), [pdf, setPdf] = useState<string | null>(null), [sur, setSur] = useState(false);
  useEffect(() => () => { if (pdf) URL.revokeObjectURL(pdf); }, [pdf]);
  // Des photos ajoutées ou retirées : le PDF préparé n'est plus à jour.
  useEffect(() => setPdf(null), [s.photos.length]);
  const ajouter = useMutation({
    mutationFn: async (fichiers: File[]) => {
      const { preparerFichier, enBase64 } = await import("@/lib/compta-pdf");
      for (const f of fichiers) { const b = await preparerFichier(f); depose(await envoyer({ data: { quoi: "photo", x: { cle: crypto.randomUUID(), sinistre_id: s.id }, fichier: { nom: b.name, base64: await enBase64(b) } } })); }
    },
    onSettled: () => rafraichir(), onError: erreur,
  });
  const geste = useMutation({ mutationFn: ({ nom, args }: { nom: string; args: Record<string, unknown> }) => rpcSociete(nom, args), onSuccess: () => rafraichir(), onError: erreur });
  const preparer = useMutation({
    mutationFn: async () => {
      const { enBase64 } = await import("@/lib/compta-pdf"), { pdfSinistre } = await import("@/lib/societe/sinistre-pdf");
      const photos = [];
      for (const p of s.photos) { const b = await fichierSociete("photo", p.id), png = b.type === "image/png"; photos.push({ nom: p.nom, type: png ? ("PNG" as const) : ("JPEG" as const), data: `data:${png ? "image/png" : "image/jpeg"};base64,${await enBase64(b)}` }); }
      return URL.createObjectURL(new Blob([await pdfSinistre(s, photos)], { type: "application/pdf" }));
    },
    onSuccess: setPdf, onError: erreur,
  });
  const titre = `${jourFr(s.survenu_le)}, ${s.lieu}`;
  return (
    <li aria-label={titre} className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div>
        <strong className="font-semibold">{titre}</strong>
        <span className="block text-sm text-muted-foreground">{[s.lieu_genre === "stockage" ? "Stockage" : null, s.affaire?.nom, `noté par ${s.par ?? "?"}`].filter(Boolean).join(" · ")}</span>
      </div>
      <dl className="grid gap-2 text-[15px]">{([["Abîmé", s.degats], ["Circonstances", s.circonstances], ["Tiers", s.tiers]] as const).map(([k, v]) => v && <div key={k}><dt className="text-sm text-muted-foreground">{k}</dt><dd className="whitespace-pre-line">{v}</dd></div>)}</dl>
      {s.photos.length > 0 && <ul aria-label="Photos" className="text-sm">{s.photos.map((p) => <li key={p.id} className="flex flex-wrap items-center gap-2"><span className="break-all">{p.nom}</span>{tout && <button type="button" className="min-h-11 underline" aria-label={`Retirer la photo ${p.nom}`} onClick={() => geste.mutate({ nom: "societe_photo_retirer", args: { _id: p.id } })}>Retirer</button>}</li>)}</ul>}
      <div className="flex flex-wrap items-center gap-2">
        <Bouton enCours={preparer.isPending} onClick={() => preparer.mutate()}><FileText aria-hidden="true" />Préparer le PDF à relire</Bouton>
        {pdf && <a className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 font-medium" href={pdf} download={`Sinistre ${s.survenu_le} à relire.pdf`}><Download aria-hidden="true" className="h-4 w-4" />Télécharger le PDF</a>}
        {tout && <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-border px-4 text-sm font-medium focus-within:ring-2 focus-within:ring-ring">{ajouter.isPending ? "Envoi des photos…" : "Ajouter des photos"}<input type="file" accept="image/*" multiple className="sr-only" disabled={ajouter.isPending} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) ajouter.mutate(f); }} /></label>}
        {tout && s.affaire && <Bouton variant="outline" onClick={() => setChantier(true)}>Photos reçues du chantier</Bouton>}
        {tout && <Bouton variant="ghost" onClick={() => (sur ? geste.mutate({ nom: "societe_sinistre_retirer", args: { _id: s.id } }) : setSur(true))}>{sur ? "Confirmer le retrait" : "Retirer"}</Bouton>}
      </div>
      {chantier && s.affaire && <DuChantier s={s} affaire={s.affaire.id} onFermer={() => setChantier(false)} />}
    </li>
  );
}

function DuChantier({ s, affaire, onFermer }: { s: Sinistre; affaire: string; onFermer: () => void }) {
  const q = useSociete<PhotoChantier[]>(["photos", affaire], "societe_photos_chantier", { _affaire: affaire }), rafraichir = useRafraichir(), [choix, setChoix] = useState<string[]>([]);
  const deja = new Set(s.photos.map((p) => p.envoi_id));
  const g = useMutation({ mutationFn: () => rpcSociete("societe_sinistre_reprendre", { _sinistre: s.id, _envois: choix }), onSuccess: async () => { await rafraichir(); onFermer(); }, onError: erreur });
  return (
    <Fenetre titre="Photos reçues du chantier" onFermer={onFermer} actions={<><Bouton variant="outline" onClick={onFermer}>Fermer</Bouton><Bouton enCours={g.isPending} disabled={!choix.length} onClick={() => g.mutate()}>Joindre</Bouton></>}>
      <Etats chargement={q.isLoading} erreur={q.error as Error | null}>{q.data && (!q.data.length ? <Vide>Aucune photo reçue de ce chantier.</Vide> : <ul className="divide-y divide-border">{q.data.map((p) => <li key={p.id}><label className="flex min-h-12 items-center gap-3 py-2"><input type="checkbox" className="h-5 w-5" disabled={deja.has(p.id)} checked={deja.has(p.id) || choix.includes(p.id)} onChange={(e) => setChoix((c) => (e.target.checked ? [...c, p.id] : c.filter((x) => x !== p.id)))} /><span>{p.auteur}, {jourFr(p.pris_le.slice(0, 10))}{p.texte ? ` · ${p.texte}` : ""}{deja.has(p.id) ? " (déjà jointe)" : ""}</span></label></li>)}</ul>)}</Etats>
    </Fenetre>
  );
}

function Declarer({ d, onFermer }: { d: Sinistres; onFermer: () => void }) {
  const rafraichir = useRafraichir(), cle = useRef<{ pour: string; id: string }>({ pour: "", id: "" });
  const [v, setV] = useState({ lieu_genre: "chantier", affaire_id: "", survenu_le: d.aujourdhui, lieu: "", degats: "", circonstances: "", tiers: "" }), set = (x: Partial<typeof v>) => setV((o) => ({ ...o, ...x }));
  const g = useMutation({
    mutationFn: () => { const pour = JSON.stringify(v); if (cle.current.pour !== pour) cle.current = { pour, id: crypto.randomUUID() }; return rpcSociete("societe_sinistre_declarer", { _cle: cle.current.id, _x: v }); },
    onSuccess: async () => { toast.success("Sinistre noté. Appelle l'assureur aujourd'hui.", { duration: 10_000 }); await rafraichir(); onFermer(); },
  });
  const Long = (k: "degats" | "circonstances" | "tiers", label: string, max: number) => <Champ label={label} large><textarea rows={3} maxLength={max} className={`${CHAMP} h-auto py-2`} value={v[k]} onChange={(e) => set({ [k]: e.target.value })} /></Champ>;
  return (
    <Fenetre titre="Déclarer un sinistre" aide={`${BLESSE} ${JAMAIS}`} onFermer={onFermer} actions={<><Bouton variant="outline" onClick={onFermer}>Annuler</Bouton><Bouton enCours={g.isPending} onClick={() => g.mutate()}>Enregistrer</Bouton></>}>
      <div className="mb-4"><Rappel /></div>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); g.mutate(); }}>
        <Champ label="Où en était-on"><select className={CHAMP} value={v.lieu_genre} onChange={(e) => set({ lieu_genre: e.target.value })}><option value="chantier">Sur un chantier</option><option value="stockage">Au stockage</option></select></Champ>
        <div className="space-y-1 text-sm"><span className="block font-medium">{v.lieu_genre === "chantier" ? "Chantier" : "Chantier concerné (facultatif)"}</span><Recherche label="Chantier" placeholder="Numéro ou nom du chantier" valeur={v.affaire_id || null} options={d.chantiers.map((c) => ({ id: c.id, texte: c.nom }))} onChange={(id) => set({ affaire_id: id ?? "" })} /></div>
        <Champ label="Quel jour"><Texte type="date" max={d.aujourdhui} valeur={v.survenu_le} onChange={(x) => set({ survenu_le: x })} /></Champ>
        <Champ label="Lieu exact"><Texte valeur={v.lieu} onChange={(x) => set({ lieu: x })} maxLength={200} /></Champ>
        {Long("degats", "Ce qui est abîmé", 2000)}
        {Long("circonstances", "Les circonstances", 3000)}
        {Long("tiers", "Les tiers (facultatif)", 1000)}
        {g.error && <p role="alert" className="text-[15px] font-medium text-red-700 sm:col-span-2">{(g.error as Error).message}</p>}
      </form>
    </Fenetre>
  );
}
