/** Passage d'un devis « signé » en « refusé » : motifs, validation et lecture des conséquences (règles pures, miroir de devis_signe_refuser). */
export const MOTIFS_REFUS_SIGNE = ["erreur_saisie", "renegociation", "annulation_client", "autre"] as const;
export type MotifRefusSigne = (typeof MOTIFS_REFUS_SIGNE)[number];
export const MOTIF_REFUS_SIGNE_LABEL: Record<MotifRefusSigne, string> = {
  erreur_saisie: "Erreur de saisie",
  renegociation: "Renégociation après signature",
  annulation_client: "Annulation client",
  autre: "Autre",
};
export const MOTIF_TEXTE_MAX = 1000;

export type ConsequencesRefus = {
  devis: { id: string; numero: string; version: number; statut: string };
  affaire: { id: string | null; numero: string | null; nom: string | null; phase: string | null };
  autres_signes: number;
  pennylane: { transfere: boolean; en_cours: boolean; numero: string | null; lien: string | null };
  fabrication: { pieces: number; validations: number; objets_historiques: number };
  facturation: { statut_historique: string | null; bloquant: boolean };
};
export type LigneHistoriqueStatut = { id: string; de: string; vers: string; motif_code: string; motif_texte: string | null; cree_le: string; auteur_nom: string; nouvelle_version_id: string | null };

/** null si le motif est recevable, sinon le message à afficher. Le texte n'est obligatoire que pour « Autre ». */
export function erreurMotif(motif: string | null | undefined, texte: string | null | undefined): string | null {
  if (!motif || !(MOTIFS_REFUS_SIGNE as readonly string[]).includes(motif)) return "Choisissez un motif.";
  const t = (texte ?? "").trim();
  if (motif === "autre" && t.length < 3) return "Précisez le motif.";
  if (t.length > MOTIF_TEXTE_MAX) return "Motif trop long (1 000 caractères au plus).";
  return null;
}

export type ConsequenceAffichee = { cle: "pennylane" | "affaire" | "fabrication" | "facturation"; niveau: "bloquant" | "alerte" | "info"; texte: string };
const pl = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

/** Les quatre conséquences à montrer avant de confirmer, toujours dans le même ordre. */
export function consequencesAffichees(c: ConsequencesRefus): ConsequenceAffichee[] {
  const out: ConsequenceAffichee[] = [];
  out.push(c.pennylane.transfere
    ? { cle: "pennylane", niveau: "alerte", texte: `Devis déjà transféré à Pennylane${c.pennylane.numero ? ` (${c.pennylane.numero})` : ""} : à annuler ou corriger aussi dans Pennylane. Staffing n’y fait aucune action.` }
    : c.pennylane.en_cours
      ? { cle: "pennylane", niveau: "alerte", texte: "Un transfert vers Pennylane est en cours pour ce devis : vérifiez Pennylane avant de confirmer." }
      : { cle: "pennylane", niveau: "info", texte: "Devis non transféré à Pennylane." });
  const chantier = c.affaire.numero ? `du chantier ${c.affaire.numero}` : "du chantier";
  out.push(c.autres_signes === 0
    ? { cle: "affaire", niveau: "alerte", texte: `C’était le seul devis signé ${chantier}. Le chantier reste signé : phase, planning, écrans atelier et fabrication inchangés. Seuls le chiffre signé et les totaux baissent.` }
    : { cle: "affaire", niveau: "info", texte: `${pl(c.autres_signes, "autre devis signé reste", "autres devis signés restent")} sur ce chantier.` });
  const f = c.fabrication;
  out.push(f.pieces > 0 || f.objets_historiques > 0
    ? { cle: "fabrication", niveau: "alerte", texte: `${[f.pieces > 0 ? `${pl(f.pieces, "pièce de fabrication reprise", "pièces de fabrication reprises")} de ce devis, dont ${pl(f.validations, "validation atelier", "validations atelier")}` : null,
        f.objets_historiques > 0 ? `${pl(f.objets_historiques, "objet de l’ancienne fabrication lié", "objets de l’ancienne fabrication liés")}` : null].filter(Boolean).join(" ; ")}. Rien n’est supprimé ni modifié.` }
    : { cle: "fabrication", niveau: "info", texte: "Aucune pièce de fabrication reprise de ce devis." });
  out.push(c.facturation.bloquant
    ? { cle: "facturation", niveau: "bloquant", texte: "Devis déjà en production, livré ou facturé : il ne peut pas être refusé." }
    : c.pennylane.transfere
      ? { cle: "facturation", niveau: "alerte", texte: "Acompte ou facture éventuels : ils sont créés dans Pennylane, à vérifier là-bas." }
      : { cle: "facturation", niveau: "info", texte: "Aucun acompte ni facture connu dans Staffing pour ce devis." });
  return out;
}
export const refusPossible = (c: ConsequencesRefus) => c.devis.statut === "signe" && !c.facturation.bloquant;

export type DevisNonSigne = { numero: string; numero_retenu: string | null; statut_retenu: string | null };
/** Bandeaux « devis non signé » de la page Fabrication : devis finalisés non signés (règle existante) + devis refusés après signature. */
export function bandeauxDevisNonSignes(origines: { statut_devis: string; numero_devis: string | null }[], refuses: DevisNonSigne[]): { numero: string; texte: string }[] {
  const out = new Map<string, string>();
  for (const o of origines) if (o.statut_devis === "valide") {
    const n = o.numero_devis ?? "sans numéro";
    out.set(n, `Devis ${n} non signé — affiché à titre indicatif`);
  }
  for (const r of refuses) {
    if (r.statut_retenu === "signe") continue;
    out.set(r.numero, r.statut_retenu === "valide" && r.numero_retenu
      ? `Devis ${r.numero} refusé après signature ; la version ${r.numero_retenu} n’est pas encore signée — objets conservés à titre indicatif`
      : `Devis ${r.numero} non signé (refusé après signature) — objets conservés à titre indicatif`);
  }
  return [...out].map(([numero, texte]) => ({ numero, texte }));
}
