/**
 * Les gestes de la permanence dans la file d'envoi du lot 2.26 (mêmes règles) : la ronde, « J'ai lu » et « Retirer »
 * partent à la base ; le dépannage et le relais passent par le serveur, qui vérifie les photos. Avec ou sans réseau,
 * chaque envoi porte sa clé : reçu deux fois, il compte une fois.
 */
import { supabase } from "@/integrations/supabase/client";
import { entetes, panne } from "@/lib/chantier/acces";
import type { AffaireRef } from "@/lib/heures-equipe";
import { coffre, type Fichier } from "@/lib/hors-ligne/coffre";
import { avecDelai, estPanne } from "@/lib/hors-ligne/etat";
import { lireJeton } from "@/lib/hors-ligne/jeton";
import type { Element, Reponse } from "@/lib/hors-ligne/file-envoi";
import type { Pourquoi, ReponsePoint } from "./regles";

type Commun = { genre: "permanence"; jour: string; affaire: AffaireRef; quand: string };
export type DonneesRonde = Commun & { geste: "ronde"; points: ReponsePoint[]; finie: boolean };
export type DonneesLu = Commun & { geste: "lu"; relais_id: string };
export type DonneesRetrait = Commun & { geste: "retirer"; relais_id: string };
export type DonneesDepannage = Commun & {
  geste: "depannage";
  quoi: string;
  pourquoi: Pourquoi;
  servi: string;
  demande_par: string;
  signature?: string;
  fichiers?: string[];
};
export type DonneesRelais = Commun & { geste: "relais"; texte: string; fichiers?: string[] };
export type DonneesPermanence = DonneesRonde | DonneesLu | DonneesRetrait | DonneesDepannage | DonneesRelais;

export const PERMANENCE_FERMEE = "La permanence n'est plus disponible dans Staffing. Montre cette saisie à ton chef.";

/** Ce que la saisie contient, pour la liste « à envoyer ». */
export function contenuPermanence(d: DonneesPermanence): string[] {
  if (d.geste === "ronde") {
    const problemes = d.points.filter((p) => p.etat === "probleme").length;
    return [d.finie ? "Ronde finie" : "Ronde en cours", problemes ? `${problemes} problème${problemes > 1 ? "s" : ""}` : ""].filter(Boolean);
  }
  if (d.geste === "depannage") return ["J'ai dépanné", d.quoi];
  if (d.geste === "relais") return ["Pour le suivant", d.texte];
  return [d.geste === "lu" ? "« J'ai lu » un relais" : "Relais retiré"];
}

type Rpc = (n: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null; status?: number }>;

export async function envoyerPermanence<L>(qui: string, d: DonneesPermanence, x: Element<unknown, unknown>): Promise<Reponse<L>> {
  if (d.geste === "ronde" || d.geste === "lu" || d.geste === "retirer") {
    const jeton = qui.startsWith("c:") ? null : lireJeton();
    if (!qui.startsWith("c:") && !jeton) throw panne();
    const geste =
      d.geste === "ronde"
        ? { genre: "ronde", affaire_id: d.affaire.id, cle: x.cle, quand: d.quand, points: d.points, finie: d.finie }
        : { genre: d.geste, relais_id: d.relais_id, quand: d.quand };
    const { data, error, status } = await avecDelai(
      (supabase.rpc as unknown as Rpc).call(supabase, "permanence_ecrire", { _jeton: jeton, _geste: geste }),
      30_000,
    );
    if (error) {
      if (error.code === "PGRST202") return { refus: PERMANENCE_FERMEE };
      if (estPanne(error, status) || status === 401 || /JWT|Trop de tentatives/i.test(error.message)) throw panne();
      return { refus: error.message };
    }
    const r = (data ?? {}) as { ok?: boolean; refus?: string };
    return r.refus ? { refus: r.refus } : r.ok ? { ok: 1, v: x.version } : { refus: PERMANENCE_FERMEE };
  }

  const h = await entetes(qui, lireJeton());
  if (!h) throw panne();
  const form = new FormData();
  form.set(
    "envoi",
    JSON.stringify({
      genre: d.geste,
      cle: x.cle,
      affaire_id: d.affaire.id,
      quand: d.quand,
      ...(d.geste === "depannage"
        ? { quoi: d.quoi, pourquoi: d.pourquoi, servi: d.servi, demande_par: d.demande_par, signature: d.signature ?? null }
        : { texte: d.texte }),
    }),
  );
  for (const [i, id] of (d.fichiers ?? []).entries()) {
    const f = await coffre().lire<Fichier>("fichiers", id);
    if (!f) return { refus: "La photo n'est plus sur ce téléphone." };
    form.set(`photo${i + 1}`, f.blob, "photo.jpg");
  }
  let r: Response;
  let corps: { ok?: boolean; refus?: string } | null = null;
  try {
    r = await avecDelai(fetch("/api/public/permanence/envoi", { method: "POST", headers: h, body: form }), 90_000);
    if (r.ok) corps = (await r.json()) as { ok?: boolean; refus?: string };
  } catch {
    throw panne();
  }
  if (r.status === 404) return { refus: PERMANENCE_FERMEE };
  if (r.status === 413) return { refus: "Les photos sont trop lourdes." };
  if (!corps) throw panne();
  if (corps.refus) return { refus: corps.refus };
  return corps.ok ? { ok: 1, v: 0 } : { refus: PERMANENCE_FERMEE };
}
