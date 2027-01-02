/**
 * La photo d'un relais : lue avec la page quand le réseau est là, gardée sur le téléphone avec les autres lectures
 * (effacée avec elles, sept jours au plus), pour se voir sans réseau.
 */
import { entetes } from "@/lib/chantier/acces";
import { garderLecture, lireLecture } from "@/lib/hors-ligne/coffre";
import { avecDelai } from "@/lib/hors-ligne/etat";
import { lireJeton } from "@/lib/hors-ligne/jeton";

const enTexte = (b: Blob) =>
  new Promise<string>((ok, non) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => non(r.error);
    r.readAsDataURL(b);
  });

/** Une adresse « data: », ou null si elle n'est ni gardée ni lisible maintenant. */
export async function photoRelais(qui: string, id: string): Promise<string | null> {
  const garde = await lireLecture<string>(qui, `relais-photo:${id}`);
  if (garde) return garde.valeur;
  try {
    const h = await entetes(qui, lireJeton());
    if (!h) return null;
    const r = await avecDelai(fetch(`/api/public/permanence/photo?genre=relais&id=${encodeURIComponent(id)}&n=1`, { headers: h, cache: "no-store" }), 30_000);
    if (!r.ok) return null;
    const url = await enTexte(await r.blob());
    await garderLecture(qui, `relais-photo:${id}`, url);
    return url;
  } catch {
    return null;
  }
}
