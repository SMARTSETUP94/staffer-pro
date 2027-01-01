import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { mutateScreen, readScreenFiche, readScreenFicheContenu } from '@/lib/fabrication/ecran.functions';
import { readApercuFiche, readApercuFicheContenu } from '@/lib/fabrication/apercu.functions';
import type { EtatFiche, FicheMontage, GesteCoche } from '@/lib/fabrication/fiche-montage';
import type { ScreenIdentity } from '@/lib/fabrication/ecran-contracts';
import type { PositionFiche } from './FicheMontage';

/** Ce qui est coché ailleurs se relit tant que la pièce est ouverte ; cocher ne sonne pas. */
const RELECTURE_COCHES_MS = 10_000;
const DEBUT: PositionFiche = { module: 0, etape: 0 };
type Metier = ScreenIdentity['metier_ids'][number];
export type FicheOuverte = { etat: EtatFiche; contenu: FicheMontage | null; position: PositionFiche; setPosition: (p: PositionFiche) => void; cocher: (cle: string, coche: boolean, prenom: string | null) => Promise<GesteCoche | null>; toutDecocher: () => Promise<void> };

/**
 * La fiche de montage de la pièce ouverte, ou null : pas de fiche, pas encore de fonctions en base, ou fiche illisible.
 * L'état (quelle fiche, quelles lignes cochées) se relit ; le contenu se lit une fois par fiche.
 */
export function useFicheMontage({ poste, metier, piece, apercu, relecture, onRemplacee, onErreur }: {
  poste: string | undefined; metier: Metier; piece: string | null; apercu: boolean; relecture: number | false; onRemplacee: () => void; onErreur: (message: string) => void;
}): FicheOuverte | null {
  const qc = useQueryClient();
  const etatPoste = useServerFn(readScreenFiche); const etatVue = useServerFn(readApercuFiche); const contenuPoste = useServerFn(readScreenFicheContenu); const contenuVue = useServerFn(readApercuFicheContenu); const ecrire = useServerFn(mutateScreen);
  const cle = ['atelier-ecran', 'fiche', poste, metier, piece];
  const etat = useQuery({ queryKey: cle, enabled: Boolean(poste && piece), retry: false, refetchInterval: q => (q.state.data ? RELECTURE_COCHES_MS : relecture), queryFn: async () => (piece ? (apercu ? etatVue : etatPoste)({ data: { metier, piece } }) : null) });
  const id = etat.data?.id;
  const contenu = useQuery({ queryKey: ['atelier-fiche', poste, id], enabled: Boolean(poste && piece && id), retry: 1, staleTime: Infinity, gcTime: 600_000, queryFn: async () => (piece && id ? (apercu ? contenuVue : contenuPoste)({ data: { metier, piece, fiche: id } }) : null) });
  const [position, setPosition] = useState(DEBUT);
  const vue = useRef<{ piece: string; id: string } | null>(null); const remplacee = useRef(onRemplacee); remplacee.current = onRemplacee;
  useEffect(() => {
    const avant = vue.current; vue.current = piece && id ? { piece, id } : null;
    if (!piece || !id || (avant?.piece === piece && avant.id === id)) return;
    setPosition(DEBUT);
    if (avant?.piece === piece) remplacee.current();
  }, [piece, id]);
  if (!piece || !etat.data || contenu.data === null) return null;
  const actuel = etat.data;
  // Une relecture partie avant le geste ne doit pas l'effacer.
  const poser = (lu: GesteCoche) => { if (lu.remplacee) void qc.invalidateQueries({ queryKey: cle }); else qc.setQueryData(cle, (e: EtatFiche | null | undefined) => (e && e.id === actuel.id ? { ...e, coches: lu.coches } : e)); };
  return {
    etat: actuel, contenu: contenu.data ?? null, position, setPosition,
    cocher: async (ligne, coche, prenom) => {
      await qc.cancelQueries({ queryKey: cle });
      const envoi = () => ecrire({ data: { action: 'cocher', metier, piece, fiche: actuel.id, cle: ligne, coche, ...(prenom ? { prenom } : {}) } });
      // Le même geste deux fois ne change rien : une coupure courte se rattrape par un second essai.
      const lu = await envoi().catch(() => new Promise(r => setTimeout(r, 1200)).then(envoi)).catch(() => null);
      if (!lu?.coches) { onErreur('Ligne non enregistrée. Touche-la à nouveau.'); return null; }
      poser(lu.coches); return lu.coches;
    },
    toutDecocher: async () => {
      await qc.cancelQueries({ queryKey: cle });
      const lu = await ecrire({ data: { action: 'tout_decocher', metier, piece, fiche: actuel.id } }).catch(() => null);
      if (lu?.coches) poser(lu.coches); else onErreur('Rien n’a été décoché. Essaie à nouveau.');
    },
  };
}
