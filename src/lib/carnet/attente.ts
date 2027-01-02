/**
 * Ce que la tablette n'a pas encore pu envoyer (réseau coupé) : gardé dans son navigateur et renvoyé. Les identifiants
 * sont fixés au départ, la base ne compte donc qu'une fois un envoi répété.
 */
import type { Saisie } from "./regles";

export type Envoi = {
  /** Identifiant de la photo (et de l'attente). */
  id: string;
  cree: number;
  prenom: string;
  teinte: string | null;
  echantillon: string | null;
  /** La fiche à écrire avant sa photo, quand elle n'est pas encore partie. */
  fiche?: { piece: string | null; operation: string; fiche: Saisie; cle: string | null; teinte: string | null; version: number | null };
  photo: Blob | null;
};
export type Reserve = { lister: () => Promise<Envoi[]>; garder: (e: Envoi) => Promise<void>; oter: (id: string) => Promise<void> };
export type Poste = {
  enregistrer: (a: NonNullable<Envoi["fiche"]> & { prenom: string }) => Promise<{ ligne: { id: string } } | { refus: string }>;
  photo: (form: FormData) => Promise<{ ok: true } | { refus: string }>;
};

export function formulairePhoto(e: Pick<Envoi, "id" | "teinte" | "echantillon" | "prenom">, photo: Blob) {
  const f = new FormData();
  f.set("photo_id", e.id);
  if (e.teinte) f.set("teinte", e.teinte);
  if (e.echantillon) f.set("echantillon", e.echantillon);
  f.set("prenom", e.prenom);
  f.set("photo", photo, "photo.jpg");
  return f;
}

/** Renvoie, dans l'ordre. Une coupure arrête là et garde le reste ; un refus de la base retire l'envoi et le dit. */
export async function viderAttente(reserve: Reserve, poste: Poste) {
  const refus: string[] = [];
  let partis = 0;
  for (const e of (await reserve.lister()).sort((a, b) => a.cree - b.cree)) {
    let courant = e;
    try {
      if (courant.fiche) {
        const r = await poste.enregistrer({ ...courant.fiche, prenom: courant.prenom });
        if ("refus" in r) { await reserve.oter(courant.id); refus.push(r.refus); continue; }
        const { fiche: _, ...reste } = courant;
        courant = { ...reste, teinte: r.ligne.id };
        await reserve.garder(courant);
      }
      if (courant.photo) {
        const r = await poste.photo(formulairePhoto(courant, courant.photo));
        if ("refus" in r) { await reserve.oter(courant.id); refus.push(r.refus); continue; }
      }
      await reserve.oter(courant.id);
      partis++;
    } catch {
      break;
    }
  }
  return { partis, restants: (await reserve.lister()).length, refus };
}

/** La réserve du navigateur (IndexedDB) ; en mémoire si le navigateur la refuse. */
export function reserveNavigateur(): Reserve {
  const memoire = new Map<string, Envoi>();
  let base: Promise<IDBDatabase | null> | null = null;
  const ouvrir = () => (base ??= new Promise<IDBDatabase | null>((ok) => {
    try {
      const r = indexedDB.open("carnet-attente", 1);
      r.onupgradeneeded = () => { r.result.createObjectStore("envois", { keyPath: "id" }); };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
    } catch { ok(null); }
  }));
  function faire<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
    return ouvrir().then((db) => db ? new Promise<T | null>((ok) => {
      try { const r = f(db.transaction("envois", mode).objectStore("envois")); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); }
      catch { ok(null); }
    }) : null);
  }
  return {
    lister: async () => {
      const lus = (await faire("readonly", (s) => s.getAll() as IDBRequest<Envoi[]>)) ?? [];
      const ids = new Set(lus.map((x) => x.id));
      return [...lus, ...[...memoire.values()].filter((x) => !ids.has(x.id))];
    },
    garder: async (e) => { memoire.set(e.id, e); if ((await faire("readwrite", (s) => s.put(e))) !== null) memoire.delete(e.id); },
    oter: async (id) => { memoire.delete(id); await faire("readwrite", (s) => s.delete(id)); },
  };
}
