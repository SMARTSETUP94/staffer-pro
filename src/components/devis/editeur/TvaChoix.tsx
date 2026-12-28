import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { manqueTva, MOTIFS_TVA, TAUX_TVA } from "@/lib/devis/tva";

type Props = {
  tvaPct: number; motif: string | null; texte: string | null; defaut: number | null; readOnly: boolean;
  enregistrer: (tvaPct: number, motif: string | null, texte: string | null) => void | Promise<unknown>;
};

const pct = (n: number) => `${String(n).replace(".", ",")} %`;

/** TVA du devis (en-tête) : « Non applicable » n'est enregistré qu'avec son motif. */
export function TvaChoix({ tvaPct, motif, texte, defaut, readOnly, enregistrer }: Props) {
  const [taux, setTaux] = useState(tvaPct);
  const [code, setCode] = useState(motif ?? "");
  const [libre, setLibre] = useState(texte ?? "");
  useEffect(() => { setTaux(tvaPct); setCode(motif ?? ""); setLibre(texte ?? ""); }, [tvaPct, motif, texte]);

  const choix = [...new Set<number>([...(defaut ? [defaut] : []), ...TAUX_TVA, ...(tvaPct ? [tvaPct] : [])])].sort((a, b) => b - a);
  const enregistrerSiComplet = (t: number, c: string, l: string) => {
    if (manqueTva(t, c, l)) return;
    if (t === tvaPct && (t !== 0 || (c === (motif ?? "") && (c !== "autre" || l.trim() === (texte ?? ""))))) return;
    void enregistrer(t, t === 0 ? c : null, t === 0 && c === "autre" ? l.trim() : null);
  };
  const manque = manqueTva(taux, code, libre);
  // Devis déjà à 0 % sans motif : rien à corriger d'urgence, le PDF garde la mention 259-1°.
  const sansMotifEnregistre = tvaPct === 0 && !motif && taux === 0 && !code;

  return (
    <div className="flex flex-col gap-1 text-xs" data-testid="devis-tva">
      <label className="flex items-center gap-2">
        <span className="text-muted-foreground">TVA</span>
        <select aria-label="TVA" className="h-8 rounded-md border bg-background px-1 text-xs" value={String(taux)} disabled={readOnly}
          onChange={(e) => { const t = Number(e.target.value); setTaux(t); enregistrerSiComplet(t, code, libre); }}>
          {choix.map((t) => <option key={t} value={String(t)}>{pct(t)}{t === defaut ? " (par défaut)" : ""}</option>)}
          <option value="0">Non applicable</option>
        </select>
      </label>
      {taux === 0 && (
        <>
          <select aria-label="Motif de TVA non applicable" className="h-8 rounded-md border bg-background px-1 text-xs" value={code} disabled={readOnly}
            onChange={(e) => { setCode(e.target.value); enregistrerSiComplet(0, e.target.value, libre); }}>
            <option value="" disabled>Motif…</option>
            {MOTIFS_TVA.map((m) => <option key={m.code} value={m.code}>{m.libelle}</option>)}
          </select>
          {code === "autre" && (
            <Input aria-label="Mention à imprimer" className="h-8 min-w-64 text-xs" maxLength={500} placeholder="Mention à imprimer sur le PDF" value={libre} disabled={readOnly}
              onChange={(e) => setLibre(e.target.value)} onBlur={() => enregistrerSiComplet(0, code, libre)}
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
          )}
          {!readOnly && manque && <p className="text-muted-foreground">{sansMotifEnregistre ? "Sans motif, le PDF imprime la mention art. 259-1°." : manque}</p>}
        </>
      )}
    </div>
  );
}
