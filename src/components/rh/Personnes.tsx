/** Les intermittents : fiche complète ou non, papiers reçus, jours de contrat dans l'année. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Etats } from "@/components/heures-equipe/commun";
import { dateJJ, jourCourt, nombre, PIECES } from "@/lib/rh";
import { Carte, CHAMP, Pastille, rpcRh, useActionRh, useRh } from "./commun";
import { Fiche, type FicheRh } from "./Fiche";

type P = FicheRh & { jours_an: number; jours_avant: number; dernier: string | null; prochain: string | null; pieces: Record<string, { recu_le: string | null; expire_le: string | null }> };
type Filtre = "incompletes" | "preciser" | "toutes";
export function Personnes() {
  const q = useRh<{ an: number; aujourdhui: string; personnes: P[] }>(["personnes"], "rh_personnes", { _toutes: false }), [f, setF] = useState<Filtre>("incompletes"), [r, setR] = useState(""), [ouvert, setOuvert] = useState<string | null>(null), T = q.data?.personnes ?? [];
  const test: Record<Filtre, (p: P) => boolean> = { incompletes: (p) => p.statut === "intermittent" && p.manques.length > 0, preciser: (p) => p.statut === "a_preciser", toutes: () => true };
  const L = T.filter(test[f]).filter((p) => !r.trim() || `${p.prenom} ${p.nom}`.toLowerCase().includes(r.trim().toLowerCase())).sort((a, b) => (a.prochain ?? "9").localeCompare(b.prochain ?? "9") || a.nom.localeCompare(b.nom));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">{([["incompletes", "Fiches incomplètes"], ["preciser", "Statut à préciser"], ["toutes", "Tous"]] as [Filtre, string][]).map(([k, n]) => <Button key={k} variant={f === k ? "default" : "outline"} aria-pressed={f === k} className="h-11" onClick={() => setF(k)}>{n} <span className="tabular-nums opacity-75">{T.filter(test[k]).length}</span></Button>)}<input type="search" className={`${CHAMP} max-w-60`} aria-label="Chercher une personne" placeholder="Nom" value={r} onChange={(e) => setR(e.target.value)} /></div>
      <Etats chargement={q.isLoading} erreur={q.error as Error | null} vide={q.data && !L.length ? "Personne dans cette liste." : null}>
        <p className="text-sm text-muted-foreground">Les personnes bientôt au planning sont en premier.</p>
        <ul className="space-y-2">{L.map((p) => (
          <li key={p.employe_id} className="space-y-3 rounded-xl border border-border bg-card p-3 sm:p-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><div className="min-w-0 flex-1 basis-56"><span className="block font-semibold">{p.prenom} {p.nom}</span><span className="block text-sm text-muted-foreground">{[p.poste, p.prochain && `prochain jour ${jourCourt(p.prochain)}`, p.jours_an > 0 && `${nombre(p.jours_an, "jour")} de contrat en ${q.data!.an}`].filter(Boolean).join(" · ")}</span></div>{p.manques.length > 0 && <Pastille ton="orange">Il manque : {p.manques.join(", ")}</Pastille>}{p.statut === "a_preciser" && <Pastille ton="orange">Statut à préciser</Pastille>}<Button variant="outline" className="h-11" aria-expanded={ouvert === p.employe_id} onClick={() => setOuvert(ouvert === p.employe_id ? null : p.employe_id)}>{ouvert === p.employe_id ? "Fermer" : "Ouvrir"}</Button></div>
            {ouvert === p.employe_id && <><Fiche personne={p} onFermer={() => setOuvert(null)} /><Pieces p={p} auj={q.data!.aujourdhui} /></>}
          </li>))}</ul>
      </Etats>
    </div>
  );
}
function Pieces({ p, auj }: { p: P; auj: string }) {
  const action = useActionRh();
  return (
    <Carte titre="Papiers"><p className="text-sm text-muted-foreground">On note seulement « reçu » et la date de fin : ni numéro, ni copie, ni information de santé.</p>
      <ul className="divide-y divide-border">{PIECES.map((k) => { const v = p.pieces[k.cle], noter = (recu: string | null, expire: string | null) => action.mutate({ faire: () => rpcRh("rh_piece_noter", { _employe: p.employe_id, _piece: k.cle, _recu: recu, _expire: expire }) }); return (
        <li key={k.cle} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm"><label className="flex min-h-11 flex-1 basis-52 items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={!!v?.recu_le} onChange={(e) => noter(e.target.checked ? auj : null, v?.expire_le ?? null)} />{k.nom}{v?.recu_le && <span className="text-muted-foreground">, reçu le {dateJJ(v.recu_le)}</span>}</label>{k.expire && <label className="flex items-center gap-2">Valable jusqu'au<input type="date" className={`${CHAMP} w-40`} value={v?.expire_le ?? ""} onChange={(e) => noter(v?.recu_le ?? null, e.target.value || null)} /></label>}{v?.expire_le && v.expire_le < auj && <Pastille ton="alerte">Expiré</Pastille>}</li>); })}</ul>
    </Carte>
  );
}
