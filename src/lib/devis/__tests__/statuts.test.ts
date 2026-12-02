import { describe, expect, it } from "vitest";
import {
  blocageRetourBrouillon, ciblePipelineDevis, erreurMotifRetourBrouillon, estARelire, libellePastille, libelleStatut, MESSAGE_DEJA_ENVOYE,
  referencesDevis, STATUT_DEVIS_LABEL, STATUTS_DEVIS_VISIBLES, statutDevisVisible,
} from "../statuts";
import { STATUT_DEVIS_FILTRE_LABEL, statutDevisFiltre } from "@/lib/pipeline-filtres";
import { libelleStatutDevis } from "../progbat-export";

describe("Cycle des statuts de devis : Brouillon → Finalisé → Envoyé → Signé, sorties Refusé et Remplacé", () => {
  it("liste les six statuts, sans « À valider » ni « Transféré »", () => {
    expect(STATUTS_DEVIS_VISIBLES.map((s) => STATUT_DEVIS_LABEL[s])).toEqual(["Brouillon", "Finalisé", "Envoyé", "Signé", "Refusé", "Remplacé"]);
  });
  it("retire « À valider » des filtres ; un ancien devis à ce statut se range en brouillon", () => {
    const libelles = Object.values(STATUT_DEVIS_FILTRE_LABEL);
    expect(libelles).toEqual(["Sans devis", "Brouillon", "Finalisé", "Envoyé", "Signé", "Refusé", "Remplacé"]);
    expect(statutDevisVisible("a_valider")).toBe("brouillon");
    expect(statutDevisFiltre({ statut_redaction: "a_valider" } as never)).toBe("brouillon");
    expect(libelleStatut("a_valider")).toBe("Brouillon");
  });
  it("affiche « Envoyé » avec sa date d'envoi", () => {
    expect(libellePastille("transfere", "2026-11-03")).toBe("Envoyé le 03/11/2026");
    expect(libellePastille("transfere", null)).toBe("Envoyé");
    expect(libelleStatutDevis("transfere", "D-202611-0012", "2026-11-03")).toBe("Envoyé le 03/11/2026");
    expect(libellePastille("valide", "2026-11-03")).toBe("Finalisé");
  });
  it("montre le numéro ProGBat puis Pennylane à côté du statut, pas comme un statut", () => {
    expect(referencesDevis({ numero_progbat: "S003800" })).toEqual([{ cle: "progbat", texte: "ProGBat n° S003800 (brouillon)", lien: null }]);
    expect(referencesDevis({ numero_progbat: "D-202611-0012", pennylane_quote_id: "q1", pennylane_numero: "D-2026-0042", pennylane_lien: "https://app.exemple.test/q1" })).toEqual([
      { cle: "progbat", texte: "ProGBat n° D-202611-0012", lien: null },
      { cle: "pennylane", texte: "Pennylane n° D-2026-0042", lien: "https://app.exemple.test/q1" },
    ]);
    expect(referencesDevis({ pennylane_numero: "X", pennylane_lien: "javascript:alert(1)" })[0]?.lien).toBeNull();
    expect(referencesDevis({})).toEqual([]);
  });
  it("pose « À relire » sur un brouillon de Claude soumis, jusqu'à la finalisation", () => {
    expect(estARelire({ cree_par_mcp: true, statut_redaction: "brouillon", a_relire_le: "2026-12-02T10:00:00Z" })).toBe(true);
    expect(estARelire({ cree_par_mcp: true, statut_redaction: "brouillon", a_relire_le: null })).toBe(false);
    expect(estARelire({ cree_par_mcp: false, statut_redaction: "brouillon", a_relire_le: "2026-12-02T10:00:00Z" })).toBe(false);
    expect(estARelire({ cree_par_mcp: true, statut_redaction: "valide", a_relire_le: "2026-12-02T10:00:00Z" })).toBe(false);
    expect(estARelire({ cree_par_mcp: true, statut_redaction: "a_valider", a_relire_le: null })).toBe(true);
  });
  it("conserve la règle du pipeline : Brouillon → À faire, Finalisé → À l'étude, Envoyé → Envoyé", () => {
    expect(ciblePipelineDevis("brouillon")).toBe("a_faire");
    expect(ciblePipelineDevis("a_valider")).toBe("a_faire");
    expect(ciblePipelineDevis("valide")).toBe("a_l_etude");
    expect(ciblePipelineDevis("transfere")).toBe("envoye");
    expect(ciblePipelineDevis("signe")).toBeNull();
  });
});

describe("Repasser un devis finalisé en brouillon", () => {
  it("n'est permis que pour un devis finalisé jamais envoyé ni transféré", () => {
    expect(blocageRetourBrouillon({ statut_redaction: "valide" })).toBeNull();
    expect(blocageRetourBrouillon({ statut_redaction: "valide", date_envoi: "2026-11-03" })).toBe(MESSAGE_DEJA_ENVOYE);
    expect(blocageRetourBrouillon({ statut_redaction: "valide", numero_progbat: "S003800" })).toBe(MESSAGE_DEJA_ENVOYE);
    expect(blocageRetourBrouillon({ statut_redaction: "transfere" })).toBe(MESSAGE_DEJA_ENVOYE);
    expect(blocageRetourBrouillon({ statut_redaction: "signe" })).toBe(MESSAGE_DEJA_ENVOYE);
    expect(MESSAGE_DEJA_ENVOYE).toBe("Déjà envoyé au client : faites une nouvelle version");
    expect(blocageRetourBrouillon({ statut_redaction: "refuse" })).toBe("Seul un devis finalisé peut repasser en brouillon");
  });
  it("exige un motif", () => {
    expect(erreurMotifRetourBrouillon("  ")).toBe("Motif obligatoire");
    expect(erreurMotifRetourBrouillon("ab")).toBe("Motif obligatoire");
    expect(erreurMotifRetourBrouillon("Erreur de quantité")).toBeNull();
    expect(erreurMotifRetourBrouillon("x".repeat(1001))).toBe("Motif trop long (1 000 caractères au plus)");
  });
});
