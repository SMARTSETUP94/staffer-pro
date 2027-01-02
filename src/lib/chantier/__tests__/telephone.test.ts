// @vitest-environment happy-dom
// « Mon chantier » vu du téléphone : préparer puis couper le réseau, envoyer au retour. Base, stockage et serveur inventés.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  coffreMemoire,
  definirCoffre,
  effacerLectures,
  type Fichier,
} from "@/lib/hors-ligne/coffre";
import {
  abonner,
  fileDe,
  oublierFiles,
  synchroniser,
  tousLesEnvois,
} from "@/lib/hors-ligne/envois";
import { debutJeton, majTelephone } from "@/lib/hors-ligne/etat";
import { ecrireJeton } from "@/lib/hors-ligne/jeton";
import type { AccesChantier } from "../acces";
import {
  changementsGardes,
  effacerPerimes,
  etatPrepa,
  lireCopie,
  lirePlan,
  plansManquants,
  preparer,
} from "../copie";
import { ENVOI_FERME } from "../envois";
import { noterEnvoi, noterEtape, PHOTOS_MAX } from "../noter";
import type { PageChantier, Reponse } from "../types";

const base = vi.hoisted(() => ({
  rpc: vi.fn(),
  session: null as null | { user: { id: string }; access_token: string },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (n: string, a: Record<string, unknown>) => Promise.resolve(base.rpc(n, a)),
    auth: { getSession: async () => ({ data: { session: base.session } }) },
  },
}));

const Mo = 1024 * 1024;
const JETON = "f".repeat(64);
const NINA = { qui: "t:f1", nom: "Nina" };
const AFFAIRE = { id: "a1", numero: "7014", nom: "Plateau" };
const reseau = (ok: boolean) =>
  Object.defineProperty(navigator, "onLine", { value: ok, configurable: true });
const page = (
  id: string,
  documents: [string, string, number?][],
  jusqu = "2999-01-01T00:00:00Z",
): PageChantier => ({
  acces: "ouvert",
  pour: "telephone",
  lu_le: "2027-01-02T08:00:00Z",
  jusqu_au: jusqu,
  aujourdhui: "2027-01-02",
  affaire: { id, numero: "7014", nom: "Plateau" },
  adresse: null,
  acces_site: null,
  tenue: null,
  contact: null,
  etapes: [],
  envoyes: [],
  documents: documents.map(([d, version, taille]) => ({
    id: d,
    nom: `${d}.pdf`,
    mime: "application/pdf",
    categorie: "plan",
    taille: taille ?? Mo,
    version,
    le: "2027-01-01T00:00:00Z",
  })),
});

let coffre = coffreMemoire();
let pages: Record<string, Reponse> = {};
const telecharges: string[] = [];
const acces: AccesChantier = {
  qui: NINA.qui,
  lire: async (a) => {
    if (!navigator.onLine) throw Object.assign(new Error("coupé"), { reseau: true });
    return pages[a] ?? { acces: "non" };
  },
  fichier: async (d) => {
    telecharges.push(d);
    return new Blob([d]);
  },
};
const envois: { cle: string; photo: boolean; jeton: string | null }[] = [];
let serveur: () => Response = () => new Response(JSON.stringify({ ok: true }), { status: 200 });

beforeEach(() => {
  coffre = coffreMemoire();
  definirCoffre(coffre);
  oublierFiles();
  localStorage.clear();
  ecrireJeton(JETON);
  majTelephone({
    jeton: debutJeton(JETON),
    fiche: "f1",
    prenom: "Nina",
    ouvert: true,
    chantier: true,
  });
  pages = {};
  telecharges.length = 0;
  envois.length = 0;
  serveur = () => new Response(JSON.stringify({ ok: true }), { status: 200 });
  base.rpc.mockReset();
  reseau(true);
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    if (!navigator.onLine) throw new TypeError("Failed to fetch");
    const f = init.body as FormData;
    const e = JSON.parse(f.get("envoi") as string) as { cle: string };
    envois.push({
      cle: e.cle,
      photo: f.has("photo"),
      jeton: (init.headers as Record<string, string>)["x-chantier-jeton"] ?? null,
    });
    return serveur();
  });
});
afterEach(() => {
  definirCoffre(null);
  vi.unstubAllGlobals();
  reseau(true);
});

const photo = (texte = "") =>
  noterEnvoi(
    NINA,
    {
      genre: "photo",
      jour: "2027-01-02",
      affaire: AFFAIRE,
      moment: "avant",
      texte,
      fichier: "",
      pris_le: "2027-01-02T08:00:00Z",
    },
    new Blob(["jpeg"], { type: "image/jpeg" }),
  );
const fichiers = async () => coffre.tous<Fichier>("fichiers");

describe("préparer, puis le mode avion", () => {
  it("les plans se lisent sans réseau ; une nouvelle version remplace l'ancienne et se dit", async () => {
    pages["a1"] = page("a1", [
      ["coupe", "v1"],
      ["vue", "v1"],
    ]);
    await preparer(acces, ["a1"]);
    reseau(false);
    await expect(preparer(acces, ["a1"])).rejects.toThrow();
    const copie = await lireCopie(NINA.qui, "a1");
    expect(copie?.page.documents).toHaveLength(2);
    expect(await lirePlan(NINA.qui, "a1", "coupe", "v1")).toBeTruthy();
    expect(await plansManquants(NINA.qui, copie!.page)).toBe(0);
    reseau(true);
    pages["a1"] = page("a1", [
      ["coupe", "v2"],
      ["vue", "v1"],
    ]);
    await preparer(acces, ["a1"]);
    expect(telecharges).toEqual(["coupe", "vue", "coupe"]);
    expect(await lirePlan(NINA.qui, "a1", "coupe", "v1")).toBeNull();
    expect(await changementsGardes(NINA.qui, "a1")).toEqual([
      { genre: "change", nom: "coupe.pdf" },
    ]);
  });

  it("60 Mo dépassés : ce qui ne tient pas est nommé, et le chantier le plus proche passe d'abord", async () => {
    pages["a1"] = page("a1", [["gros", "v1", 50 * Mo]]);
    pages["a2"] = page("a2", [["autre", "v1", 20 * Mo]]);
    await preparer(acces, ["a1", "a2"]);
    expect(etatPrepa(NINA.qui, "a2")?.manquants).toEqual([
      { id: "autre", nom: "autre.pdf", raison: "place" },
    ]);
    expect((await fichiers()).map((f) => f.doc)).toEqual(["gros"]);
    await preparer(acces, ["a2", "a1"]);
    expect((await fichiers()).map((f) => f.doc)).toEqual(["autre"]);
  });

  it("retirée du planning, dernier jour passé, déconnexion : les copies s'effacent, pas les photos en attente", async () => {
    pages["a1"] = page("a1", [["coupe", "v1"]]);
    await preparer(acces, ["a1"]);
    reseau(false);
    await photo();
    reseau(true);
    delete pages["a1"];
    await preparer(acces, ["a1"]);
    expect(await lireCopie(NINA.qui, "a1")).toBeNull();
    expect((await fichiers()).filter((f) => f.genre === "document")).toEqual([]);

    pages["a1"] = page("a1", [["coupe", "v1"]], "2027-01-03T00:00:00+01:00");
    vi.useFakeTimers({ now: new Date("2027-01-02T20:00:00+01:00"), toFake: ["Date"] });
    await preparer(acces, ["a1"]);
    expect(await lirePlan(NINA.qui, "a1", "coupe", "v1")).toBeTruthy();
    vi.setSystemTime(new Date("2027-01-03T06:00:00+01:00"));
    await effacerPerimes();
    expect(await lirePlan(NINA.qui, "a1", "coupe", "v1")).toBeNull();
    vi.useRealTimers();

    pages["a1"] = page("a1", [["coupe", "v1"]]);
    await preparer(acces, ["a1"]);
    await effacerLectures(); // déconnexion, interrupteur refermé
    expect((await fichiers()).map((f) => f.genre)).toEqual(["envoi"]);
  });
});

describe("envoyer une fois, et une seule", () => {
  it("photo prise sans réseau, téléphone éteint puis rallumé : elle part une fois, avec sa clé et le jeton en en-tête", async () => {
    reseau(false);
    expect(await photo("quai")).toMatchObject({ etat: "garde" });
    oublierFiles(); // le téléphone a redémarré : seule la base du téléphone reste
    const cle = (await tousLesEnvois())[0]!.elements[0]!.cle;
    reseau(true);
    await synchroniser({ maintenant: true });
    await synchroniser({ maintenant: true });
    expect(envois).toEqual([{ cle, photo: true, jeton: JETON }]);
    expect(await tousLesEnvois()).toEqual([]);
    // La photo partie ne prend plus de place.
    const { ramasser } = await import("../envois");
    await ramasser(NINA.qui, 0);
    expect(await fichiers()).toEqual([]);
  });

  it("dix photos à la suite partent toutes ; au-delà de 20 en attente, la suivante est refusée avant d'être gardée", async () => {
    reseau(false);
    for (let i = 0; i < 10; i++) await photo(String(i));
    reseau(true);
    await synchroniser({ maintenant: true });
    expect(new Set(envois.map((e) => e.cle)).size).toBe(10);
    reseau(false);
    for (let i = 0; i < PHOTOS_MAX; i++) await photo();
    expect(await photo()).toMatchObject({ etat: "refus", ici: true });
    expect(await fileDe(NINA).nombre()).toBe(PHOTOS_MAX);
  });

  it("stockage plein : dit tout de suite, rien n'est gardé ni envoyé", async () => {
    coffre.plein = true;
    expect(await photo()).toEqual({ etat: "impossible" });
    coffre.plein = false;
    expect(await fileDe(NINA).nombre()).toBe(0);
    expect(envois).toEqual([]);
  });

  it("un refus garde la photo et la dit, sans arrêter la suivante ; « introuvable » veut dire accès fermé", async () => {
    reseau(false);
    await photo("un");
    await photo("deux");
    let n = 0;
    serveur = () =>
      n++ === 0
        ? new Response("Introuvable", { status: 404 })
        : new Response(JSON.stringify({ ok: true }));
    reseau(true);
    await synchroniser({ maintenant: true });
    const reste = (await tousLesEnvois())[0]!.elements;
    expect(reste).toHaveLength(1);
    expect(reste[0]).toMatchObject({ etat: "refuse", raison: ENVOI_FERME });
    // La photo partie est effacée tout de suite ; la refusée reste sur le téléphone.
    expect((await fichiers()).filter((f) => f.genre === "envoi").map((f) => f.id)).toEqual([
      (reste[0]!.donnees as { fichier: string }).fichier,
    ]);
    // Une panne du serveur : on attend, ce n'est pas un refus.
    serveur = () => new Response("x", { status: 503 });
    await photo("trois");
    expect((await tousLesEnvois())[0]!.elements.at(-1)).toMatchObject({
      etat: "attente",
      essais: 1,
    });
  });

  it("« Fait » : la version vue part avec ; changée entre-temps, les deux versions, puis le choix", async () => {
    base.session = { user: { id: "u1" }, access_token: "a.b.c" };
    const CHEF = { qui: "c:u1", nom: "Paul" };
    const vus: unknown[] = [];
    base.rpc.mockImplementation((_n: string, a: Record<string, unknown>) => {
      vus.push(a["_vu"]);
      return a["_vu"] === "v1"
        ? {
            data: { conflit: true, vu: "v2", leur: { statut: "valide", debut: "10:00" } },
            error: null,
          }
        : { data: { ok: true, vu: "v3" }, error: null };
    });
    const r = await noterEtape(
      CHEF,
      {
        genre: "etape",
        jour: "2027-01-02",
        affaire: AFFAIRE,
        etape_id: "e1",
        libelle: "Montage",
        fait_le: "2027-01-02T09:00:00Z",
      },
      "v1",
    );
    expect(r).toEqual({ etat: "conflit" });
    const x = (await fileDe(CHEF).liste())[0]!;
    expect(x.leur).toMatchObject({ etape: { statut: "valide", debut: "10:00" }, v: "v2" });
    await fileDe(CHEF).choisir(x.cle, true);
    let change = 0;
    const stop = abonner(() => change++);
    await synchroniser({ maintenant: true });
    stop();
    expect(vus).toEqual(["v1", "v2"]);
    expect(await fileDe(CHEF).nombre()).toBe(0);
    expect(change).toBeGreaterThan(0);
    base.session = null;
  });
});
