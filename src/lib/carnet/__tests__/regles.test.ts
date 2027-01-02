// Lot 2.32 : le séchage (minuit, changement d'heure), les teintes proches et la reprise d'une teinte de chantier.
import { describe, expect, it } from "vitest";
import { depuisTeinte, etapeAVerifier, finDeSechage, gestesDepuis, phraseSechage, plusProches, referenceLisible } from "../regles";

const a = (iso: string) => new Date(iso);

describe("séchage", () => {
  it("le jour même, demain, minuit, plus tard dans la semaine, plus loin", () => {
    const soir = a("2027-01-04T17:00:00+01:00"); // lundi
    expect(phraseSechage("2027-01-04T21:10:00+01:00", soir)).toBe("Sèche jusqu’à 21 h 15");
    expect(phraseSechage("2027-01-05T07:52:00+01:00", soir)).toBe("Sèche jusqu’à demain 8 h");
    expect(phraseSechage("2027-01-04T23:50:00+01:00", soir)).toBe("Sèche jusqu’à minuit");
    expect(phraseSechage("2027-01-05T00:10:00+01:00", soir)).toBe("Sèche jusqu’à demain 0 h 15");
    expect(phraseSechage("2027-01-07T08:00:00+01:00", soir)).toBe("Sèche jusqu’à jeudi 8 h");
    expect(phraseSechage("2027-01-20T08:00:00+01:00", soir)).toBe("Sèche jusqu’au 20 janvier à 8 h");
    expect(phraseSechage("2027-01-04T17:00:00+01:00", soir)).toBeNull();
  });
  it("juste après minuit, « demain » suit le calendrier de Paris, pas 24 heures", () => {
    expect(phraseSechage("2027-01-05T08:00:00+01:00", a("2027-01-05T00:30:00+01:00"))).toBe("Sèche jusqu’à 8 h");
    // 23 h 30 UTC le 4 est déjà le 5 à Paris.
    expect(phraseSechage("2027-01-05T08:00:00+01:00", a("2027-01-04T23:30:00Z"))).toBe("Sèche jusqu’à 8 h");
  });
  it("au passage à l'heure d'été puis d'hiver, l'heure affichée est celle de l'horloge", () => {
    // 12 heures réelles à partir de samedi 20 h, la nuit du changement d'heure de mars : 9 h.
    const mars = a("2027-03-27T20:00:00+01:00");
    expect(phraseSechage(new Date(mars.getTime() + 12 * 3_600_000), mars)).toBe("Sèche jusqu’à demain 9 h");
    const octobre = a("2027-10-30T20:00:00+02:00");
    expect(phraseSechage(new Date(octobre.getTime() + 12 * 3_600_000), octobre)).toBe("Sèche jusqu’à demain 7 h");
  });
  it("la pièce sèche jusqu'à sa dernière fin à venir ; une étape sans durée ne prévient pas", () => {
    const maintenant = a("2027-01-04T10:00:00Z");
    const s = [{ cle: "e:a", fin: "2027-01-04T09:00:00Z" }, { cle: "e:b", fin: "2027-01-04T12:00:00Z" }];
    expect(finDeSechage(s, maintenant)).toBe("2027-01-04T12:00:00Z");
    expect(finDeSechage([s[0]!], maintenant)).toBeNull();
    const cles = ["e:a", "e:b", "e:c", "e:d"];
    expect(etapeAVerifier(cles, new Set(["e:a", "e:b"]), s, maintenant)).toBe("e:c");
    expect(etapeAVerifier(cles, new Set(["e:a"]), s, maintenant)).toBeNull();
    // Décochée : elle ne sèche plus.
    expect(etapeAVerifier(cles, new Set(), s, maintenant)).toBeNull();
    expect(etapeAVerifier(cles, new Set(["e:c"]), [], maintenant)).toBeNull();
  });
});

describe("les plus proches", () => {
  const f = (nom: string, couleur: string | null) => ({ nom, couleur });
  const carnet = [f("rouge", "#c0392b"), f("bleu", "#3a7ca5"), f("bleu jumeau", "#3a7ca5"), f("bleu ciel", "#8fb8c9"), f("sans", null), f("noir", "#0a0a0a"), f("vert", "#27ae60"), f("jaune", "#f1c40f")];
  it("cinq au plus, la plus proche d'abord, deux égales dans l'ordre reçu, sans les teintes sans couleur", () => {
    const r = plusProches("#3a7ca5", carnet);
    expect(r.map((x) => x.nom).slice(0, 3)).toEqual(["bleu", "bleu jumeau", "bleu ciel"]);
    expect(r).toHaveLength(5);
    expect(r.map((x) => x.nom)).not.toContain("sans");
  });
  it("sans couleur de départ ou carnet vide : rien", () => {
    expect(plusProches(null, carnet)).toEqual([]);
    expect(plusProches("bleu", carnet)).toEqual([]);
    expect(plusProches("#3a7ca5", [])).toEqual([]);
    expect(plusProches("#3a7ca5", [f("sans", null)])).toEqual([]);
  });
});

describe("reprise d'une teinte", () => {
  it("part de ce qu'on sait, sans deviner de référence", () => {
    const base = { demande: "", ecran: "#8FB8C9", finition: "peinture satinée", aspect: "Satiné" };
    expect(depuisTeinte({ ...base, nuancier: null, code: null })).toMatchObject({ nom: "Peinture satinée", nuancier: null, code: null, couleur: "#8fb8c9", brillance: "Satiné", recette: [] });
    expect(depuisTeinte({ ...base, nuancier: "RAL", code: "5015" })).toMatchObject({ nom: "RAL 5015", nuancier: "RAL", code: "5015" });
    expect(depuisTeinte({ ...base, demande: "bleu nuit", nuancier: "RAL", code: "5015" }).nom).toBe("Bleu nuit");
    expect(referenceLisible({ nuancier: null, code: null })).toBe("Sans référence");
  });
  it("les gestes d'un échantillon suivent l'ordre", () => {
    expect(gestesDepuis(null)).toEqual(["demande"]);
    expect(gestesDepuis("demande")).toEqual(["fait"]);
    expect(gestesDepuis("envoye")).toEqual(["accepte", "refuse"]);
    expect(gestesDepuis("refuse")).toEqual(["demande"]);
  });
});
