import { z } from 'zod';
import { identitySchema,sessionSchema,screenChantierSchema,screenPieceSchema,screenChaineSchema,screenDetailSchema,screenDocumentInternal,directEventSchema,doneSchema } from './ecran-contracts';
import { screenPlanningSchema } from './ecran-planning';
import { tailleCartesSchema } from './ecran-objets-grille';
import { metierSchema } from './contracts';
import { suiviSchema,gesteSchema,type Suivi } from './ecran-suivi';
import { etatFicheSchema,gesteCocheSchema,lireContenuFiche,type EtatFiche,type FicheMontage } from './fiche-montage';
import { decoupeSchema,etatDebitSchema,gestePanneauSchema,lireContenuDebit,type Decoupe,type EtatDebit,type FicheDebit } from './fiche-debit';
import { etatFinitionSchema,lireContenuFinition,type EtatFinition,type FicheFinition } from './fiche-finition';
import { fichierEcranSchema,gesteVisuelSchema,visuelEcranSchema,type VisuelEcran } from '../visuels/ecran';
// theme : absent tant que la migration des réglages n'est pas appliquée (l'écran est alors en thème clair).
// metier_defaut : métier du premier affichage (facultatif). tous_metiers : vrai dès que la base ouvre les six métiers à toute session écran.
export const reglagesEcranSchema=z.object({taille_cartes:tailleCartesSchema,theme:z.enum(['clair','sombre']).default('clair'),metier_defaut:metierSchema.nullable().default(null),tous_metiers:z.boolean().default(false)}).strict();
const REGLAGES_DEFAUT={taille_cartes:'automatique' as const,theme:'clair' as const,metier_defaut:null,tous_metiers:false};
export type ScreenRPC = 'visuels_ecran'|'visuels_ecran_fichier'|'visuels_ecran_imprimer'|'fabrication_ecran_identite'|'fabrication_ecran_appairer'|'fabrication_ecran_chantiers'|'fabrication_ecran_pieces'|'fabrication_ecran_piece'|'fabrication_ecran_documents'|'fabrication_ecran_terminer'|'fabrication_ecran_annuler'|'fabrication_ecran_signaler'|'fabrication_ecran_photo'|'fabrication_ecran_direct'|'fabrication_ecran_planning_couleurs'|'fabrication_ecran_session'|'fabrication_ecran_lien_ouvrir'|'fabrication_ecran_reglages'|'fabrication_ecran_chaines'|'fabrication_ecran_suivi'|'fabrication_ecran_commencer'|'fabrication_ecran_pas_commence'|'fabrication_ecran_compter'|'fabrication_ecran_terminer_par'|'fabrication_ecran_fiche'|'fabrication_ecran_fiche_contenu'|'fabrication_ecran_fiche_cocher'|'fabrication_ecran_fiche_tout_decocher'|'fabrication_ecran_debit'|'fabrication_ecran_debit_contenu'|'fabrication_ecran_panneau'|'fabrication_ecran_decoupe'|'fabrication_ecran_finition';
// 42501 sur le contrôle d'identité = session révoquée, expirée ou poste désactivé ; toute autre erreur est une panne passagère.
export class ScreenAccessError extends Error { constructor(message:string,readonly code?:string){super(message);this.name='ScreenAccessError';} }
/** Code renvoyé par l'API de la base quand une fonction n'existe pas encore. */
export const FONCTION_ABSENTE='PGRST202';
export const estRevocation=(error:unknown)=>error instanceof ScreenAccessError&&error.code==='42501';
export interface ScreenTransport { rpc(name:ScreenRPC,args:Record<string,unknown>):Promise<unknown> }
export function createScreenGateway(transport:ScreenTransport) {
 const call=(name:ScreenRPC,args:Record<string,unknown>)=>transport.rpc(name,args);
 const page=<T extends z.ZodTypeAny>(schema:T)=>z.object({total:z.number().nonnegative(),lignes:z.array(schema)}).strict();
 return {
  identity:async(hash:string)=>identitySchema.parse(await call('fabrication_ecran_identite',{_empreinte:hash})),
  // Identité et vue de la session ; avant la migration du lien permanent la fonction manque et le transport lève FONCTION_ABSENTE.
  session:async(hash:string)=>{try{return sessionSchema.parse(await call('fabrication_ecran_session',{_empreinte:hash}));}catch(error){if(!(error instanceof ScreenAccessError&&error.code===FONCTION_ABSENTE))throw error;return {...identitySchema.parse(await call('fabrication_ecran_identite',{_empreinte:hash})),vue:'poste' as const};}},
  openLink:async(lien:string,actuelle:string|null,nouvelle:string,navigateur:string)=>z.object({nouvelle:z.boolean()}).strict().parse(await call('fabrication_ecran_lien_ouvrir',{_lien:lien,_actuelle:actuelle,_nouvelle:nouvelle,_navigateur:navigateur})),
  // Réglages d'affichage du poste ; tant que la fonction manque (migration non appliquée), l'écran reste en automatique.
  reglages:async(hash:string)=>{try{return reglagesEcranSchema.parse(await call('fabrication_ecran_reglages',{_empreinte:hash}));}catch(error){if(!(error instanceof ScreenAccessError&&error.code===FONCTION_ABSENTE))throw error;return REGLAGES_DEFAUT;}},
  // Chaîne des métiers des pièces d'un chantier ; vide tant que la fonction manque (les cartes gardent leur badge d'état).
  chaines:async(hash:string,metier:number,affaire:string,debut=0)=>{try{return page(screenChaineSchema).parse(await call('fabrication_ecran_chaines',{_empreinte:hash,_metier:metier,_affaire:affaire,_debut:debut,_limite:200}));}catch(error){if(!(error instanceof ScreenAccessError&&error.code===FONCTION_ABSENTE))throw error;return {total:0,lignes:[]};}},
  planning:async(hash:string,metier:number,debut=0)=>screenPlanningSchema.parse(await call('fabrication_ecran_planning_couleurs',{_empreinte:hash,_metier:metier,_debut:debut,_limite:200})),
  pair:async(ticket:string,hash:string)=>z.string().uuid().parse(await call('fabrication_ecran_appairer',{_appairage:ticket,_session:hash})),
  chantiers:async(hash:string,metier:number,debut=0)=>page(screenChantierSchema).parse(await call('fabrication_ecran_chantiers',{_empreinte:hash,_metier:metier,_debut:debut,_limite:100})),
  pieces:async(hash:string,metier:number,affaire:string,tout=false,debut=0)=>page(screenPieceSchema).parse(await call('fabrication_ecran_pieces',{_empreinte:hash,_metier:metier,_affaire:affaire,_tout:tout,_debut:debut,_limite:100})),
  piece:async(hash:string,metier:number,piece:string)=>screenDetailSchema.parse(await call('fabrication_ecran_piece',{_empreinte:hash,_metier:metier,_piece:piece})),
  documents:async(hash:string,metier:number,piece:string,debut=0)=>page(screenDocumentInternal).parse(await call('fabrication_ecran_documents',{_empreinte:hash,_metier:metier,_piece:piece,_debut:debut,_limite:100})),
  done:async(hash:string,metier:number,piece:string)=>doneSchema.parse(await call('fabrication_ecran_terminer',{_empreinte:hash,_metier:metier,_piece:piece})),
  // Suivi (qui travaille, commencé, faits) : null tant que ses fonctions manquent en base, l'écran reste alors inchangé.
  suivi:async(hash:string,metier:number,affaire:string):Promise<Suivi[]|null>=>{try{return z.array(suiviSchema).parse(await call('fabrication_ecran_suivi',{_empreinte:hash,_metier:metier,_affaire:affaire}));}catch(error){if(!(error instanceof ScreenAccessError&&error.code===FONCTION_ABSENTE))throw error;return null;}},
  commencer:async(hash:string,metier:number,piece:string,prenom:string)=>gesteSchema.parse(await call('fabrication_ecran_commencer',{_empreinte:hash,_metier:metier,_piece:piece,_prenom:prenom})),
  pasCommence:async(hash:string,metier:number,piece:string)=>{await call('fabrication_ecran_pas_commence',{_empreinte:hash,_metier:metier,_piece:piece});},
  compter:async(hash:string,metier:number,piece:string,ecart:number,operation:string,prenom:string)=>gesteSchema.parse(await call('fabrication_ecran_compter',{_empreinte:hash,_metier:metier,_piece:piece,_ecart:ecart,_operation:operation,_prenom:prenom})),
  // « Terminer » avec prénom ; sans prénom, ou si la fonction manque, c'est exactement la validation d'aujourd'hui.
  donePar:async(hash:string,metier:number,piece:string,prenom:string)=>{
   const args={_empreinte:hash,_metier:metier,_piece:piece};
   if(prenom){try{return doneSchema.parse(await call('fabrication_ecran_terminer_par',{...args,_prenom:prenom}));}catch(error){if(!(error instanceof ScreenAccessError&&error.code===FONCTION_ABSENTE))throw error;}}
   return doneSchema.parse(await call('fabrication_ecran_terminer',args));
  },
  // Fiche de montage : null sans fiche, ou tant que ses fonctions manquent en base ; l'écran reste alors inchangé.
  fiche:async(hash:string,metier:number,piece:string):Promise<EtatFiche|null>=>{try{return etatFicheSchema.nullable().parse(await call('fabrication_ecran_fiche',{_empreinte:hash,_metier:metier,_piece:piece,_genre:'montage'}));}catch(error){if(!(error instanceof ScreenAccessError&&error.code===FONCTION_ABSENTE))throw error;return null;}},
  ficheContenu:async(hash:string,metier:number,piece:string,fiche:string):Promise<FicheMontage|null>=>lireContenuFiche(await call('fabrication_ecran_fiche_contenu',{_empreinte:hash,_metier:metier,_piece:piece,_fiche:fiche})),
  cocher:async(hash:string,metier:number,piece:string,fiche:string,cle:string,coche:boolean,prenom:string)=>gesteCocheSchema.parse(await call('fabrication_ecran_fiche_cocher',{_empreinte:hash,_metier:metier,_piece:piece,_fiche:fiche,_cle:cle,_coche:coche,_prenom:prenom})),
  toutDecocher:async(hash:string,metier:number,piece:string,fiche:string)=>gesteCocheSchema.parse(await call('fabrication_ecran_fiche_tout_decocher',{_empreinte:hash,_metier:metier,_piece:piece,_fiche:fiche})),
  // Plan de débit, découpe, finition : null sans fiche, ou tant que leurs fonctions manquent en base.
  debit:async(hash:string,metier:number,piece:string):Promise<EtatDebit|null>=>{try{return etatDebitSchema.nullable().parse(await call('fabrication_ecran_debit',{_empreinte:hash,_metier:metier,_piece:piece}));}catch(error){if(!(error instanceof ScreenAccessError&&error.code===FONCTION_ABSENTE))throw error;return null;}},
  debitContenu:async(hash:string,metier:number,piece:string,fiche:string):Promise<FicheDebit|null>=>lireContenuDebit(await call('fabrication_ecran_debit_contenu',{_empreinte:hash,_metier:metier,_piece:piece,_fiche:fiche})),
  decoupe:async(hash:string,metier:number,piece:string):Promise<Decoupe|null>=>{try{return decoupeSchema.nullable().parse(await call('fabrication_ecran_decoupe',{_empreinte:hash,_metier:metier,_piece:piece}));}catch(error){if(!(error instanceof ScreenAccessError&&error.code===FONCTION_ABSENTE))throw error;return null;}},
  panneau:async(hash:string,metier:number,piece:string,fiche:string,cle:string,de:number,a:number,operation:string,prenom:string)=>gestePanneauSchema.parse(await call('fabrication_ecran_panneau',{_empreinte:hash,_metier:metier,_piece:piece,_fiche:fiche,_cle:cle,_de:de,_a:a,_operation:operation,_prenom:prenom})),
  finition:async(hash:string,metier:number,piece:string):Promise<EtatFinition|null>=>{try{return etatFinitionSchema.nullable().parse(await call('fabrication_ecran_finition',{_empreinte:hash,_metier:metier,_piece:piece}));}catch(error){if(!(error instanceof ScreenAccessError&&error.code===FONCTION_ABSENTE))throw error;return null;}},
  finitionContenu:async(hash:string,metier:number,piece:string,fiche:string):Promise<FicheFinition|null>=>lireContenuFinition(await call('fabrication_ecran_fiche_contenu',{_empreinte:hash,_metier:metier,_piece:piece,_fiche:fiche})),
  // Visuels (Impression UV) : null tant que leurs fonctions manquent en base ; l'écran reste alors inchangé.
  visuels:async(hash:string,metier:number,piece:string|null):Promise<VisuelEcran[]|null>=>{try{return z.array(visuelEcranSchema).parse(await call('visuels_ecran',{_empreinte:hash,_metier:metier,_piece:piece}));}catch(error){if(!(error instanceof ScreenAccessError&&error.code===FONCTION_ABSENTE))throw error;return null;}},
  visuelFichier:async(hash:string,metier:number,visuel:string)=>fichierEcranSchema.nullable().parse(await call('visuels_ecran_fichier',{_empreinte:hash,_metier:metier,_visuel:visuel})),
  visuelImprimer:async(hash:string,metier:number,visuel:string,fichier:string,de:number,a:number,operation:string,prenom:string)=>gesteVisuelSchema.parse(await call('visuels_ecran_imprimer',{_empreinte:hash,_metier:metier,_visuel:visuel,_fichier:fichier,_de:de,_a:a,_operation:operation,_prenom:prenom})),
  undo:async(hash:string,metier:number,piece:string,validation:string)=>{await call('fabrication_ecran_annuler',{_empreinte:hash,_metier:metier,_piece:piece,_validation:validation});},
  problem:async(hash:string,metier:number,piece:string,motif:string,note:string,operation:string)=>z.string().uuid().parse(await call('fabrication_ecran_signaler',{_empreinte:hash,_metier:metier,_piece:piece,_motif:motif,_note:note,_operation:operation})),
  photo:async(hash:string,metier:number,piece:string,document:string,extension:string,mime:string,size:number)=>z.string().uuid().parse(await call('fabrication_ecran_photo',{_empreinte:hash,_metier:metier,_piece:piece,_document:document,_extension:extension,_mime:mime,_taille:size})),
  direct:async(hash:string,metier:number,depuis:string,debut=0)=>page(directEventSchema).parse(await call('fabrication_ecran_direct',{_empreinte:hash,_metier:metier,_depuis:depuis,_debut:debut,_limite:100})),
 };
}
export async function hashScreenToken(token:string) {
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
 return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
export function newScreenToken() {
 return Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
}
export async function checkScreenPhoto(file:File) {
 if(file.size<1||file.size>10*1024*1024)throw new Error('Photo : 10 Mo maximum');
 const b=new Uint8Array(await file.slice(0,12).arrayBuffer());
 if(b[0]===255&&b[1]===216&&file.type==='image/jpeg')return {extension:'jpg',mime:'image/jpeg'};
 if(b[0]===137&&String.fromCharCode(...b.slice(1,4))==='PNG'&&file.type==='image/png')return {extension:'png',mime:'image/png'};
 if(String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP'&&file.type==='image/webp')return {extension:'webp',mime:'image/webp'};
 throw new Error('Photo JPEG, PNG ou WebP valide requise');
}
