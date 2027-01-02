/** Ce que les écrans du carnet demandent, que l'on soit sur une tablette ou au bureau. */
import { useEffect, useState } from "react";
import type { CouleurFiche, Fiche, PageCarnet, Saisie } from "@/lib/carnet/regles";

export type Ecrit =
  | { ligne: Fiche; conflit?: boolean; photo?: "partie" | "en_attente" | "refusee"; refusPhoto?: string }
  | { refus: string }
  /** Réseau coupé : la tablette a gardé la fiche (et sa photo) et les enverra. */
  | { attente: true };

export type SourceCarnet = {
  /** Préfixe des lectures gardées en mémoire. */
  cle: readonly unknown[];
  grand: boolean;
  chercher: (q: string, debut: number) => Promise<PageCarnet>;
  couleurs: () => Promise<CouleurFiche[]>;
  /** Adresse d'affichage d'une photo. */
  photo: (id: string) => Promise<string>;
  /** Absents : lecture seule. */
  enregistrer?: (a: { teinte: string | null; version: number | null; fiche: Saisie; photo: Blob | null; cle: string | null }) => Promise<Ecrit>;
  ajouterPhoto?: (fiche: Fiche, photo: Blob) => Promise<{ ok: true } | { refus: string } | { attente: true }>;
};

export function usePhoto(source: Pick<SourceCarnet, "photo">, id: string) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let parti = false, adresse: string | null = null;
    source.photo(id).then((u) => { if (parti) { if (u.startsWith("blob:")) URL.revokeObjectURL(u); return; } adresse = u; setUrl(u); }).catch(() => {});
    return () => { parti = true; if (adresse?.startsWith("blob:")) URL.revokeObjectURL(adresse); };
  }, [id]);
  return url;
}
