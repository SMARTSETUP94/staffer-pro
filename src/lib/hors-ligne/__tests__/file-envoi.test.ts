// Le modèle de Gabin (essai-file.js et serveur.js) rejoué sur la file traduite : 20 000 parcours tirés au hasard.
import { describe, expect, it } from "vitest";
import { fileEnvoi, type Element, type Reponse, type TypeEnvoi } from "../file-envoi";

type D = { n?: number; x?: number };
type Ligne = { v: number; donnees: D; par: string };
const C = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const pareil = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function fauxStaffing() {
  const S = {
    lignes: {} as Record<string, Ligne>,
    photos: [] as { cle: string }[],
    cles: {} as Record<string, Reponse<Ligne>>,
    arrete: false,
    rejoues: 0,
    ecrire(type: string, cible: string, donnees: D, par: string) {
      const k = `${type}|${cible}`,
        o = S.lignes[k];
      S.lignes[k] = { v: (o ? o.v : 0) + 1, donnees: C(donnees), par };
      return S.lignes[k]!.v;
    },
    lire(type: string, cible: string) {
      const o = S.lignes[`${type}|${cible}`];
      return o ? C(o) : null;
    },
    recevoir(m: Element<D, Ligne>, par: string): Reponse<Ligne> {
      if (S.cles[m.cle]) {
        S.rejoues++;
        return C(S.cles[m.cle]!);
      }
      if (m.type === "heures" && S.arrete) return { refus: "Le mois de janvier est arrêté : la RH doit le rouvrir." };
      let r: Reponse<Ligne>;
      if (m.type === "photo" || m.type === "signalement") {
        S.photos.push({ cle: m.cle });
        r = { ok: 1, v: 1 };
      } else {
        const o = S.lignes[`${m.type}|${m.cible}`];
        if (o && o.v !== m.version) {
          if (!pareil(o.donnees, m.donnees)) return { conflit: 1, leur: C(o) };
          r = { ok: 1, v: o.v };
        } else r = { ok: 1, v: S.ecrire(m.type, m.cible, m.donnees, par) };
      }
      S.cles[m.cle] = C(r);
      return r;
    },
  };
  return S;
}

const hasard = (s: number) => () => {
  s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909);
  return ((s ^= s >>> 16) >>> 0) / 4294967296;
};

describe("File d'envoi", () => {
  it(
    "20 000 parcours : rien ne se perd, rien ne s'écrit deux fois, rien n'écrase un autre sans choix",
    { timeout: 240_000 },
    async () => {
      let N = 0,
        cf = 0,
        rf = 0,
        rj = 0,
        pl = 0,
        bad = 0,
        ecrase = 0,
        eteints = 0;
      const ECHEC = Symbol("réseau");
      for (let sd = 1; sd <= 20000; sd++) {
        const r = hasard(sd * 7919 + 3),
          S = fauxStaffing();
        let disque = "",
          k = 0,
          plein = false;
        const stockage = {
          lire: async () => disque,
          ecrire: async (t: string) => {
            if (plein) throw new Error("plein");
            disque = t;
          },
          verrou: <T>(fn: () => Promise<T>) => fn(),
        };
        const mk = () => fileEnvoi<D, Ligne>({ stockage, cle: () => `k${sd}-${++k}`, heure: () => 0 });
        let F = mk(),
          n = 0,
          ph = 0;
        const der: Record<string, number | undefined> = {},
          choix: Record<string, number | undefined> = {},
          vus: Record<string, Set<number>> = {},
          voit = (q: string, v: number) => (vus[q] ??= new Set()).add(v);
        const tr = (p: number) => async (m: Element<D, Ligne>) => {
          if (r() < p) throw ECHEC;
          const kk = `${m.type}|${m.cible}`,
            av = S.lire(m.type, m.cible),
            q = S.recevoir(m, "Nina"),
            ap = S.lire(m.type, m.cible);
          if (av && ap && ap.v !== av.v && av.par === "Karim" && !vus[kk]?.has(av.v)) {
            bad++;
            ecrase++;
          }
          if ("ok" in q && r() < p) throw ECHEC;
          return q;
        };
        for (let i = 0; i < 25; i++) {
          const a = r(),
            c = `c${(r() * 2) | 0}`,
            t: TypeEnvoi = r() < 0.6 ? "heures" : "etape",
            key = `${t}|${c}`;
          if (a < 0.34) {
            const o = S.lire(t, c),
              vu = r() < 0.7;
            const dd = { n: ++n };
            const q = await F.a(t, c);
            await F.ajouter({ type: t, cible: c, donnees: dd, version: q ? q.version : vu && o ? o.v : 0 });
            if (!q && vu && o) voit(key, o.v);
            der[key] = dd.n;
          } else if (a < 0.44) {
            await F.ajouter({ type: "photo", cible: c, donnees: { n: ++n } });
            ph++;
          } else if (a < 0.54) {
            S.ecrire(t, c, { x: ++n }, "Karim");
          } else if (a < 0.74) {
            await F.envoyer(tr(0.35));
          } else if (a < 0.84) {
            let snap: string | null = null;
            const t0 = tr(0);
            await F.envoyer(async (m) => {
              snap = disque;
              if (r() < 0.5) await t0(m);
              throw ECHEC;
            });
            if (snap !== null) {
              disque = snap;
              F = mk();
              eteints++;
            }
          } else if (a < 0.93) {
            F = mk();
          } else if (a < 0.97) {
            S.arrete = !S.arrete;
          } else {
            plein = true;
            const b = await F.nombre();
            const d = der[key];
            try {
              await F.ajouter({ type: t, cible: c, donnees: { n: ++n }, version: 0 });
              bad++;
            } catch {
              if ((await F.nombre()) !== b) bad++;
              if (d === undefined) delete der[key];
              else der[key] = d;
              pl++;
            } finally {
              plein = false;
            }
          }
        }
        S.arrete = false;
        for (let i = 0; i < 60 && (await F.nombre()); i++) {
          await F.envoyer(tr(i < 6 ? 0.3 : 0));
          for (const x of await F.liste()) {
            if (x.etat === "conflit") {
              cf++;
              const m = r() < 0.5;
              if (m) voit(`${x.type}|${x.cible}`, x.leur!.v as number);
              if (!m) choix[`${x.type}|${x.cible}`] = x.donnees.n;
              await F.choisir(x.cle, m);
            } else if (x.etat === "refuse") {
              rf++;
              await F.ajouter({ type: x.type, cible: x.cible, donnees: x.donnees, version: x.version });
            }
          }
        }
        if (await F.nombre()) bad++;
        if (S.photos.length !== ph || new Set(S.photos.map((x) => x.cle)).size !== ph) bad++;
        for (const q in der) {
          const o = S.lignes[q];
          if (o && o.donnees.n !== der[q] && choix[q] !== der[q] && o.par === "Nina") bad++;
          if (!o) bad++;
        }
        rj += S.rejoues;
        N++;
      }
      const bilan = { scenarios: N, conflits: cf, refus: rf, rejoues: rj, telephonePlein: pl, eteintsPendantEnvoi: eteints, ecrasements: ecrase, anomalies: bad };
      console.log(bilan);
      expect(bilan).toMatchObject({ scenarios: 20000, ecrasements: 0, anomalies: 0 });
      // Les parcours passent bien par les cas difficiles.
      for (const v of [cf, rf, rj, pl, eteints]) expect(v).toBeGreaterThan(100);
    },
  );
});
