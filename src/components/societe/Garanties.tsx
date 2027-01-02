/** Les garanties d'un chantier : cautions, retenues, pénalités. Un chef de projet lit les siennes, sans montant. */
import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Download, Plus } from "lucide-react";
import { toast } from "sonner";
import { Bouton, Champ, Fenetre, Montant, Mot, Recherche, Texte, Vide } from "@/components/compta/commun";
import { Etats } from "@/components/heures-equipe/commun";
import { CHAMP } from "@/components/rh/commun";
import { euros, jourFr, lireMontant, saisie } from "@/lib/compta";
import { depose, fichierSociete, rpcSociete, telecharger, useRafraichir, useSociete, useSocieteMoi } from "@/lib/societe/client";
import { deposerSociete } from "@/lib/societe/societe.functions";
import { GARANTIES, JAMAIS, nomGarantie, type Garantie, type Garanties } from "@/lib/societe/types";

const due = (g: Garantie) => !g.rendue_le && g.jours !== null && g.jours <= 15;
const etat = (g: Garantie) => (g.rendue_le ? <Mot ton="ok">Rendue le {jourFr(g.rendue_le)}</Mot> : g.a_rendre_le === null ? <Mot ton="neutre">Sans date de retour</Mot> : g.jours! < 0 ? <Mot ton="alerte">À rendre depuis le {jourFr(g.a_rendre_le)}</Mot> : <Mot ton={g.jours! <= 15 ? "orange" : "attente"}>À rendre le {jourFr(g.a_rendre_le)}</Mot>);
const Ligne = ({ g, chantier, children }: { g: Garantie; chantier?: boolean; children?: React.ReactNode }) => (
  <li aria-label={`${nomGarantie(g.genre)}, ${g.affaire.nom}`} className="flex flex-col gap-2 p-4 md:flex-row md:items-start md:justify-between">
    <div className="min-w-0">
      <span className="flex flex-wrap items-center gap-2"><strong className="font-semibold">{nomGarantie(g.genre)}</strong>{g.montant !== undefined && <span className="font-semibold tabular-nums">{euros(g.montant)}</span>}{etat(g)}</span>
      <span className="block text-[15px] text-muted-foreground">{[chantier ? null : g.affaire.nom, g.tiers.nom, `le ${jourFr(g.le)}`].filter(Boolean).join(" · ")}</span>
      {g.motif && <span className="block text-[15px]">{g.motif}</span>}
    </div>
    {children && <div className="flex flex-wrap gap-2 md:justify-end">{children}</div>}
  </li>
);

export function GarantiesSociete() {
  const q = useSociete<Garanties>(["garanties"], "societe_garanties_lire"), d = q.data, rafraichir = useRafraichir();
  const [tout, setTout] = useState(false), [edition, setEdition] = useState<Garantie | "neuve" | null>(null), [rendre, setRendre] = useState<Garantie | null>(null);
  const geste = useMutation({ mutationFn: ({ nom, args }: { nom: string; args: Record<string, unknown> }) => rpcSociete(nom, args), onSuccess: async () => { await rafraichir(); setRendre(null); }, onError: (e: Error) => toast.error(e.message) });
  const rows = (d?.rows ?? []).filter((g) => tout || !g.rendue_le), pressees = (d?.rows ?? []).filter(due);
  return (
    <Etats chargement={q.isLoading} erreur={q.error as Error | null}>{d && (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-bold">Garanties</h2>
          {d.tout && <Bouton onClick={() => setEdition("neuve")}><Plus aria-hidden="true" />Ajouter une garantie</Bouton>}
        </div>
        {pressees.length > 0 && <p role="alert" className="rounded-xl border border-amber-500/60 bg-amber-500/10 p-4 text-[15px]">{pressees.length === 1 ? "Une garantie est à rendre" : `${pressees.length} garanties sont à rendre`} dans les quinze jours ou déjà en retard.</p>}
        <label className="flex min-h-11 items-center gap-2 text-[15px]"><input type="checkbox" className="h-5 w-5" checked={tout} onChange={(e) => setTout(e.target.checked)} />Avec les rendues</label>
        {!rows.length ? <Vide>{d.tout ? "Aucune caution, retenue ou pénalité en cours." : "Rien en cours sur vos chantiers."}</Vide> : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">{rows.map((g) => (
            <Ligne key={g.id} g={g}>
              {g.fichier && <Bouton variant="outline" onClick={() => void fichierSociete("garantie", g.id).then((b) => telecharger(b, g.fichier!)).catch((e: Error) => toast.error(e.message))}><Download aria-hidden="true" />Document</Bouton>}
              {d.tout && <>{g.rendue_le ? <Bouton variant="ghost" onClick={() => geste.mutate({ nom: "societe_garantie_rendue", args: { _id: g.id, _le: null } })}>Pas encore rendue</Bouton> : <Bouton variant="outline" aria-label={`Marquer rendue : ${nomGarantie(g.genre)}, ${g.affaire.nom}`} onClick={() => setRendre(g)}>Rendue</Bouton>}
                <Bouton variant="ghost" aria-label={`Modifier : ${nomGarantie(g.genre)}, ${g.affaire.nom}`} onClick={() => setEdition(g)}>Modifier</Bouton></>}
            </Ligne>
          ))}</ul>
        )}
        {edition && <Edition d={d} g={edition === "neuve" ? null : edition} onFermer={() => setEdition(null)} />}
        {rendre && <Rendre g={rendre} aujourdhui={d.aujourdhui} enCours={geste.isPending} onFermer={() => setRendre(null)} onRendre={(le) => geste.mutate({ nom: "societe_garantie_rendue", args: { _id: rendre.id, _le: le } })} />}
      </div>
    )}</Etats>
  );
}

function Rendre({ g, aujourdhui, enCours, onFermer, onRendre }: { g: Garantie; aujourdhui: string; enCours: boolean; onFermer: () => void; onRendre: (le: string) => void }) {
  const [le, setLe] = useState(aujourdhui);
  return <Fenetre titre={`${nomGarantie(g.genre)} rendue`} aide={g.affaire.nom} onFermer={onFermer} actions={<><Bouton variant="outline" onClick={onFermer}>Annuler</Bouton><Bouton enCours={enCours} disabled={!le} onClick={() => onRendre(le)}>Enregistrer</Bouton></>}><Champ label="Rendue le"><Texte type="date" max={aujourdhui} valeur={le} onChange={setLe} /></Champ></Fenetre>;
}

function Edition({ d, g, onFermer }: { d: Garanties; g: Garantie | null; onFermer: () => void }) {
  const envoyer = useServerFn(deposerSociete), rafraichir = useRafraichir(), cle = useRef(crypto.randomUUID()), [f, setF] = useState<File | null>(null), [sur, setSur] = useState(false);
  const [v, setV] = useState({ genre: g?.genre ?? "retenue", affaire_id: g?.affaire.id ?? "", tiers: g?.tiers.genre ?? "client", tiers_id: g?.tiers.id ?? "", montant: g?.montant !== undefined ? saisie(g.montant) : "", le: g?.le ?? d.aujourdhui, motif: g?.motif ?? "", a_rendre_le: g?.a_rendre_le ?? "" });
  const set = (x: Partial<typeof v>) => setV((o) => ({ ...o, ...x }));
  const m = useMutation({
    mutationFn: async (retirer: boolean) => {
      if (retirer) return rpcSociete("societe_garantie_retirer", { _id: g!.id });
      let fichier = null;
      if (f) { const { preparerFichier, enBase64 } = await import("@/lib/compta-pdf"), b = await preparerFichier(f); fichier = { nom: b.name, base64: await enBase64(b) }; }
      const montant = lireMontant(v.montant);
      return depose(await envoyer({ data: { quoi: "garantie", x: { cle: cle.current, id: g?.id ?? "", genre: v.genre, affaire_id: v.affaire_id, client_id: v.tiers === "client" ? v.tiers_id : "", fournisseur_id: v.tiers === "fournisseur" ? v.tiers_id : "", montant: montant === null ? "" : String(montant), le: v.le, motif: v.motif, a_rendre_le: v.a_rendre_le }, fichier } }));
    },
    onSuccess: async () => { await rafraichir(); onFermer(); },
  });
  const options = (v.tiers === "client" ? d.clients : d.fournisseurs).map((x) => ({ id: x.id, texte: x.nom }));
  return (
    <Fenetre titre={g ? "Modifier la garantie" : "Ajouter une garantie"} aide={JAMAIS} onFermer={onFermer} actions={<>{g && <Bouton variant="ghost" onClick={() => (sur ? m.mutate(true) : setSur(true))}>{sur ? "Confirmer le retrait" : "Retirer"}</Bouton>}<Bouton variant="outline" onClick={onFermer}>Annuler</Bouton><Bouton enCours={m.isPending} onClick={() => m.mutate(false)}>Enregistrer</Bouton></>}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); m.mutate(false); }}>
        <Champ label="Nature"><select className={CHAMP} value={v.genre} onChange={(e) => set({ genre: e.target.value as Garantie["genre"] })}>{GARANTIES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Champ>
        <div className="space-y-1 text-sm"><span className="block font-medium">Chantier</span><Recherche label="Chantier" placeholder="Numéro ou nom du chantier" valeur={v.affaire_id || null} options={d.chantiers.map((c) => ({ id: c.id, texte: c.nom }))} onChange={(id) => { const client = d.chantiers.find((c) => c.id === id)?.client_id; set({ affaire_id: id ?? "", ...(v.tiers === "client" && !v.tiers_id && client ? { tiers_id: client } : {}) }); }} /></div>
        <Champ label="Avec"><select className={CHAMP} value={v.tiers} onChange={(e) => set({ tiers: e.target.value as "client" | "fournisseur", tiers_id: "" })}><option value="client">Un client</option><option value="fournisseur">Un fournisseur</option></select></Champ>
        <div className="space-y-1 text-sm"><span className="block font-medium">{v.tiers === "client" ? "Client" : "Fournisseur"}</span><Recherche key={v.tiers} label={v.tiers === "client" ? "Client" : "Fournisseur"} placeholder="Deux lettres du nom" valeur={v.tiers_id || null} options={options} onChange={(id) => set({ tiers_id: id ?? "" })} /></div>
        <Champ label="Montant"><Montant valeur={v.montant} onChange={(x) => set({ montant: x })} /></Champ>
        <Champ label="Date"><Texte type="date" valeur={v.le} onChange={(x) => set({ le: x })} /></Champ>
        <Champ label="À rendre le (facultatif)"><Texte type="date" valeur={v.a_rendre_le} onChange={(x) => set({ a_rendre_le: x })} /></Champ>
        <Champ label="Motif"><Texte valeur={v.motif} onChange={(x) => set({ motif: x })} maxLength={300} /></Champ>
        <Champ label={g?.fichier ? `Remplacer le document (${g.fichier})` : "Le document (facultatif)"} large><input type="file" accept="application/pdf,image/*" className="block w-full py-2 text-sm" onChange={(e) => setF(e.target.files?.[0] ?? null)} /></Champ>
        {m.error && <p role="alert" className="text-[15px] font-medium text-red-700 sm:col-span-2">{(m.error as Error).message}</p>}
      </form>
    </Fenetre>
  );
}

/** Sur la fiche comptable d'un chantier : ce qui reste à rendre avant de le clore. Rien à dire : rien ne s'affiche. */
export function GarantiesChantier({ affaireId }: { affaireId: string }) {
  const moi = useSocieteMoi().data, q = useSociete<Garanties>(["garanties", affaireId], "societe_garanties_lire", { _affaire: affaireId }, !!moi?.garanties);
  const rows = (q.data?.rows ?? []).filter((g) => !g.rendue_le);
  if (!rows.length) return null;
  return (
    <section aria-label="Garanties à régler" className="space-y-2 rounded-xl border border-amber-500/60 bg-amber-500/10 p-4">
      <h3 className="text-lg font-semibold">Avant de clore ce chantier</h3>
      <p className="text-[15px]">{rows.length === 1 ? "Une garantie n'est pas rendue." : `${rows.length} garanties ne sont pas rendues.`}</p>
      <ul className="divide-y divide-border rounded-lg bg-card">{rows.map((g) => <Ligne key={g.id} g={g} chantier />)}</ul>
      <Link to="/compta" search={{ vue: "garanties" }} className="inline-flex min-h-11 items-center underline">Voir les garanties</Link>
    </section>
  );
}
