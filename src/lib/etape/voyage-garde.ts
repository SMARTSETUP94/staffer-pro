import { sondeEtape } from "./client";
import { coffre, effacerLectures, garderLecture, lireLecture } from "@/lib/hors-ligne/coffre";
import { avecDelai, estPanne, sansReseau } from "@/lib/hors-ligne/etat";
import type { InfosEtape } from "@/components/heures/VoyageMission";

type Page = { etapes: Record<string, InfosEtape> };
/** Même tiroir, propriétaire et durée que le planning. Aucun fichier joint n'est conservé. */
export async function lireVoyage(jeton: string | null, qui?: string): Promise<Page | null> {
  if (!sansReseau()) {
    try {
      const page = await avecDelai(sondeEtape<Page>("etape_moi", { _jeton: jeton }), 8000);
      if (qui) {
        if (page) await garderLecture(qui, "voyage", page);
        else await coffre().effacer("lectures", `${qui}|voyage`);
      }
      return page;
    } catch (e) {
      if (!estPanne(e)) {
        if (qui) await effacerLectures({ qui });
        throw e;
      }
    }
  }
  return qui ? (await lireLecture<Page>(qui, "voyage"))?.valeur ?? null : null;
}