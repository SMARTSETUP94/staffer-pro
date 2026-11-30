import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/integrations/supabase/types';
import { fabricationSchema, origineSchema, ecartSchema, heuresSchema, historiqueSchema, chantiersSchema, documentSchema, signalementSchema, valeursPieceSchema, repereSchema, ajoutSchema, metierSchema } from './contracts';
import { checkFichier,evenementAtelier,chantierAVenir } from './helpers';
type RPC = Extract<keyof Database['public']['Functions'],`fabrication_${string}`>;
// Generated signatures omit PostgreSQL nullable arguments. Every input is validated below.
async function rpc(client:SupabaseClient<Database>,name:RPC,args:Record<string,Json|undefined>) {
 const {data,error}=await client.rpc(name,args as never);if(error)throw new Error(error.message);return data;
}
const affaireInput=z.object({affaireId:z.string().uuid()});
export const lireFabrication = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:{affaireId:string})=>affaireInput.parse(input)).handler(async({data,context})=>{
 let result=fabricationSchema.parse(await rpc(context.supabase,'fabrication_lire',{_affaire:data.affaireId,_debut:0,_limite:200}));
 if(result.total>10000)throw new Error('Liste de fabrication trop longue : limite de lecture 10 000 lignes');
 const origines:z.infer<typeof origineSchema>[]=[];
 const sourceSchema=z.object({piece_id:z.string(),quantite_source:z.coerce.number(),unite_source:z.string()});
 const quantites:z.infer<typeof sourceSchema>[]=[];
 for(let debut=0;debut<result.total;debut+=200){
  const page=debut===0?result:fabricationSchema.parse(await rpc(context.supabase,'fabrication_lire',{_affaire:data.affaireId,_debut:debut,_limite:200}));
  quantites.push(...z.array(sourceSchema).parse(await rpc(context.supabase,'fabrication_quantites_sources_lire',{_affaire:data.affaireId,_pieces:page.pieces.map(p=>p.id)})));
  origines.push(...z.array(origineSchema).parse(await rpc(context.supabase,'fabrication_origines_lire',{_affaire:data.affaireId,_pieces:page.pieces.map(p=>p.id)})));
  if(debut>0)result={...result,pieces:[...result.pieces,...page.pieces],metiers:[...result.metiers,...page.metiers]};
 }
 // Devis refusés après signature dont des pièces restent affichées (bandeau « devis non signé »).
 // Tant que la migration n'existe pas (fonction inconnue, PGRST202 seulement), aucun bandeau supplémentaire.
 const lectureNonSignes=await (context.supabase.rpc.bind(context.supabase) as unknown as (f:string,a:Record<string,unknown>)=>Promise<{data:unknown;error:{message:string;code?:string}|null}>)('fabrication_devis_non_signes_lire',{_affaire:data.affaireId});
 if(lectureNonSignes.error&&lectureNonSignes.error.code!=='PGRST202')throw new Error(lectureNonSignes.error.message);
 const devisNonSignes=lectureNonSignes.error?[]:z.array(z.object({numero:z.string(),numero_retenu:z.string().nullable(),statut_retenu:z.string().nullable()})).parse(lectureNonSignes.data);
 const ecarts:z.infer<typeof ecartSchema>[]=[];
 let ecartTotal=0;
 for(let debut=0;debut===0||debut<ecartTotal;debut+=200){const page=z.object({total:z.number(),lignes:z.array(ecartSchema)}).parse(await rpc(context.supabase,'fabrication_sources_ecarts',{_affaire:data.affaireId,_debut:debut,_limite:200}));ecartTotal=page.total;if(ecartTotal>10000)throw new Error('Trop de sources à vérifier');ecarts.push(...page.lignes);}
 const docSchema=z.object({total:z.number(),lignes:z.array(documentSchema)});
 let docs=docSchema.parse(await rpc(context.supabase,'fabrication_documents_lire',{_affaire:data.affaireId,_piece:null,_debut:0,_limite:200}));
 if(docs.total>10000)throw new Error('Trop de documents de fabrication');
 for(let debut=200;debut<docs.total;debut+=200){const page=docSchema.parse(await rpc(context.supabase,'fabrication_documents_lire',{_affaire:data.affaireId,_piece:null,_debut:debut,_limite:200}));docs={...docs,lignes:[...docs.lignes,...page.lignes]};}
 const plans=Object.fromEntries(result.pieces.map(p=>[p.id,docs.lignes.filter(d=>d.piece_id===null||d.piece_id===p.id||d.piece_id===p.groupe_id).length]));
 return {...result,pieces:result.pieces.map(p=>{const source=quantites.find(q=>q.piece_id===p.id&& !['u','ens','pce'].includes(q.unite_source));return source?{...p,quantite_source:source.quantite_source,unite_source:source.unite_source}:p;}),origines,ecarts,plans,devisNonSignes};
});
export const lireHeuresFabrication=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:{affaireId:string})=>affaireInput.parse(input)).handler(async({data,context})=>{
 let result=heuresSchema.parse(await rpc(context.supabase,'fabrication_heures_lire',{_affaire:data.affaireId,_debut:0,_limite:500}));
 if(result.total>60000)throw new Error('Trop de lignes d’heures');
 for(let debut=500;debut<result.total;debut+=500){const page=heuresSchema.parse(await rpc(context.supabase,'fabrication_heures_lire',{_affaire:data.affaireId,_debut:debut,_limite:500}));result={...result,lignes:[...result.lignes,...page.lignes]};}return result;
});
const histInput=z.object({affaireId:z.string().uuid().optional(),metierId:metierSchema.optional(),du:z.string().datetime().optional(),au:z.string().datetime().optional(),debut:z.number().int().min(0).default(0),tout:z.boolean().default(false),toutAfficher:z.boolean().default(false)});
export const lireHistoriqueFabrication=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:z.input<typeof histInput>)=>histInput.parse(input)).handler(async({data,context})=>{
 const args={_affaire:data.affaireId,_metier:data.metierId,_du:data.du,_au:data.au,_debut:0,_limite:500};
 let result=historiqueSchema.parse(await rpc(context.supabase,'fabrication_historique_lire',args));
 if(result.total>20000)throw new Error('Plus de 20 000 événements : précisez la période');
 for(let debut=500;debut<result.total;debut+=500){const p=historiqueSchema.parse(await rpc(context.supabase,'fabrication_historique_lire',{...args,_debut:debut}));result={...result,lignes:[...result.lignes,...p.lignes]};}
 const lignes=data.toutAfficher?result.lignes:result.lignes.filter(j=>evenementAtelier(j.evenement));
 return {total:lignes.length,lignes:data.tout?lignes:lignes.slice(data.debut,data.debut+50)};
});
const chantiersInput=z.object({filtre:z.enum(['a_venir','affiches','masques','montages_seuls','tous']).default('a_venir'),debut:z.number().int().min(0).default(0)});
export const lireChantiersFabrication=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:z.input<typeof chantiersInput>)=>chantiersInput.parse(input)).handler(async({data,context})=>{
 if(data.filtre!=='a_venir')return chantiersSchema.parse(await rpc(context.supabase,'fabrication_chantiers_lire',{_filtre:data.filtre,_debut:data.debut,_limite:100}));
 let result=chantiersSchema.parse(await rpc(context.supabase,'fabrication_chantiers_lire',{_filtre:'tous',_debut:0,_limite:200}));
 if(result.total>10000)throw new Error('Plus de 10 000 chantiers : précisez le filtre');
 for(let debut=200;debut<result.total;debut+=200){const page=chantiersSchema.parse(await rpc(context.supabase,'fabrication_chantiers_lire',{_filtre:'tous',_debut:debut,_limite:200}));result={...result,lignes:[...result.lignes,...page.lignes]};}
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const lignes=result.lignes.filter(c=>chantierAVenir(c,today));return {total:lignes.length,lignes:lignes.slice(data.debut,data.debut+100)};
});
const panneauInput=affaireInput.extend({pieceId:z.string().uuid()});
export const lirePanneauFabrication=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:z.input<typeof panneauInput>)=>panneauInput.parse(input)).handler(async({data,context})=>{
 const docPage=z.object({total:z.number(),lignes:z.array(documentSchema)});const sigPage=z.object({total:z.number(),lignes:z.array(signalementSchema)});
 let docs=docPage.parse(await rpc(context.supabase,'fabrication_documents_lire',{_affaire:data.affaireId,_piece:data.pieceId,_debut:0,_limite:200}));
 if(docs.total>2000)throw new Error('Plus de 2 000 documents : consultez les documents du chantier');
 for(let d=200;d<docs.total;d+=200){const page=docPage.parse(await rpc(context.supabase,'fabrication_documents_lire',{_affaire:data.affaireId,_piece:data.pieceId,_debut:d,_limite:200}));docs={...docs,lignes:[...docs.lignes,...page.lignes]};}
 let sig=sigPage.parse(await rpc(context.supabase,'fabrication_signalements_lire',{_affaire:data.affaireId,_piece:data.pieceId,_debut:0,_limite:200}));
 if(sig.total>2000)throw new Error('Plus de 2 000 signalements : consultez l’historique');
 for(let d=200;d<sig.total;d+=200){const page=sigPage.parse(await rpc(context.supabase,'fabrication_signalements_lire',{_affaire:data.affaireId,_piece:data.pieceId,_debut:d,_limite:200}));sig={...sig,lignes:[...sig.lignes,...page.lignes]};}
 let historique=historiqueSchema.parse(await rpc(context.supabase,'fabrication_historique_lire',{_affaire:data.affaireId,_debut:0,_limite:500}));
 if(historique.total>20000)throw new Error('Historique trop long : filtrez depuis l’onglet Historique des validations');
 for(let debut=500;debut<historique.total;debut+=500){const page=historiqueSchema.parse(await rpc(context.supabase,'fabrication_historique_lire',{_affaire:data.affaireId,_debut:debut,_limite:500}));historique={...historique,lignes:[...historique.lignes,...page.lignes]};}
 const paths=[...new Set(docs.lignes.map(d=>d.storage_path))];
 const signed=paths.length?await context.supabase.storage.from('affaires-photos').createSignedUrls(paths,3600):{data:[],error:null};
 if(signed.error)throw new Error(signed.error.message);
 const urls=Object.fromEntries((signed.data??[]).filter(d=>d.path&&d.signedUrl).map(d=>[d.path,d.signedUrl]));
 const description=await context.supabase.from('fabrication_pieces').select('description_atelier').eq('id',data.pieceId).eq('affaire_id',data.affaireId).maybeSingle();
 if(description.error)throw new Error('Description indisponible');
 return {description:description.data?.description_atelier??null,documents:docs.lignes.map(d=>({...d,url:urls[d.storage_path]??null})),signalements:sig.lignes,historique:historique.lignes.filter(j=>j.piece_id===data.pieceId),historiqueTotal:historique.total};
});
export const lireDocumentsFabrication=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:{affaireId:string;debut?:number})=>affaireInput.extend({debut:z.number().int().min(0).default(0)}).parse(input)).handler(async({data,context})=>{
 await rpc(context.supabase,'fabrication_assert',{_affaire_id:data.affaireId,_action:'lire'});
 const result=await context.supabase.from('affaire_documents').select('id,filename,mime_type',{count:'exact'}).eq('affaire_id',data.affaireId).is('deleted_at',null).order('uploaded_at',{ascending:false}).order('id').range(data.debut,data.debut+99);
 if(result.error)throw new Error(result.error.message);return {documents:result.data,total:result.count??0};
});
const piece=z.string().uuid();const version=z.number().int().positive();const base={affaireId:piece};
const mutationSchema=z.discriminatedUnion('action',[
 z.object({...base,action:z.literal('ajouter'),lignes:z.array(ajoutSchema).min(1).max(500)}),
 z.object({...base,action:z.literal('piece'),pieceId:piece,version,valeurs:valeursPieceSchema}),
 z.object({...base,action:z.literal('metiers'),pieceId:piece,metiers:z.array(metierSchema).max(6)}),
 z.object({...base,action:z.literal('heures'),pieceId:piece,metierId:metierSchema,heures:z.number().min(0)}),
 z.object({...base,action:z.literal('terminer'),pieceId:piece,metierId:metierSchema}),
 z.object({...base,action:z.literal('rouvrir'),pieceId:piece,metierId:metierSchema,validation:piece,motif:z.string().trim().min(3).max(3000),annuler:z.boolean().default(false)}),
 z.object({...base,action:z.literal('annuler'),pieceId:piece,metierId:metierSchema,validation:piece}),
 z.object({...base,action:z.literal('eclater'),pieceId:piece,version,reperes:z.array(repereSchema).min(1).max(500)}),
 z.object({...base,action:z.literal('regrouper'),pieceId:piece,version}),
 z.object({...base,action:z.literal('dupliquer'),pieceId:piece,nom:z.string().trim().min(1).max(250)}),
 z.object({...base,action:z.literal('supprimer'),pieceId:piece,confirmer:z.boolean()}),
 z.object({...base,action:z.literal('suppression_annuler'),pieceId:piece,suppression:piece}),
 z.object({...base,action:z.literal('reprendre')}),
 z.object({...base,action:z.literal('rattacher'),pieceId:piece.nullable(),documentId:piece,usage:z.enum(['plan','photo','document','3d'])}),
 z.object({...base,action:z.literal('signaler'),pieceId:piece,motif:z.enum(['plan_manquant_illisible','cote_a_verifier','matiere_manquante','piece_a_refaire']),note:z.string().max(3000)}),
 z.object({...base,action:z.literal('traiter'),signalement:piece,reponse:z.string().max(3000)}),
 z.object({...base,action:z.literal('affichage'),affiche:z.boolean()}),
]);
export type MutationFabrication=z.input<typeof mutationSchema>;
export const modifierFabrication=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:MutationFabrication)=>mutationSchema.parse(input)).handler(async({data:d,context})=>{
 // No arbitrary RPC name / actor / costs supplied by clients. Database checks the target's own affair.
 const call=(name:RPC,args:Record<string,Json|undefined>)=>rpc(context.supabase,name,args);let result:unknown=null;
 switch(d.action){
 case 'ajouter':result=await call('fabrication_liste_ajouter',{_affaire:d.affaireId,_lignes:d.lignes});break;
 case 'piece':result=await call('fabrication_piece_enregistrer',{_affaire:d.affaireId,_piece:d.pieceId,_version:d.version,_valeurs:d.valeurs});break;
 case 'metiers':result=await call('fabrication_metiers_enregistrer',{_piece:d.pieceId,_metiers:d.metiers});break;
 case 'heures':result=await call('fabrication_heures_enregistrer',{_piece:d.pieceId,_metier:d.metierId,_heures_unite:d.heures});break;
 case 'terminer':result=await call('fabrication_terminer',{_piece:d.pieceId,_metier:d.metierId});break;
 case 'rouvrir':case 'annuler':result=await call('fabrication_rouvrir',{_piece:d.pieceId,_metier:d.metierId,_validation:d.validation,_motif:d.action==='annuler'?'':d.motif,_annuler:d.action==='annuler'||d.annuler});break;
 case 'eclater':result=await call('fabrication_eclater',{_piece:d.pieceId,_version:d.version,_reperes:d.reperes});break;
 case 'regrouper':result=await call('fabrication_regrouper',{_groupe:d.pieceId,_version:d.version});break;
 case 'dupliquer':result=await call('fabrication_dupliquer',{_piece:d.pieceId,_nom:d.nom});break;
 case 'supprimer':result=await call('fabrication_supprimer',{_piece:d.pieceId,_confirmer_validations:d.confirmer});break;
 case 'suppression_annuler':result=await call('fabrication_suppression_annuler',{_piece:d.pieceId,_suppression:d.suppression});break;
 case 'reprendre':result=await call('fabrication_reprendre_devis',{_affaire:d.affaireId});break;
 case 'rattacher':result=await call('fabrication_document_rattacher',{_affaire:d.affaireId,_piece:d.pieceId,_document:d.documentId,_usage:d.usage});break;
 case 'signaler':result=await call('fabrication_signalement_creer',{_piece:d.pieceId,_motif:d.motif,_note:d.note});break;
 case 'traiter':result=await call('fabrication_signalement_traiter',{_signalement:d.signalement,_reponse:d.reponse});break;
 case 'affichage':result=await call('fabrication_affichage_enregistrer',{_affaire:d.affaireId,_affiche:d.affiche});break;
 }
 const object=z.object({deja_termine:z.boolean().optional(),par:z.string().optional(),validation_id:z.string().optional(),suppression_id:z.string().optional(),ajoutes:z.number().optional()}).safeParse(result);
 return {id:typeof result==='string'?result:null,ids:Array.isArray(result)?z.array(z.string()).parse(result):[],...(object.success?object.data:{})};
});
export const deposerFichierFabrication=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((form:FormData)=>form).handler(async({data,context})=>{
 const affair=affaireInput.parse({affaireId:data.get('affaireId')});const file=data.get('file');if(!(file instanceof File))throw new Error('Fichier absent');
 const pieceId=z.string().uuid().nullable().parse(data.get('pieceId')||null);const usage=z.enum(['plan','photo','document','3d']).parse(data.get('usage'));
 await rpc(context.supabase,'fabrication_assert',{_affaire_id:affair.affaireId,_action:'modifier'});
 if(pieceId){const p=await context.supabase.from('fabrication_pieces').select('id').eq('id',pieceId).eq('affaire_id',affair.affaireId).is('supprime_le',null).maybeSingle();if(p.error||!p.data)throw new Error('Pièce absente ou inaccessible');}
 const {extension,mime}=checkFichier(file);const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
 if(extension==='pdf'&&String.fromCharCode(...bytes.slice(0,5))!=='%PDF-')throw new Error('PDF invalide');
 if(extension==='png'&&(bytes[0]!==137||String.fromCharCode(...bytes.slice(1,4))!=='PNG'))throw new Error('Image PNG invalide');
 if(['jpg','jpeg'].includes(extension)&&(bytes[0]!==255||bytes[1]!==216))throw new Error('Image JPEG invalide');
 const id=crypto.randomUUID();const path=`${affair.affaireId}/${id}.${extension}`;
 const up=await context.supabase.storage.from('affaires-photos').upload(path,file,{contentType:mime,upsert:false});if(up.error)throw new Error(up.error.message);
 const ins=await context.supabase.from('affaire_documents').insert({id,affaire_id:affair.affaireId,storage_path:path,filename:file.name,mime_type:mime,taille_bytes:file.size,uploaded_by:context.userId});
 if(ins.error){await context.supabase.storage.from('affaires-photos').remove([path]);throw new Error(ins.error.message);}
 // If linking fails, the uploaded file remains available in the affair documents for manual retry.
 try{await rpc(context.supabase,'fabrication_document_rattacher',{_affaire:affair.affaireId,_piece:pieceId,_document:id,_usage:usage});}
 catch{throw new Error('Fichier conservé dans Documents du chantier ; rattachement à refaire manuellement');}
 return {documentId:id};
});
