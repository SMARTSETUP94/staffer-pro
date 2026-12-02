import { describe, expect, it } from "vitest";
import { erreurCreationSepare, fourchette, grouperParFamille, libelleNonRetenue, mentionComplete, mentionReference, montantPipeline, resumeTotaux, type InfoFamilleDevis } from "../separes";
import { totauxColonne, type IndicateurAffaire } from "@/lib/pipeline-indicateurs";

const info = (devis_id: string, famille_id: string, type: InfoFamilleDevis["type"], revision: number, extra: Partial<InfoFamilleDevis> = {}): InfoFamilleDevis =>
  ({ devis_id, famille_id, type, intitule: type === "principal" ? null : `Intitulé ${famille_id}`, revision, numero_base: famille_id, reference_famille_id: null, reference_numero: null, groupe_options_id: null, non_retenue: false, ...extra });

describe("devis séparés", () => {
  it("cite le devis de référence, jamais pour un principal", () => {
    expect(mentionReference({ type: "avenant", reference_numero: "9570" })).toBe("Avenant au devis 9570");
    expect(mentionReference({ type: "option", reference_numero: "9570" })).toBe("Option du devis 9570");
    expect(mentionReference({ type: "lot", reference_numero: null })).toBe("Lot");
    expect(mentionReference({ type: "principal", reference_numero: null })).toBeNull();
    expect(mentionComplete({ type: "avenant", reference_numero: "9570", intitule: " Estrade supplémentaire " })).toBe("Avenant au devis 9570 — Estrade supplémentaire");
    expect(mentionComplete(null)).toBeNull();
  });
  it("affiche « Non retenue » pour une option écartée, « Remplacé » sinon", () => {
    expect(libelleNonRetenue("remplace", true, "Remplacé")).toBe("Non retenue");
    expect(libelleNonRetenue("remplace", false, "Remplacé")).toBe("Remplacé");
    expect(libelleNonRetenue("signe", true, "Signé")).toBe("Signé");
  });
  it("exige un type, un intitulé court et une référence ; un avenant exige une référence signée", () => {
    const ref = { famille_id: "f", type: "principal" as const, signe: false };
    expect(erreurCreationSepare({ type: null, intitule: "Estrade", reference: ref, referenceDansGroupe: false })).toBe("Choisissez le type du devis");
    expect(erreurCreationSepare({ type: "lot", intitule: "ab", reference: null, referenceDansGroupe: false })).toMatch(/Intitulé obligatoire/);
    expect(erreurCreationSepare({ type: "lot", intitule: "x".repeat(81), reference: null, referenceDansGroupe: false })).toMatch(/trop long/);
    expect(erreurCreationSepare({ type: "option", intitule: "Variante", reference: null, referenceDansGroupe: false })).toBe("Choisissez le devis de référence");
    expect(erreurCreationSepare({ type: "avenant", intitule: "Estrade", reference: ref, referenceDansGroupe: false })).toMatch(/pas de version signée/);
    expect(erreurCreationSepare({ type: "avenant", intitule: "Estrade", reference: { ...ref, signe: true }, referenceDansGroupe: false })).toBeNull();
    expect(erreurCreationSepare({ type: "option", intitule: "Variante", reference: { ...ref, signe: true }, referenceDansGroupe: true })).toMatch(/déjà signé/);
    expect(erreurCreationSepare({ type: "lot", intitule: "Lot éclairage", reference: null, referenceDansGroupe: false })).toBeNull();
  });
  it("regroupe par famille : principal, puis ses avenants et options, puis les lots ; dernière révision en tête", () => {
    const lignes = [
      { id: "p1", numero: "9570-R1", version: 1, statut_redaction: "remplace" }, { id: "p2", numero: "9570-R2", version: 2, statut_redaction: "signe" },
      { id: "l1", numero: "9612-R1", version: 3, statut_redaction: "brouillon" }, { id: "a1", numero: "9613-R1", version: 4, statut_redaction: "valide" },
      { id: "o1", numero: "9614-R1", version: 5, statut_redaction: "remplace" },
    ];
    const infos = new Map([
      info("p1", "9570", "principal", 1), info("p2", "9570", "principal", 2), info("l1", "9612", "lot", 1),
      info("a1", "9613", "avenant", 1, { reference_famille_id: "9570", reference_numero: "9570" }),
      info("o1", "9614", "option", 1, { reference_famille_id: "9570", reference_numero: "9570", non_retenue: true }),
    ].map((i) => [i.devis_id, i]));
    const g = grouperParFamille(lignes, infos);
    expect(g.map((x) => `${x.type}:${x.numero_base}`)).toEqual(["principal:9570", "avenant:9613", "option:9614", "lot:9612"]);
    expect(g[0]!.lignes.map((l) => l.numero)).toEqual(["9570-R2", "9570-R1"]);
    expect(g[1]!.mention).toBe("Avenant au devis 9570");
    expect(g[2]!.lignes[0]!.non_retenue).toBe(true);
  });
  it("sans information de famille, garde une seule liste (base pas encore mise à jour)", () => {
    const g = grouperParFamille([{ id: "a", numero: "9570-R2", version: 2, statut_redaction: "valide" }, { id: "b", numero: "9570-R1", version: 1, statut_redaction: "remplace" }], null);
    expect(g).toHaveLength(1);
    expect(g[0]!.type).toBe("principal");
    expect(g[0]!.lignes.map((l) => l.revision)).toEqual([2, 1]);
  });
  it("affiche la fourchette d'un groupe d'options : « 12 000 à 18 000 € »", () => {
    expect(fourchette(12000, 18000)).toBe("12 000 à 18 000 €");
    expect(fourchette(12000, 12000)).toBe("12 000 €");
    const r = resumeTotaux({ signe_ht: 40000, nb_signes: 1, ouvert_bas: 12000, ouvert_haut: 18000, nb_ouverts: 2, total_bas: 52000, total_haut: 58000, nb_familles: 3, groupes: [{ groupe_options_id: "g", bas: 12000, haut: 18000, numeros: ["9612-R1", "9613-R1"] }] });
    expect(r.signe).toBe("Signé : 40 000 € HT");
    expect(r.ouvert).toBe("En cours : 12 000 à 18 000 € HT");
    expect(r.aide).toMatch(/une seule est comptée/);
  });
  it("pipeline : le total d'une opportunité à plusieurs devis compte la valeur basse, pas la somme des options", () => {
    expect(montantPipeline({ net_ht: 18000, total_ht: 12000 })).toBe(12000);
    expect(montantPipeline({ net_ht: 18000 })).toBe(18000);
    const a = (id: string, net: number | null, total?: number): IndicateurAffaire => ({ affaire_id: id, statut: "envoye", devis_id: "d", version: 1, numero_progbat: null, net_ht: net, estime: null, a_relancer: false, heures: 0, heures_be: 0, ...(total != null ? { total_ht: total } : {}) });
    const par = new Map([["x", a("x", 18000, 12000)], ["y", a("y", 5000)]]);
    expect(totauxColonne(["x", "y"], par).chiffre).toBe(17000);
  });
});
