/** Déplacer un devis (et sa famille de versions) vers une autre affaire : motifs, validation et lecture des conséquences
 * (règles pures, miroir de devis_deplacer / devis_deplacement_consequences). Les blocages viennent de la base. */
export const MOTIFS_DEPLACEMENT = ["erreur_rattachement", "regroupement", "autre"] as const;
export type MotifDeplacement = (typeof MOTIFS_DEPLACEMENT)[number];
export const MOTIF_DEPLACEMENT_LABEL: Record<MotifDeplacement, string> = {
  erreur_rattachement: "Erreur de rattachement",
  regroupement: "Regroupement",
  autre: "Autre",
};
export const MOTIF_DEPLACEMENT_TEXTE_MAX = 1000;
export type ChoixClient = "garder" | "cible";

type AffaireCons = { id: string; numero: string | null; nom: string | null; phase: string | null; client_nom: string | null };
export type RestesOrigine = { devis: number; affectations: number; heures: number; notes_frais: number; pieces: number; objets_historiques: number; etapes_logistiques: number; documents: number };
export type ConsequencesDeplacement = {
  devis: { id: string; numero: string; version: number; statut: string };
  famille: { id: string; numero: string; version: number; statut: string; supprime: boolean }[];
  origine: AffaireCons;
  cible: AffaireCons | null;
  contenu: { lignes: number; images: number; pieces_jointes: number };
  client: { different: boolean; devis_nom: string | null; cible_nom: string | null; cible_renseigne: boolean | null };
  pennylane: { transferes: number; numeros: string[]; en_cours: boolean };
  fabrication: { pieces: number; validations: number; signalements: number; objets_historiques: number };
  lies_devis: { affectations: number; heures: number };
  restent_origine: RestesOrigine;
  origine_vide: boolean;
  signe: boolean;
  reprise_fabrication: boolean;
  versions: { id: string; numero: string; de: number; vers: number }[];
  /** Devis séparés : avenants et options qui suivent leur devis de référence (absent avant la mise à jour de la base). */
  lies?: { type: string; intitule: string | null; numero: string }[];
  blocages: string[];
};
export type AffaireCible = { id: string; numero: string | null; code_opportunite: string | null; nom: string | null; client_nom: string | null; phase: string };
export type LigneHistoriqueDeplacement = {
  id: string; cree_le: string; motif_code: string; motif_texte: string | null; auteur_nom: string; origine_archivee: boolean;
  client_choix: ChoixClient | null; origine_numero: string | null; origine_nom: string | null; cible_numero: string | null; cible_nom: string | null;
};

/** null si le motif est recevable, sinon le message à afficher. Le texte n'est obligatoire que pour « Autre ». */
export function erreurMotifDeplacement(motif: string | null | undefined, texte: string | null | undefined): string | null {
  if (!motif || !(MOTIFS_DEPLACEMENT as readonly string[]).includes(motif)) return "Choisissez un motif.";
  const t = (texte ?? "").trim();
  if (motif === "autre" && t.length < 3) return "Précisez le motif.";
  if (t.length > MOTIF_DEPLACEMENT_TEXTE_MAX) return "Motif trop long (1 000 caractères au plus).";
  return null;
}

const pl = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;
const RESTES: [keyof RestesOrigine, string, string][] = [
  ["devis", "autre devis", "autres devis"], ["affectations", "affectation du planning", "affectations du planning"],
  ["heures", "saisie d’heures", "saisies d’heures"], ["notes_frais", "note de frais", "notes de frais"],
  ["pieces", "pièce de fabrication d’un autre devis", "pièces de fabrication d’autres devis"],
  ["objets_historiques", "objet de l’ancienne fabrication", "objets de l’ancienne fabrication"],
  ["etapes_logistiques", "étape logistique", "étapes logistiques"], ["documents", "document", "documents"],
];
/** Ce qui ne référence que l'affaire d'origine et reste donc sur place, en clair. */
export function restesOrigine(r: RestesOrigine): string[] {
  return RESTES.filter(([k]) => r[k] > 0).map(([k, un, plusieurs]) => pl(r[k], un, plusieurs));
}
export const libelleAffaire = (a: { numero: string | null; nom: string | null }) => [a.numero, a.nom].filter(Boolean).join(" · ") || "Affaire";

export type ConsequenceDeplacement = { cle: string; niveau: "bloquant" | "alerte" | "info"; texte: string };

/** Les conséquences à montrer avant de confirmer, toujours dans le même ordre ; les blocages viennent en tête. */
export function consequencesDeplacement(c: ConsequencesDeplacement, numerotation = false): ConsequenceDeplacement[] {
  const out: ConsequenceDeplacement[] = c.blocages.map((texte, i) => ({ cle: `blocage-${i}`, niveau: "bloquant" as const, texte }));
  const versions = c.famille.length > 1 ? `Toute la famille part : ${c.famille.length} versions (${c.famille.map((f) => f.numero).join(", ")})` : `Le devis ${c.devis.numero} part`;
  const contenu = [pl(c.contenu.lignes, "ligne", "lignes"), c.contenu.images > 0 ? pl(c.contenu.images, "image", "images") : null,
    c.contenu.pieces_jointes > 0 ? pl(c.contenu.pieces_jointes, "pièce jointe", "pièces jointes") : null].filter(Boolean).join(", ");
  out.push({ cle: "famille", niveau: "info", texte: `${versions} avec ses options, notes et ${contenu}. ${numerotation ? `${c.famille.length > 1 || c.lies?.length ? "Chaque devis prend" : "Il prend"} le numéro de l’affaire d’arrivée${c.cible?.numero ? ` (${c.cible.numero})` : ""} avec le rang suivant ; l’ancien numéro reste affiché et trouvé par la recherche.` : "Le numéro est conservé."}` });
  if (c.lies?.length) out.push({ cle: "lies", niveau: "info",
    texte: `Suivent ce devis : ${c.lies.map((l) => `${l.type === "avenant" ? "l’avenant" : "l’option"} ${l.numero}${l.intitule ? ` « ${l.intitule} »` : ""}`).join(", ")}. Un lot ne suit pas : il se déplace seul.` });
  if (c.versions.length > 0) out.push({ cle: "versions", niveau: "info",
    texte: `L’affaire cible a déjà des devis à ces rangs : ${c.versions.map((v) => `${v.numero} passe du rang R${v.de} au rang R${v.vers}`).join(" ; ")}.${numerotation ? "" : " Les numéros ne changent pas."}` });
  if (c.client.different) out.push({ cle: "client", niveau: "alerte",
    texte: `Client différent : le devis est au nom de « ${c.client.devis_nom ?? "aucun client"} », l’affaire cible est au nom de « ${c.client.cible_nom ?? "aucun client"} ». Choisissez ci-dessous lequel garder sur le devis.` });
  out.push(c.pennylane.transferes > 0
    ? { cle: "pennylane", niveau: "alerte", texte: `Devis déjà transféré à Pennylane${c.pennylane.numeros.length ? ` (${c.pennylane.numeros.join(", ")})` : ""} : à corriger aussi dans Pennylane${numerotation ? ", qui garde l’ancien numéro Staffing" : ""}. Staffing n’y fait aucune action.` }
    : { cle: "pennylane", niveau: "info", texte: "Devis non transféré à Pennylane." });
  const f = c.fabrication;
  out.push(f.pieces > 0 || f.objets_historiques > 0
    ? { cle: "fabrication", niveau: "alerte", texte: `${[
        f.pieces > 0 ? `${pl(f.pieces, "pièce de fabrication reprise", "pièces de fabrication reprises")} de ce devis, dont ${pl(f.validations, "validation atelier", "validations atelier")}${f.signalements > 0 ? ` et ${pl(f.signalements, "signalement", "signalements")}` : ""}` : null,
        f.objets_historiques > 0 ? pl(f.objets_historiques, "objet de l’ancienne fabrication", "objets de l’ancienne fabrication") : null,
      ].filter(Boolean).join(" ; ")} : ils suivent le devis, rien n’est supprimé. L’historique de fabrication déjà écrit reste sur l’affaire d’origine.` }
    : { cle: "fabrication", niveau: "info", texte: "Aucun objet de fabrication repris de ce devis." });
  if (c.lies_devis.affectations + c.lies_devis.heures === 0)
    out.push({ cle: "planning", niveau: "info", texte: "Aucune affectation du planning ni saisie d’heures n’est rattachée à ce devis." });
  const restes = restesOrigine(c.restent_origine);
  out.push(restes.length > 0
    ? { cle: "restes", niveau: "alerte", texte: `Restent sur l’affaire d’origine, car rattachés à l’affaire et non au devis : ${restes.join(", ")}. Ils ne sont pas déplacés.` }
    : { cle: "restes", niveau: "info", texte: "Après le déplacement, plus rien ne sera rattaché à l’affaire d’origine." });
  if (c.cible && c.signe && c.cible.phase === "signe")
    out.push({ cle: "signe", niveau: "info", texte: `Devis signé : il compte désormais dans le chiffre signé de l’affaire ${c.cible.numero ?? "cible"}, qui reste signée. Celui de l’affaire d’origine baisse d’autant.` });
  return out;
}

/** Le déplacement ne peut être confirmé qu'avec une affaire cible, sans blocage, et un choix de client s'il diffère. */
export function deplacementPossible(c: ConsequencesDeplacement | null | undefined, client: ChoixClient | null): boolean {
  if (!c || !c.cible || c.blocages.length > 0) return false;
  if (c.client.different && (client === null || (client === "cible" && c.client.cible_renseigne === false))) return false;
  return true;
}
/** Texte de la case d'archivage selon ce qui restera sur l'affaire d'origine. */
export function aideArchivage(c: ConsequencesDeplacement): string {
  return c.origine_vide
    ? "Archivage réversible : l’affaire d’origine disparaît des listes, rien n’est supprimé."
    : "L’affaire d’origine ne sera pas archivée : il y reste des éléments (voir ci-dessus).";
}
