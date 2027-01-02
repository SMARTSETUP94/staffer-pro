/** L'accès au stockage privé et à la base, côté serveur seulement. Aucun lien de stockage ni chemin n'en sort. */
import { admin, appelant, introuvable, srv, UUID } from "@/lib/chantier/serveur.server";
import { SEAU, type Acces } from "./depot.server";

export function accesSociete(): Acces {
  return {
    noter: async (args) => {
      const r = await srv<Record<string, unknown>>("societe_srv_deposer", args);
      if (r.refus) throw new Error(r.refus);
      if (!r.valeur) throw new Error("Le dossier de la société n'est pas encore en place.");
      return r.valeur;
    },
    ranger: async (chemin, octets, mime) => {
      const a = await admin();
      const { error } = await a.storage.from(SEAU).upload(chemin, octets, { contentType: mime, upsert: false });
      if (!error) return "neuf";
      if (/exist|duplicate/i.test(error.message)) return "deja";
      throw new Error("Le dépôt a échoué. Réessayez.");
    },
    effacer: async (chemin) => {
      const a = await admin();
      await a.storage.from(SEAU).remove([chemin]);
    },
  };
}

/** GET ?genre=papier|garantie|photo&id=… avec la session : la base vérifie à chaque fois. */
export async function lireFichier(request: Request): Promise<Response> {
  const q = new URL(request.url).searchParams, genre = q.get("genre") ?? "", id = q.get("id") ?? "";
  const qui = await appelant(request);
  if (!qui?.compte || !["papier", "garantie", "photo"].includes(genre) || !UUID.test(id)) return introuvable();
  const { valeur } = await srv<{ bucket: string; chemin: string; mime: string; nom: string }>("societe_srv_fichier", { _compte: qui.compte, _genre: genre, _id: id });
  if (!valeur) return introuvable();
  const a = await admin();
  const { data, error } = await a.storage.from(valeur.bucket).createSignedUrl(valeur.chemin, 60);
  if (error || !data) return introuvable();
  const r = await fetch(data.signedUrl);
  if (!r.ok || !r.body) return introuvable();
  return new Response(r.body, {
    status: 200,
    headers: {
      "Content-Type": /^(application\/pdf|image\/(jpeg|png))$/.test(valeur.mime) ? valeur.mime : "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(valeur.nom)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'",
    },
  });
}
