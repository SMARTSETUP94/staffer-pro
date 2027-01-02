/** Noter un « Fait », une photo ou un problème : gardé sur le téléphone d'abord, envoyé tout de suite si possible. */
import { coffre, type Fichier } from "@/lib/hors-ligne/coffre";
import { fileDe, signaler, synchroniser, type Note, type Proprio } from "@/lib/hors-ligne/envois";
import { typeDe, type DonneesChantier, type DonneesEtape } from "./envois";
import type { DonneesCoche } from "@/lib/etape/envoi";

/** Au plus 20 photos en attente sur le téléphone. */
export const PHOTOS_MAX = 20;
export const TROP_DE_PHOTOS =
  "20 photos attendent déjà sur ce téléphone. Retrouve du réseau pour les envoyer.";

export async function photosEnAttente(p: Proprio): Promise<number> {
  const l = await fileDe(p)
    .liste()
    .catch(() => []);
  return l.filter((x) => "fichier" in x.donnees && x.donnees.fichier).length;
}

async function envoyerEtDire(p: Proprio, cle: string): Promise<Note> {
  signaler();
  try {
    await synchroniser({ maintenant: true });
  } catch {
    /* l'envoi repartira */
  }
  const x = (await fileDe(p).liste()).find((y) => y.cle === cle);
  if (!x) return { etat: "envoye", reponse: null };
  if (x.etat === "refuse") return { etat: "refus", raison: x.raison ?? "Refusé" };
  if (x.etat === "conflit") return { etat: "conflit" };
  return { etat: "garde", nonConfirme: x.essais > 0 };
}

/** Une case de « À emporter » : le dernier état voulu remplace celui qui attendait. « generation » : la liste vue. */
export async function noterCoche(p: Proprio, donnees: DonneesCoche, generation: number): Promise<Note> {
  let cle: string;
  try {
    cle = await fileDe(p).ajouter({ type: "coche", cible: `${donnees.ligne}:${donnees.quoi}`, donnees, version: generation });
  } catch {
    return { etat: "impossible" };
  }
  return envoyerEtDire(p, cle);
}

export async function noterEtape(
  p: Proprio,
  donnees: DonneesEtape,
  version: string,
): Promise<Note> {
  let cle: string;
  try {
    cle = await fileDe(p).ajouter({ type: "etape", cible: donnees.etape_id, donnees, version });
  } catch {
    return { etat: "impossible" };
  }
  return envoyerEtDire(p, cle);
}

/** La photo est écrite (et relue) avant que l'envoi entre dans la file : « gardé » veut dire gardé. */
export async function noterEnvoi(
  p: Proprio,
  donnees: Exclude<DonneesChantier, DonneesEtape>,
  photo: Blob | null,
): Promise<Note> {
  let fichier: string | null = null;
  try {
    if (photo) {
      if ((await photosEnAttente(p)) >= PHOTOS_MAX)
        return { etat: "refus", raison: TROP_DE_PHOTOS, ici: true };
      fichier = `${p.qui}|envoi:${crypto.randomUUID()}`;
      const f: Fichier = {
        id: fichier,
        qui: p.qui,
        genre: "envoi",
        affaire: donnees.affaire.id,
        mime: "image/jpeg",
        taille: photo.size,
        le: Date.now(),
        blob: photo,
      };
      await coffre().ecrire("fichiers", f);
      if ((await coffre().lire<Fichier>("fichiers", fichier))?.taille !== photo.size)
        throw new Error("Photo non relue");
    }
    const d = fichier ? { ...donnees, fichier } : donnees;
    const cle = await fileDe(p).ajouter({
      type: typeDe(d),
      cible: donnees.affaire.id,
      donnees: d as DonneesChantier,
    });
    return envoyerEtDire(p, cle);
  } catch {
    if (fichier)
      await coffre()
        .effacer("fichiers", fichier)
        .catch(() => undefined);
    return { etat: "impossible" };
  }
}
