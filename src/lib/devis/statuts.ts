/** Source unique des statuts de devis (décision de Gabin, 02/12/2026) :
 *  Brouillon → Finalisé → Envoyé → Signé, sorties Refusé et Remplacé.
 *  « transfere » reste la valeur ENREGISTRÉE du statut affiché « Envoyé » ; « a_valider » n'est plus proposé nulle part
 *  (valeur d'enum conservée inutilisée) et se lit comme un brouillon « À relire ». */
export const STATUTS_DEVIS_VISIBLES = ["brouillon", "valide", "transfere", "signe", "refuse", "remplace"] as const;
export type StatutDevisVisible = (typeof STATUTS_DEVIS_VISIBLES)[number];
export const STATUT_DEVIS_LABEL: Record<StatutDevisVisible | "a_valider", string> = {
  brouillon: "Brouillon", a_valider: "Brouillon", valide: "Finalisé", transfere: "Envoyé",
  signe: "Signé", refuse: "Refusé", remplace: "Remplacé",
};
export const libelleStatut = (statut: string | null | undefined) =>
  statut ? STATUT_DEVIS_LABEL[statut as StatutDevisVisible] ?? statut : "—";
/** Statut retenu pour les filtres : un ancien « à valider » se range avec les brouillons. */
export const statutDevisVisible = (statut: string) => (statut === "a_valider" ? "brouillon" : statut);
export const estBrouillon = (statut: string | null | undefined) => statut === "brouillon" || statut === "a_valider";

const dateFr = (iso: string) => { const [a, m, j] = iso.slice(0, 10).split("-"); return `${j}/${m}/${a}`; };
/** Libellé de la pastille : « Envoyé le 12/11/2026 » quand la date d'envoi est connue. */
export function libellePastille(statut: string, dateEnvoi?: string | null) {
  return statut === "transfere" && dateEnvoi ? `Envoyé le ${dateFr(dateEnvoi)}` : libelleStatut(statut);
}

/** Mention « À relire » : brouillon rédigé par Claude et soumis à relecture ; disparaît à la finalisation. */
export function estARelire(d: { cree_par_mcp?: boolean | null; statut_redaction?: string | null; a_relire_le?: string | null }) {
  return !!d.cree_par_mcp && (d.statut_redaction === "a_valider" || (d.statut_redaction === "brouillon" && !!d.a_relire_le));
}

export type ReferenceDevis = { cle: "progbat" | "pennylane"; texte: string; lien: string | null };
/** Numéros externes affichés À CÔTÉ du statut (ce ne sont plus des statuts). ProGBat n'a pas d'adresse connue : pas de lien. */
export function referencesDevis(d: { numero_progbat?: string | null; pennylane_numero?: string | null; pennylane_lien?: string | null; pennylane_quote_id?: string | null }): ReferenceDevis[] {
  const out: ReferenceDevis[] = [];
  if (d.numero_progbat) out.push({ cle: "progbat", texte: `ProGBat n° ${d.numero_progbat}${/^S\d{6}$/.test(d.numero_progbat) ? " (brouillon)" : ""}`, lien: null });
  if (d.pennylane_quote_id || d.pennylane_numero) out.push({ cle: "pennylane", texte: `Pennylane n° ${d.pennylane_numero ?? "—"}`, lien: /^https:\/\//.test(d.pennylane_lien ?? "") ? d.pennylane_lien! : null });
  return out;
}

/** Quote events advance the pipeline; later commercial decisions are never downgraded. */
export function ciblePipelineDevis(statut: string): "a_faire" | "a_l_etude" | "envoye" | null {
  switch (statut) {
    case "brouillon": case "a_valider": return "a_faire";
    case "valide": return "a_l_etude";
    case "transfere": return "envoye";
    default: return null;
  }
}

/** Retour Finalisé → Brouillon : miroir d'affichage de devis_repasser_brouillon (la base reste l'arbitre). */
export const MOTIF_RETOUR_BROUILLON_MAX = 1000;
export const MESSAGE_DEJA_ENVOYE = "Déjà envoyé au client : faites une nouvelle version";
export function blocageRetourBrouillon(d: { statut_redaction: string; date_envoi?: string | null; numero_progbat?: string | null; pennylane_numero?: string | null; pennylane_quote_id?: string | null }): string | null {
  if (d.statut_redaction === "transfere" || d.statut_redaction === "signe" || d.date_envoi || d.numero_progbat || d.pennylane_quote_id || d.pennylane_numero) return MESSAGE_DEJA_ENVOYE;
  if (d.statut_redaction !== "valide") return "Seul un devis finalisé peut repasser en brouillon";
  return null;
}
export function erreurMotifRetourBrouillon(motif: string): string | null {
  const t = motif.trim();
  if (t.length < 3) return "Motif obligatoire";
  if (t.length > MOTIF_RETOUR_BROUILLON_MAX) return "Motif trop long (1 000 caractères au plus)";
  return null;
}
