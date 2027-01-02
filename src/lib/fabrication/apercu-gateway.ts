import { z } from 'zod';
import { screenChantierSchema,screenPieceSchema,screenChaineSchema,screenDetailSchema,screenDocumentInternal } from './ecran-contracts';
import { screenPlanningSchema } from './ecran-planning';
import { suiviSchema,type Suivi } from './ecran-suivi';
import { etatFicheSchema,lireContenuFiche,type EtatFiche,type FicheMontage } from './fiche-montage';
import { decoupeSchema,etatDebitSchema,lireContenuDebit,type Decoupe,type EtatDebit,type FicheDebit } from './fiche-debit';
import { etatFinitionSchema,lireContenuFinition,type EtatFinition,type FicheFinition } from './fiche-finition';

export type ApercuArgs = { _lecture: 'chantiers'|'pieces'|'piece'|'documents'|'planning'; _metier: number; _affaire?: string; _piece?: string; _tout?: boolean; _debut: number; _limite: number };
/** Transport injectable (essais sur base jetable) : une seule fonction en base, validée par les contrats des écrans. */
export type ApercuChainesArgs = { _metier: number; _affaire: string; _debut: number; _limite: number };
/** `rpcChaines` : seconde fonction, en lecture seule elle aussi, pour la chaîne des métiers des cartes. */
/** `rpcSuivi` : lecture du suivi ; elle rend null tant que la fonction manque en base. */
export type ApercuSuiviArgs = { _metier: number; _affaire: string };
/** `rpcFiche` : la fiche de montage, sans `_fiche` son état, avec `_fiche` son contenu ; null tant que la fonction manque en base. */
export type ApercuFicheArgs = { _metier: number; _piece: string; _genre: 'montage' | 'finition'; _fiche?: string };
/** `rpcAtelier` : plan de débit, découpe et finition ; null tant que la fonction manque en base. */
export type ApercuAtelierArgs = { _metier: number; _piece: string; _quoi: 'debit' | 'debit_contenu' | 'decoupe' | 'finition'; _fiche?: string };
export function createApercuGateway(rpc: (args: ApercuArgs) => Promise<unknown>, rpcChaines?: (args: ApercuChainesArgs) => Promise<unknown>, rpcSuivi?: (args: ApercuSuiviArgs) => Promise<unknown>, rpcFiche?: (args: ApercuFicheArgs) => Promise<unknown>, rpcAtelier?: (args: ApercuAtelierArgs) => Promise<unknown>) {
 const page = <T extends z.ZodTypeAny>(schema: T) => z.object({ total: z.number().nonnegative(), lignes: z.array(schema) }).strict();
 return {
  chantiers: async (metier: number, debut = 0) => page(screenChantierSchema).parse(await rpc({ _lecture: 'chantiers', _metier: metier, _debut: debut, _limite: 100 })),
  pieces: async (metier: number, affaire: string, tout = false, debut = 0) => page(screenPieceSchema).parse(await rpc({ _lecture: 'pieces', _metier: metier, _affaire: affaire, _tout: tout, _debut: debut, _limite: 100 })),
  piece: async (metier: number, piece: string) => screenDetailSchema.parse(await rpc({ _lecture: 'piece', _metier: metier, _piece: piece, _debut: 0, _limite: 100 })),
  documents: async (metier: number, piece: string, debut = 0) => page(screenDocumentInternal).parse(await rpc({ _lecture: 'documents', _metier: metier, _piece: piece, _debut: debut, _limite: 100 })),
  chaines: async (metier: number, affaire: string, debut = 0) => rpcChaines ? page(screenChaineSchema).parse(await rpcChaines({ _metier: metier, _affaire: affaire, _debut: debut, _limite: 200 })) : { total: 0, lignes: [] },
  suivi: async (metier: number, affaire: string): Promise<Suivi[] | null> => { const lu = rpcSuivi ? await rpcSuivi({ _metier: metier, _affaire: affaire }) : null; return lu === null ? null : z.array(suiviSchema).parse(lu); },
  fiche: async (metier: number, piece: string): Promise<EtatFiche | null> => etatFicheSchema.nullable().parse(rpcFiche ? await rpcFiche({ _metier: metier, _piece: piece, _genre: 'montage' }) : null),
  ficheContenu: async (metier: number, piece: string, fiche: string): Promise<FicheMontage | null> => lireContenuFiche(rpcFiche ? await rpcFiche({ _metier: metier, _piece: piece, _genre: 'montage', _fiche: fiche }) : null),
  debit: async (metier: number, piece: string): Promise<EtatDebit | null> => etatDebitSchema.nullable().parse(rpcAtelier ? await rpcAtelier({ _metier: metier, _piece: piece, _quoi: 'debit' }) : null),
  debitContenu: async (metier: number, piece: string, fiche: string): Promise<FicheDebit | null> => lireContenuDebit(rpcAtelier ? await rpcAtelier({ _metier: metier, _piece: piece, _quoi: 'debit_contenu', _fiche: fiche }) : null),
  decoupe: async (metier: number, piece: string): Promise<Decoupe | null> => decoupeSchema.nullable().parse(rpcAtelier ? await rpcAtelier({ _metier: metier, _piece: piece, _quoi: 'decoupe' }) : null),
  finition: async (metier: number, piece: string): Promise<EtatFinition | null> => etatFinitionSchema.nullable().parse(rpcAtelier ? await rpcAtelier({ _metier: metier, _piece: piece, _quoi: 'finition' }) : null),
  finitionContenu: async (metier: number, piece: string, fiche: string): Promise<FicheFinition | null> => lireContenuFinition(rpcFiche ? await rpcFiche({ _metier: metier, _piece: piece, _genre: 'finition', _fiche: fiche }) : null),
  planning: async (metier: number, debut = 0) => screenPlanningSchema.parse(await rpc({ _lecture: 'planning', _metier: metier, _debut: debut, _limite: 200 })),
 };
}
