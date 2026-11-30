import { z } from 'zod';
import { screenChantierSchema,screenPieceSchema,screenDetailSchema,screenDocumentInternal } from './ecran-contracts';
import { screenPlanningSchema } from './ecran-planning';

export type ApercuArgs = { _lecture: 'chantiers'|'pieces'|'piece'|'documents'|'planning'; _metier: number; _affaire?: string; _piece?: string; _tout?: boolean; _debut: number; _limite: number };
/** Transport injectable (essais sur base jetable) : une seule fonction en base, validée par les contrats des écrans. */
export function createApercuGateway(rpc: (args: ApercuArgs) => Promise<unknown>) {
 const page = <T extends z.ZodTypeAny>(schema: T) => z.object({ total: z.number().nonnegative(), lignes: z.array(schema) }).strict();
 return {
  chantiers: async (metier: number, debut = 0) => page(screenChantierSchema).parse(await rpc({ _lecture: 'chantiers', _metier: metier, _debut: debut, _limite: 100 })),
  pieces: async (metier: number, affaire: string, tout = false, debut = 0) => page(screenPieceSchema).parse(await rpc({ _lecture: 'pieces', _metier: metier, _affaire: affaire, _tout: tout, _debut: debut, _limite: 100 })),
  piece: async (metier: number, piece: string) => screenDetailSchema.parse(await rpc({ _lecture: 'piece', _metier: metier, _piece: piece, _debut: 0, _limite: 100 })),
  documents: async (metier: number, piece: string, debut = 0) => page(screenDocumentInternal).parse(await rpc({ _lecture: 'documents', _metier: metier, _piece: piece, _debut: debut, _limite: 100 })),
  planning: async (metier: number, debut = 0) => screenPlanningSchema.parse(await rpc({ _lecture: 'planning', _metier: metier, _debut: debut, _limite: 200 })),
 };
}
