/** Une ligne à la main : ajout ou modification. Si elle a changé entre-temps, les deux versions sont montrées. */
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { enregistrerVisuels } from "@/lib/visuels/visuels.functions";
import { format, IMPRIMEURS, matiereFinition, NOM_IMPRIMEUR, nomImprimeur, jourCourt, type Imprimeur, type LigneVisuel, type Visuel } from "@/lib/visuels/regles";
import type { Piece } from "@/lib/fabrication/contracts";
import { dire, useApresGeste } from "./outils";

type Saisie = { nom: string; largeur: string; hauteur: string; exemplaires: string; matiere: string; finition: string; piece: string; attendu: string; imprimeur: Imprimeur; imprimeurNom: string; promis: string; mot: string; verifie: boolean };
const depuis = (v?: Visuel): Saisie => ({
  nom: v?.nom ?? "", largeur: v?.largeur_mm?.toString() ?? "", hauteur: v?.hauteur_mm?.toString() ?? "", exemplaires: String(v?.exemplaires ?? 1),
  matiere: v?.matiere ?? "", finition: v?.finition ?? "", piece: v?.piece_id ?? "", attendu: v?.attendu_le ?? "", imprimeur: v?.imprimeur ?? "atelier",
  imprimeurNom: v?.imprimeur_nom ?? "", promis: v?.promis_le ?? "", mot: v?.mot ?? "", verifie: !v?.a_verifier,
});
const entier = (s: string) => (s.trim() ? Number(s.trim().replace(/\s/g, "")) : null);
function valeurs(s: Saisie): Omit<LigneVisuel, "id" | "version"> {
  return {
    nom: s.nom.trim(), largeur_mm: entier(s.largeur), hauteur_mm: entier(s.hauteur), exemplaires: entier(s.exemplaires) ?? 1,
    matiere: s.matiere.trim(), finition: s.finition.trim(), piece_id: s.piece || null, attendu_le: s.attendu || null,
    imprimeur: s.imprimeur, imprimeur_nom: s.imprimeur === "autre" ? s.imprimeurNom.trim() : "", promis_le: s.imprimeur === "atelier" ? null : s.promis || null,
    mot: s.mot.trim(), a_verifier: !s.verifie,
  };
}
/** Seuls les champs que la personne a changés partent : les autres gardent ce qu'un collègue vient d'écrire. */
function changes(avant: Saisie, apres: Saisie) {
  const a = valeurs(avant), b = valeurs(apres);
  return Object.fromEntries(Object.entries(b).filter(([k, v]) => a[k as keyof typeof a] !== v)) as Partial<typeof b>;
}
const resume = (v: Visuel) => [v.nom, format(v), `${v.exemplaires} ex.`, matiereFinition(v), nomImprimeur(v), v.attendu_le ? `attendu le ${jourCourt(v.attendu_le)}` : "", v.mot].filter(Boolean).join(" · ");

export function DialogueLigne({ affaireId, visuel, pieces, onFermer }: { affaireId: string; visuel?: Visuel; pieces: readonly Piece[]; onFermer: () => void }) {
  const ecrire = useServerFn(enregistrerVisuels);
  const { recharger } = useApresGeste(affaireId);
  const [base, setBase] = useState(() => depuis(visuel));
  const [version, setVersion] = useState(visuel?.version ?? 0);
  const [s, setS] = useState(base);
  const [autre, setAutre] = useState<Visuel | null>(null);
  const [occupe, setOccupe] = useState(false);
  const poser = <K extends keyof Saisie>(k: K, v: Saisie[K]) => setS((x) => ({ ...x, [k]: v }));

  async function envoyer(versionVue = version) {
    setOccupe(true);
    try {
      const ligne = visuel ? { id: visuel.id, version: versionVue, ...changes(base, s) } : valeurs(s);
      const r = await ecrire({ data: { affaireId, lignes: [ligne] } });
      const conflit = r.conflits[0];
      if (conflit) { setAutre(conflit.actuel); return; }
      await recharger();
      onFermer();
    } catch (e) { dire(e); } finally { setOccupe(false); }
  }
  const garderLaLeur = () => { if (!autre) return; const d = depuis(autre); setBase(d); setS(d); setVersion(autre.version); setAutre(null); void recharger(); };

  const champ = (libelle: string, k: "nom" | "largeur" | "hauteur" | "exemplaires" | "matiere" | "finition" | "imprimeurNom", props: React.ComponentProps<typeof Input> = {}) => (
    <label className="block min-w-0 text-sm">{libelle}<Input value={s[k]} onChange={(e) => poser(k, e.target.value)} {...props} /></label>
  );
  const liste = "mt-1 block h-10 w-full rounded-md border border-input bg-background px-2 text-sm";
  return (
    <Dialog open onOpenChange={(o) => !o && !occupe && onFermer()}>
      <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{visuel ? "Modifier le visuel" : "Ajouter un visuel"}</DialogTitle>
          <DialogDescription>Format fini, en millimètres.</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void envoyer(); }}>
          {champ("Nom", "nom", { required: true, maxLength: 200 })}
          <div className="grid grid-cols-3 gap-2">
            {champ("Largeur (mm)", "largeur", { inputMode: "numeric", pattern: "\\s*[0-9 ]*", type: "text" })}
            {champ("Hauteur (mm)", "hauteur", { inputMode: "numeric", pattern: "\\s*[0-9 ]*", type: "text" })}
            {champ("Exemplaires", "exemplaires", { type: "number", min: 1, max: 999, required: true })}
          </div>
          {visuel?.a_verifier && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.verifie} onChange={(e) => poser("verifie", e.target.checked)} />Format vérifié</label>}
          <div className="grid gap-2 sm:grid-cols-2">{champ("Matière", "matiere", { maxLength: 200 })}{champ("Finition", "finition", { maxLength: 200 })}</div>
          <label className="block text-sm">Pièce (facultatif)
            <select className={liste} value={s.piece} onChange={(e) => poser("piece", e.target.value)}>
              <option value="">Aucune pièce</option>
              {pieces.filter((p) => !p.est_groupe).map((p) => <option key={p.id} value={p.id}>{p.code ? `${p.code} · ` : ""}{p.nom}</option>)}
            </select>
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-sm">Attendu le<Input type="date" value={s.attendu} onChange={(e) => poser("attendu", e.target.value)} /></label>
            <label className="block text-sm">Qui imprime
              <select className={liste} value={s.imprimeur} onChange={(e) => poser("imprimeur", e.target.value as Imprimeur)}>
                {IMPRIMEURS.map((i) => <option key={i} value={i}>{NOM_IMPRIMEUR[i]}</option>)}
              </select>
            </label>
            {s.imprimeur === "autre" && champ("Nom de l’imprimeur", "imprimeurNom", { required: true, maxLength: 120 })}
            {s.imprimeur !== "atelier" && <label className="block text-sm">Date promise<Input type="date" value={s.promis} onChange={(e) => poser("promis", e.target.value)} /></label>}
          </div>
          <label className="block text-sm">Un mot<Textarea value={s.mot} maxLength={1000} rows={2} onChange={(e) => poser("mot", e.target.value)} /></label>
          {autre && (
            <div role="alert" className="space-y-2 border-l-4 border-warning bg-warning/10 p-3 text-sm">
              <p className="font-semibold">{autre.maj_par} a changé cette ligne pendant que vous écriviez. Rien n’a été écrit.</p>
              <p><b>Sa version :</b> {resume(autre)}</p>
              <p><b>La vôtre :</b> {[s.nom, `${s.largeur || "?"} × ${s.hauteur || "?"} mm`, `${s.exemplaires} ex.`, s.matiere, s.finition, s.mot].filter(Boolean).join(" · ")}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={garderLaLeur}>Reprendre sa version</Button>
                <Button type="button" size="sm" disabled={occupe} onClick={() => { setVersion(autre.version); setAutre(null); void envoyer(autre.version); }}>Enregistrer mes changements par-dessus</Button>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={occupe} onClick={onFermer}>Annuler</Button>
            <Button type="submit" disabled={occupe || Boolean(autre)}>{visuel ? "Enregistrer" : "Ajouter"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
