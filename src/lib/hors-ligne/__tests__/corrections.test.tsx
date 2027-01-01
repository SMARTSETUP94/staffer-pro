// @vitest-environment happy-dom
// Les quatre corrections après essais : lire d'avance, le prénom, les créneaux qui se chevauchent, « Abandonner ».
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { creneauxSeChevauchent, type SemainePerso } from "@/lib/heures-equipe";
import { MesHeures } from "@/components/heures/MesHeures";
import type { AdaptateurHeures } from "@/components/heures/adaptateurs-heures";
import { ErreurHeures } from "@/components/heures/adaptateurs-heures";
import { HorsLigne } from "@/components/hors-ligne/HorsLigne";
import { proprioCompte } from "@/components/hors-ligne/useCompteHorsLigne";
import { adaptateurHorsLigne, FRAICHEUR } from "../adaptateur";
import { abonnerLecture, signalerLecture } from "../bulletin";
import { coffreMemoire, definirCoffre, garderLecture, lireLecture } from "../coffre";
import { compteGarde, majCompte } from "../etat";
import { fileDe, oublierFiles, tousLesEnvois, type ElementEnvoi } from "../envois";
import { lireAvecCopie, ouvrirCopieEquipe } from "../equipe";

const base = vi.hoisted(() => ({ session: null as null | { user: { id: string } } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    // La base ne répond pas : les saisies attendent.
    rpc: () => Promise.resolve({ data: null, error: { message: "TypeError: Failed to fetch" }, status: 0 }),
    auth: { getSession: async () => ({ data: { session: base.session } }) },
  },
}));

const reseau = (ok: boolean) => Object.defineProperty(navigator, "onLine", { value: ok, configurable: true });
const AUJOURDHUI = "2027-01-05";
const JOURS = ["04", "05", "06", "07", "08", "09", "10"].map((j) => `2027-01-${j}`);
const affaire = { id: "a1", numero: "7014", nom: "Plateau" };
const semaine = (lundi = JOURS[0]!, fin = "17:00"): SemainePerso => ({
  lundi,
  aujourdhui: AUJOURDHUI,
  total: 0,
  jours: JOURS.map((_, i) => {
    const jour = new Date(Date.parse(`${lundi}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);
    return {
      jour,
      ferme: jour > AUJOURDHUI,
      repas_non_fourni: false,
      mot: null,
      envoye_le: null,
      lignes: [],
      prevu: [{ affaire, code: null, lieu: "atelier", etape: null, chef: null, debut: "08:00", fin, pause: 60, heures: 8, sur: true }],
    };
  }),
});
const planning = { du: JOURS[0]!, aujourdhui: AUJOURDHUI, lu_le: "2027-01-05T07:00:00Z", jours: [{ jour: AUJOURDHUI, absence: { code: "maladie" }, missions: [] }] };

function fausseBase() {
  return {
    cle: "compte-nina",
    charger: vi.fn(async (jour?: string) => ({ prenom: "Nina", semaine: semaine(jour ?? JOURS[0]!) })),
    envoyer: vi.fn(async () => semaine()),
    chantiers: vi.fn(async () => [affaire]),
    contexte: vi.fn(async () => ({ lieu: "atelier" as const, manques: [] })),
    planning: vi.fn(async () => planning as never),
  } satisfies AdaptateurHeures;
}
const appels = (b: ReturnType<typeof fausseBase>) =>
  b.charger.mock.calls.length + b.planning.mock.calls.length + b.chantiers.mock.calls.length + b.contexte.mock.calls.length;
const NINA = { qui: "c:nina", nom: "Nina" };
const saisie = (lignes: { debut: string; fin: string }[]) => ({
  lignes: lignes.map((l, i) => ({ affaire_id: `a${i}`, ...l, pause: 0 })),
  repas: false,
  mot: "",
  brouillon: { lignes: [], repas: false, mot: "" },
});

beforeEach(() => {
  definirCoffre(coffreMemoire());
  oublierFiles();
  localStorage.clear();
  sessionStorage.clear();
  base.session = { user: { id: "nina" } };
  reseau(true);
  signalerLecture(null);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${AUJOURDHUI}T08:00:00+01:00`));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  ouvrirCopieEquipe(null);
  definirCoffre(null);
  reseau(true);
});

describe("1. Lire d'avance", () => {
  const ouvert = async () => true;

  it("garde les deux semaines, le planning, les chantiers et le contexte, nettoyés, sans toucher au bandeau", async () => {
    const b = fausseBase();
    const bandeau = vi.fn();
    const stop = abonnerLecture(bandeau);
    await adaptateurHorsLigne(b, NINA, ouvert).garderDAvance!();
    stop();
    expect(b.charger.mock.calls.map((c) => c[0])).toEqual([undefined, "2027-01-11"]);
    for (const quoi of ["semaine:2027-01-04", "semaine:2027-01-11", "planning", "chantiers", "contexte"])
      expect(await lireLecture("c:nina", quoi), quoi).not.toBeNull();
    expect(JSON.stringify((await lireLecture("c:nina", "planning"))!.valeur)).not.toMatch(/maladie/);
    expect(bandeau).not.toHaveBeenCalled();
  });

  it("ne refait pas ce que l'écran vient de lire, une fois par page, pas avant cinq minutes", async () => {
    const b = fausseBase();
    const a = adaptateurHorsLigne(b, NINA, ouvert);
    // L'écran lit sa semaine et son contexte ; la semaine suivante est encore en route.
    await Promise.all([a.charger(), a.contexte()]);
    await a.garderDAvance!();
    expect(b.charger).toHaveBeenCalledTimes(2);
    expect(b.contexte).toHaveBeenCalledTimes(1);
    expect(b.planning).toHaveBeenCalledTimes(1);
    expect(b.chantiers).toHaveBeenCalledTimes(1);

    const apres = appels(b);
    vi.setSystemTime(Date.now() + FRAICHEUR + 1000);
    await a.garderDAvance!();
    expect(appels(b)).toBe(apres); // même page : une seule fois
    vi.setSystemTime(Date.now() - FRAICHEUR - 1000);
    await adaptateurHorsLigne(b, NINA, ouvert).garderDAvance!();
    expect(appels(b)).toBe(apres); // page rouverte tout de suite : rien à relire
    vi.setSystemTime(Date.now() + FRAICHEUR + 1000);
    await adaptateurHorsLigne(b, NINA, ouvert).garderDAvance!();
    expect(appels(b)).toBe(apres + 5);
  });

  it("interrupteur fermé ou sans réseau : aucun appel ; une erreur ne se montre pas", async () => {
    const b = fausseBase();
    await adaptateurHorsLigne(b, NINA, async () => false).garderDAvance!();
    reseau(false);
    await adaptateurHorsLigne(b, NINA, ouvert).garderDAvance!();
    expect(appels(b)).toBe(0);
    reseau(true);
    b.planning.mockRejectedValue(new ErreurHeures("Aucune fiche"));
    await expect(adaptateurHorsLigne(b, NINA, ouvert).garderDAvance!()).resolves.toBeUndefined();
    expect(await lireLecture("c:nina", "chantiers")).not.toBeNull();
  });

  it("l'écran affiché, « Mes heures » le demande", async () => {
    const b = fausseBase();
    render(<MesHeures adaptateur={adaptateurHorsLigne(b, NINA, ouvert)} />);
    await vi.waitFor(() => expect(b.planning).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(b.chantiers).toHaveBeenCalledTimes(1));
  });
});

const refusee = async (jour: string, extra: Partial<ElementEnvoi> = {}) => {
  // Une file existe : le hors ligne a forcément été ouvert sur cet appareil.
  majCompte("nina", { ouvert: true });
  const proprio = proprioCompte("nina");
  const abandonnee = {
    cle: "k1",
    type: "heures",
    cible: `moi:${jour}`,
    version: "v1",
    le: Date.now(),
    essais: 1,
    etat: "refuse",
    raison: "Le mois de janvier est arrêté : la RH doit le rouvrir.",
    donnees: {
      genre: "moi",
      jour,
      lignes: [],
      repas: false,
      mot: "",
      brouillon: {
        lignes: [{ cle: "prevu-0", affaire, code: null, lieu: "atelier", etape: null, chef: null, debut: "08:00", fin: "20:00", pause: 60 }],
        repas: false,
        mot: "",
      },
    },
    ...extra,
  };
  const { coffre } = await import("../coffre");
  await coffre().ecrire("envois", { id: proprio.qui, qui: proprio.qui, nom: "Nina", texte: JSON.stringify([abandonnee]) } as never);
  return proprio;
};

describe("2. Le prénom", () => {
  const INCONNU = "Des saisies attendent sur ce téléphone. La personne qui les a notées doit se reconnecter.";

  it("jamais un morceau d'adresse : le prénom de Staffing, sinon une phrase sans nom", async () => {
    await refusee(AUJOURDHUI);
    // La file d'une version d'avant portait un nom : pour un compte inconnu, elle n'en a pas.
    const { coffre } = await import("../coffre");
    const e = (await coffre().lire("envois", "c:nina")) as unknown as { texte: string };
    await coffre().ecrire("envois", { id: "c:nina", qui: "c:nina", nom: "", texte: e.texte } as never);
    base.session = { user: { id: "karim" } };
    majCompte("nina", { ouvert: true });
    render(<HorsLigne ouvert proprio={proprioCompte("karim")} page="compte" />);
    expect(await screen.findByText(INCONNU)).toBeTruthy();
    cleanup();
    majCompte("nina", { nom: "Nina" });
    render(<HorsLigne ouvert proprio={proprioCompte("karim")} page="compte" />);
    expect(await screen.findByText("Des saisies de Nina attendent. Nina doit se reconnecter.")).toBeTruthy();
  });

  it("rangé quand « heures_moi » le rend : pour un chef comme pour « Mes heures »", async () => {
    majCompte("chef", { ouvert: true });
    ouvrirCopieEquipe(async () => "c:chef");
    await lireAvecCopie("heures_moi", undefined, async () => ({ prenom: "Oscar", chef: true, total: false }));
    expect(compteGarde("chef")?.nom).toBe("Oscar");
    expect(proprioCompte("chef").nom).toBe("Oscar");

    majCompte("nina", { ouvert: true });
    const proprio = proprioCompte("nina");
    expect(proprio.nom).toBe("");
    await adaptateurHorsLigne(fausseBase(), proprio, async () => true).charger();
    expect(compteGarde("nina")?.nom).toBe("Nina");
    expect(proprio.nom).toBe("Nina");
  });
});

describe("3. Deux créneaux qui se chevauchent", () => {
  it("la règle de la base : la fin plus petite ou égale passe au lendemain, 17 h et 17 h se touchent", () => {
    const cas = (a: string, b: string, c: string, d: string) => creneauxSeChevauchent([{ debut: a, fin: b }, { debut: c, fin: d }]);
    expect(cas("08:00", "17:00", "17:00", "20:00")).toBe(false);
    expect(cas("08:00", "17:00", "16:45", "20:00")).toBe(true);
    expect(cas("22:00", "02:00", "23:00", "23:30")).toBe(true);
    expect(cas("08:00", "08:00", "20:00", "21:00")).toBe(true); // vingt-quatre heures
    expect(cas("00:00", "02:00", "22:00", "02:00")).toBe(false); // comme la base : des minutes depuis le jour noté
    expect(creneauxSeChevauchent([{ code: "conge" }, { debut: "08:00", fin: "17:00" }])).toBe(false);
  });

  it("sans réseau : la phrase de la base tout de suite, rien n'est gardé", async () => {
    reseau(false);
    const b = fausseBase();
    const a = adaptateurHorsLigne(b, NINA, async () => true);
    const chevauche = saisie([{ debut: "08:00", fin: "17:00" }, { debut: "16:00", fin: "20:00" }]);
    expect(await a.noter!(AUJOURDHUI, "v1", chevauche)).toEqual({ etat: "refus", raison: "Deux créneaux se chevauchent", ici: true });
    expect(await tousLesEnvois()).toEqual([]);
    const seTouchent = saisie([{ debut: "08:00", fin: "17:00" }, { debut: "17:00", fin: "20:00" }]);
    expect((await a.noter!(AUJOURDHUI, "v1", seTouchent)).etat).toBe("garde");
  });

  it("le téléphone croit avoir du réseau mais rien ne répond : pareil ; avec du réseau, la base répond", async () => {
    const chevauche = saisie([{ debut: "08:00", fin: "17:00" }, { debut: "16:00", fin: "20:00" }]);
    const b = fausseBase();
    b.charger.mockRejectedValueOnce(Object.assign(new ErreurHeures("Pas de réseau"), { reseau: true }));
    const a = adaptateurHorsLigne(b, NINA, async () => true);
    expect((await a.noter!(AUJOURDHUI, "v1", chevauche)).etat).toBe("refus");
    expect(await tousLesEnvois()).toEqual([]);
    // La base répond à la lecture : la saisie suit le chemin habituel (ici l'envoi reste sans réponse).
    expect((await a.noter!(AUJOURDHUI, "v1", chevauche)).etat).toBe("garde");
    expect(await tousLesEnvois()).toHaveLength(1);
  });

  it("à l'écran : la phrase, et la saisie reste", async () => {
    reseau(false);
    const b = fausseBase();
    const s = semaine();
    const jour = s.jours.find((j) => j.jour === AUJOURDHUI)!;
    jour.prevu.push({ ...jour.prevu[0]!, affaire: { id: "a2", numero: "7015", nom: "Vitrine" }, debut: "16:00", fin: "20:00", pause: 0 });
    await garderLecture("c:nina", "semaine:2027-01-04", { prenom: "Nina", semaine: s });
    render(<MesHeures adaptateur={adaptateurHorsLigne(b, NINA, async () => true)} />);
    fireEvent.click(await screen.findByRole("button", { name: /^C'est ça, envoyer/ }));
    expect(await screen.findByText("Deux créneaux se chevauchent")).toBeTruthy();
    expect(screen.getByRole("region", { name: "7015 Vitrine" })).toBeTruthy();
    expect(await tousLesEnvois()).toEqual([]);
  });
});

describe("4. « Abandonner »", () => {
  const ecran = (b: ReturnType<typeof fausseBase>, proprio: ReturnType<typeof proprioCompte>) => {
    const a = adaptateurHorsLigne(b, proprio, async () => true);
    return render(
      <>
        <HorsLigne ouvert proprio={proprio} page="compte" />
        <MesHeures adaptateur={a} />
      </>,
    );
  };

  it("sans réseau, la journée revient à ce que Staffing connaît, brouillon compris", async () => {
    reseau(false);
    await garderLecture("c:nina", "semaine:2027-01-04", { prenom: "Nina", semaine: semaine() });
    const proprio = await refusee(AUJOURDHUI);
    ecran(fausseBase(), proprio);
    expect(await screen.findByRole("button", { name: "C'est ça, envoyer 11 h" })).toBeTruthy();
    // Le brouillon laissé par la saisie refusée, et celui d'une autre personne sur le même appareil.
    sessionStorage.setItem(`heures-brouillon:compte-nina:${AUJOURDHUI}`, "peu importe");
    sessionStorage.setItem(`heures-brouillon:compte-karim:${AUJOURDHUI}`, "les heures de Karim");
    fireEvent.click(await screen.findByRole("button", { name: "1 saisie à envoyer" }));
    fireEvent.click(await screen.findByRole("button", { name: "Abandonner" }));
    expect(await screen.findByRole("button", { name: "C'est ça, envoyer 8 h" })).toBeTruthy();
    expect(screen.queryByText(/Refusé :/)).toBeNull();
    expect(sessionStorage.getItem(`heures-brouillon:compte-nina:${AUJOURDHUI}`)).toBeNull();
    expect(sessionStorage.getItem(`heures-brouillon:compte-karim:${AUJOURDHUI}`)).toBe("les heures de Karim");
  });

  it("« Garder la sienne » : la semaine se relit dans Staffing", async () => {
    const b = fausseBase();
    const proprio = await refusee(AUJOURDHUI, { etat: "conflit", leur: { par: "Oscar", lignes: [], v: "v2" } });
    ecran(b, proprio);
    expect(await screen.findByRole("button", { name: "C'est ça, envoyer 11 h" })).toBeTruthy();
    // Chez Staffing, la journée finit maintenant à 18 h.
    b.charger.mockImplementation(async () => ({ prenom: "Nina", semaine: semaine(JOURS[0]!, "18:00") }));
    fireEvent.click(await screen.findByRole("button", { name: "1 saisie à envoyer" }));
    fireEvent.click(await screen.findByRole("button", { name: "Garder la sienne" }));
    expect(await screen.findByRole("button", { name: "C'est ça, envoyer 9 h" })).toBeTruthy();
    expect(await fileDe(proprio).liste()).toEqual([]);
  });
});
