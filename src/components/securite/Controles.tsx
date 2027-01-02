/** « Mon atelier » › Machines › Contrôles : ce qui se vérifie tous les tant de jours. Vide au départ : aucun exemple. */
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Etats } from "@/components/heures-equipe/commun";
import { Carte, Champ, CHAMP, Pastille } from "@/components/rh/commun";
import { ChoixMetier, Feuille, Valider } from "@/components/mon-atelier/commun";
import { dateCourte } from "@/lib/heures-equipe";
import { nomMetier } from "@/lib/mon-atelier";
import { rpcSecurite, useRafraichirSecurite, useSecurite } from "@/lib/securite/client";
import { deposerBordereau, lireBordereau } from "@/lib/securite/securite.functions";
import { etatControle, FAMILLES, type Controle, type EtatControle, type Famille } from "@/lib/securite/regles";
import { compressImageIfPossible } from "@/lib/image-compression";

type Lu = { aujourdhui: string; lignes: Controle[] };
const TETES: [EtatControle, string][] = [["retard", "En retard"], ["bientot", "À faire dans deux semaines"]];

export function Controles() {
  const q = useSecurite<Lu>(["controles"], "securite_controles_lire");
  const [f, setF] = useState<{ t: "fiche"; c?: Controle } | { t: "fait"; c: Controle } | null>(null);
  const d = q.data, fermer = () => setF(null);
  if (!d) return <Etats chargement={q.isLoading} erreur={q.error as Error | null}>{null}</Etats>;
  const etat = (c: Controle) => etatControle(c, d.aujourdhui);
  return (
    <div className="space-y-4">
      {TETES.map(([e, titre]) => {
        const liste = d.lignes.filter((c) => etat(c) === e);
        return liste.length ? (
          <section key={e} aria-label={titre} className={`rounded-xl border-2 p-3 ${e === "retard" ? "border-red-700 bg-red-50 text-red-950" : "border-amber-500 bg-amber-50 text-amber-950"}`}>
            <h2 className="text-base font-bold">{titre} : {liste.length}</h2>
            <ul className="text-[15px]">{liste.map((c) => <li key={c.id} className="break-words">{c.nom}{c.endroit ? `, ${c.endroit}` : ""} : {c.echeance ? dateCourte(c.echeance) : ""}</li>)}</ul>
          </section>
        ) : null;
      })}
      <Carte titre="Contrôles" actions={<Button className="h-11" onClick={() => setF({ t: "fiche" })}>Ajouter un contrôle</Button>}>
        {!d.lignes.length && <p className="text-[15px] text-muted-foreground">Aucun contrôle pour l'instant.</p>}
        <ul className="space-y-2">
          {d.lignes.map((c) => <Ligne key={c.id} c={c} etat={etat(c)} onFiche={() => setF({ t: "fiche", c })} onFait={() => setF({ t: "fait", c })} />)}
        </ul>
      </Carte>
      {f?.t === "fiche" && <Fiche c={f.c} onFermer={fermer} />}
      {f?.t === "fait" && <Fait c={f.c} aujourdhui={d.aujourdhui} onFermer={fermer} />}
    </div>
  );
}

function Ligne({ c, etat, onFiche, onFait }: { c: Controle; etat: EtatControle; onFiche: () => void; onFait: () => void }) {
  const lire = useServerFn(lireBordereau);
  const ouvrir = async () => {
    try {
      const r = await lire({ data: { fait: c.fait_id! } });
      const octets = Uint8Array.from(atob(r.base64), (x) => x.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([octets], { type: r.mime })), a = document.createElement("a");
      a.href = url; a.download = `${r.nom}.${r.mime === "application/pdf" ? "pdf" : r.mime === "image/png" ? "png" : "jpg"}`;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <li className="space-y-2 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <strong className="block break-words text-[15px]">{c.nom}</strong>
          <span className="block break-words text-sm text-muted-foreground">
            {[FAMILLES[c.famille], c.endroit, c.metier_id ? nomMetier(c.metier_id) : null, c.periodicite ? `tous les ${c.periodicite} jours` : "rythme à donner"].filter(Boolean).join(", ")}
          </span>
          <span className="block break-words text-sm">
            {c.fait_le ? `Fait le ${dateCourte(c.fait_le)}${c.par_qui ? ` par ${c.par_qui}` : ""}${c.echeance ? `, à refaire avant le ${dateCourte(c.echeance)}` : ""}` : "Jamais noté."}
          </span>
          {c.mot && <span className="block break-words text-sm text-muted-foreground">{c.mot}</span>}
        </div>
        {etat === "retard" ? <Pastille ton="alerte">En retard</Pastille> : etat === "bientot" ? <Pastille ton="orange">À faire</Pastille> : etat === "a_jour" ? <Pastille ton="ok">À jour</Pastille> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button className="h-11" onClick={onFait}>C'est fait</Button>
        {c.document && <Button variant="outline" className="h-11" onClick={() => void ouvrir()}>Voir le bordereau</Button>}
        <Button variant="ghost" className="h-11" onClick={onFiche}>Changer</Button>
      </div>
    </li>
  );
}

function useAction(onFini: () => void) {
  const rafraichir = useRafraichirSecurite();
  const [enCours, setEnCours] = useState(false);
  const faire = async (f: () => Promise<string>) => {
    setEnCours(true);
    try { toast.success(await f()); onFini(); } catch (e) { toast.error((e as Error).message, { duration: 9000 }); }
    finally { setEnCours(false); await rafraichir(); }
  };
  return { enCours, faire };
}

function Fiche({ c, onFermer }: { c?: Controle; onFermer: () => void }) {
  const [cle] = useState(() => crypto.randomUUID());
  const [v, setV] = useState({ nom: c?.nom ?? "", endroit: c?.endroit ?? "", famille: (c?.famille ?? "") as Famille | "", metier_id: c?.metier_id ?? (null as number | null), periodicite: c?.periodicite ? String(c.periodicite) : "", mot: c?.mot ?? "" });
  const change = (x: Partial<typeof v>) => setV((y) => ({ ...y, ...x }));
  const a = useAction(onFermer);
  return (
    <Feuille titre={c ? c.nom : "Nouveau contrôle"} aide="Rien sur la santé d'une personne." onFermer={onFermer}>
      <Champ label="Nom"><input className={CHAMP} value={v.nom} maxLength={120} onChange={(e) => change({ nom: e.target.value })} /></Champ>
      <Champ label="Endroit"><input className={CHAMP} value={v.endroit} maxLength={120} onChange={(e) => change({ endroit: e.target.value })} /></Champ>
      <Champ label="Famille">
        <select className={CHAMP} value={v.famille} onChange={(e) => change({ famille: e.target.value as Famille })}>
          <option value="">Choisir</option>
          {Object.entries(FAMILLES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
      </Champ>
      <div className="grid grid-cols-2 gap-3">
        <Champ label="Métier prévenu"><ChoixMetier valeur={v.metier_id} onChange={(x) => change({ metier_id: x })} tous="Tout l'atelier" /></Champ>
        <Champ label="Tous les… jours"><input className={CHAMP} inputMode="numeric" value={v.periodicite} onChange={(e) => change({ periodicite: e.target.value.replace(/\D/g, "").slice(0, 4) })} /></Champ>
      </div>
      <Champ label="Un mot"><input className={CHAMP} value={v.mot} maxLength={300} onChange={(e) => change({ mot: e.target.value })} /></Champ>
      <Valider enCours={a.enCours} disabled={v.nom.trim().length < 2 || !v.famille}
        onClick={() => void a.faire(async () => { await rpcSecurite("securite_controle_enregistrer", { _id: c?.id ?? null, _cle: cle, _x: v }); return "Enregistré."; })} />
      {c && (
        <Button variant="ghost" className="h-11" disabled={a.enCours}
          onClick={() => void a.faire(async () => { await rpcSecurite("securite_controle_retirer", { _id: c.id }); return "Retiré de la liste."; })}>
          Retirer ce contrôle de la liste
        </Button>
      )}
    </Feuille>
  );
}

const enBase64 = (f: Blob) => new Promise<string>((ok, non) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] ?? ""); r.onerror = () => non(new Error("Fichier illisible.")); r.readAsDataURL(f); });

function Fait({ c, aujourdhui, onFermer }: { c: Controle; aujourdhui: string; onFermer: () => void }) {
  const [cle] = useState(() => crypto.randomUUID());
  const [le, setLe] = useState(aujourdhui);
  const [par, setPar] = useState("");
  const [fichier, setFichier] = useState<File | null>(null);
  const deposer = useServerFn(deposerBordereau);
  const a = useAction(onFermer);
  return (
    <Feuille titre={`C'est fait : ${c.nom}`} onFermer={onFermer}>
      <Champ label="Fait le"><input type="date" className={CHAMP} value={le} max={aujourdhui} onChange={(e) => setLe(e.target.value)} /></Champ>
      <Champ label="Par qui (personne ou entreprise)"><input className={CHAMP} value={par} maxLength={120} onChange={(e) => setPar(e.target.value)} /></Champ>
      <Champ label="Photo du bordereau (facultatif)">
        <input type="file" accept="image/jpeg,image/png,application/pdf" className="block min-h-11 w-full text-sm" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} />
      </Champ>
      <Valider enCours={a.enCours} disabled={!le}
        onClick={() => void a.faire(async () => {
          const image = fichier && fichier.type.startsWith("image/") ? (await compressImageIfPossible(fichier)).blob : fichier;
          const r = await deposer({ data: { controle: c.id, cle, fait_le: le, par_qui: par, fichier: image ? { base64: await enBase64(image) } : null } });
          return r.deja ? "Déjà noté ce jour-là : rien n'est compté deux fois." : "Noté.";
        })} />
    </Feuille>
  );
}
