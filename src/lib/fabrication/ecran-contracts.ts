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
export const screenChaineSchema = z.object({id:z.string().uuid(),metiers:z.array(z.object({metier_id:metierSchema,statut:z.enum(['a_faire','termine'])}).strict())}).strict();
export type ScreenChaine = z.infer<typeof screenChaineSchema>;
export const screenTousRequestSchema = z.object({affaire:z.string().uuid()}).strict();
export const screenChainesRequestSchema = z.object({metier:metierSchema,affaire:z.string().uuid()}).strict();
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
/** Vue d'une session : « atelier » = écran d'entrée « Qui est où – Atelier », planning seul, aucune validation. */
export const vueSessionSchema = z.enum(['poste','atelier']);
export type VueSession = z.infer<typeof vueSessionSchema>;
export const sessionSchema = identitySchema.extend({vue:vueSessionSchema}).strict();
/** Jeton d'un lien permanent (256 bits en hexadécimal) ; null si la valeur n'en est pas un : rien n'est alors envoyé à la base. */
export function jetonLien(valeur: string): string | null {
 return /^[0-9a-f]{64}$/.test(valeur) ? valeur : null;
}
export const cheminLienEcran=(jeton:string)=>`/atelier-ecran/l/${jeton}`;
/** Navigateur résumé pour le journal des ouvertures : famille et appareil seulement, jamais l'en-tête complet. */
export function resumeNavigateur(agent: string | null | undefined): string {
 const u=(agent??'').slice(0,400);
 const nav=/Edg(e|A|iOS)?\//.test(u)?'Edge':/SamsungBrowser\//.test(u)?'Samsung Internet':/Firefox\/|FxiOS\//.test(u)?'Firefox':/OPR\//.test(u)?'Opera':/Chrome\/|CriOS\//.test(u)?'Chrome':/Safari\//.test(u)?'Safari':'Navigateur inconnu';
 const appareil=/iPad/.test(u)?'iPad':/iPhone/.test(u)?'iPhone':/Tizen|Web0S|SMART-TV|SmartTV/i.test(u)?'Téléviseur':/Android/.test(u)?(/Mobile/.test(u)?'Android':'Tablette Android'):/Windows/.test(u)?'Windows':/CrOS/.test(u)?'ChromeOS':/Macintosh|Mac OS X/.test(u)?'Mac':/Linux/.test(u)?'Linux':'';
 return appareil?`${nav} · ${appareil}`:nav;
}
export const etatLienSchema = z.object({poste_id:z.string().uuid(),libelle:z.string(),actif:z.boolean(),entree:z.boolean(),lien_cree_le:nullable,sessions_ouvertes:z.coerce.number(),ouvertures:z.array(z.object({le:z.string(),navigateur:nullable}).strict())}).strict();
export type EtatLien = z.infer<typeof etatLienSchema>;
export const AVERTISSEMENT_LIEN='Toute personne qui a ce lien voit l’écran et peut valider des pièces. Ne le partagez qu’avec l’atelier. Régénérez-le en cas de doute.';
