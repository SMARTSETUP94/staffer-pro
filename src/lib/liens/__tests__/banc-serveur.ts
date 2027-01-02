// Le serveur des liens branché sur le banc : le client « administrateur » et le client d'une personne deviennent de
// petites doublures qui exécutent le vrai SQL ; le stockage est en mémoire.
import type { PGlite } from "@electric-sql/pglite";

export type Stockage = Map<string, Uint8Array>;

function rpcVers(db: () => PGlite, role: string) {
  return async (nom: string, args: Record<string, unknown>) => {
    const cles = Object.keys(args);
    const valeurs = cles.map((k) => {
      const v = args[k];
      return v !== null && typeof v === "object" ? JSON.stringify(v) : (v ?? null);
    });
    await db().exec(`SET ROLE ${role}`);
    try {
      const r = await db().query<{ r: unknown }>(
        `SELECT public.${nom}(${cles.map((k, i) => `${k} => $${i + 1}`).join(",")}) AS r`,
        valeurs,
      );
      return { data: r.rows[0]?.r ?? null, error: null };
    } catch (e) {
      const { code, message } = e as { code?: string; message: string };
      // Comme l'API de la base : une fonction pas encore créée répond PGRST202.
      return { data: null, error: { code: code === "42883" ? "PGRST202" : code, message } };
    } finally {
      await db().exec("RESET ROLE");
    }
  };
}

function stockage(fichiers: Stockage) {
  return {
    from: (seau: string) => ({
      upload: async (chemin: string, octets: Uint8Array) => {
        if (fichiers.has(`${seau}/${chemin}`)) return { error: { message: "already exists" } };
        fichiers.set(`${seau}/${chemin}`, new Uint8Array(octets));
        return { error: null };
      },
      download: async (chemin: string) => {
        const o = fichiers.get(`${seau}/${chemin}`);
        return o
          ? { data: new Blob([new Uint8Array(o)]), error: null }
          : { data: null, error: { message: "absent" } };
      },
      remove: async (chemins: string[]) => {
        for (const c of chemins) fichiers.delete(`${seau}/${c}`);
        return { error: null };
      },
    }),
  };
}

export const doublureAdmin = (db: () => PGlite, fichiers: Stockage) => ({
  rpc: rpcVers(db, "service_role"),
  storage: stockage(fichiers),
});

/** Le client d'une personne : `from`, `rpc`, `storage`, juste ce que bureau.server emploie. */
export function doublureCompte(
  db: () => PGlite,
  fichiers: Stockage,
  metier: Record<
    string,
    (a: Record<string, unknown>) => Promise<{ data?: unknown; error: { message: string } | null }>
  > = {},
) {
  const ecritures: string[] = [];
  const from = (table: string) => {
    let op: "select" | "update" | "insert" = "select";
    let valeurs: Record<string, unknown> = {};
    const filtres: [string, unknown][] = [];
    let colonnes = "*";
    const executer = async () => {
      const ou = (debut: number) =>
        filtres.length
          ? ` WHERE ${filtres.map(([c], i) => `${c} IS NOT DISTINCT FROM $${i + debut}`).join(" AND ")}`
          : "";
      const k = Object.keys(valeurs);
      try {
        if (op === "select") {
          const r = await db().query(
            `SELECT ${colonnes} FROM public.${table}${ou(1)}`,
            filtres.map(([, v]) => v),
          );
          return { data: r.rows, error: null };
        }
        ecritures.push(`${op} ${table}`);
        const sql =
          op === "insert"
            ? `INSERT INTO public.${table} (${k.join(",")}) VALUES (${k.map((_, i) => `$${i + 1}`).join(",")}) RETURNING ${colonnes}`
            : `UPDATE public.${table} SET ${k.map((c, i) => `${c} = $${i + 1}`).join(",")}${ou(k.length + 1)} RETURNING ${colonnes}`;
        const r = await db().query(sql, [
          ...k.map((c) => valeurs[c]),
          ...(op === "update" ? filtres.map(([, v]) => v) : []),
        ]);
        return { data: r.rows, error: null };
      } catch (e) {
        return { data: null, error: { message: (e as Error).message } };
      }
    };
    const premier = async () => {
      const r = await executer();
      return { data: r.data?.[0] ?? null, error: r.error };
    };
    const q = {
      select: (c: string) => ((colonnes = c), q),
      insert: (v: Record<string, unknown>) => ((op = "insert"), (valeurs = v), q),
      update: (v: Record<string, unknown>) => ((op = "update"), (valeurs = v), q),
      eq: (c: string, v: unknown) => (filtres.push([c, v]), q),
      is: (c: string, v: unknown) => (filtres.push([c, v]), q),
      maybeSingle: premier,
      single: premier,
      then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => executer().then(ok, ko),
    };
    return q;
  };
  return {
    ecritures,
    from,
    rpc: async (nom: string, args: Record<string, unknown>) => {
      ecritures.push(`rpc ${nom}`);
      return metier[nom]
        ? metier[nom](args)
        : { data: null, error: { message: "fonction absente" } };
    },
    storage: stockage(fichiers),
  };
}

export const PDF = (texte = "essai") => new TextEncoder().encode(`%PDF-1.7\n${texte}\n%%EOF`);
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
/** Un JPEG minimal portant un bloc EXIF (dont la position) à retirer. */
export const JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x0b,
  0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00,
  0x00, 0x3f, 0x00, 0x11, 0x22, 0xff, 0xd9,
]);

/** Les chemins métier existants, en doublures qui écrivent dans le banc et gardent leurs arguments. */
export function doublureMetier(
  db: () => PGlite,
  appels: Record<string, Record<string, unknown>[]>,
) {
  const un = async (sql: string, args: unknown[]) =>
    (await db().query<{ v: unknown }>(sql, args)).rows[0]?.v;
  return {
    soft_delete_affaire_document: async (a: Record<string, unknown>) => {
      (appels["soft_delete"] ??= []).push(a);
      const id = await un(
        "UPDATE affaire_documents SET deleted_at=now() WHERE id=$1 AND deleted_at IS NULL RETURNING id v",
        [a["_id"]],
      );
      return id
        ? { data: { id }, error: null }
        : { data: null, error: { message: "Document introuvable" } };
    },
    bon_commande_enregistrer: async (a: Record<string, unknown>) => {
      (appels["bon"] ??= []).push(a);
      const deja = await un(
        "SELECT count(*)::int v FROM affaire_bons_commande WHERE affaire_id=$1 AND numero=$2",
        [a["_affaire_id"], a["_numero"]],
      );
      if (deja) return { error: { message: "Le bon de commande est déjà enregistré" } };
      const id = await un(
        "INSERT INTO affaire_bons_commande (affaire_id,numero,date_reception,devis_id,mentions_facture,document_id,note) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id v",
        [
          "_affaire_id",
          "_numero",
          "_date_reception",
          "_devis_id",
          "_mentions_facture",
          "_document_id",
          "_note",
        ].map((k) => a[k]),
      );
      return { data: { bon_commande_id: id }, error: null };
    },
  };
}
