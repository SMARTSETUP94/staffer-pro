/** Préparer tout seuls aujourd'hui et les trois jours qui suivent, à partir du planning gardé sur le téléphone. */
import { aujourdhuiParisIso } from "@/lib/heures-equipe";
import { lireLecture } from "@/lib/hors-ligne/coffre";
import { sansReseau } from "@/lib/hors-ligne/etat";
import type { MonPlanning } from "@/lib/mon-planning";
import type { AccesChantier } from "./acces";
import { preparer } from "./copie";
import { aPreparer } from "./regles";

/** Au plus une fois toutes les cinq minutes, sauf si la liste change : la base compte les appels. */
export const FRAICHEUR = 5 * 60_000;
const dernieres = new Map<string, { le: number; liste: string }>();
export const oublierPreparations = () => dernieres.clear();

export async function preparerProches(acces: AccesChantier, force = false): Promise<void> {
  if (sansReseau()) return;
  const copie = await lireLecture<MonPlanning>(acces.qui, "planning");
  if (!copie) return;
  const proches = aPreparer(copie.valeur, aujourdhuiParisIso());
  const liste = proches.join(",");
  const avant = dernieres.get(acces.qui);
  if (!force && avant && avant.liste === liste && Date.now() - avant.le < FRAICHEUR) return;
  dernieres.set(acces.qui, { le: Date.now(), liste });
  try {
    await preparer(acces, proches);
  } catch {
    dernieres.delete(acces.qui); // le réseau a manqué : au prochain passage
  }
}
