// Les règles de la sécurité sans base ni écran : lieux à lire, envoi qui attend, contrôles, documents reconnus.
import { describe, expect, it } from "vitest";
import { etatControle, genreDocument, lieuxDuMoment, type Urgence } from "../regles";
import { effacerFeuilles, faireSuivre, garderFeuille, lireEnvoi, lireFeuille, preparerEnvoi } from "../garde";
import { A_VALIDER, EMPLACEMENTS, NUMEROS_URGENCE } from "../textes";

const memoire = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
  };
};
const JOUR = "2027-01-04";
const midi = new Date(`${JOUR}T12:30:00+01:00`);
const ligne = (numero: string, plus: Record<string, unknown> = {}) => ({ jour: JOUR, affaire_id: numero, numero, nom: "Inventé", adresse: `${numero} rue Inventée`, ...plus });
const feuille = (jours: Urgence["jours"]): Urgence => ({ pret: true, atelier: "Atelier inventé", ...(jours ? { jours } : {}) });

describe("les textes", () => {
  it("ne remplit d'avance que les numéros d'urgence publics", () => {
    expect(NUMEROS_URGENCE).toEqual(["15", "18", "112"]);
    for (const e of Object.values(EMPLACEMENTS)) expect(e.texte).toBe(A_VALIDER);
  });
});

describe("« À dire au téléphone »", () => {
  it("laisse choisir entre les chantiers de la journée, l'atelier quand on y est prévu", () => {
    const r = lieuxDuMoment(feuille([ligne("6101"), ligne("6102"), ligne("6103", { atelier: true, adresse: undefined })]), midi);
    expect(r.lieux.map((l) => l.titre)).toEqual(["6101 Inventé", "6102 Inventé", "Atelier"]);
    expect(r.lieux[2]!.adresse).toBe("Atelier inventé");
  });
  it("sans chantier ce jour-là, n'invente aucune adresse", () => {
    const r = lieuxDuMoment(feuille([ligne("6101", { jour: "2027-01-05" })]), midi);
    expect(r.auPlanning).toBe(false);
    expect(r.choisi).toBe("ailleurs");
    expect(r.lieux.find((l) => l.cle === "ailleurs")!.adresse).toBeNull();
  });
  it("garde le travail de la nuit passée jusqu'à midi", () => {
    const u = feuille([ligne("6101", { jour: "2027-01-03", nuit: true })]);
    expect(lieuxDuMoment(u, new Date(`${JOUR}T02:00:00+01:00`)).lieux[0]!.titre).toBe("6101 Inventé");
    expect(lieuxDuMoment(u, midi).auPlanning).toBe(false);
  });
  it("met en premier le chantier ouvert sur « Mon chantier »", () => {
    const r = lieuxDuMoment(feuille([ligne("6101"), ligne("6102")]), midi, { affaire_id: "6102", numero: "6102", nom: "Inventé" });
    expect(r.lieux[0]!.affaire_id).toBe("6102");
    expect(r.choisi).toBe(r.lieux[0]!.cle);
  });
});

describe("deux adresses le même jour", () => {
  const ATELIER_ADR = "8 avenue Fictive";
  // Le cas de Gabin : chargement à l'atelier de 6 h 30 à 9 h, montage chez le client de 9 h 30 à 17 h.
  const chargement = ligne("6101", { adresse: ATELIER_ADR, debut: "06:30", fin: "09:00", etape: "chargement" });
  const montage = ligne("6101", { adresse: "12 rue du Client", debut: "09:30", fin: "17:00", etape: "montage" });
  const a = (h: string, jours = [chargement, montage], affiche?: Parameters<typeof lieuxDuMoment>[2], jour = JOUR) =>
    lieuxDuMoment(feuille(jours), new Date(`${jour}T${h}:00+01:00`), affiche);
  const premier = (r: ReturnType<typeof a>) => {
    expect(r.choisi).toBe(r.lieux[0]!.cle);
    return r.lieux[0]!;
  };

  it("choisit la ligne en cours, sinon la dernière commencée, sinon la prochaine", () => {
    expect(premier(a("07:00"))).toMatchObject({ adresse: ATELIER_ADR, etape: "chargement" });
    expect(premier(a("09:15"))).toMatchObject({ adresse: ATELIER_ADR });
    expect(premier(a("10:00"))).toMatchObject({ adresse: "12 rue du Client", etape: "montage" });
    expect(premier(a("20:00"))).toMatchObject({ adresse: "12 rue du Client" });
    expect(premier(a("05:00"))).toMatchObject({ adresse: ATELIER_ADR });
    expect(a("10:00").lieux.map((l) => [l.etape, l.adresse])).toEqual([["montage", "12 rue du Client"], ["chargement", ATELIER_ADR]]);
  });
  it("lit à 1 h une nuit de 20 h à 2 h, et non le travail du jour qui vient", () => {
    const nuit = ligne("6101", { jour: "2027-01-03", adresse: "Nuit", debut: "20:00", fin: "02:00", nuit: true, etape: "demontage" });
    const jour = ligne("6102", { adresse: "Jour", debut: "09:00", fin: "17:00" });
    expect(premier(a("01:00", [nuit, jour])).adresse).toBe("Nuit");
    expect(premier(a("03:00", [nuit, jour])).adresse).toBe("Jour");
    const ceSoir = ligne("6103", { adresse: "Ce soir", debut: "20:00", fin: "02:00", nuit: true });
    expect(premier(a("23:00", [jour, ceSoir])).adresse).toBe("Ce soir");
  });
  it("vaut entre deux chantiers, et pour une journée d'atelier qui a ses heures", () => {
    const autre = ligne("6102", { adresse: "3 rue Imaginée", debut: "14:00", fin: "18:00" });
    const atelierMatin = ligne("6101", { atelier: true, adresse: undefined, debut: "07:00", fin: "09:00" });
    expect(premier(a("15:00", [montage, autre])).affaire_id).toBe("6102");
    expect(premier(a("10:00", [montage, autre])).affaire_id).toBe("6101");
    expect(premier(a("08:00", [atelierMatin, autre])).lieu).toBe("atelier");
    expect(premier(a("16:00", [atelierMatin, autre])).affaire_id).toBe("6102");
  });
  it("sans heure, prend la première ; avec et sans, la ligne à l'heure", () => {
    const sans = ligne("6101", { adresse: "Sans heure" }), sans2 = ligne("6102", { adresse: "Sans heure non plus" });
    expect(premier(a("10:00", [sans, sans2])).adresse).toBe("Sans heure");
    expect(premier(a("10:00", [sans, montage])).adresse).toBe("12 rue du Client");
  });
  it("lit une copie gardée avant la correction (sans début ni fin)", () => {
    const vieux = [ligne("6101", { adresse: ATELIER_ADR }), ligne("6101", { adresse: "12 rue du Client" })];
    const r = a("10:00", vieux);
    expect(premier(r).adresse).toBe(ATELIER_ADR);
    expect(r.lieux.map((l) => l.adresse)).toEqual([ATELIER_ADR, "12 rue du Client"]);
    expect(r.lieux[0]).not.toHaveProperty("etape");
  });
  it("sur « Mon chantier », garde le chantier ouvert en tête et choisit parmi ses adresses", () => {
    const autre = ligne("6102", { adresse: "3 rue Imaginée", debut: "10:00", fin: "18:00" });
    const ouvert = { affaire_id: "6101", numero: "6101", nom: "Inventé" };
    const r = a("10:30", [chargement, montage, autre], ouvert);
    expect(r.lieux.map((l) => l.adresse)).toEqual(["12 rue du Client", ATELIER_ADR, "3 rue Imaginée"]);
    expect(premier(a("07:00", [autre, chargement, montage], ouvert)).adresse).toBe(ATELIER_ADR);
  });
  it("à la même adresse, ne montre qu'un choix : l'étape commencée la première, l'accès du moment", () => {
    const tot = { ...chargement, adresse: "Même quai", acces: "porte A" }, tard = { ...montage, adresse: "Même quai", acces: "porte B" };
    const r = a("10:00", [tot, tard]);
    expect(r.lieux).toHaveLength(1);
    expect(r.lieux[0]).toMatchObject({ etape: "chargement", acces: "porte B" });
  });
});

describe("ce que l'appareil garde", () => {
  it("un téléphone plus accepté perd ses feuilles, jamais le signalement qui attend ni la feuille d'un compte", () => {
    const s = memoire();
    garderFeuille("t:x", { pret: true }, 0, s);
    garderFeuille("c:y", { pret: true }, 0, s);
    preparerEnvoi("t:x", { lieu: "atelier", affaire_id: null }, 0, () => "cle", s);
    effacerFeuilles("t:", s);
    expect(lireFeuille("t:x", 0, s)).toBeNull();
    expect(lireFeuille("c:y", 0, s)).not.toBeNull();
    expect(lireEnvoi("t:x", s)).not.toBeNull();
  });
  it("efface la feuille dès qu'elle n'est plus prête, et au bout de sept jours", () => {
    const s = memoire();
    garderFeuille("t:x", { pret: true }, 0, s);
    expect(lireFeuille("t:x", 6 * 86_400_000, s)).not.toBeNull();
    expect(lireFeuille("t:x", 8 * 86_400_000, s)).toBeNull();
    garderFeuille("t:x", { pret: false }, 0, s);
    expect(lireFeuille("t:x", 0, s)).toBeNull();
  });
  it("garde la même clé pour le même envoi, et le renvoie tant qu'il n'est pas parti", async () => {
    const s = memoire();
    let n = 0;
    const ou = { lieu: "chantier" as const, affaire_id: "a" };
    const un = preparerEnvoi("c:x", ou, 0, () => `cle-${++n}`, s);
    expect(preparerEnvoi("c:x", ou, 60_000, () => `cle-${++n}`, s).cle).toBe(un.cle);
    const sans = await faireSuivre("c:x", async () => { throw new Error("pas de réseau"); }, s);
    expect(sans!.parti).toBeUndefined();
    const vues: string[] = [];
    const parti = await faireSuivre("c:x", async (e) => { vues.push(e.cle); return { ok: true }; }, s);
    expect(parti!.parti).toBe(true);
    await faireSuivre("c:x", async (e) => { vues.push(e.cle); return { ok: true }; }, s);
    expect(vues).toEqual([un.cle]);
    expect(preparerEnvoi("c:x", { lieu: "atelier", affaire_id: null }, 120_000, () => `cle-${++n}`, s).cle).not.toBe(un.cle);
  });
});

describe("les contrôles", () => {
  it("est « en retard » après l'échéance, « à faire » dans les quatorze jours", () => {
    const e = (echeance: string) => etatControle({ fait_le: "2026-12-01", echeance }, JOUR);
    expect(e("2027-01-03")).toBe("retard");
    expect(e(JOUR)).toBe("bientot");
    expect(e("2027-01-18")).toBe("bientot");
    expect(e("2027-01-19")).toBe("a_jour");
    expect(etatControle({}, JOUR)).toBe("jamais");
    expect(etatControle({ fait_le: "2026-12-01" }, JOUR)).toBe("sans_rythme");
  });
});

describe("les documents d'un chantier", () => {
  it("les reconnaît à leur nom", () => {
    expect(genreDocument("Plan de prévention — hall 3.pdf")).toBe("plan_prevention");
    expect(genreDocument("PDP_salon.pdf")).toBe("plan_prevention");
    expect(genreDocument("Permis de feu 6101 du 04-01-2027 09h00.pdf")).toBe("permis_feu");
    expect(genreDocument("Note de calcul structure.pdf")).toBe("note_calcul");
    expect(genreDocument("PV réaction au feu moquette.pdf")).toBe("pv_feu");
    expect(genreDocument("Procès-verbal de classement au feu.pdf")).toBe("pv_feu");
    expect(genreDocument("Plan coupe.pdf")).toBeNull();
    expect(genreDocument("PV de livraison.pdf")).toBeNull();
  });
});
