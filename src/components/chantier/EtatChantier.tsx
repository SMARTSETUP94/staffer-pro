/**
 * Sous une journée de « Mon planning » : « Plans et consignes », puis « Prêt hors ligne » ou « 2 plans manquent ».
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { abonnerPrepa, etatPrepa, lireCopie, plansManquants } from "@/lib/chantier/copie";
import { phrasePret } from "@/lib/chantier/regles";

export type LienChantier = {
  /** À qui sont les copies du téléphone. */
  qui: string;
  ouvrir: (affaire: string) => void;
  preparer: () => void;
};

export function EtatChantier({ lien, affaire }: { lien: LienChantier; affaire: string }) {
  const [manquants, setManquants] = useState<number | null>(null);
  const [enCours, setEnCours] = useState(false);
  const relire = useCallback(async () => {
    setEnCours(etatPrepa(lien.qui, affaire)?.enCours ?? false);
    const c = await lireCopie(lien.qui, affaire);
    setManquants(c ? await plansManquants(lien.qui, c.page) : null);
  }, [lien.qui, affaire]);
  useEffect(() => {
    void relire();
    return abonnerPrepa(() => void relire());
  }, [relire]);

  if (enCours)
    return (
      <p className="flex items-center gap-2 text-sm text-su-second">
        <Loader2 className="h-4 w-4 animate-spin" /> Préparation hors ligne…
      </p>
    );
  if (manquants === null) return null;
  return manquants === 0 ? (
    <p className="text-sm font-semibold text-su-second">{phrasePret(0)}</p>
  ) : (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm font-semibold text-su-orange">{phrasePret(manquants)}</p>
      <button
        type="button"
        className="min-h-[44px] rounded-[10px] border border-su-filet bg-su-carte px-3 text-sm font-semibold"
        onClick={lien.preparer}
      >
        Préparer maintenant
      </button>
    </div>
  );
}
