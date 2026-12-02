import { describe, expect, it } from "vitest";
import { actionsStatutListe } from "../actions-liste";

describe("Actions rapides de la liste des devis", () => {
  it("ne propose aucune transition à un lecteur", () => {
    expect(actionsStatutListe("valide", false, false, null, null)).toEqual([]);
  });
  it("ne propose plus « À valider » et réserve la finalisation au validateur", () => {
    expect(actionsStatutListe("brouillon", true, false, null, null)).toEqual([]);
    expect(actionsStatutListe("brouillon", true, true, null, null)).toEqual(["valide", "envoye", "signe", "refuse", "remplace"]);
    expect(actionsStatutListe("a_valider", true, true, null, null)).toEqual(["valide", "envoye", "signe", "refuse", "remplace"]);
  });
  it("propose envoi, numéro ProGBat et signature après finalisation", () => {
    expect(actionsStatutListe("valide", true, true, null, null)).toEqual(["envoye", "progbat", "signe", "refuse", "remplace", "revision"]);
  });
  it("le numéro ProGBat ne change pas le statut : un devis finalisé numéroté reste à envoyer", () => {
    expect(actionsStatutListe("valide", true, true, "S003800", null)).toEqual(["envoye", "progbat", "signe", "refuse", "remplace", "revision"]);
    expect(actionsStatutListe("valide", true, true, "D-202611-0012", null)).toEqual(["envoye", "signe", "refuse", "remplace", "revision"]);
  });
  it("un devis envoyé peut encore recevoir son numéro ProGBat", () => {
    expect(actionsStatutListe("transfere", true, true, null, "2026-11-25")).toEqual(["progbat", "signe", "refuse", "remplace", "revision"]);
    expect(actionsStatutListe("transfere", true, true, "D-202611-0012", "2026-11-25")).toEqual(["signe", "refuse", "remplace", "revision"]);
    expect(actionsStatutListe("transfere", true, true, "D-202611-0012", null)).toEqual(["envoye", "signe", "refuse", "remplace", "revision"]);
  });
  it("propose « Repasser en brouillon » seulement pour un devis finalisé, une fois la fonction présente", () => {
    expect(actionsStatutListe("valide", true, true, null, null, false, true)).toContain("retour_brouillon");
    expect(actionsStatutListe("valide", true, true, null, null, false, false)).not.toContain("retour_brouillon");
    expect(actionsStatutListe("valide", true, false, null, null, false, true)).not.toContain("retour_brouillon");
    expect(actionsStatutListe("transfere", true, true, null, "2026-11-25", false, true)).not.toContain("retour_brouillon");
    expect(actionsStatutListe("signe", true, true, null, null, false, true)).not.toContain("retour_brouillon");
  });
  it("ne renvoie pas une version signée ou remplacée en brouillon", () => {
    expect(actionsStatutListe("signe", true, true, null, null, true)).toEqual(["refuse_signe", "revision"]);
    expect(actionsStatutListe("remplace", true, true, null, null)).toEqual(["revision"]);
  });
  it("masque le refus après signature tant que la fonction est absente", () => {
    expect(actionsStatutListe("signe", true, true, null, null)).toEqual(["revision"]);
    expect(actionsStatutListe("signe", true, true, null, null, false)).toEqual(["revision"]);
  });
});
