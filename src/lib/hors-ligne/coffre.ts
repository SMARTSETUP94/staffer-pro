/**
 * Ce que le téléphone garde : la base IndexedDB « staffing-hors-ligne », trois tiroirs (les lectures, les envois et les
 * fichiers), chacun au nom de la personne. Les lectures s'effacent après sept jours, les plans avec elles ; les envois
 * et leurs photos restent tant qu'ils ne sont pas partis.
 * Version 2 depuis « Mon chantier » : le tiroir des fichiers s'ajoute, les deux autres ne sont pas touchés. Revenir à
 * un code qui n'ouvre que la version 1 rendrait les envois illisibles : garder cette ouverture.
 */
export type Tiroir = "lectures" | "envois" | "fichiers";
export type Rangement = { id: string; qui: string };
export type Lecture = Rangement & { quoi: string; valeur: unknown; le: number };
export type Envois = Rangement & { nom: string; texte: string };
/** Un plan du chantier (« document ») ou la photo d'un envoi pas encore parti (« envoi »). */
export type Fichier = Rangement & {
  genre: "document" | "envoi";
  affaire: string;
  doc?: string;
  version?: string;
  mime: string;
  taille: number;
  le: number;
  blob: Blob;
};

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
      const r = indexedDB.open("staffing-hors-ligne", 2);
      let attente: ReturnType<typeof setTimeout> | undefined;
      const echec = (e: unknown) => {
        clearTimeout(attente);
        base = null;
        non(e);
      };
      r.onupgradeneeded = () => {
        for (const t of ["lectures", "envois", "fichiers"])
          if (!r.result.objectStoreNames.contains(t)) r.result.createObjectStore(t, { keyPath: "id" });
      };
      r.onsuccess = () => {
        clearTimeout(attente);
        // Une page plus récente veut changer la base : celle-ci la lâche et la rouvrira.
        r.result.onversionchange = () => {
          r.result.close();
          base = null;
        };
        ok(r.result);
      };
      r.onerror = () => echec(r.error);
      // Un ancien onglet tient encore la version 1 : on n'attend pas sans fin.
      r.onblocked = () => {
        attente = setTimeout(() => echec(new Error("Fermez les autres onglets de Staffing")), 4000);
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
  const t: Record<Tiroir, Map<string, unknown>> = { lectures: new Map(), envois: new Map(), fichiers: new Map() };
  // Les fichiers gardent leur contenu tel quel ; le reste passe par du texte, comme dans la vraie base.
  const ranger = (tiroir: Tiroir, v: unknown) => (tiroir === "fichiers" ? { ...(v as object) } : JSON.stringify(v));
  const sortir = <T>(tiroir: Tiroir, v: unknown) => (tiroir === "fichiers" ? ({ ...(v as object) } as T) : (JSON.parse(v as string) as T));
  const c = {
    plein: false,
    lire: async <T extends Rangement>(tiroir: Tiroir, id: string) => {
      const v = t[tiroir].get(id);
      return v ? sortir<T>(tiroir, v) : null;
    },
    ecrire: async (tiroir: Tiroir, valeur: Rangement) => {
      if (c.plein) throw new Error("Stockage plein");
      t[tiroir].set(valeur.id, ranger(tiroir, valeur));
    },
    effacer: async (tiroir: Tiroir, id: string) => {
      t[tiroir].delete(id);
    },
    tous: async <T extends Rangement>(tiroir: Tiroir) => [...t[tiroir].values()].map((v) => sortir<T>(tiroir, v)),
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
  await balayerPlans();
}
/** Un plan ne reste pas sans la lecture de son chantier (déconnexion, autre compte, accès fermé, sept jours). */
export async function balayerPlans() {
  try {
    const lus = new Set((await coffre().tous<Lecture>("lectures")).map((l) => l.id));
    for (const f of await coffre().tous<Fichier>("fichiers"))
      if (f.genre === "document" && !lus.has(`${f.qui}|chantier:${f.affaire}`)) await coffre().effacer("fichiers", f.id);
  } catch {
    /* rien à effacer */
  }
}
