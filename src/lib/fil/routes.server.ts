import { appelant, clientCompte, empreinte, ranger, servir, srv, introuvable, json, admin, SEAU, UUID } from '@/lib/chantier/serveur.server';
import { photoSansMetadonnees } from './jpeg';
export async function recevoirFil(request:Request):Promise<Response>{
 const qui=await appelant(request);if(!qui||!qui.compte||!('session' in qui))return introuvable();
 const taille=Number(request.headers.get('content-length'));if(taille>21*1024*1024)return json({refus:'Envoi trop lourd.'},413);
 const f=await request.formData();const cle=f.get('cle'),affaire=f.get('affaire'),texte=f.get('texte');
 if(typeof cle!=='string'||!UUID.test(cle)||typeof affaire!=='string'||(affaire!==''&&!UUID.test(affaire))||typeof texte!=='string'||texte.length>300)return json({refus:'Publication invalide.'},400);
 const fichiers=f.getAll('photo');if(fichiers.length<1||fichiers.length>4||fichiers.some(p=>!(p instanceof Blob)||p.size>5*1024*1024))return json({refus:'Une à quatre photos JPEG, 5 Mo chacune au maximum.'},400);
 const client=clientCompte(qui.session);const rpc=client.rpc as unknown as (n:string,a:Record<string,unknown>)=>PromiseLike<{data:unknown;error:{message:string}|null}>;
 const args={_affaire:affaire||null,_texte:texte};const avant=await rpc.call(client,'fil_preparer',args);if(avant.error||!avant.data)return json({refus:avant.error?.message??'Accès refusé.'},403);
 const photos:{chemin:string}[]=[];
 for(const p of fichiers){const b=photoSansMetadonnees(new Uint8Array(await (p as Blob).arrayBuffer()));if(!b)return json({refus:'Ce fichier n’est pas une photo JPEG lisible.'},400);const chemin=`fil/${qui.compte}/${cle}/${await empreinte(b)}.jpg`;await ranger(chemin,b);photos.push({chemin});}
 const fin=await rpc.call(client,'fil_poster',{...args,_cle:cle,_photos:photos});
 // Un refus après dépôt conserve les fichiers privés, sans publication : jamais d'effacement automatique par la page.
 if(fin.error||!fin.data)return json({refus:fin.error?.message??'Publication refusée.'},409);return json({id:fin.data});
}
export async function fichierFil(request:Request):Promise<Response>{const qui=await appelant(request);const id=new URL(request.url).searchParams.get('id');if(!qui?.compte||!id||!UUID.test(id))return introuvable();const r=await srv<string>('fil_srv_fichier',{_compte:qui.compte,_photo:id});return r.valeur?servir(r.valeur,'image/jpeg','photo-equipe.jpg'):introuvable();}
export async function corbeilleFil(request:Request):Promise<Response>{const qui=await appelant(request);if(!qui?.compte)return introuvable();const x=await request.json() as {id?:unknown};if(typeof x.id!=='string'||!UUID.test(x.id))return introuvable();
 const args={_compte:qui.compte,_photo:x.id};const {valeur}=await srv<string>('fil_srv_corbeille',args);if(!valeur)return introuvable();const a=await admin();const {error}=await a.storage.from(SEAU).remove([valeur]);if(error)return json({refus:'Fichier non retiré.'},500);await srv('fil_srv_corbeille',{...args,_confirmer:true});return json({ok:true});}
