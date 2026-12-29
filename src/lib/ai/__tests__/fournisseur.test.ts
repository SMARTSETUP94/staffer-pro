import { describe, it, expect } from "vitest";
import { doitBasculerSecours, ErreurIA, coutEstime, MODELE_HAIKU, MODELE_SONNET, MODELE_SECOURS, MODELES_PAR_USAGE } from "../fournisseur.server";
import { MODELE_IA } from "@/lib/devis/images-ia";
import { scorerCas, basculeAutorisee } from "../banc-essai";

describe("secours Gemini", () => {
  it("bascule sur 429 et 5xx", () => {
    expect(doitBasculerSecours(new ErreurIA("x", 429, false))).toBe(true);
    expect(doitBasculerSecours(new ErreurIA("x", 503, false))).toBe(true);
  });
  it("ne bascule jamais sur un refus ou un 403", () => {
    expect(doitBasculerSecours(new ErreurIA("x", 403, true))).toBe(false);
    expect(doitBasculerSecours(new ErreurIA("refus", 200, true))).toBe(false);
    expect(doitBasculerSecours(new ErreurIA("x", 400, true))).toBe(false);
  });
  it("calcule le coût Sonnet en crédits", () => {
    expect(coutEstime("anthropic/claude-sonnet-5", 1000, 100)).toBe(0.012);
  });
  it("Haiku 5.5 sert tous les usages qui étaient sur Haiku 4.5 ; Sonnet 5 et le secours Gemini ne changent pas", () => {
    expect(MODELE_HAIKU).toBe("anthropic/claude-haiku-5-5");
    expect(MODELE_SONNET).toBe("anthropic/claude-sonnet-5");
    expect(MODELE_SECOURS).toBe("google/gemini-3-flash-preview");
    for (const usage of ["tri_mails", "extraction_logistique", "jalonnement", "planning_import", "assistant_etapes", "tour_atelier", "compta_phrase", "images_devis", "enrichissement_client", "mail_client"] as const) expect(MODELES_PAR_USAGE[usage]).toBe(MODELE_HAIKU);
    expect(MODELES_PAR_USAGE.documents_fournisseurs).toBe(MODELE_SONNET);
    expect(MODELES_PAR_USAGE.notes_frais).toBe(MODELE_SONNET);
    expect(MODELE_IA).toBe(MODELE_HAIKU);
    expect(Object.values(MODELES_PAR_USAGE).some(m => m.includes("haiku-4-5"))).toBe(false);
  });
  it("coût Haiku 5.5 : tarif court sous 100 000 jetons d'entrée, tarif long au-delà", () => {
    expect(coutEstime("anthropic/claude-haiku-5-5", 10000, 1000)).toBe(0.006);
    expect(coutEstime("anthropic/claude-haiku-5-5", 100000, 1000)).toBe(0.21);
  });
});

describe("banc d'essai", () => {
  it("bascule refusée si Claude perd 2 cas sur un champ", () => {
    expect(basculeAutorisee({ type: 10 }, { type: 8 })).toBe(false);
    expect(basculeAutorisee({ type: 10 }, { type: 9 })).toBe(true);
  });
  it("heure manquante comptée fausse", () => {
    const s = scorerCas([{ type: "livraison", date: "2026-11-16", heure_debut: "14:30" }], [{ type: "livraison", date: "2026-11-16", heure_debut: null }]);
    expect(s.heures).toBe(false);
    expect(s.date).toBe(true);
  });
});
