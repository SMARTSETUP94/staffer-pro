/** Déposer un fichier du dossier : la base dit oui (droit, mots interdits), le contenu est vérifié, puis rangé et noté. */
import { typeReel } from "@/lib/devis/documents-fournisseurs";

export const SEAU = "documents-fournisseurs";
export const TAILLE_MAX = 10 * 1024 * 1024;
export type Depot = { quoi: "papier" | "garantie" | "photo"; x: Record<string, unknown>; fichier: { nom: string; base64: string } | null };
export type Acces = {
  /** « societe_srv_deposer » ; un refus de la base lève sa phrase. */
  noter: (args: { _compte: string; _quoi: string; _x: Record<string, unknown>; _fichier: Record<string, unknown> | null; _controle: boolean }) => Promise<Record<string, unknown>>;
  /** « deja » : le même envoi est déjà arrivé (le nom porte l'empreinte). */
  ranger: (chemin: string, octets: Uint8Array<ArrayBuffer>, mime: string) => Promise<"neuf" | "deja">;
  effacer: (chemin: string) => Promise<void>;
};

export async function deposer(acces: Acces, compte: string, d: Depot): Promise<Record<string, unknown>> {
  const base = { _compte: compte, _quoi: d.quoi, _x: d.x };
  if (!d.fichier) return acces.noter({ ...base, _fichier: null, _controle: false });
  const octets = Uint8Array.from(atob(d.fichier.base64), (c) => c.charCodeAt(0));
  if (!octets.length || octets.length > TAILLE_MAX) throw new Error("Fichier trop lourd : 10 Mo au plus.");
  const empreinte = [...new Uint8Array(await crypto.subtle.digest("SHA-256", octets))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const vu = await acces.noter({ ...base, _fichier: { nom: d.fichier.nom, empreinte }, _controle: true });
  if (vu["rejoue"]) return vu;
  // Le contenu, pas le nom : une page web renommée en PDF est refusée.
  const t = typeReel(octets);
  if (!t || (d.quoi === "photo" && t.ext === "pdf")) throw new Error(d.quoi === "photo" ? "Une photo JPG ou PNG, s'il vous plaît." : "Un PDF ou une photo JPG ou PNG : ce fichier n'en est pas un.");
  const chemin = `societe/${d.quoi}s/${String(d.x["cle"])}-${empreinte.slice(0, 16)}.${t.ext}`;
  const range = await acces.ranger(chemin, octets, t.mime);
  try {
    return await acces.noter({ ...base, _fichier: { nom: d.fichier.nom, empreinte, chemin, mime: t.mime, taille: octets.length }, _controle: false });
  } catch (e) {
    if (range === "neuf") await acces.effacer(chemin).catch(() => undefined);
    throw e;
  }
}
