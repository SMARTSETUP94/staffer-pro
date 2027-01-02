/** Seule sonde : gardée à part pour que les droits du connecteur ne chargent rien d'autre. */
type Db = { rpc: unknown };
/** La base connaît-elle les visuels ? « Oui » est gardé ; « non » n'est redemandé qu'après dix minutes. */
let sonde: { pret: boolean; jusqua: number } | null = null;
export const oublierSondeVisuels = () => { sonde = null; };
export async function visuelsEnPlace(db: Db, maintenant = Date.now()): Promise<boolean> {
  if (sonde && maintenant < sonde.jusqua) return sonde.pret;
  const r = await (db.rpc as any)("visuels_pret");
  const pret = !r?.error && r?.data === true;
  sonde = { pret, jusqua: pret ? Number.POSITIVE_INFINITY : maintenant + 600_000 };
  return pret;
}
