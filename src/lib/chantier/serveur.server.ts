/**
 * Les adresses serveur de « Mon chantier ». Chaque demande dit qui elle est (jeton du téléphone dans un en-tête, ou
 * session du compte), et la base décide. Interrupteur fermé, SQL absent ou accès refusé : « introuvable ».
 * Les fichiers se lisent et s'écrivent ici ; aucun lien de stockage ni chemin ne sort du serveur.
 */
import { createClient } from "@supabase/supabase-js";

export const SEAU = "affaires-photos";

export const introuvable = () =>
  new Response("Introuvable", { status: 404, headers: { "Cache-Control": "no-store" } });
export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

export type Appelant =
  | { jeton: string; compte: null }
  | { jeton: null; compte: string; session: string };

/** Le client d'un compte, avec ses droits. */
export function clientCompte(session: string) {
  return createClient(process.env["SUPABASE_URL"]!, process.env["SUPABASE_PUBLISHABLE_KEY"]!, {
    global: { headers: { Authorization: `Bearer ${session}` } },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

export async function appelant(request: Request): Promise<Appelant | null> {
  const jeton = request.headers.get("x-chantier-jeton");
  if (jeton) return /^[0-9a-f]{64}$/.test(jeton) ? { jeton, compte: null } : null;
  const session = /^Bearer ([^\s]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!session || session.split(".").length !== 3) return null;
  const { data, error } = await clientCompte(session).auth.getClaims(session);
  const claims = data?.claims as { sub?: string; client_id?: unknown; role?: string } | undefined;
  // Un jeton du connecteur ne sert pas ici.
  if (error || !claims?.sub || claims.client_id || claims.role !== "authenticated") return null;
  return { jeton: null, compte: claims.sub, session };
}

type Rpc = (
  n: string,
  a: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

export async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Une fonction réservée au serveur. null : rien (refus, fermé, ou SQL pas encore appliqué). */
export async function srv<T>(
  nom: string,
  args: Record<string, unknown>,
): Promise<{ valeur: T | null; refus?: string }> {
  const a = await admin();
  const { data, error } = await (a.rpc as unknown as Rpc).call(a, nom, args);
  if (error) {
    if (error.code === "PGRST202") return { valeur: null };
    // Les refus écrits par la base (droits, règle métier) se disent ; le reste est une panne.
    if (error.code && ["22023", "42501", "P0001"].includes(error.code))
      return { valeur: null, refus: error.message };
    throw new Error(error.message);
  }
  return { valeur: (data ?? null) as T | null };
}

export async function ranger(
  chemin: string,
  octets: Uint8Array<ArrayBuffer>,
): Promise<"neuf" | "deja"> {
  const a = await admin();
  const { error } = await a.storage
    .from(SEAU)
    .upload(chemin, octets, { contentType: "image/jpeg", upsert: false });
  if (!error) return "neuf";
  // Le même envoi déjà arrivé une fois : le nom porte l'empreinte du contenu.
  if (/exist|duplicate/i.test(error.message)) return "deja";
  throw new Error(error.message);
}
export async function effacer(chemins: string[]) {
  if (!chemins.length) return;
  const a = await admin();
  await a.storage.from(SEAU).remove(chemins);
}
/** Un fichier sans ligne depuis 24 heures s'efface, au passage d'un envoi. */
export async function effacerOrphelins() {
  try {
    const { valeur } = await srv<string[]>("chantier_srv_orphelins", {});
    if (valeur?.length) await effacer(valeur);
  } catch {
    /* une autre fois */
  }
}

const AFFICHABLES = /^(image\/(jpeg|png|webp|gif)|application\/pdf)$/;
/** Le fichier passe par le serveur : le lien signé reste chez lui. */
export async function servir(chemin: string, mime: string, nom: string): Promise<Response> {
  const a = await admin();
  const { data, error } = await a.storage.from(SEAU).createSignedUrl(chemin, 60);
  if (error || !data) return introuvable();
  const r = await fetch(data.signedUrl);
  if (!r.ok || !r.body) return introuvable();
  const affichable = AFFICHABLES.test(mime);
  return new Response(r.body, {
    status: 200,
    headers: {
      "Content-Type": affichable ? mime : "application/octet-stream",
      "Content-Disposition": `${affichable ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(nom)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'",
    },
  });
}

export async function empreinte(octets: Uint8Array<ArrayBuffer>) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", octets))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Le formulaire d'un envoi, borné avant lecture. */
export async function formulaire(request: Request, max: number): Promise<FormData | null> {
  const long = Number(request.headers.get("content-length") ?? "");
  if (!Number.isFinite(long) || long <= 0 || long > max) return null;
  try {
    return await request.formData();
  } catch {
    return null;
  }
}
