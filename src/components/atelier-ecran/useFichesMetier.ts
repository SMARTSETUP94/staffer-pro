import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { mutateScreen, readScreenAtelier, readScreenAtelierContenu } from '@/lib/fabrication/ecran.functions';
import { readApercuAtelier, readApercuAtelierContenu } from '@/lib/fabrication/apercu.functions';
import type { Decoupe, EtatDebit, FicheDebit, GestePanneau } from '@/lib/fabrication/fiche-debit';
import type { EtatFinition, FicheFinition } from '@/lib/fabrication/fiche-finition';
import { creerCoches, type Coches } from '@/lib/fabrication/fiche-coches';
import type { ScreenIdentity } from '@/lib/fabrication/ecran-contracts';

/** Ce qui est fait ailleurs se relit tant que la pièce est ouverte ; dire « découpé » ne sonne pas. */
const RELECTURE_MS = 10_000;
type Metier = ScreenIdentity['metier_ids'][number];
type Lecture = { poste: string | undefined; metier: Metier; piece: string | null; apercu: boolean; actif: boolean };

export type DebitOuvert = {
  etat: EtatDebit; contenu: FicheDebit | null;
  /** Ce que l'écran montre : la base, plus les gestes pas encore confirmés. */
  faits: ReadonlyMap<string, number>; par: ReadonlyMap<string, string>;
  panneau: string | null; choisir: (cle: string) => void;
  regler: (cle: string, de: number, a: number, prenom: string | null) => void;
};
const CLE_ETAT = (quoi: string, l: Lecture) => ['atelier-ecran', quoi, l.poste, l.metier, l.piece];
const estRemplacee = (avant: { piece: string; id: string } | null, piece: string, id: string) => avant?.piece === piece && avant.id !== id;
/** Prévient une fois quand la fiche affichée est remplacée par une autre, sur la même pièce. */
function useRemplacement(piece: string | null, id: string | undefined, onRemplacee: () => void) {
  const vue = useRef<{ piece: string; id: string } | null>(null); const dire = useRef(onRemplacee); dire.current = onRemplacee;
  useEffect(() => { const avant = vue.current; vue.current = piece && id ? { piece, id } : null; if (piece && id && estRemplacee(avant, piece, id)) dire.current(); }, [piece, id]);
}

/** Le plan de débit du chantier, ouvert depuis une pièce du Numérique. null : pas de plan, ou pas encore de fonctions en base. */
export function useDebit({ relecture, onRemplacee, onErreur, ...l }: Lecture & { relecture: number | false; onRemplacee: () => void; onErreur: (message: string) => void }): DebitOuvert | null {
  const qc = useQueryClient(); const { poste, metier, piece, apercu } = l; const actif = l.actif && Boolean(poste && piece);
  const etatPoste = useServerFn(readScreenAtelier); const etatVue = useServerFn(readApercuAtelier); const contenuPoste = useServerFn(readScreenAtelierContenu); const contenuVue = useServerFn(readApercuAtelierContenu); const ecrire = useServerFn(mutateScreen);
  const cle = CLE_ETAT('debit', l);
  const etat = useQuery({ queryKey: cle, enabled: actif, retry: false, refetchInterval: q => (q.state.data ? RELECTURE_MS : relecture), queryFn: async () => (piece ? (await (apercu ? etatVue : etatPoste)({ data: { metier, piece, quoi: 'debit' } })).debit : null) });
  const id = etat.data?.id;
  const contenu = useQuery({ queryKey: ['atelier-debit', poste, id], enabled: actif && Boolean(id), retry: 1, staleTime: Infinity, gcTime: 600_000, queryFn: async () => (piece && id ? (await (apercu ? contenuVue : contenuPoste)({ data: { metier, piece, fiche: id, quoi: 'debit' } })).debit : null) });
  const [attente, setAttente] = useState<ReadonlyMap<string, number>>(new Map()); const file = useRef<Promise<void>>(Promise.resolve()); const numero = useRef(new Map<string, number>()); const [panneau, choisir] = useState<string | null>(null);
  useRemplacement(piece, id, onRemplacee);
  const lus = etat.data?.faits;
  const faits = useMemo(() => { const m = new Map((lus ?? []).map(f => [f.cle, f.faits])); for (const [c, n] of attente) m.set(c, n); return m; }, [lus, attente]);
  const par = useMemo(() => new Map((lus ?? []).flatMap(f => (f.par ? [[f.cle, f.par] as const] : []))), [lus]);
  if (!actif || !piece || !etat.data || contenu.data === null) return null;
  const actuel = etat.data;
  const poser = (lu: GestePanneau) => { if (lu.remplacee) void qc.invalidateQueries({ queryKey: cle }); else qc.setQueryData(cle, (e: EtatDebit | null | undefined) => (e && e.id === actuel.id ? { ...e, faits: lu.faits } : e)); };
  return {
    etat: actuel, contenu: contenu.data ?? null, faits, par, panneau, choisir,
    regler: (c, de, a, prenom) => {
      const n = (numero.current.get(c) ?? 0) + 1; numero.current.set(c, n); setAttente(m => new Map(m).set(c, a));
      // Un geste à la fois, dans l'ordre : le suivant part du compte que le premier a laissé.
      file.current = file.current.then(async () => {
        await qc.cancelQueries({ queryKey: cle });
        const operation = crypto.randomUUID(); // le même envoi refait ne compte qu'une fois
        const envoi = () => ecrire({ data: { action: 'panneau', metier, piece, fiche: actuel.id, cle: c, de, a, operation, ...(prenom ? { prenom } : {}) } });
        const lu = await envoi().catch(() => new Promise(r => setTimeout(r, 1200)).then(envoi)).catch(() => null);
        if (numero.current.get(c) === n) setAttente(m => { const r = new Map(m); r.delete(c); return r; });
        if (!lu?.panneau) { onErreur('Panneau non enregistré. Touche-le à nouveau.'); return; }
        poser(lu.panneau);
        if (!lu.panneau.remplacee && !lu.panneau.ecrit) onErreur('Une autre tablette vient de changer ce panneau. Vérifie le compte.');
      });
    },
  };
}

/** Ce qui est déjà découpé pour la pièce ouverte, repère par repère. null : rien à en dire. */
export function useDecoupe(l: Lecture): Decoupe | null {
  const { poste, metier, piece, apercu } = l; const actif = l.actif && Boolean(poste && piece); const lirePoste = useServerFn(readScreenAtelier); const lireVue = useServerFn(readApercuAtelier);
  const q = useQuery({ queryKey: CLE_ETAT('decoupe', l), enabled: actif, retry: false, refetchInterval: x => (x.state.data ? RELECTURE_MS : false), queryFn: async () => (piece ? (await (apercu ? lireVue : lirePoste)({ data: { metier, piece, quoi: 'decoupe' } })).decoupe : null) });
  return actif ? (q.data ?? null) : null;
}

export type FinitionOuverte = { etat: EtatFinition; contenu: FicheFinition | null; coches: Coches };
/** Teintes, faces et étapes de la pièce ouverte en Peinture. */
export function useFinition({ relecture, onRemplacee, onErreur, ...l }: Lecture & { relecture: number | false; onRemplacee: () => void; onErreur: (message: string) => void }): FinitionOuverte | null {
  const qc = useQueryClient(); const { poste, metier, piece, apercu } = l; const actif = l.actif && Boolean(poste && piece);
  const etatPoste = useServerFn(readScreenAtelier); const etatVue = useServerFn(readApercuAtelier); const contenuPoste = useServerFn(readScreenAtelierContenu); const contenuVue = useServerFn(readApercuAtelierContenu); const ecrire = useServerFn(mutateScreen);
  const cle = CLE_ETAT('finition', l);
  const etat = useQuery({ queryKey: cle, enabled: actif, retry: false, refetchInterval: q => (q.state.data ? RELECTURE_MS : relecture), queryFn: async () => (piece ? (await (apercu ? etatVue : etatPoste)({ data: { metier, piece, quoi: 'finition' } })).finition : null) });
  const id = etat.data?.id;
  const contenu = useQuery({ queryKey: ['atelier-finition', poste, id], enabled: actif && Boolean(id), retry: 1, staleTime: Infinity, gcTime: 600_000, queryFn: async () => (piece && id ? (await (apercu ? contenuVue : contenuPoste)({ data: { metier, piece, fiche: id, quoi: 'finition' } })).finition : null) });
  useRemplacement(piece, id, onRemplacee);
  const [, redessiner] = useState(0);
  const lues = etat.data?.coches;
  // Une fiche, un jeu de lignes cochées : il repart de ce que la base rend. Ses envois restent attachés à sa pièce et à sa
  // fiche, même si un autre objet est ouvert avant que la file soit vide : les clés d'étapes sont les mêmes d'une pièce à l'autre.
  const jeu = useMemo(() => {
    const auteurs = new Map<string, string | null>();
    const envoyer = async (c: string, coche: boolean) => {
      if (!piece || !id) return null; await qc.cancelQueries({ queryKey: cle });
      const auteur = auteurs.get(c);
      const envoi = () => ecrire({ data: { action: 'cocher', metier, piece, fiche: id, cle: c, coche, ...(auteur ? { prenom: auteur } : {}) } });
      const lu = await envoi().catch(() => new Promise(r => setTimeout(r, 1200)).then(envoi)).catch(() => null);
      if (!lu?.coches) { onErreur('Étape non enregistrée. Touche-la à nouveau.'); return null; }
      const recu = lu.coches; if (recu.remplacee) void qc.invalidateQueries({ queryKey: cle }); else qc.setQueryData(cle, (e: EtatFinition | null | undefined) => (e && e.id === id ? { ...e, coches: recu.coches } : e));
      return recu;
    };
    const c = creerCoches([], envoyer, () => redessiner(n => n + 1));
    return { ...c, toucher: (k: string, prenom: string | null) => { auteurs.set(k, prenom); c.toucher(k, prenom); } };
  }, [id]);
  useEffect(() => { jeu.relire(lues ?? []); }, [jeu, lues]);
  if (!actif || !etat.data || contenu.data === null) return null;
  return { etat: etat.data, contenu: contenu.data ?? null, coches: jeu };
}
