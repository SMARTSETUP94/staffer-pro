/** Les adresses serveur des liens, testables sans le routeur. */
import { appelant, empreinte, formulaire, srv, UUID } from "@/lib/chantier/serveur.server";
import {
  adresseAppelant,
  disposition,
  ecrireFichier,
  effacerFichiers,
  empreinteJeton,
  ENTETES,
  FICHIER_MAX,
  html,
  JETON,
  lireObjet,
  patienter,
  reconnaitre,
  repondreJson,
} from "./serveur.server";
import { pageDemande, pageInvalide, pageMessage, type Ouverture } from "./page";
import { TEXTES } from "./textes";

const invalide = () => repondreJson({ invalide: true }, 404);

/** GET /demande/<jeton> : montre la copie. Ouvrir ne répond pas. */
export async function pagePublique(request: Request, jeton: string): Promise<Response> {
  const depuis = Date.now();
  let r: (Partial<Ouverture> & { ok?: boolean; trop?: boolean }) | null = null;
  try {
    // Un jeton mal formé fait le même chemin : même page, même temps.
    r = (
      await srv<Partial<Ouverture> & { ok?: boolean; trop?: boolean }>("liens_srv_ouvrir", {
        _empreinte: await empreinteJeton(jeton),
        _ip: adresseAppelant(request),
      })
    ).valeur;
  } catch {
    await patienter(depuis);
    return html(
      pageMessage(
        "Page momentanément indisponible",
        "Réessayez dans un instant.",
        "This page is temporarily unavailable. Please try again in a moment.",
      ),
      503,
    );
  }
  await patienter(depuis);
  if (r?.trop) return html(pageMessage(TEXTES.fr.messages.trop, "", TEXTES.en.messages.trop), 429);
  if (!r?.ok || !JETON.test(jeton)) return html(pageInvalide(), 404);
  return html(pageDemande(r as Ouverture, jeton), 200);
}

type Reponse = { ok?: boolean; trop?: boolean; refus?: string; champ?: string; deja?: boolean };

/** POST { jeton, cle, contenu } : seul le bouton répond ; une clé par envoi. */
export async function recevoirReponse(request: Request): Promise<Response> {
  const depuis = Date.now();
  const long = Number(request.headers.get("content-length") ?? "0");
  if (long > 20_000) return invalide();
  let corps: { jeton?: unknown; cle?: unknown; contenu?: unknown };
  try {
    const texte = await request.text();
    if (texte.length > 20_000) return invalide();
    corps = JSON.parse(texte) as typeof corps;
  } catch {
    return invalide();
  }
  const { jeton, cle, contenu } = corps ?? {};
  if (typeof jeton !== "string" || !JETON.test(jeton) || typeof cle !== "string" || !UUID.test(cle))
    return invalide();
  const { valeur } = await srv<Reponse>("liens_srv_repondre", {
    _empreinte: await empreinteJeton(jeton),
    _cle: cle,
    _contenu: contenu ?? null,
    _ip: adresseAppelant(request),
  });
  await patienter(depuis);
  if (!valeur) return invalide();
  if (valeur.trop) return repondreJson({ trop: true }, 429);
  if (valeur.refus) return repondreJson({ refus: valeur.refus, champ: valeur.champ }, 400);
  return valeur.ok ? repondreJson({ ok: true }) : invalide();
}

/** Les fichiers reçus sans réponse depuis 24 heures s'effacent au passage. */
export async function effacerOrphelinsLiens() {
  try {
    const { valeur } = await srv<string[]>("liens_srv_orphelins", {});
    if (valeur?.length) await effacerFichiers(valeur);
  } catch {
    /* une autre fois */
  }
}

/** POST formulaire { jeton, cle, fichier } ou { jeton, retirer }. */
export async function recevoirFichier(request: Request): Promise<Response> {
  const long = Number(request.headers.get("content-length") ?? "");
  if (long > FICHIER_MAX + 16 * 1024) return repondreJson({ refus: "taille" }, 400);
  const f = await formulaire(request, FICHIER_MAX + 16 * 1024);
  const jeton = f?.get("jeton");
  if (!f || typeof jeton !== "string" || !JETON.test(jeton)) return invalide();
  const _empreinte = await empreinteJeton(jeton);
  const retirer = f.get("retirer");
  if (typeof retirer === "string") {
    if (!UUID.test(retirer)) return invalide();
    const { valeur } = await srv<{ chemin: string | null }>("liens_srv_fichier_retirer", {
      _empreinte,
      _fichier: retirer,
    });
    if (valeur?.chemin) await effacerFichiers([valeur.chemin]);
    return repondreJson({ ok: true });
  }
  const cle = f.get("cle");
  const fichier = f.get("fichier");
  if (typeof cle !== "string" || !UUID.test(cle) || !(fichier instanceof Blob)) return invalide();
  if (fichier.size > FICHIER_MAX) return repondreJson({ refus: "taille" }, 400);
  const reconnu = reconnaitre(new Uint8Array(await fichier.arrayBuffer()));
  if (!reconnu) return repondreJson({ refus: "type" }, 400);
  const { valeur } = await srv<Reponse & { id?: string; chemin?: string; deja?: boolean }>(
    "liens_srv_fichier_reserver",
    {
      _empreinte,
      _cle: cle,
      _mime: reconnu.mime,
      _taille: reconnu.octets.length,
      _sha: await empreinte(reconnu.octets),
      _ip: adresseAppelant(request),
    },
  );
  if (!valeur) return invalide();
  if (valeur.trop) return repondreJson({ trop: true }, 429);
  if (valeur.refus) return repondreJson({ refus: valeur.refus }, 400);
  if (!valeur.ok || !valeur.id || !valeur.chemin) return invalide();
  try {
    // Un envoi refait retrouve sa ligne : le fichier est (re)rangé au même endroit.
    await ecrireFichier(valeur.chemin, reconnu);
  } catch {
    if (!valeur.deja) await srv("liens_srv_fichier_retirer", { _empreinte, _fichier: valeur.id });
    return repondreJson({}, 503);
  }
  await effacerOrphelinsLiens();
  return repondreJson({ ok: true, id: valeur.id });
}

/** GET /api/public/liens/piece/<jeton>/<fichier> : un document montré, tant que le lien est ouvert. */
export async function lirePiece(
  request: Request,
  jeton: string,
  fichier: string,
): Promise<Response> {
  if (!JETON.test(jeton) || !UUID.test(fichier)) return invalide();
  const { valeur } = await srv<{ chemin: string; mime: string; nom: string }>("liens_srv_piece", {
    _empreinte: await empreinteJeton(jeton),
    _fichier: fichier,
    _ip: adresseAppelant(request),
  });
  const octets = valeur ? await lireObjet(valeur.chemin) : null;
  if (!valeur || !octets) return invalide();
  return new Response(octets, {
    headers: {
      ...ENTETES,
      "Content-Type": valeur.mime,
      "Content-Disposition": disposition("inline", valeur.nom),
      // Le lecteur de PDF du navigateur ne s'ouvre pas dans un bac à sable ; une image, si.
      ...(valeur.mime === "application/pdf"
        ? {}
        : { "Content-Security-Policy": "sandbox; default-src 'none'" }),
    },
  });
}

/** GET /api/liens/fichier?f=… : au bureau, session et affaire vérifiées ; toujours téléchargé, jamais affiché. */
export async function lireFichierBureau(request: Request): Promise<Response> {
  const id = new URL(request.url).searchParams.get("f") ?? "";
  const qui = await appelant(request);
  if (!qui?.compte || !UUID.test(id)) return invalide();
  const { valeur } = await srv<{ chemin: string; mime: string; nom: string }>(
    "liens_srv_bureau_fichier",
    { _compte: qui.compte, _fichier: id },
  );
  const octets = valeur ? await lireObjet(valeur.chemin) : null;
  if (!valeur || !octets) return invalide();
  return new Response(octets, {
    headers: {
      ...ENTETES,
      "Content-Type": "application/octet-stream",
      "Content-Disposition": disposition("attachment", valeur.nom),
      "Content-Security-Policy": "sandbox; default-src 'none'",
    },
  });
}
