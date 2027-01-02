// Les règles de la sécurité sans base ni écran : lieux à lire, envoi qui attend, contrôles, documents reconnus.
import { describe, expect, it } from "vitest";
import { etatControle, genreDocument, lieuxDuMoment, type Urgence } from "../regles";
import { faireSuivre, garderFeuille, lireFeuille, preparerEnvoi } from "../garde";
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

describe("ce que l'appareil garde", () => {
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
