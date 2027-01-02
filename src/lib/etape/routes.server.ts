/**
 * Le fichier d'un voyage ou d'un stationnement (billet, arrêté) : la personne se présente (jeton du téléphone ou
 * session), la base décide, le serveur lit le fichier. Aucun lien de stockage ne sort.
 */
import { appelant, introuvable, servir, srv, UUID } from "@/lib/chantier/serveur.server";

export async function lireDocumentEtape(request: Request): Promise<Response> {
  const document = new URL(request.url).searchParams.get("document") ?? "";
  const qui = await appelant(request);
  if (!qui || !UUID.test(document)) return introuvable();
  const { valeur } = await srv<{ chemin: string; mime: string; nom: string }>("etape_srv_document", {
    _jeton: qui.jeton,
    _compte: qui.compte,
    _document: document,
  });
  return valeur ? servir(valeur.chemin, valeur.mime, valeur.nom) : introuvable();
}
