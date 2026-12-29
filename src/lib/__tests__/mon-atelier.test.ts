import { describe, expect, it } from "vitest";
import { aRegler, arriveChezMoi, chargeParSemaine, commeHier, departTexte, heureLue, insec, joursOuvres, manqueSemaine, metiersVus, parUrgence, pointDuMatin, pointsManquants, titreChantier, urgence, verdict, type Bloquee, type Chantier, type EtatMetier, type Journee, type Machine, type Matiere, type Personne, type Semaine } from "@/lib/mon-atelier";

const met = (metier_id: number, pieces: number | null, finies: number | null, plus: Partial<EtatMetier> = {}): EtatMetier => ({ metier_id, pieces, finies, pretes: 0, arrivee: null, heures: 40, reste: pieces === finies && pieces !== null ? 0 : 40, source: pieces === null ? "devis" : "pieces", debut: null, fin: null, ...plus });
const ch = (numero: string, ouvres: number | null, depart: string | null, metiers: EtatMetier[], plus: Partial<Chantier> = {}): Chantier => ({ id: `id-${numero}`, numero, nom: `${numero}_KIOSQUE_ROND`, depart, quoi: null, heure: null, ouvres, signe_le: null, chef_projet: null, charge_affaires: null, dessinateur: null, lance_le: "2027-03-01", zone: null, note: null, date_demandee_le: null, priorite: false, source: "pieces", metiers, bloquees: 0, manques: 0, equipe: 0, controle: null, revue: null, ...plus });
const pers = (prenom: string, metier_id: number | null, plus: Partial<Personne> = {}): Personne => ({ id: `p-${prenom}`, origine: "employe", prenom, nom: "TEST", metier_id, permanent: true, apprenti: false, absent: false, dispo: null, accueilli: true, travail: [], terrain: null, avant: [], ...plus });
const jour = (plus: Partial<Journee> = {}): Journee => ({ jour: "2027-03-08", aujourdhui: "2027-03-08", moi: { prenom: "Bruno", employe_id: "p-Bruno", metiers: [1], admin: false, commander: false, staffer: true, renforts: false, regler: true }, metiers: [], chantiers: [], equipe: [], bloquees: [], matieres: [], arrivages: [], machines: [], renforts: [], heures_a_valider: null, ...plus });
const matiere = (plus: Partial<Matiere>): Matiere => ({ id: "m1", affaire: { id: "id-7018", numero: "7018", nom: "Kiosque" }, piece: null, metier_id: 1, texte: "Contreplaqué", quantite: "6 plaques", pour_le: null, bloque: false, statut: "demande", fournisseur: null, promis_le: null, recu_le: null, etat: null, place: null, reponse: null, le: "2027-03-08", par: "Bruno TEST", mien: true, commande_par: null, ...plus });
const machine = (plus: Partial<Machine>): Machine => ({ id: "e1", nom: "Découpe CNC", metier_id: 4, emplacement: null, contact: null, etat: "marche", etat_note: null, etat_le: null, etat_par: null, retour_le: null, entretien_jours: null, entretien_quoi: null, entretien_le: null, prochain: null, sur_autorisation: true, ...plus });
const semaine = (plus: Partial<Semaine>): Semaine => ({ lundi: "2027-03-08", aujourdhui: "2027-03-08", moi: jour().moi, metiers: [], chantiers: [], feries: [], equipe: [], poses: [], permanents: { "1": 3 }, renforts: [], ...plus });

const sec = (s: string) => s.replace(/\u00a0/g, " ");
describe("les mots", () => {
  it("nomme un chantier sans répéter son numéro", () => { expect(titreChantier({ numero: "7018", nom: "7018_KIOSQUE_ROND" })).toBe("7018 KIOSQUE ROND"); expect(titreChantier({ numero: "7018", nom: "Kiosque" })).toBe("7018 Kiosque"); });
  it("dit quand ça part", () => {
    expect(departTexte({ depart: null, ouvres: null, heure: null }, "2027-03-08")).toBe("sans date"); expect(sec(departTexte({ depart: "2027-03-08", ouvres: 0, heure: "07:30" }, "2027-03-08"))).toBe("part aujourd'hui à 7 h 30");
    expect(sec(departTexte({ depart: "2027-03-09", ouvres: 1, heure: "10:00" }, "2027-03-08"))).toBe("part demain à 10 h"); expect(departTexte({ depart: "2027-03-16", ouvres: 6, heure: "10:00" }, "2027-03-08")).toBe("part mardi 16/03"); expect(departTexte({ depart: "2027-02-23", ouvres: -9, heure: null }, "2027-03-08")).toBe("devait partir le 23/02");
  });
  it("lit une heure", () => expect([heureLue("05:15"), heureLue("10:00"), heureLue("00:30")].map(sec)).toEqual(["5 h 15", "10 h", "0 h 30"]));
  it("compte les jours de travail", () => { expect(joursOuvres("2027-03-26", "2027-03-31", ["2027-03-29"])).toEqual(["2027-03-26", "2027-03-30", "2027-03-31"]); expect(joursOuvres("2027-03-10", "2027-03-08")).toEqual([]); });
});
describe("l'urgence", () => {
  const p = (o: number | null, f = 0) => ch("1", o, o === null ? null : "2027-03-10", [met(1, 5, f)]);
  it("regarde le délai et ce qui reste", () => expect([p(2), p(2, 5), p(5), p(6), p(null), p(-1)].map((c) => urgence(c, [1]))).toEqual(["rouge", "calme", "orange", "calme", "sans_date", "passe"]));
  it("ne s'alarme pas pour un métier qui n'est pas le mien", () => expect(urgence(ch("1", 1, "2027-03-09", [met(3, 5, 0)]), [1])).toBe("calme"));
  it("compte un chantier sans pièces d'après son devis", () => expect(urgence(ch("1", 1, "2027-03-09", [met(1, null, null)], { source: "devis" }), [1])).toBe("rouge"));
  it("range : ce qui part, puis sans date, puis ce qui est passé", () => expect([ch("4", null, null, []), ch("3", -2, "2027-03-04", []), ch("2", 9, "2027-03-19", []), ch("1", 0, "2027-03-08", [])].sort(parUrgence).map((c) => c.numero)).toEqual(["1", "2", "4", "3"]));
  it("met devant ce qui passe devant, sauf s'il est déjà parti", () => expect([ch("1", 0, "2027-03-08", []), ch("2", 9, "2027-03-19", [], { priorite: true }), ch("3", -2, "2027-03-04", [], { priorite: true })].sort(parUrgence).map((c) => c.numero)).toEqual(["2", "1", "3"]));
  it("choisit les métiers", () => { const moi = jour().moi; expect(metiersVus(moi, null)).toEqual([1]); expect(metiersVus(moi, 3)).toEqual([3]); expect(metiersVus(moi, "tous")).toHaveLength(6); expect(metiersVus({ ...moi, metiers: [] }, null)).toHaveLength(6); });
});
describe("à régler", () => {
  it("ne laisse pas la ponctuation seule à la ligne", () => expect(insec("7018 : « Poteau » ?")).toBe("7018\u00a0: «\u00a0Poteau\u00a0»\u00a0?"));
  it("met devant ce qui part et n'est pas fini", () => {
    const r = aRegler(jour({ chantiers: [ch("7018", 6, "2027-03-16", [met(1, 31, 0)]), ch("7043", 2, "2027-03-10", [met(1, 5, 2), met(3, 8, 0)])], machines: [machine({ metier_id: 1, etat: "arret", etat_note: "Broche" })] }), [1]);
    expect(r.map((x) => x.cle)).toEqual(["de-id-7043", "mc-e1"]); expect(r[0]!.phrase).toBe("7043 KIOSQUE ROND part mercredi 10/03 : reste 3 pièces"); expect(r[1]!.detail).toBe("Broche, pas de date de retour");
  });
  it("demande le contrôle quand tout est fini", () => {
    const c = ch("7043", 1, "2027-03-09", [met(1, 5, 5)]); expect(aRegler(jour({ chantiers: [c] }), [1])[0]!.phrase).toContain("contrôle avant départ à faire");
    expect(aRegler(jour({ chantiers: [{ ...c, controle: { resultat: "bon", le: "2027-03-08", par: null, note: null, points: [] } }] }), [1])).toEqual([]);
    expect(aRegler(jour({ chantiers: [{ ...c, controle: { resultat: "a_reprendre", le: "2027-03-08", par: null, note: null, points: [{ texte: "Peinture sèche", etat: "a_reprendre" }] } }] }), [1])[0]!.detail).toBe("peinture sèche");
  });
  it("demande une date une seule fois par semaine", () => {
    const c = ch("7016", null, null, [met(1, 5, 0)]); expect(aRegler(jour({ chantiers: [c] }), [1])[0]!.faire.type).toBe("date");
    expect(aRegler(jour({ chantiers: [{ ...c, date_demandee_le: "2027-03-05" }] }), [1])).toEqual([]); expect(aRegler(jour({ chantiers: [{ ...c, date_demandee_le: "2027-03-01" }] }), [1])[0]!.detail).toBe("déjà demandée le 01/03");
  });
  it("propose de lancer, pas si le travail a commencé", () => {
    const c = ch("7015", 12, "2027-03-24", [met(1, 5, 0)], { lance_le: null }); expect(aRegler(jour({ chantiers: [c] }), [1])[0]!.faire.type).toBe("lancer"); expect(aRegler(jour({ chantiers: [{ ...c, metiers: [met(1, 5, 1)] }] }), [1])).toEqual([]);
  });
  it("montre le bouton de commande seulement à qui commande", () => {
    const j = jour({ matieres: [matiere({ bloque: true })] }); expect(aRegler(j, [1])[0]!.faire.type).toBe("recevoir"); expect(aRegler({ ...j, moi: { ...j.moi, commander: true } }, [1])[0]!.faire.type).toBe("commander"); expect(aRegler(j, [1])[0]!.detail).toBe("6 plaques, ça bloque le travail, pas encore commandé");
    expect(aRegler(jour({ matieres: [matiere({ statut: "commande", promis_le: "2027-03-05" })] }), [1])[0]!.phrase).toBe("Contreplaqué (7018) : devait arriver le 05/03"); expect(aRegler(jour({ matieres: [matiere({ metier_id: 3, mien: false })] }), [1])).toEqual([]);
  });
  it("signale les personnes sans travail et les absents prévus, jamais la raison", () => {
    const r = aRegler(jour({ equipe: [pers("Bruno", 1), pers("Malo", 1, { apprenti: true }), pers("Rose", 1, { permanent: false }), pers("Élise", 1, { absent: true, travail: [{ affaire_id: "x", metier_id: 1, numero: "7016" }] }), pers("Jade", 3), pers("Omar", 1, { terrain: { numero: "7043", nom: "x", etape: "montage" } })] }), [1]);
    expect(r.map((x) => x.phrase)).toEqual(["Absent aujourd'hui : Élise, prévu sur 7016", "Rien de prévu aujourd'hui pour Bruno et Malo"]); expect(r[0]!.faire.type).toBe("remplacer");
  });
  it("compte au lieu de réciter tous les prénoms", () => {
    const n = (k: number) => aRegler(jour({ equipe: ["Ada", "Bo", "Cid", "Dom", "Eva", "Flo", "Gil"].slice(0, k).map((x) => pers(x, 1)) }), [1])[0]!;
    expect([n(4).phrase, n(4).detail]).toEqual(["Rien de prévu aujourd'hui pour Ada, Bo, Cid et Dom", undefined]); expect([n(5).phrase, n(5).detail]).toEqual(["Rien de prévu aujourd'hui pour 5 personnes", "Ada, Bo, Cid, Dom et Eva"]); expect(n(7).detail).toBe("Ada, Bo, Cid, Dom et 3 autres");
  });
  it("dit au chef que sa question a une réponse", () => {
    const b: Bloquee = { id: "b1", affaire_id: "id-7015", numero: "7015", chantier: "Vitrines", piece_id: "x", piece: "Vitrine", code: null, motif: "plan_manquant_illisible", note: "La teinte", le: "2027-03-08T08:00:00", par: "Bruno TEST", mien: true, reponse: null, traite_le: null, traite_par: null, metiers: [1] };
    expect(aRegler(jour({ bloquees: [b] }), [1])[0]).toMatchObject({ ton: "rouge", phrase: "7015, « Vitrine » bloquée : plan manquant ou illisible", detail: "La teinte. Signalé par Bruno le 08/03" }); expect(aRegler(jour({ bloquees: [{ ...b, traite_le: "2027-03-08", traite_par: "Tom GARNIER", reponse: "RAL 9010" }] }), [1])[0]).toMatchObject({ ton: "info", phrase: "7015, « Vitrine » débloquée par Tom", detail: "RAL 9010" });
    expect(aRegler(jour({ bloquees: [{ ...b, note: "1 m ou 1 m 10 ?" }] }), [1])[0]!.detail).toBe("1 m ou 1 m 10 ? Signalé par Bruno le 08/03");
  });
  it("ne dit rien des équipes un autre jour", () => expect(aRegler(jour({ jour: "2027-03-09", equipe: [pers("Bruno", 1)] }), [1])).toEqual([]));
});
describe("comme hier", () => {
  const avant = [{ affaire_id: "id-7018", metier_id: 1, numero: "7018", jour: "2027-03-05" }];
  it("reprend la veille pour ceux qui n'ont rien", () => {
    const j = jour({ chantiers: [ch("7018", 6, "2027-03-16", [])], equipe: [pers("Bruno", 1, { avant }), pers("Malo", 1, { avant }), pers("Élise", 1, { avant, absent: true }), pers("Rose", 1, { avant, travail: [{ affaire_id: "y", metier_id: 1, numero: "7016" }] }), pers("Jade", 3, { avant: [{ ...avant[0]!, metier_id: 3 }] })] });
    expect(commeHier(j, [1])).toEqual([{ geste: "travail", affaire_id: "id-7018", metier_id: 1, personnes: [{ id: "p-Bruno", origine: "employe" }, { id: "p-Malo", origine: "employe" }], jours: ["2027-03-08"] }]);
  });
  it("oublie un chantier parti ou fermé", () => { expect(commeHier(jour({ chantiers: [ch("7018", -1, "2027-03-05", [])], equipe: [pers("Bruno", 1, { avant })] }), [1])).toEqual([]); expect(commeHier(jour({ equipe: [pers("Bruno", 1, { avant })] }), [1])).toEqual([]); });
});
describe("la charge", () => {
  it("étale les heures jusqu'au départ, en jours de huit heures", () => {
    const { charges } = chargeParSemaine(semaine({ chantiers: [ch("7018", 9, "2027-03-19", [met(1, 5, 0, { reste: 160 })])] }), [1]), s = charges.map((c) => c.besoin);
    expect(Math.round(s.reduce((a, b) => a + b, 0))).toBe(20); expect(s[0]).toBeGreaterThan(0); expect(charges[0]!.equipe).toBe(15); expect(charges[0]!.chantiers[0]!.numero).toBe("7018");
  });
  it("suit la période posée au planning", () => { const { charges } = chargeParSemaine(semaine({ chantiers: [ch("7018", 9, "2027-03-19", [met(1, 5, 0, { reste: 80, debut: "2027-03-15", fin: "2027-03-18" })])] }), [1]); expect(charges.map((c) => c.besoin).slice(0, 3)).toEqual([0, 10, 0]); });
  it("met la peinture à la fin et le numérique au début", () => {
    const c = ch("7018", 14, "2027-03-26", [met(4, 5, 0, { reste: 80 }), met(3, 5, 0, { reste: 80 })]), { charges } = chargeParSemaine(semaine({ chantiers: [c], permanents: { "3": 2, "4": 1 } }), [3, 4]), de = (m: number) => charges.filter((x) => x.metier_id === m).map((x) => x.besoin);
    expect(de(4)[0]).toBeGreaterThan(de(4)[2]!); expect(de(3)[0]).toBeLessThan(de(3)[2]!);
  });
  it("met à part ce qui n'a pas de date, oublie ce qui est passé", () => { const r = chargeParSemaine(semaine({ chantiers: [ch("7016", null, null, [met(1, 5, 0, { reste: 80 })]), ch("7014", -3, "2027-03-03", [met(1, 5, 0)])] }), [1]); expect(r.sansDate).toEqual([{ metier_id: 1, jours: 10, numeros: ["7016"] }]); expect(r.charges.every((c) => c.besoin === 0)).toBe(true); });
  it("compte les personnes qui manquent", () => { const c = (besoin: number, equipe: number) => ({ metier_id: 1, lundi: "2027-03-08", besoin, equipe, chantiers: [] }); expect([c(23, 15), c(15.4, 15), c(16, 15), c(10, 15)].map((x) => manqueSemaine(x))).toEqual([2, 0, 1, 0]); });
  it("compte un renfort trouvé, une seule fois", () => { const r = (statut: "demande" | "trouve") => ({ id: "r1", metier_id: 1, nombre: 1, du: "2027-03-10", au: "2027-03-16", affaire: null, note: null, statut, reponse: null, par: null, mien: false, le: "2027-03-08" }), eq = (x: Partial<Semaine>) => chargeParSemaine(semaine(x), [1]).charges.map((c) => c.equipe), sans = eq({}); expect(eq({ renforts: [r("demande")] })).toEqual(sans); expect(eq({ renforts: [r("trouve")] }).map((v, i) => v - sans[i]!)).toEqual([3, 2, 0, 0, 0, 0]); expect(eq({ renforts: [r("trouve")], poses: [{ metier_id: 1, lundi: "2027-03-08", jours: sans[0]! + 3 }] })[0]).toBe(sans[0]! + 3); });
  it("tient compte des renforts déjà posés et de la semaine entamée", () => { expect(chargeParSemaine(semaine({ poses: [{ metier_id: 1, lundi: "2027-03-08", jours: 19 }] }), [1]).charges[0]!.equipe).toBe(19); expect(chargeParSemaine(semaine({ aujourdhui: "2027-03-11" }), [1]).charges[0]!.equipe).toBe(6); });
});
describe("le point du matin", () => {
  it("se lit d'une traite, sans motif d'absence ni heure de devis", () => {
    const t = pointDuMatin(jour({ chantiers: [ch("7018", 2, "2027-03-10", [met(1, 31, 4, { pretes: 5 })])], equipe: [pers("Bruno", 1, { travail: [{ affaire_id: "id-7018", metier_id: 1, numero: "7018" }] }), pers("Malo", 1, { travail: [{ affaire_id: "id-7018", metier_id: 1, numero: "7018" }] }), pers("Élise", 1, { absent: true })], matieres: [matiere({ statut: "commande", promis_le: "2027-03-09" })], machines: [machine({ etat: "arret", retour_le: "2027-03-10" })] }), [1]);
    expect(t).toBe("Lundi 08/03, atelier\nMenuiserie : Bruno et Malo sur 7018 KIOSQUE ROND\nCe qui presse : 7018 KIOSQUE ROND part mercredi 10/03, reste 27 pièces\nOn attend : Contreplaqué (7018) demain\nÀ savoir : Découpe CNC à l'arrêt, retour mercredi 10/03\nAbsents : Élise"); expect(t).not.toMatch(/ 40 ?h|devis|malad/i);
  });
});
describe("le bilan et les contrôles", () => {
  const m = (devis: number, faites: number | null) => verdict({ metier_id: 1, devis, faites, avis: null, note: null, par: null });
  it("ne juge pas sans heures", () => expect([m(100, null), m(100, 20), m(100, 105), m(100, 130), m(100, 60)]).toEqual([null, null, "juste", "court", "long"]));
  it("compte les points sans réponse", () => expect(pointsManquants([{ etat: "bon" }, {}, { etat: "sans_objet" }, {}])).toBe(2));
  it("montre ce qui est prêt, sans les chantiers passés", () => expect(arriveChezMoi([ch("2", 9, "2027-03-19", [met(1, 5, 0, { pretes: 3 })]), ch("1", 2, "2027-03-10", [met(1, 5, 1, { pretes: 4 }), met(3, 5, 0, { pretes: 1 })]), ch("3", -1, "2027-03-05", [met(1, 5, 0, { pretes: 5 })])], [1]).map((a) => [a.chantier.numero, a.pretes, a.reste])).toEqual([["1", 4, 4], ["2", 3, 5]]));
});
