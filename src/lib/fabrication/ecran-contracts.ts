import { z } from 'zod';
import { metierSchema } from './contracts';
export const SCREEN_IDLE_MS = 120_000;
export const SCREEN_UNDO_MS = 6_000;
export const SCREEN_CONTROL_MS = 15_000;
const nullable = z.string().nullable();
export const identitySchema = z.object({poste_id:z.string().uuid(),libelle:z.string(),metier_ids:z.array(metierSchema).min(1)}).strict();
export const screenChantierSchema = z.object({id:z.string().uuid(),numero:z.string(),nom:z.string(),date_montage:nullable,total:z.coerce.number(),terminees:z.coerce.number()}).strict();
export const screenEtatSchema = z.object({metier_id:metierSchema,ordre:z.number(),statut:z.enum(['a_faire','termine']),par:nullable,termine_le:nullable}).strict();
export const screenPieceSchema = z.object({id:z.string().uuid(),code:nullable,nom:z.string(),quantite:z.coerce.number(),emplacement:nullable,dimensions:nullable,finition:nullable,ordre:z.coerce.number(),statut:z.enum(['a_faire','termine']),termine_le:nullable,par:nullable,prete:z.boolean(),precedent:z.object({metier_id:metierSchema,statut:z.enum(['a_faire','termine'])}).nullable(),attend_metier_ids:z.array(metierSchema)}).strict();
export const screenDetailSchema = z.object({id:z.string().uuid(),code:nullable,nom:z.string(),quantite:z.coerce.number(),emplacement:nullable,dimensions:nullable,finition:nullable,description:nullable,note_atelier:nullable,lien_3d:nullable,metiers:z.array(screenEtatSchema)}).strict();
export const screenDocumentInternal = z.object({id:z.string().uuid(),filename:z.string(),mime_type:z.string(),taille_bytes:z.coerce.number(),storage_path:z.string(),usage:z.enum(['plan','photo','3d','document'])}).strict();
export const screenDocumentSchema = screenDocumentInternal.omit({storage_path:true}).extend({url:z.string()}).strict();
export const directEventSchema = z.object({id:z.string().uuid(),code_piece:nullable,nom_piece:nullable,acteur_libelle:z.string(),survenu_le:z.string(),evenement:z.enum(['termine','annule','rouvert','photo'])}).strict();
export const doneSchema = z.object({deja_termine:z.boolean(),par:nullable,quand:nullable,validation_id:z.string().uuid().optional(),annuler_jusqua:z.string().optional()}).strict();
export const screenRequestSchema = z.object({metier:metierSchema,affaire:z.string().uuid().optional(),piece:z.string().uuid().optional(),tout:z.boolean().default(false),debut:z.number().int().min(0).default(0)}).strict();
export type ScreenIdentity = z.infer<typeof identitySchema>;
export type ScreenChantier = z.infer<typeof screenChantierSchema>;
export type ScreenPiece = z.infer<typeof screenPieceSchema>;
export type ScreenDetail = z.infer<typeof screenDetailSchema>;
export type ScreenDocument = z.infer<typeof screenDocumentSchema>;
export type DirectEvent = z.infer<typeof directEventSchema>;
export type ScreenRequest = z.input<typeof screenRequestSchema>;
export function montageUrgent(date: string|null, today: string): boolean {
 if(!date)return false;
 return Date.parse(`${date}T12:00:00Z`)-Date.parse(`${today}T12:00:00Z`)<=7*86_400_000;
}
export function undoRemaining(until: string, serverNow: string, elapsed: number): number {
 return Math.max(0,Math.min(SCREEN_UNDO_MS,Date.parse(until)-Date.parse(serverNow)-elapsed));
}
export type EtatSessionEcran='active'|'revoquee'|'absente'|'indisponible';
/** Session perdue = révoquée ou absente ; une panne (« indisponible ») ou une coupure réseau garde l'affichage. */
export const sessionPerdue=(etat:EtatSessionEcran)=>etat==='revoquee'||etat==='absente';
export const VERSION_CHECK_MS = 300_000;
/** Empreinte de la version publiée : les fichiers /assets/ référencés par la page. Vide en développement. */
export function signatureVersion(html:string) {
 return [...new Set(html.match(/\/assets\/[A-Za-z0-9_.~-]+\.(?:js|css)/g)??[])].sort().join('|');
}
export const versionChangee=(reference:string,actuelle:string)=>reference!==''&&actuelle!==''&&reference!==actuelle;
/** Ticket d'appairage tiré d'un code ou d'un lien collé ; null si la saisie n'en contient pas (rien n'est alors envoyé au serveur). */
export function ticketAppairage(saisie: string): string | null {
 const valeur = saisie.trim();
 if (/^[0-9a-f]{64}$/i.test(valeur)) return valeur.toLowerCase();
 const lien = /[#?&]appairage=([0-9a-f]{64})(?![0-9a-f])/i.exec(valeur);
 return lien?.[1]?.toLowerCase() ?? null;
}
