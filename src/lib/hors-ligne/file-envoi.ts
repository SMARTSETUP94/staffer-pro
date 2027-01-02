/**
 * La file d'envoi du mode hors ligne (traduction du modèle de Gabin, mêmes règles).
 * Promesses : rien ne se perd, rien ne s'écrit deux fois, rien n'écrase le travail d'un autre sans qu'on l'ait choisi.
 * Ni écran, ni réseau, ni stockage propre : le stockage et l'envoi sont fournis. Chaque geste relit la file, la change
 * et la réécrit sous un verrou, pour que deux onglets ne s'écrasent pas.
 */
export type TypeEnvoi = "heures" | "etape" | "signalement" | "photo" | "vu" | "coche" | "permanence";
export type Version = string | number;
export type EtatEnvoi = "attente" | "envoi" | "refuse" | "conflit";
export type Element<D = unknown, L = unknown> = {
  cle: string;
  type: TypeEnvoi;
  cible: string;
  donnees: D;
  /** La version que la personne avait sous les yeux. */
  version: Version;
  le: number;
  essais: number;
  etat: EtatEnvoi;
  /** Une saisie partie sans réponse ne se modifie plus : la correction attend derrière elle. */
  apres?: string;
  raison?: string;
  leur?: L & { v: Version };
};
export type Reponse<L = unknown> =
  | { ok: 1; v: Version }
  | { refus: string }
  | { conflit: 1; leur: L & { v: Version } };
export type Stockage = {
  lire: () => Promise<string | null>;
  /** Doit lever une erreur si l'écriture n'est pas sûre (relue). */
  ecrire: (texte: string) => Promise<void>;
  verrou: <T>(fn: () => Promise<T>) => Promise<T>;
};

const ORDRE: Record<TypeEnvoi, number> = { heures: 0, etape: 1, signalement: 2, photo: 3, vu: 4, coche: 5, permanence: 6 };
const SEULS = new Set<TypeEnvoi>(["photo", "signalement", "vu"]);
const copie = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export function analyser<D, L>(texte: string | null): Element<D, L>[] {
  try {
    const l = JSON.parse(texte || "[]") as unknown;
    return Array.isArray(l) ? (l as Element<D, L>[]) : [];
  } catch {
    return [];
  }
}

export function fileEnvoi<D = unknown, L = unknown>({
  stockage,
  cle,
  heure,
}: {
  stockage: Stockage;
  cle: () => string;
  heure: () => number;
}) {
  type E = Element<D, L>;
  let occupe = false;
  const liste = async () => analyser<D, L>(await stockage.lire());
  /** Relit, change, réécrit : tout ou rien, sous le verrou. */
  const muter = <T>(f: (l: E[]) => { l: E[]; r: T }): Promise<T> =>
    stockage.verrou(async () => {
      const avant = await liste();
      const { l, r } = f(avant);
      await stockage.ecrire(JSON.stringify(l));
      return r;
    });
  const dernier = (l: E[], type: TypeEnvoi, cible: string) =>
    l.filter((x) => x.type === type && x.cible === cible).pop() ?? null;

  return {
    liste,
    nombre: async () => (await liste()).length,
    a: async (type: TypeEnvoi, cible: string) => dernier(await liste(), type, cible),
    ajouter({
      type,
      cible,
      donnees,
      version = 0,
    }: {
      type: TypeEnvoi;
      cible: string;
      donnees: D;
      version?: Version;
    }): Promise<string> {
      return muter((l) => {
        const p = SEULS.has(type) ? null : dernier(l, type, cible);
        if (p && p.etat === "attente" && !p.essais) {
          p.donnees = donnees;
          p.le = heure();
          return { l, r: p.cle };
        }
        const x: E = { cle: cle(), type, cible, donnees, version, le: heure(), essais: 0, etat: "attente" };
        let suite = l;
        if (p && (p.etat === "refuse" || p.etat === "conflit")) {
          x.version = p.version;
          if (p.apres) x.apres = p.apres;
          suite = l.filter((y) => y !== p);
        } else if (p) {
          x.version = p.version;
          x.apres = p.cle; // déjà parti, réponse inconnue : on attend de savoir
        }
        return { l: [...suite, x], r: x.cle };
      });
    },
    /** Devant deux versions : la mienne repart avec une nouvelle clé et la version vue ; la leur retire la mienne. */
    choisir(c: string, mienne: boolean): Promise<void> {
      return muter((l) => {
        const x = l.find((y) => y.cle === c);
        if (!x || x.etat !== "conflit") return { l, r: undefined };
        if (!mienne) return { l: l.filter((y) => y !== x), r: undefined };
        x.version = x.leur!.v;
        x.cle = cle();
        x.etat = "attente";
        x.essais = 0;
        delete x.leur;
        return { l, r: undefined };
      });
    },
    abandonner(c: string): Promise<void> {
      return muter((l) => {
        const x = l.find((y) => y.cle === c);
        if (!x || x.etat === "envoi") return { l, r: undefined };
        for (const y of l) if (y.apres === c) delete y.apres;
        return { l: l.filter((y) => y !== x), r: undefined };
      });
    },
    /**
     * Un seul envoi à la fois. « preparer » complète, avant le tout premier essai seulement, une correction qui
     * attendait derrière une autre ; elle rend null quand il n'y a plus rien à envoyer.
     */
    async envoyer(
      transport: (x: E) => Promise<Reponse<L>>,
      vu?: () => void,
      preparer?: (x: E) => Promise<D | null>,
    ): Promise<"fini" | "reseau" | "occupe"> {
      if (occupe) return "occupe";
      occupe = true;
      const dit = () => vu?.();
      try {
        // Le téléphone s'est éteint pendant un envoi : on ne sait pas si c'est arrivé, la même clé repart.
        if ((await liste()).some((x) => x.etat === "envoi"))
          await muter((l) => {
            for (const x of l) if (x.etat === "envoi") x.etat = "attente";
            return { l, r: undefined };
          });
        const prochain = (l: E[]) =>
          l
            .filter((y) => y.etat === "attente" && !y.apres)
            .sort((a, b) => ORDRE[a.type] - ORDRE[b.type] || l.indexOf(a) - l.indexOf(b))[0];
        for (;;) {
          const candidat = prochain(await liste());
          if (!candidat) return "fini";
          if (preparer && !candidat.essais) {
            let d: D | null;
            try {
              d = await preparer(copie(candidat));
            } catch {
              return "reseau";
            }
            const reste = await muter((l) => {
              const x = l.find((y) => y.cle === candidat.cle);
              if (!x) return { l, r: false };
              if (d === null) {
                for (const y of l) if (y.apres === x.cle) delete y.apres;
                return { l: l.filter((y) => y !== x), r: false };
              }
              x.donnees = d;
              return { l, r: true };
            });
            dit();
            if (!reste) continue;
          }
          const x = await muter((l) => {
            const y = l.find((z) => z.cle === candidat.cle && z.etat === "attente" && !z.apres);
            if (!y) return { l, r: null };
            y.etat = "envoi";
            y.essais++;
            return { l, r: copie(y) };
          });
          if (!x) continue;
          dit();
          let r: Reponse<L>;
          try {
            r = await transport(x);
          } catch {
            await muter((l) => {
              const y = l.find((z) => z.cle === x.cle);
              if (y) y.etat = "attente";
              return { l, r: undefined };
            });
            dit();
            return "reseau";
          }
          await muter((l) => {
            const y = l.find((z) => z.cle === x.cle);
            if (!y) return { l, r: undefined };
            const suite = l.find((z) => z.apres === x.cle);
            let reste = l;
            if ("ok" in r) {
              reste = l.filter((z) => z !== y);
              if (suite) {
                suite.version = r.v;
                delete suite.apres;
              }
            } else if (suite) {
              reste = l.filter((z) => z !== y); // déjà remplacée par la personne
              delete suite.apres;
            } else if ("conflit" in r) {
              y.etat = "conflit";
              y.leur = r.leur;
            } else {
              y.etat = "refuse";
              y.raison = r.refus;
            }
            return { l: reste, r: undefined };
          });
          dit();
        }
      } finally {
        occupe = false;
      }
    },
  };
}
export type FileEnvoi<D = unknown, L = unknown> = ReturnType<typeof fileEnvoi<D, L>>;
