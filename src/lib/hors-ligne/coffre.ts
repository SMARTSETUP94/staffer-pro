/**
 * Ce que le téléphone garde : la base IndexedDB « staffing-hors-ligne », deux tiroirs (les lectures et les envois),
 * chacun au nom de la personne. Les lectures s'effacent après sept jours ; les envois restent tant qu'ils ne sont
 * pas partis.
 */
export type Tiroir = "lectures" | "envois";
export type Rangement = { id: string; qui: string };
export type Lecture = Rangement & { quoi: string; valeur: unknown; le: number };
export type Envois = Rangement & { nom: string; texte: string };

export type Coffre = {
  lire: <T extends Rangement>(tiroir: Tiroir, id: string) => Promise<T | null>;
  ecrire: (tiroir: Tiroir, valeur: Rangement) => Promise<void>;
  effacer: (tiroir: Tiroir, id: string) => Promise<void>;
  tous: <T extends Rangement>(tiroir: Tiroir) => Promise<T[]>;
};

export const DUREE_LECTURES = 7 * 24 * 3600 * 1000;

function coffreIndexedDB(): Coffre {
  let base: Promise<IDBDatabase> | null = null;
  const ouvrir = () =>
    (base ??= new Promise<IDBDatabase>((ok, non) => {
      const r = indexedDB.open("staffing-hors-ligne", 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore("lectures", { keyPath: "id" });
        r.result.createObjectStore("envois", { keyPath: "id" });
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => {
        base = null;
        non(r.error);
      };
    }));
  const geste = async <T>(tiroir: Tiroir, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> => {
    const db = await ouvrir();
    return new Promise<T>((ok, non) => {
      const t = db.transaction(tiroir, mode);
      const r = f(t.objectStore(tiroir));
      t.oncomplete = () => ok(r.result as T);
      t.onerror = t.onabort = () => non(t.error ?? new Error("Écriture refusée"));
    });
  };
  return {
    lire: async <T extends Rangement>(tiroir: Tiroir, id: string) =>
      (await geste<T | undefined>(tiroir, "readonly", (s) => s.get(id))) ?? null,
    ecrire: async (tiroir, valeur) => {
      await geste(tiroir, "readwrite", (s) => s.put(valeur));
    },
    effacer: async (tiroir, id) => {
      await geste(tiroir, "readwrite", (s) => s.delete(id));
    },
    tous: <T extends Rangement>(tiroir: Tiroir) => geste<T[]>(tiroir, "readonly", (s) => s.getAll()),
  };
}

/** Pour les essais. */
export function coffreMemoire(): Coffre & { plein: boolean } {
  const t: Record<Tiroir, Map<string, string>> = { lectures: new Map(), envois: new Map() };
  const c = {
    plein: false,
    lire: async <T extends Rangement>(tiroir: Tiroir, id: string) => {
      const v = t[tiroir].get(id);
      return v ? (JSON.parse(v) as T) : null;
    },
    ecrire: async (tiroir: Tiroir, valeur: Rangement) => {
      if (c.plein) throw new Error("Stockage plein");
      t[tiroir].set(valeur.id, JSON.stringify(valeur));
    },
    effacer: async (tiroir: Tiroir, id: string) => {
      t[tiroir].delete(id);
    },
    tous: async <T extends Rangement>(tiroir: Tiroir) => [...t[tiroir].values()].map((v) => JSON.parse(v) as T),
  };
  return c;
}

let courant: Coffre | null = null;
export function coffre(): Coffre {
  if (courant) return courant;
  if (typeof indexedDB === "undefined") {
    const refuse = async () => {
      throw new Error("Ce téléphone ne sait pas garder de copie");
    };
    return { lire: async () => null, ecrire: refuse, effacer: async () => undefined, tous: async () => [] };
  }
  courant = coffreIndexedDB();
  // Un stockage durable est demandé, sans compter dessus.
  void navigator.storage?.persist?.().catch(() => undefined);
  return courant;
}
export const definirCoffre = (c: Coffre | null) => {
  courant = c;
};

export async function garderLecture(qui: string, quoi: string, valeur: unknown, le = Date.now()) {
  try {
    await coffre().ecrire("lectures", { id: `${qui}|${quoi}`, qui, quoi, valeur, le } as Lecture);
  } catch {
    /* pas de copie : la page marche avec le réseau */
  }
}
export async function lireLecture<T>(qui: string, quoi: string, maintenant = Date.now()): Promise<{ valeur: T; le: number } | null> {
  try {
    const l = await coffre().lire<Lecture>("lectures", `${qui}|${quoi}`);
    if (!l) return null;
    if (maintenant - l.le > DUREE_LECTURES) {
      await coffre().effacer("lectures", l.id);
      return null;
    }
    return { valeur: l.valeur as T, le: l.le };
  } catch {
    return null;
  }
}
/** Toutes les lectures, celles d'une personne, ou celles de toutes les autres. */
export async function effacerLectures(options: { qui?: string; sauf?: string; avant?: number } = {}) {
  try {
    for (const l of await coffre().tous<Lecture>("lectures")) {
      if (options.qui && l.qui !== options.qui) continue;
      if (options.sauf && l.qui === options.sauf) continue;
      if (options.avant && l.le >= options.avant) continue;
      await coffre().effacer("lectures", l.id);
    }
  } catch {
    /* rien à effacer */
  }
}
