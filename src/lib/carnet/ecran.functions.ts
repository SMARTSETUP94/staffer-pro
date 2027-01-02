// Le carnet sur la tablette : la session de l'écran (cookie) est vérifiée, puis des fonctions de base fixes seulement.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { saisieSchema } from "./regles";

const id = z.string().uuid();
const cle = z.string().regex(/^[0-9a-f]{16}$/);
const prenom = z.string().max(40).optional();

async function ecran() {
  const { screenPosteContext } = await import("../fabrication/ecran-runtime.server");
  const { hash, client } = await screenPosteContext();
  const { carnetEcran } = await import("./ecran-gateway");
  return { hash, carnet: carnetEcran((nom, args) => (client.rpc as unknown as (n: string, a: unknown) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).call(client, nom, args)) };
}
async function ecriture() {
  const { screenWriteGuard } = await import("../fabrication/ecran-runtime.server");
  screenWriteGuard();
  return ecran();
}
/** Un refus de la base devient une phrase, sans être une panne. */
async function ouRefus<T>(f: () => Promise<T>): Promise<T | { refus: string }> {
  try { return await f(); }
  catch (e) { const { Refus } = await import("./ecran-gateway"); if (e instanceof Refus) return { refus: e.message }; throw e; }
}

export const lireTeintesEcran = createServerFn({ method: "POST" })
  .inputValidator((i: { piece: string | null }) => z.object({ piece: id.nullable() }).strict().parse(i))
  .handler(async ({ data }) => { const { hash, carnet } = await ecran(); return carnet.teintes(hash, data.piece); });
export const chercherCarnetEcran = createServerFn({ method: "POST" })
  .inputValidator((i: { q: string; debut: number }) => z.object({ q: z.string().max(100), debut: z.number().int().min(0).max(100000) }).strict().parse(i))
  .handler(async ({ data }) => { const { hash, carnet } = await ecran(); return carnet.lire(hash, data.q, data.debut); });
export const couleursCarnetEcran = createServerFn({ method: "POST" })
  .handler(async () => { const { hash, carnet } = await ecran(); return carnet.couleurs(hash); });
export const caSecheEcran = createServerFn({ method: "POST" })
  .handler(async () => { const { hash, carnet } = await ecran(); return carnet.caSeche(hash); });

const fiche = z.object({ piece: id.nullable(), operation: id, teinte: id.nullable(), version: z.number().int().min(1).nullable(), fiche: saisieSchema, cle: cle.nullable(), prenom }).strict();
export const enregistrerFicheEcran = createServerFn({ method: "POST" })
  .inputValidator((i: z.input<typeof fiche>) => fiche.parse(i))
  .handler(async ({ data }) => ouRefus(async () => { const { hash, carnet } = await ecriture(); return carnet.enregistrer(hash, { ...data, prenom: data.prenom ?? "" }); }));
export const servirFicheEcran = createServerFn({ method: "POST" })
  .inputValidator((i: { piece: string; teinte: string; cle: string; prenom?: string }) => z.object({ piece: id, teinte: id, cle, prenom }).strict().parse(i))
  .handler(async ({ data }) => ouRefus(async () => { const { hash, carnet } = await ecriture(); await carnet.servir(hash, data.piece, data.teinte, data.cle, data.prenom ?? ""); return { ok: true }; }));
export const echantillonFaitEcran = createServerFn({ method: "POST" })
  .inputValidator((i: { id: string; prenom?: string }) => z.object({ id, prenom }).strict().parse(i))
  .handler(async ({ data }) => ouRefus(async () => { const { hash, carnet } = await ecriture(); return carnet.echantillonFait(hash, data.id, data.prenom ?? ""); }));
export const envoyerPhotoEcran = createServerFn({ method: "POST" })
  .inputValidator((f: FormData) => f)
  .handler(async ({ data }) => ouRefus(async () => {
    const { hash, carnet } = await ecriture();
    const { deposerPhoto, lireCible, stockageCarnet } = await import("./photo.server");
    const cible = lireCible(data);
    if (!cible) return { refus: "Photo sans fiche." };
    const signature = String(data.get("prenom") ?? "").slice(0, 40);
    return deposerPhoto(data.get("photo"), cible, await stockageCarnet(), (chemin, taille) => carnet.photo(hash, { ...cible, chemin, taille, prenom: signature }));
  }));
