// @vitest-environment happy-dom
// Interrupteur, envois et copies vus de l'appareil, avec une base et un stockage inventés.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { coffreMemoire, definirCoffre, effacerLectures, garderLecture, lireLecture, DUREE_LECTURES } from "../coffre";
import { CLE_MEMOIRE, compteGarde, lireOuverture, majCompte, majTelephone, debutJeton } from "../etat";
import { avantDeconnexion, envoyerElement, fileDe, noter, oublierFiles, synchroniser, tousLesEnvois, RETIRE } from "../envois";
import { nettoyerJourEquipe, nettoyerPlanning, nettoyerSemaine, planningAujourdhui, semaineAujourdhui } from "../nettoyer";
import { autorise } from "../installation";
import { adaptateurHorsLigne } from "../adaptateur";
import { sessionGardee } from "../session";
import { ecrireJeton } from "../jeton";

type Rep = { data?: unknown; error?: { message: string; code?: string } | null; status?: number };
const base = vi.hoisted(() => ({
  rpc: vi.fn(),
  session: null as null | { user: { id: string } },
  appels: [] as [string, Record<string, unknown>][],
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (n: string, a: Record<string, unknown>) => {
      base.appels.push([n, a ?? {}]);
      return Promise.resolve(base.rpc(n, a));
    },
    auth: { getSession: async () => ({ data: { session: base.session } }) },
  },
}));

const panne: Rep = { data: null, error: { message: "TypeError: Failed to fetch" }, status: 0 };
const reseau = (ok: boolean) => Object.defineProperty(navigator, "onLine", { value: ok, configurable: true });
const NINA = { qui: "c:nina", nom: "Nina" };
const saisie = (jour = "2027-01-11") => ({
  genre: "moi" as const,
  jour,
  lignes: [{ affaire_id: "a1", debut: "08:00", fin: "17:00", pause: 60 }],
  repas: false,
  mot: "",
  brouillon: { lignes: [], repas: false, mot: "" },
});
const ok = (vu = "v2"): Rep => ({ data: { vu, semaine: { jours: [{ jour: "2027-01-11", vu, lignes: [] }] } }, error: null });
let coffre = coffreMemoire();

beforeEach(() => {
  coffre = coffreMemoire();
  definirCoffre(coffre);
  oublierFiles();
  localStorage.clear();
  base.appels.length = 0;
  base.session = { user: { id: "nina" } };
  base.rpc.mockReset();
  window.confirm = vi.fn(() => true);
  reseau(true);
});
afterEach(() => {
  definirCoffre(null);
  reseau(true);
});

describe("Interrupteur", () => {
  it("SQL absent ou refus de la base : fermé, rien n'est écrit sur l'appareil", async () => {
    base.rpc.mockReturnValue({ data: null, error: { code: "PGRST202", message: "Could not find the function" }, status: 404 });
    expect(await lireOuverture("nina")).toBe(false);
    expect(localStorage.getItem(CLE_MEMOIRE)).toBeNull();
  });
  it("sans réponse, le dernier état lu ; une erreur de la base referme", async () => {
    base.rpc.mockReturnValue({ data: { ouvert: true }, error: null });
    expect(await lireOuverture("nina")).toBe(true);
    base.rpc.mockReturnValue(panne);
    expect(await lireOuverture("nina")).toBe(true);
    reseau(false);
    expect(await lireOuverture("nina")).toBe(true);
    reseau(true);
    base.rpc.mockReturnValue({ data: null, error: { code: "42501", message: "non" }, status: 403 });
    expect(await lireOuverture("nina")).toBe(false);
    expect(compteGarde("nina")?.ouvert).toBe(false);
  });
});

describe("Envois", () => {
  it("sans réseau : gardé avec sa clé ; au retour, part une seule fois avec la même clé et la version vue", async () => {
    reseau(false);
    expect(await noter(NINA, "moi:2027-01-11", saisie(), "v1")).toEqual({ etat: "garde", nonConfirme: false });
    expect(base.appels).toHaveLength(0);
    const [x] = await fileDe(NINA).liste();
    expect(x!.cle).toMatch(/^[0-9a-f-]{36}$/);
    reseau(true);
    base.rpc.mockReturnValue(ok());
    await synchroniser({ maintenant: true });
    expect(base.appels).toEqual([["heures_moi_envoyer", expect.objectContaining({ _cle: x!.cle, _vu: "v1", _jour: "2027-01-11" })]]);
    expect(await tousLesEnvois()).toEqual([]);
  });
  it("coupure après l'envoi, avant la réponse : « non confirmé », puis la même clé repart ; la correction attend derrière", async () => {
    base.rpc.mockReturnValue(panne);
    expect(await noter(NINA, "moi:2027-01-11", saisie(), "v1")).toEqual({ etat: "garde", nonConfirme: true });
    const premiere = (await fileDe(NINA).liste())[0]!.cle;
    const corrige = { ...saisie(), mot: "corrigé" };
    await noter(NINA, "moi:2027-01-11", corrige, "v1");
    expect((await fileDe(NINA).liste()).map((y) => y.apres)).toEqual([undefined, premiere]);
    base.appels.length = 0;
    base.rpc.mockImplementation((_n: string, a: { _cle: string }) => (a._cle === premiere ? ok("v2") : ok("v3")));
    await synchroniser({ maintenant: true });
    expect(base.appels.map(([, a]) => [a["_cle"] === premiere, a["_vu"]])).toEqual([
      [true, "v1"],
      [false, "v2"],
    ]);
  });
  it("téléphone éteint pendant un envoi : la même clé repart à la réouverture", async () => {
    reseau(false);
    await noter(NINA, "moi:2027-01-11", saisie(), "v1");
    const [x] = await fileDe(NINA).liste();
    await coffre.ecrire("envois", { id: "c:nina", qui: "c:nina", nom: "Nina", texte: JSON.stringify([{ ...x, etat: "envoi", essais: 1 }]) } as never);
    oublierFiles();
    reseau(true);
    base.rpc.mockReturnValue(ok());
    await synchroniser({ maintenant: true });
    expect(base.appels[0]![1]["_cle"]).toBe(x!.cle);
  });
  it("stockage plein : dit tout de suite, rien n'est gardé ni envoyé", async () => {
    coffre.plein = true;
    expect(await noter(NINA, "moi:2027-01-11", saisie(), "v1")).toEqual({ etat: "impossible" });
    expect(base.appels).toHaveLength(0);
  });
  it("refus de la base, mot pour mot ; conflit : les deux versions ; trop d'appels : on attend", async () => {
    base.rpc.mockReturnValue({ data: null, error: { code: "22023", message: "Le mois de janvier est arrêté : la RH doit le rouvrir." }, status: 400 });
    expect(await noter(NINA, "moi:2027-01-11", saisie(), "v1")).toEqual({ etat: "refus", raison: "Le mois de janvier est arrêté : la RH doit le rouvrir." });
    base.rpc.mockReturnValue({ data: { conflit: true, vu: "v9", leur: { par: "Karim", le: "2027-01-11T14:00:00Z" }, semaine: { jours: [{ jour: "2027-01-12", lignes: [] }] } }, error: null });
    expect(await noter(NINA, "moi:2027-01-12", saisie("2027-01-12"), "v1")).toEqual({ etat: "conflit" });
    const c = (await fileDe(NINA).liste()).find((y) => y.etat === "conflit")!;
    expect(c.leur).toMatchObject({ par: "Karim", v: "v9" });
    base.rpc.mockReturnValue({ data: null, error: { code: "P0001", message: "Trop de tentatives, réessayez dans quelques minutes." }, status: 400 });
    expect(await noter(NINA, "moi:2027-01-13", saisie("2027-01-13"), "v1")).toEqual({ etat: "garde", nonConfirme: true });
  });
  it("une autre personne connectée : la file de Nina attend, rien ne part", async () => {
    reseau(false);
    await noter(NINA, "moi:2027-01-11", saisie(), "v1");
    reseau(true);
    base.session = { user: { id: "karim" } };
    await synchroniser({ maintenant: true });
    expect(base.appels).toHaveLength(0);
    expect((await tousLesEnvois())[0]!.nom).toBe("Nina");
  });
  it("SQL retiré avec des saisies en attente : rien ne part sans clé, la personne décide", async () => {
    // La journée a pu changer entre-temps : l'ancienne façon d'envoyer l'écraserait sans le dire.
    base.rpc.mockImplementation((_n: string, a: Record<string, unknown>) =>
      "_cle" in a ? { data: null, error: { code: "PGRST202", message: "Could not find" }, status: 404 } : ok(),
    );
    reseau(false);
    expect((await noter(NINA, "moi:2027-01-11", saisie(), "v1")).etat).toBe("garde");
    reseau(true);
    await synchroniser({ maintenant: true });
    await synchroniser({ maintenant: true });
    const envois = base.appels.filter(([n]) => n === "heures_moi_envoyer");
    expect(envois).toHaveLength(1);
    expect(envois[0]![1]).toHaveProperty("_cle");
    const reste = await fileDe(NINA).liste();
    expect(reste).toHaveLength(1);
    expect(reste[0]).toMatchObject({ etat: "refuse", raison: RETIRE });
  });
  it("interrupteur refermé : la journée renvoyée à la main remplace la saisie refusée gardée", async () => {
    localStorage.setItem(CLE_MEMOIRE, JSON.stringify({ actif: false, comptes: {} }));
    base.rpc.mockReturnValue({ data: null, error: { message: "Le mois est arrêté", code: "P0001" }, status: 400 });
    expect((await noter(NINA, "moi:2027-01-11", saisie(), "v1")).etat).toBe("refus");
    const envoyer = vi.fn(async () => ({}) as never);
    const ad = adaptateurHorsLigne({ envoyer } as never, NINA, async () => false);
    await ad.noter!("2027-01-11", "v1", saisie());
    expect(envoyer).toHaveBeenCalledTimes(1);
    expect(await fileDe(NINA).liste()).toHaveLength(0);
  });
  it("accès fermé pour un téléphone : la phrase, et les lectures s'effacent", async () => {
    const jeton = "c".repeat(64);
    ecrireJeton(jeton);
    majTelephone({ jeton: debutJeton(jeton), fiche: "f1", prenom: "Nina", ouvert: true });
    await garderLecture("t:f1", "planning", { x: 1 });
    base.rpc.mockReturnValue({ data: { acces: "refuse" }, error: null });
    const r = await envoyerElement("t:f1", { cle: "k", type: "heures", cible: "moi:j", donnees: saisie(), version: "v1", le: 0, essais: 1, etat: "envoi" });
    expect(r).toEqual({ refus: "Cet accès a été fermé. Montre cette saisie à ton chef." });
    expect(base.appels[0]![0]).toBe("heures_public_envoyer");
    expect(await lireLecture("t:f1", "planning")).toBeNull();
  });
  it("déconnexion avec des saisies en attente : prévient, garde les envois, efface les lectures", async () => {
    majCompte("nina", { ouvert: true });
    reseau(false);
    await noter(NINA, "moi:2027-01-11", saisie(), "v1");
    await noter(NINA, "moi:2027-01-10", saisie("2027-01-10"), "v1");
    await garderLecture("c:nina", "planning", {});
    const confirme = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    expect(await avantDeconnexion("nina")).toBe(false);
    expect(confirme.mock.calls[0]![0]).toMatch(/^2 saisies ne sont pas parties\./);
    expect(await lireLecture("c:nina", "planning")).not.toBeNull();
    expect(await avantDeconnexion("nina")).toBe(true);
    expect(await lireLecture("c:nina", "planning")).toBeNull();
    expect((await tousLesEnvois())[0]!.elements).toHaveLength(2);
    confirme.mockRestore();
  });
  it("interrupteur jamais ouvert : la déconnexion ne demande rien", async () => {
    const confirme = vi.spyOn(window, "confirm");
    expect(await avantDeconnexion("nina")).toBe(true);
    expect(confirme).not.toHaveBeenCalled();
    confirme.mockRestore();
  });
});

describe("Copies", () => {
  it("effacées après sept jours, ou au changement de compte", async () => {
    await garderLecture("c:nina", "planning", 1, Date.now() - DUREE_LECTURES - 1);
    expect(await lireLecture("c:nina", "planning")).toBeNull();
    await garderLecture("c:nina", "planning", 1);
    await garderLecture("c:karim", "planning", 2);
    await effacerLectures({ sauf: "c:karim" });
    expect(await lireLecture("c:nina", "planning")).toBeNull();
    expect(await lireLecture("c:karim", "planning")).not.toBeNull();
  });
  it("jamais un taux, un téléphone de collègue ni la raison d'une absence", () => {
    const equipe = nettoyerJourEquipe({
      jour: "2027-01-11", aujourdhui: "2027-01-11", total: true, arrete: false,
      renforts: { ecrit: true, lignes: [], societes: [], metiers: [], mon_metier: null },
      lignes: [{ code: "maladie", personne: "Nina", taux_horaire_brut: 12, telephone: "0611111111" }, { code: "autre" }, { code: "conge" }],
    } as never);
    expect(JSON.stringify(equipe)).not.toMatch(/maladie|autre|taux|0611111111|renforts/);
    expect(equipe.lignes.map((l) => l.code)).toEqual(["absent", "absent", "conge"]);
    const semaine = nettoyerSemaine({
      lundi: "2027-01-11", aujourdhui: "2027-01-11", total: 0,
      jours: [{ jour: "2027-01-11", ferme: false, repas_non_fourni: false, mot: null, envoye_le: "x", lignes: [{ code: "maladie" }], prevu: [{ code: "maladie" }] }],
    } as never);
    expect(JSON.stringify(semaine)).not.toMatch(/maladie/);
    expect((semaine.jours[0] as { masque?: boolean }).masque).toBe(true);
    const planning = nettoyerPlanning({ jours: [{ jour: "2027-01-11", absence: { code: "maladie" }, missions: [{ contact: { nom: "Régie", tel: "0102030405" } }] }] } as never);
    expect(planning.jours[0]!.absence!.code).toBe("absent");
    // Le contact du site reste : c'est à lui qu'on appelle.
    expect(JSON.stringify(planning)).toContain("0102030405");
  });
  it("lundi matin sans réseau : aujourd'hui vient du téléphone, la semaine suivante est là", () => {
    const s = semaineAujourdhui(
      { lundi: "2027-01-18", aujourdhui: "2027-01-15", total: 0, jours: [{ jour: "2027-01-18", ferme: true, lignes: [], prevu: [] }, { jour: "2027-01-19", ferme: true, lignes: [], prevu: [] }] } as never,
      "2027-01-18",
    );
    expect(s.aujourdhui).toBe("2027-01-18");
    expect(s.jours.map((j) => j.ferme)).toEqual([false, true]);
    const p = planningAujourdhui({ du: "2027-01-11", aujourdhui: "2027-01-15", jours: [] } as never, "2027-01-18");
    expect(p).toMatchObject({ du: "2027-01-18", aujourdhui: "2027-01-18", suiteNonLue: true });
  });
});

describe("Où le service worker s'inscrit", () => {
  const lieu = (hostname: string, search = "") => ({ hostname, search });
  it("le site publié seulement ; jamais l'aperçu, le développement, un cadre ou ?sw=off", () => {
    expect(autorise(lieu("staffing.setup.paris"), true, false)).toBe(true);
    expect(autorise(lieu("staffer-pro.lovable.app"), true, false)).toBe(true);
    for (const h of ["id-preview--646285ee-aca4-406c-aa78-a85235d7e6e0.lovable.app", "preview--staffer-pro.lovable.app", "x.lovableproject.com", "project--646285ee-dev.lovable.app"])
      expect(autorise(lieu(h), true, false), h).toBe(false);
    expect(autorise(lieu("staffing.setup.paris"), false, false)).toBe(false);
    expect(autorise(lieu("staffing.setup.paris"), true, true)).toBe(false);
    expect(autorise(lieu("staffing.setup.paris", "?sw=off"), true, false)).toBe(false);
  });
  it("la session gardée par le navigateur donne le compte", () => {
    expect(sessionGardee()).toBeNull();
    localStorage.setItem("sb-abc-auth-token", JSON.stringify({ user: { id: "nina" }, expires_at: 0 }));
    expect(sessionGardee()?.id).toBe("nina");
  });
});

describe("« J'ai vu » sans réseau (lot 2.33)", () => {
  const bouge = { genre: "nouveau" as const, avant: null, apres: { jour: "2027-01-07", cle: "e1", affaire_id: "c1" }, numero: "6101", nom: "Plateau" };
  const pageLue = { acces: "ouvert", mode: "reponse", changements: [bouge], etapes: {}, conge: false, aujourdhui: "2027-01-05", demandes: [] };
  const api = { lire: vi.fn(async () => pageLue), vu: vi.fn(), repondre: vi.fn(), demander: vi.fn(), retirer: vi.fn() };

  it("attend dans la file, se tait à l'écran, puis part une seule fois avec sa clé", async () => {
    const ad = adaptateurHorsLigne({ repond: api } as never, NINA, async () => true);
    reseau(false);
    expect(await ad.repond!.vu([bouge])).toBeNull();
    expect(api.vu).not.toHaveBeenCalled();
    const [x] = await fileDe(NINA).liste();
    expect(x).toMatchObject({ type: "vu", etat: "attente" });
    // Tant qu'il attend, la lecture ne le réannonce pas.
    reseau(true);
    base.rpc.mockReturnValue(panne);
    expect((await ad.repond!.lire()).changements).toEqual([]);
    base.rpc.mockReturnValue({ data: { acces: "ouvert" }, error: null });
    base.appels.length = 0;
    await synchroniser({ maintenant: true });
    await synchroniser({ maintenant: true });
    expect(base.appels).toEqual([["repond_moi_vu", { _changements: [bouge], _cle: x!.cle }]]);
    expect(await fileDe(NINA).liste()).toEqual([]);
  });
  it("interrupteur hors ligne fermé : il part directement, sans rien garder", async () => {
    const vu = vi.fn(async () => pageLue);
    const ad = adaptateurHorsLigne({ repond: { ...api, vu } } as never, NINA, async () => false);
    await ad.repond!.vu([bouge]);
    expect(vu).toHaveBeenCalledWith([bouge]);
    expect(await fileDe(NINA).liste()).toEqual([]);
  });
});
