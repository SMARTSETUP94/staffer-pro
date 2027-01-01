import type { Coche, GesteCoche } from '@/lib/fabrication/fiche-montage';

/**
 * Les lignes cochées de « Réunir », sans écran. Chaque appui se voit tout de suite, chaque ligne part seule.
 * Deux tablettes ne s'effacent pas : on envoie « cette ligne, cochée », jamais la liste entière.
 */
export type Coches = {
  /** Ce que l'écran montre : la base, plus les appuis pas encore confirmés. */
  lire: () => ReadonlyMap<string, string | null>;
  toucher: (cle: string, prenom: string | null) => void;
  relire: (coches: readonly Coche[]) => void;
};
export function creerCoches(depart: readonly Coche[], envoyer: (cle: string, coche: boolean) => Promise<GesteCoche | null>, changer: () => void): Coches {
  let base = new Map<string, string | null>(depart.map(c => [c.cle, c.par]));
  const attente = new Map<string, { coche: boolean; par: string | null; n: number }>(); let numero = 0;
  let file: Promise<void> = Promise.resolve();
  const lire = () => {
    const vu = new Map(base);
    for (const [cle, a] of attente) { if (a.coche) vu.set(cle, vu.get(cle) ?? a.par); else vu.delete(cle); }
    return vu;
  };
  return {
    lire,
    toucher: (cle, par) => {
      const coche = !lire().has(cle); numero += 1; const n = numero; attente.set(cle, { coche, par, n }); changer();
      file = file.then(async () => {
        // un second appui sur la même ligne, avant l'envoi, remplace le premier
        if (attente.get(cle)?.n !== n) return;
        const recu = await envoyer(cle, coche).catch(() => null);
        if (attente.get(cle)?.n === n) attente.delete(cle);
        if (recu && !recu.remplacee) base = new Map(recu.coches.map(c => [c.cle, c.par]));
        changer();
      });
    },
    // une relecture partie avant un appui ne l'efface pas : il reste par-dessus jusqu'à la réponse
    relire: coches => { base = new Map(coches.map(c => [c.cle, c.par])); changer(); },
  };
}
