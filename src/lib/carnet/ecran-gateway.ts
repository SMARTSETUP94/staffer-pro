/**
 * La tablette, au métier Peinture : des fonctions fixes, réservées au serveur, qui revérifient la session à chaque appel.
 * Transport injecté (les essais passent par la base jetable). Fonctions absentes (PGRST202) : null, l'écran ne change pas.
 */
import { z } from "zod";
import { caSecheSchema, couleursSchema, echantillonSchema, ecranTeintesSchema, ficheSchema, pageSchema, type Saisie } from "./regles";

export type Transport = (nom: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
/** Une phrase pour la personne : la base a refusé, rien n'est écrit. */
export class Refus extends Error {}
const METIER = 3;

export const ecritureSchema = z.object({ conflit: z.boolean(), ligne: ficheSchema });

export function carnetEcran(rpc: Transport) {
  async function appeler(nom: string, args: Record<string, unknown>): Promise<unknown> {
    const { data, error } = await rpc(nom, { _metier: METIER, ...args });
    if (error) {
      if (error.code === "P0001" && error.message) throw new Refus(error.message.slice(0, 200));
      if (error.code === "42501") throw new Refus("Refusé : la tablette ou le chantier n’y a plus accès.");
      throw Object.assign(new Error("Carnet de teintes indisponible."), { code: error.code });
    }
    return data;
  }
  return {
    async teintes(hash: string, piece: string | null) {
      try { return ecranTeintesSchema.parse(await appeler("carnet_ecran_teintes", { _empreinte: hash, _piece: piece })); }
      catch (e) { if ((e as { code?: string }).code === "PGRST202") return null; throw e; }
    },
    lire: async (hash: string, q: string, debut: number) => pageSchema.parse(await appeler("carnet_ecran_lire", { _empreinte: hash, _q: q, _debut: debut })),
    couleurs: async (hash: string) => couleursSchema.parse(await appeler("carnet_ecran_couleurs", { _empreinte: hash })),
    enregistrer: async (hash: string, a: { piece: string | null; operation: string; teinte: string | null; version: number | null; fiche: Saisie; cle: string | null; prenom: string }) =>
      ecritureSchema.parse(await appeler("carnet_ecran_enregistrer", { _empreinte: hash, _piece: a.piece, _operation: a.operation, _teinte: a.teinte, _version: a.version, _fiche: a.fiche, _cle: a.cle, _prenom: a.prenom })),
    servir: async (hash: string, piece: string, teinte: string, cle: string, prenom: string) =>
      z.boolean().parse(await appeler("carnet_ecran_servir", { _empreinte: hash, _piece: piece, _teinte: teinte, _cle: cle, _prenom: prenom })),
    echantillonFait: async (hash: string, id: string, prenom: string) =>
      z.object({ fait: z.boolean(), echantillon: echantillonSchema }).parse(await appeler("carnet_ecran_echantillon_fait", { _empreinte: hash, _echantillon: id, _prenom: prenom })),
    photo: async (hash: string, a: { photo: string; teinte: string | null; echantillon: string | null; chemin: string; taille: number; prenom: string }) =>
      appeler("carnet_ecran_photo", { _empreinte: hash, _photo: a.photo, _teinte: a.teinte, _echantillon: a.echantillon, _chemin: a.chemin, _taille: a.taille, _prenom: a.prenom }),
    photoChemin: async (hash: string, photo: string) => z.string().nullable().parse(await appeler("carnet_ecran_photo_chemin", { _empreinte: hash, _photo: photo })),
    caSeche: async (hash: string) => caSecheSchema.parse(await appeler("carnet_ecran_ca_seche", { _empreinte: hash })),
  };
}
