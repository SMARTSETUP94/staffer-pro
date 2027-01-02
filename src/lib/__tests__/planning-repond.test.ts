// Lot 2.33 : les phrases de « Ton planning a bougé » et les noms au bureau. Données inventées.
import { describe, expect, it } from "vitest";
import { lignesRetour, phraseBouge, phraseDemande, prenoms, type Bouge, type LigneVue } from "@/lib/planning-repond";

const l = (plus: Partial<LigneVue> = {}): LigneVue => ({ jour: "2027-01-07", cle: "e1", affaire_id: "a1", etape_id: "e1", type: "montage", debut: "08:00", fin: "17:00", ...plus });
const b = (genre: Bouge["genre"], avant: LigneVue | null, apres: LigneVue | null): Bouge => ({ genre, avant, apres, numero: "6101", nom: "Plateau" });

describe("phrases de « Ton planning a bougé »", () => {
  it("les exemples demandés : nouveau, changé, retiré", () => {
    expect(phraseBouge(b("nouveau", null, l()))).toEqual({ genre: "Nouveau", texte: "montage 6101, jeudi 7, 8 h" });
    expect(phraseBouge(b("change", l(), l({ debut: "10:30" })))).toEqual({ genre: "Changé", texte: "montage 6101, jeudi 7 : 8 h → 10 h 30" });
    expect(phraseBouge(b("retire", l(), null))).toEqual({ genre: "Retiré", texte: "montage 6101, jeudi 7" });
  });
  it("jour, lieu, horaire retiré et atelier", () => {
    expect(phraseBouge(b("change", l(), l({ jour: "2027-01-08", lieu: "Hall 3", fin: null }))).texte).toBe(
      "montage 6101, vendredi 8 : jeudi 7 → vendredi 8 ; fin 17 h → horaire à confirmer ; nouveau lieu, Hall 3",
    );
    expect(phraseBouge({ ...b("nouveau", null, l({ atelier: true, type: null, debut: null })), metier: "Peinture" }).texte).toBe("atelier · Peinture 6101, jeudi 7");
  });
});

describe("au bureau", () => {
  it("le prénom seul, avec l'initiale quand deux personnes le partagent", () => {
    const tous = [{ prenom: "Mila", nom: "Durand" }, { prenom: "Mila", nom: "Petit" }, { prenom: "Théo", nom: "Roux" }];
    expect(prenoms(tous, tous)).toEqual(["Mila D.", "Mila P.", "Théo"]);
    expect(
      lignesRetour({ pas_vu: [tous[2]!], oui: [], non: [tous[0]!], attente: [], redemander: [], souci: [] }),
    ).toEqual([
      { cle: "pas_vu", libelle: "Pas encore vu", noms: ["Théo"] },
      { cle: "non", libelle: "A dit non", noms: ["Mila"] },
    ]);
  });
  it("une demande dite en une ligne", () => {
    expect(phraseDemande({ du: "2027-03-01", au: "2027-03-05", type: "conges" })).toBe("Congé du 01/03/2027 au 05/03/2027");
    expect(phraseDemande({ du: "2027-05-04", au: "2027-05-04", type: "rtt", demi: "AM" })).toBe("RTT le 04/05/2027, le matin");
  });
});
