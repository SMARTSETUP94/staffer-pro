/**
 * Les deux adresses serveur de la permanence : recevoir un dépannage ou un relais avec ses photos, et servir une photo.
 * La personne se présente (jeton du téléphone ou session), la base décide. Aucun lien de stockage ne sort.
 */
import {
  appelant,
  effacer,
  empreinte,
  formulaire,
  introuvable,
  json,
  ranger,
  servir,
  srv,
  UUID,
} from "@/lib/chantier/serveur.server";
import { JPEG_MAX, nettoyerJpeg } from "@/lib/chantier/jpeg";

/** Deux photos, une signature et quelques champs. */
const FORMULAIRE_MAX = 2 * JPEG_MAX + 500 * 1024;

type Retour = { ok?: boolean; refus?: string; rejoue?: boolean; controle?: boolean; affaire_id?: string };

/** POST formulaire « envoi » (JSON), « photo1 » et « photo2 » facultatives : une fois par clé. */
export async function recevoirPermanence(request: Request): Promise<Response> {
  const qui = await appelant(request);
  if (!qui) return introuvable();
  const f = await formulaire(request, FORMULAIRE_MAX);
  const texte = f?.get("envoi");
  if (!f || typeof texte !== "string" || texte.length > 420_000) return introuvable();
  let envoi: Record<string, unknown>;
  try {
    envoi = JSON.parse(texte) as Record<string, unknown>;
  } catch {
    return introuvable();
  }
  const photos: Uint8Array<ArrayBuffer>[] = [];
  let illisible = false;
  for (const nom of ["photo1", "photo2"]) {
    const p = f.get(nom);
    if (!(p instanceof Blob)) continue;
    const octets = p.size <= JPEG_MAX ? nettoyerJpeg(new Uint8Array(await p.arrayBuffer())) : null;
    if (octets) photos.push(octets);
    else illisible = true;
  }
  envoi["empreintes"] = await Promise.all(photos.map(empreinte));
  const appel = (fichiers: string[], controle: boolean) =>
    srv<Retour>("permanence_srv_envoi", { _jeton: qui.jeton, _compte: qui.compte, _envoi: envoi, _fichiers: fichiers, _controle: controle });
  const avant = await appel([], true);
  if (!avant.valeur) return avant.refus ? json({ refus: avant.refus }) : introuvable();
  if (avant.valeur.refus || avant.valeur.rejoue) return json(avant.valeur);
  // Dit seulement à qui a le droit d'envoyer.
  if (illisible) return json({ refus: "Cette photo n'est pas un JPEG lisible (5 Mo au plus)." });
  const neufs: string[] = [];
  const chemins: string[] = [];
  for (const [i, octets] of photos.entries()) {
    const chemin = `permanence/${avant.valeur.affaire_id}/${String(envoi["cle"]).toLowerCase()}-${i + 1}-${(envoi["empreintes"] as string[])[i]!.slice(0, 16)}.jpg`;
    if ((await ranger(chemin, octets)) === "neuf") neufs.push(chemin);
    chemins.push(chemin);
  }
  const r = await appel(chemins, false);
  if (!r.valeur || r.valeur.refus) {
    // La ligne n'est pas écrite : les fichiers ne restent pas.
    if (neufs.length) await effacer(neufs);
    if (!r.valeur) return r.refus ? json({ refus: r.refus }) : introuvable();
  }
  return json(r.valeur);
}

/** GET ?genre=relais|depannage&id=…&n=1 : la photo, à qui peut la voir. */
export async function lirePhotoPermanence(request: Request): Promise<Response> {
  const q = new URL(request.url).searchParams;
  const genre = q.get("genre"), id = q.get("id") ?? "", n = Number(q.get("n") ?? "1");
  const qui = await appelant(request);
  if (!qui || (genre !== "relais" && genre !== "depannage") || !UUID.test(id) || (n !== 1 && n !== 2)) return introuvable();
  const { valeur } = await srv<{ chemin: string; mime: string; nom: string }>("permanence_srv_photo", {
    _jeton: qui.jeton,
    _compte: qui.compte,
    _genre: genre,
    _id: id,
    _n: n,
  });
  return valeur ? servir(valeur.chemin, valeur.mime, valeur.nom) : introuvable();
}
