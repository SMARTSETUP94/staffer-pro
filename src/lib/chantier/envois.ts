/**
 * Les envois du chantier dans la file du lot 2.26 (mêmes règles) : « Fait » sur une étape, une photo, un problème.
 * La photo attend dans le tiroir des fichiers ; elle part avec sa clé, une seule fois.
 */
import { supabase } from "@/integrations/supabase/client";
import type { AffaireRef } from "@/lib/heures-equipe";
import { coffre, type Fichier } from "@/lib/hors-ligne/coffre";
import { avecDelai, estPanne } from "@/lib/hors-ligne/etat";
import { lireJeton } from "@/lib/hors-ligne/jeton";
import { analyser, type Element, type Reponse } from "@/lib/hors-ligne/file-envoi";
import { entetes, panne } from "./acces";
import type { Moment, Motif } from "./types";

type Commun = { jour: string; affaire: AffaireRef; etape_id?: string; libelle?: string };
export type DonneesEtape = Commun & {
  genre: "etape";
  etape_id: string;
  libelle: string;
  fait_le: string;
};
export type DonneesPhoto = Commun & {
  genre: "photo";
  moment?: Moment;
  texte: string;
  fichier: string;
  pris_le: string;
};
export type DonneesProbleme = Commun & {
  genre: "probleme";
  motif: Motif;
  texte: string;
  fichier?: string;
  pris_le: string;
};
export type DonneesChantier = DonneesEtape | DonneesPhoto | DonneesProbleme;

export const estChantier = (d: { genre: string }): d is DonneesChantier =>
  d.genre === "etape" || d.genre === "photo" || d.genre === "probleme";
export const typeDe = (d: DonneesChantier) => (d.genre === "probleme" ? "signalement" : d.genre);
/** Ce que la base a changé sur l'étape, montré à côté de la mienne. */
export type LeurEtape = { statut?: string; du?: string; au?: string; debut?: string; fin?: string };

export const ENVOI_FERME =
  "Staffing n'a pas pris cet envoi : l'accès est fermé. Montre-le à ton chef.";
export const PHOTO_PERDUE = "La photo n'est plus sur ce téléphone.";

type Rpc = (
  n: string,
  a: Record<string, unknown>,
) => PromiseLike<{
  data: unknown;
  error: { message: string; code?: string } | null;
  status?: number;
}>;

export async function envoyerChantier<L>(
  qui: string,
  d: DonneesChantier,
  x: Element<unknown, unknown>,
): Promise<Reponse<L>> {
  if (d.genre === "etape") {
    const { data, error, status } = await avecDelai(
      (supabase.rpc as unknown as Rpc).call(supabase, "chantier_etape_faire", {
        _etape: d.etape_id,
        _cle: x.cle,
        _vu: typeof x.version === "string" ? x.version : null,
        _fait_le: d.fait_le,
      }),
      30_000,
    );
    if (error) {
      if (error.code === "PGRST202") return { refus: ENVOI_FERME };
      if (
        estPanne(error, status) ||
        status === 401 ||
        /JWT|Trop de tentatives/i.test(error.message)
      )
        throw panne();
      return { refus: error.message };
    }
    const r = (data ?? {}) as {
      ok?: boolean;
      refus?: string;
      conflit?: boolean;
      vu?: string;
      leur?: LeurEtape & { le?: string };
    };
    if (r.refus) return { refus: r.refus };
    if (r.conflit) {
      const leur = {
        lignes: [],
        etape: r.leur ?? {},
        ...(r.leur?.le ? { le: r.leur.le } : {}),
        v: r.vu ?? "change",
      };
      return { conflit: 1, leur: leur as unknown as L & { v: string } };
    }
    return { ok: 1, v: r.vu ?? 0 };
  }

  const h = await entetes(qui, lireJeton());
  if (!h) throw panne();
  const form = new FormData();
  form.set(
    "envoi",
    JSON.stringify({
      cle: x.cle,
      affaire_id: d.affaire.id,
      etape_id: d.etape_id ?? null,
      genre: d.genre,
      moment: d.genre === "photo" ? (d.moment ?? null) : null,
      motif: d.genre === "probleme" ? d.motif : null,
      texte: d.texte,
      pris_le: d.pris_le,
    }),
  );
  if (d.fichier) {
    const f = await coffre().lire<Fichier>("fichiers", d.fichier);
    if (!f) return { refus: PHOTO_PERDUE };
    form.set("photo", f.blob, "photo.jpg");
  }
  let r: Response;
  let corps: { ok?: boolean; refus?: string } | null = null;
  try {
    r = await avecDelai(
      fetch("/api/public/chantier/envoi", { method: "POST", headers: h, body: form }),
      90_000,
    );
    if (r.ok) corps = (await r.json()) as { ok?: boolean; refus?: string };
  } catch {
    throw panne();
  }
  if (r.status === 404) return { refus: ENVOI_FERME };
  if (r.status === 413) return { refus: "La photo est trop lourde." };
  if (!corps) throw panne();
  if (corps.refus) return { refus: corps.refus };
  return corps.ok ? { ok: 1, v: 0 } : { refus: ENVOI_FERME };
}

/**
 * Efface les photos que plus aucun envoi n'attend : tout de suite celles qui viennent de partir (« partis »), les autres
 * après une minute (une photo toute neuve n'est pas encore dans la file).
 */
export async function ramasser(
  qui: string,
  ageMinimal = 60_000,
  partis: ReadonlySet<string> = new Set(),
) {
  try {
    const texte =
      (await coffre().lire<{ id: string; qui: string; texte: string }>("envois", qui))?.texte ??
      null;
    const attendues = new Set(
      analyser<Record<string, unknown>, unknown>(texte)
        .flatMap((x) => [x.donnees["fichier"], ...((x.donnees["fichiers"] as unknown[] | undefined) ?? [])])
        .filter(Boolean),
    );
    for (const f of await coffre().tous<Fichier>("fichiers"))
      if (
        f.qui === qui &&
        f.genre === "envoi" &&
        !attendues.has(f.id) &&
        (partis.has(f.id) || Date.now() - f.le >= ageMinimal)
      )
        await coffre().effacer("fichiers", f.id);
  } catch {
    /* au prochain passage */
  }
}
