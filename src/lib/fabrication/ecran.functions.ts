import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { tailleCartesSchema } from './ecran-objets-grille';
import { lirePiecesTous,METIERS_ATELIER } from './ecran-tous';
import { lireSuiviMetiers,notePrefixee } from './ecran-suivi';
import { CLE_COCHE_MAX } from './fiche-montage';
import { screenRequestSchema,screenChainesRequestSchema,screenTousRequestSchema,ticketAppairage,jetonLien,etatLienSchema,type ScreenRequest,type ScreenChaine } from './ecran-contracts';
const theme=z.enum(['clair','sombre']);
const metier=z.union([z.literal(1),z.literal(2),z.literal(3),z.literal(4),z.literal(5),z.literal(9)]);
const id=z.string().uuid();
export const identifyScreen=createServerFn({method:'POST'}).handler(async()=>{
 const {screenSessionState}=await import('./ecran-runtime.server');
 return screenSessionState();
});
export const pairScreen=createServerFn({method:'POST'}).inputValidator((input:{ticket:string})=>{const ticket=typeof input?.ticket==='string'?ticketAppairage(input.ticket):null;if(!ticket)throw new Error('Appairage expiré, utilisé ou indisponible');return {ticket};}).handler(async({data})=>{
 const {screenWriteGuard,screenCookie}=await import('./ecran-runtime.server');screenWriteGuard();
 const {newScreenToken,hashScreenToken,createScreenGateway,ScreenAccessError}=await import('./ecran-core.server');
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const token=newScreenToken();const hash=await hashScreenToken(token);
 const gateway=createScreenGateway({rpc:async(name,args)=>{const {data,error}=await supabaseAdmin.rpc(name as never,args as never);if(error)throw new ScreenAccessError('Appairage expiré, utilisé ou indisponible',error.code);return data as unknown;}});
 await gateway.pair(await hashScreenToken(data.ticket),hash);const {vue,...identity}=await gateway.session(hash);screenCookie(token);return {identity,vue};
});
// Lien permanent : le jeton est le seul secret ; une valeur mal formée n'atteint jamais la base et n'est jamais journalisée.
export const openScreenLink=createServerFn({method:'POST'}).inputValidator((input:{jeton:string})=>({jeton:typeof input?.jeton==='string'?jetonLien(input.jeton):null})).handler(async({data})=>{
 if(!data.jeton)return {identity:null,vue:'poste' as const,etat:'revoquee' as const};
 const {screenOpenLink}=await import('./ecran-runtime.server');
 return screenOpenLink(data.jeton);
});
export const readScreen=createServerFn({method:'POST'}).inputValidator((input:ScreenRequest)=>screenRequestSchema.parse(input)).handler(async({data})=>{
 const {screenPosteContext}=await import('./ecran-runtime.server');const {hash,gateway}=await screenPosteContext();
 if(data.piece){const detail=await gateway.piece(hash,data.metier,data.piece);const documents=[];
  let total=0;for(let debut=0;debut===0||debut<total;debut+=100){const p=await gateway.documents(hash,data.metier,data.piece,debut);total=p.total;if(total>2000)throw new Error('Trop de documents');documents.push(...p.lignes.map(({storage_path:_,...doc})=>({...doc,url:`/api/public/atelier/document?piece=${data.piece}&metier=${data.metier}&document=${doc.id}`})));}
  return {kind:'piece' as const,detail,documents};
 }
 if(data.affaire)return {kind:'pieces' as const,...await gateway.pieces(hash,data.metier,data.affaire,data.tout,data.debut)};
 return {kind:'chantiers' as const,...await gateway.chantiers(hash,data.metier,data.debut)};
});
export const readScreenEvents=createServerFn({method:'POST'}).inputValidator((input:{metier:number;depuis:string})=>z.object({metier,depuis:z.string().datetime()}).parse(input)).handler(async({data})=>{
 const {screenPosteContext}=await import('./ecran-runtime.server');const {hash,gateway}=await screenPosteContext();
 const events=[];let total=0;for(let debut=0;debut===0||debut<total;debut+=100){const page=await gateway.direct(hash,data.metier,data.depuis,debut);total=page.total;if(total>2000)throw new Error('Trop d’événements');events.push(...page.lignes);}return events;
});
// Chaîne des métiers de chaque pièce du chantier (pastilles des cartes) : identifiants de métier et états seulement.
export const readScreenChaines=createServerFn({method:'POST'}).inputValidator((input:{metier:number;affaire:string})=>screenChainesRequestSchema.parse(input)).handler(async({data})=>{
 const {screenPosteContext}=await import('./ecran-runtime.server');const {hash,gateway}=await screenPosteContext();
 const lignes:ScreenChaine[]=[];let total=0;for(let debut=0;debut===0||debut<total;debut+=200){const page=await gateway.chaines(hash,data.metier,data.affaire,debut);total=page.total;if(total>10000)throw new Error('Trop de pièces');lignes.push(...page.lignes);if(page.lignes.length===0)break;}
 return lignes;
});
// Onglet « Tous » : les lectures par métier du chantier, assemblées ; aucune autre donnée que celles des cartes.
export const readScreenTous=createServerFn({method:'POST'}).inputValidator((input:{affaire:string})=>screenTousRequestSchema.parse(input)).handler(async({data})=>{
 const {screenPosteContext}=await import('./ecran-runtime.server');const {hash,gateway}=await screenPosteContext();
 return lirePiecesTous({pieces:(m,affaire,debut)=>gateway.pieces(hash,m,affaire,true,debut),chaines:(m,affaire,debut)=>gateway.chaines(hash,m,affaire,debut)},data.affaire);
});
// Suivi du chantier affiché (metier 0 = onglet « Tous »). disponible:false tant que le suivi n'existe pas en base.
export const readScreenSuivi=createServerFn({method:'POST'}).inputValidator((input:{metier:number;affaire:string})=>z.object({metier:z.union([z.literal(0),metier]),affaire:id}).strict().parse(input)).handler(async({data})=>{
 const {screenPosteContext}=await import('./ecran-runtime.server');const {hash,gateway}=await screenPosteContext();
 return lireSuiviMetiers(m=>gateway.suivi(hash,m,data.affaire),data.metier===0?METIERS_ATELIER:[data.metier]);
});
// Fiche de montage d'une pièce : son état (relu souvent), puis son contenu (une fois par fiche). null : pas de fiche.
export const readScreenFiche=createServerFn({method:'POST'}).inputValidator((input:{metier:number;piece:string})=>z.object({metier,piece:id}).strict().parse(input)).handler(async({data})=>{
 const {screenPosteContext}=await import('./ecran-runtime.server');const {hash,gateway}=await screenPosteContext();
 return gateway.fiche(hash,data.metier,data.piece);
});
export const readScreenFicheContenu=createServerFn({method:'POST'}).inputValidator((input:{metier:number;piece:string;fiche:string})=>z.object({metier,piece:id,fiche:id}).strict().parse(input)).handler(async({data})=>{
 const {screenPosteContext}=await import('./ecran-runtime.server');const {hash,gateway}=await screenPosteContext();
 return gateway.ficheContenu(hash,data.metier,data.piece,data.fiche);
});
// Plan de débit, découpe et finition : une seule lecture à la fois, les autres restent à null.
export const readScreenAtelier=createServerFn({method:'POST'}).inputValidator((input:{metier:number;piece:string;quoi:'debit'|'decoupe'|'finition'})=>z.object({metier,piece:id,quoi:z.enum(['debit','decoupe','finition'])}).strict().parse(input)).handler(async({data})=>{
 const {screenPosteContext}=await import('./ecran-runtime.server');const {hash,gateway}=await screenPosteContext();
 return {debit:data.quoi==='debit'?await gateway.debit(hash,data.metier,data.piece):null,decoupe:data.quoi==='decoupe'?await gateway.decoupe(hash,data.metier,data.piece):null,finition:data.quoi==='finition'?await gateway.finition(hash,data.metier,data.piece):null};
});
export const readScreenAtelierContenu=createServerFn({method:'POST'}).inputValidator((input:{metier:number;piece:string;fiche:string;quoi:'debit'|'finition'})=>z.object({metier,piece:id,fiche:id,quoi:z.enum(['debit','finition'])}).strict().parse(input)).handler(async({data})=>{
 const {screenPosteContext}=await import('./ecran-runtime.server');const {hash,gateway}=await screenPosteContext();
 return {debit:data.quoi==='debit'?await gateway.debitContenu(hash,data.metier,data.piece,data.fiche):null,finition:data.quoi==='finition'?await gateway.finitionContenu(hash,data.metier,data.piece,data.fiche):null};
});
const prenom=z.string().max(40).optional();
// Visuels du métier Impression UV : ceux d'une pièce, ou « La file » (piece null). null : la base ne les connaît pas encore.
export const readScreenVisuels=createServerFn({method:'POST'}).inputValidator((input:{piece:string|null})=>z.object({piece:id.nullable()}).strict().parse(input)).handler(async({data})=>{
 const {screenPosteContext}=await import('./ecran-runtime.server');const {hash,gateway}=await screenPosteContext();
 return gateway.visuels(hash,9,data.piece);
});
export const imprimerVisuel=createServerFn({method:'POST'}).inputValidator((input:{visuel:string;fichier:string;de:number;a:number;operation:string;prenom?:string})=>z.object({visuel:id,fichier:id,de:z.number().int().min(0).max(999),a:z.number().int().min(0).max(999),operation:id,prenom}).strict().parse(input)).handler(async({data})=>{
 const {screenPosteContext,screenWriteGuard}=await import('./ecran-runtime.server');screenWriteGuard();const {hash,gateway}=await screenPosteContext();
 return gateway.visuelImprimer(hash,9,data.visuel,data.fichier,data.de,data.a,data.operation,data.prenom??'');
});
export const readScreenReglages=createServerFn({method:'POST'}).handler(async()=>{
 const {screenPosteContext}=await import('./ecran-runtime.server');const {hash,gateway}=await screenPosteContext();
 return gateway.reglages(hash);
});
export const readScreenPlanning=createServerFn({method:'POST'}).inputValidator((input:{metier:number})=>z.object({metier}).strict().parse(input)).handler(async({data})=>{
 const {screenContext}=await import('./ecran-runtime.server');const {hash,gateway}=await screenContext();
 const first=await gateway.planning(hash,data.metier);const lignes=[...first.lignes];
 if(first.total>10000)throw new Error('Planning trop volumineux');
 for(let debut=200;debut<first.total;debut+=200){const page=await gateway.planning(hash,data.metier,debut);lignes.push(...page.lignes);}
 return {...first,lignes};
});
const mutation=z.discriminatedUnion('action',[
 z.object({action:z.literal('terminer'),metier,piece:id,prenom}).strict(),
 z.object({action:z.literal('annuler'),metier,piece:id,validation:id}).strict(),
 z.object({action:z.literal('signaler'),metier,piece:id,motif:z.enum(['plan_manquant_illisible','cote_a_verifier','matiere_manquante','piece_a_refaire']),note:z.string().max(3000),operation:id,prenom}).strict(),
 z.object({action:z.literal('commencer'),metier,piece:id,prenom}).strict(),
 z.object({action:z.literal('pas_commence'),metier,piece:id}).strict(),
 z.object({action:z.literal('compter'),metier,piece:id,ecart:z.number().int().min(-200).max(200),operation:id,prenom}).strict(),
 z.object({action:z.literal('cocher'),metier,piece:id,fiche:id,cle:z.string().min(3).max(CLE_COCHE_MAX),coche:z.boolean(),prenom}).strict(),
 z.object({action:z.literal('tout_decocher'),metier,piece:id,fiche:id}).strict(),
 z.object({action:z.literal('panneau'),metier,piece:id,fiche:id,cle:z.string().regex(/^[0-9a-f]{16}$/),de:z.number().int().min(0).max(999),a:z.number().int().min(0).max(999),operation:id,prenom}).strict(),
]);
export type ScreenMutation=z.infer<typeof mutation>;
export const mutateScreen=createServerFn({method:'POST'}).inputValidator((input:ScreenMutation)=>mutation.parse(input)).handler(async({data})=>{
 const {screenPosteContext,screenWriteGuard}=await import('./ecran-runtime.server');screenWriteGuard();
 const {hash,gateway}=await screenPosteContext();
 if(data.action==='terminer')return {done:await gateway.donePar(hash,data.metier,data.piece,data.prenom??''),geste:null,coches:null,panneau:null,serverNow:new Date().toISOString()};
 if(data.action==='panneau')return {done:null,geste:null,coches:null,panneau:await gateway.panneau(hash,data.metier,data.piece,data.fiche,data.cle,data.de,data.a,data.operation,data.prenom??''),serverNow:new Date().toISOString()};
 if(data.action==='cocher'||data.action==='tout_decocher')return {done:null,geste:null,panneau:null,serverNow:new Date().toISOString(),
  coches:data.action==='cocher'?await gateway.cocher(hash,data.metier,data.piece,data.fiche,data.cle,data.coche,data.prenom??''):await gateway.toutDecocher(hash,data.metier,data.piece,data.fiche)};
 let geste=null;
 if(data.action==='annuler')await gateway.undo(hash,data.metier,data.piece,data.validation);
 else if(data.action==='signaler')await gateway.problem(hash,data.metier,data.piece,data.motif,notePrefixee(data.prenom,data.note),data.operation);
 else if(data.action==='commencer')geste=await gateway.commencer(hash,data.metier,data.piece,data.prenom??'');
 else if(data.action==='compter')geste=await gateway.compter(hash,data.metier,data.piece,data.ecart,data.operation,data.prenom??'');
 else await gateway.pasCommence(hash,data.metier,data.piece);
 return {done:null,geste,coches:null,panneau:null,serverNow:new Date().toISOString()};
});
export const uploadScreenPhoto=createServerFn({method:'POST'}).inputValidator((form:FormData)=>form).handler(async({data})=>{
 const {screenPosteContext,screenWriteGuard}=await import('./ecran-runtime.server');screenWriteGuard();
 const {checkScreenPhoto}=await import('./ecran-core.server');const file=data.get('file');if(!(file instanceof File))throw new Error('Photo absente');
 const p=z.object({piece:id,affaire:id,metier}).parse({piece:data.get('piece'),affaire:data.get('affaire'),metier:Number(data.get('metier'))});
 const format=await checkScreenPhoto(file);const {hash,gateway,client}=await screenPosteContext();await gateway.piece(hash,p.metier,p.piece);
 // Verify the supplied affair through the same authorized screen list before deriving a storage path.
 let found=false,total=0;
 for(let debut=0;debut===0||debut<total;debut+=100){const page=await gateway.pieces(hash,p.metier,p.affaire,true,debut);total=page.total;if(total>10000)throw new Error('Liste trop longue');if(page.lignes.some(x=>x.id===p.piece)){found=true;break;}}
 if(!found)throw new Error('Pièce et chantier incompatibles');
 const document=crypto.randomUUID();const path=`${p.affaire}/atelier/${document}.${format.extension}`;
 const up=await client.storage.from('affaires-photos').upload(path,file,{contentType:format.mime,upsert:false});if(up.error)throw new Error('Dépôt photo indisponible');
 try{await gateway.photo(hash,p.metier,p.piece,document,format.extension,format.mime,file.size);}catch(error){await client.storage.from('affaires-photos').remove([path]);throw error;}
 return {document};
});
// taille_cartes : absente tant que la migration du réglage n'est pas appliquée (le réglage est alors masqué).
const posteSchema=z.object({id,libelle:z.string(),metier_ids:z.array(metier),actif:z.boolean(),cree_le:z.string(),modifie_le:z.string(),taille_cartes:tailleCartesSchema.optional(),theme:theme.optional(),metier_defaut:metier.nullable().optional()});
export const listScreenAccounts=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const check=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});if(check.error||!check.data)throw new Error('Administrateur requis');
 const lire=(colonnes:string)=>context.supabase.from('fabrication_ecran_postes').select(colonnes as 'id,libelle,metier_ids,actif,cree_le,modifie_le').order('libelle').order('id').limit(200);
 let {data,error}=await lire('id,libelle,metier_ids,actif,cree_le,modifie_le,taille_cartes,theme,metier_defaut');
 // 42703 : colonnes des réglages pas encore créées.
 if(error?.code==='42703')({data,error}=await lire('id,libelle,metier_ids,actif,cree_le,modifie_le'));
 if(error)throw new Error('Lecture des postes impossible');
 // État des liens permanents ; null tant que la migration du lien permanent n'est pas appliquée.
 const etat=await context.supabase.rpc('fabrication_ecran_liens_etat' as never);
 const liens=etat.error?null:z.array(etatLienSchema).parse(etat.data);
 return {postes:z.array(posteSchema).parse(data),liens};
});
const accountMutation=z.discriminatedUnion('action',[
 z.object({action:z.literal('enregistrer'),poste:id.nullable(),libelle:z.string().trim().min(1).max(80),metiers:z.array(metier).min(1).max(6)}),
 z.object({action:z.literal('revoquer'),poste:id,desactiver:z.boolean()}),
 z.object({action:z.literal('appairage'),poste:id}),
 z.object({action:z.literal('lien'),poste:id.nullable()}),
 z.object({action:z.literal('reglages'),poste:id,taille:tailleCartesSchema,theme,metierDefaut:metier.nullable()}),
]);
export type AccountMutation=z.infer<typeof accountMutation>;
export const editScreenAccount=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:AccountMutation)=>accountMutation.parse(input)).handler(async({context,data})=>{
 if(data.action==='enregistrer'){const res=await context.supabase.rpc('fabrication_ecran_poste_enregistrer',{_poste:data.poste,_libelle:data.libelle,_metiers:data.metiers} as never);if(res.error)throw new Error('Création/modification refusée');return {ticket:null,expire:null,jeton:null};}
 if(data.action==='revoquer'){const res=await context.supabase.rpc('fabrication_ecran_poste_revoquer',{_poste:data.poste,_desactiver:data.desactiver});if(res.error)throw new Error('Révocation refusée');return {ticket:null,expire:null,jeton:null};}
 if(data.action==='reglages'){const res=await context.supabase.rpc('fabrication_ecran_poste_reglages' as never,{_poste:data.poste,_taille:data.taille,_theme:data.theme,_metier_defaut:data.metierDefaut} as never);if(res.error)throw new Error('Réglage refusé');return {ticket:null,expire:null,jeton:null};}
 const {newScreenToken,hashScreenToken}=await import('./ecran-core.server');
 // Lien permanent (poste null : écran d'entrée) : le jeton n'est renvoyé qu'ici, une fois ; la base n'en reçoit que l'empreinte.
 if(data.action==='lien'){const jeton=newScreenToken();const res=await context.supabase.rpc('fabrication_ecran_lien_generer' as never,{_poste:data.poste,_empreinte:await hashScreenToken(jeton),_entree:data.poste===null} as never);if(res.error)throw new Error('Lien refusé');return {ticket:null,expire:null,jeton};}
 const ticket=newScreenToken();
 const res=await context.supabase.rpc('fabrication_ecran_appairage_creer',{_poste:data.poste,_empreinte:await hashScreenToken(ticket)});if(res.error)throw new Error('Appairage refusé');return {ticket,expire:z.string().parse(res.data),jeton:null};
});
export const saveScreenDescription=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:{piece:string;description:string})=>z.object({piece:id,description:z.string().max(1000)}).parse(input)).handler(async({context,data})=>{
 const res=await context.supabase.rpc('fabrication_description_enregistrer',{_piece:data.piece,_description:data.description});if(res.error)throw new Error('Description non enregistrée');return {saved:true};
});
