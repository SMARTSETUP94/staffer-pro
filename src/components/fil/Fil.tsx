import { useEffect, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/lib/auth-context';
import { useFilAcces, useRelireFil, rpcFil, lirePhotoFil, posterFil } from '@/lib/fil/client';
import { garderBrouillonFil, lireBrouillonFil, effacerBrouillonFil } from '@/lib/fil/brouillon';
import { enJpeg } from '@/lib/chantier/photo';
import type { BrouillonFil, Publication, ChoixChantier } from '@/lib/fil/types';
import { ModerationFil } from './ReglagesFil';
const rappel='Ni prix, marge, heure, absence, coordonnée, code d’accès ni consigne de sécurité.';
export function Fil({affaire}:{affaire?:string}){
 const {user}=useAuth();const acces=useFilAcces();const relire=useRelireFil();const [poster,setPoster]=useState(false);const [erreur,setErreur]=useState('');
 const liste=useInfiniteQuery({queryKey:['fil','publications',user?.id,affaire],enabled:acces.data?.voir===true,initialPageParam:null as {date:string;id:string}|null,queryFn:({pageParam})=>rpcFil<Publication[]>('fil_lire',{_affaire:affaire??null,_avant:pageParam?.date??null,_id:pageParam?.id??null}),getNextPageParam:p=>p.length===20?{date:p[p.length-1]!.date,id:p[p.length-1]!.id}:undefined,retry:false});
 if(acces.isError)return <section className="mx-auto max-w-2xl space-y-3 p-4"><p role="alert">Le fil a besoin du réseau. Ton brouillon reste sur cet appareil.</p><Button onClick={()=>void acces.refetch()}>Réessayer</Button></section>;
 if(!acces.data?.voir)return null;
 return <div className="mx-auto w-full max-w-2xl space-y-5 p-4 sm:p-6">
  <div className="flex flex-wrap items-center gap-3"><h1 className="mr-auto text-2xl font-semibold">{affaire?'Photos de l’équipe':'Le fil'}</h1><Button variant="outline" onClick={()=>void relire()}>Relire</Button>{acces.data.poster&&<Button onClick={()=>setPoster(!poster)}>Poster</Button>}</div>
  {affaire&&<SansPhoto affaire={affaire}/>}
  <p className="text-sm text-muted-foreground">Un fil privé entre collègues Set Up. {rappel}</p>
  {poster&&<PosterFil affaire={affaire} surFin={()=>{setPoster(false);void relire();}}/>}
  {liste.isLoading&&<p role="status">Lecture…</p>}{(liste.error||erreur)&&<p role="alert">{liste.error?.message??erreur}</p>}
  {!liste.isLoading&&liste.data?.pages.flat().length===0&&<p>Aucune photo pour le moment.</p>}
  <div className="space-y-5">{liste.data?.pages.flat().map(p=><PublicationFil key={p.id} p={p} surErreur={setErreur} relire={()=>void relire()}/>)}</div>
  {liste.hasNextPage&&<Button variant="outline" disabled={liste.isFetchingNextPage} onClick={()=>void liste.fetchNextPage()}>Les 20 suivantes</Button>}
  {acces.data.gerer&&<ModerationFil/>}
 </div>;
}
export function SansPhoto({affaire,client}:{affaire?:string;client?:string}){
 const {user}=useAuth();const acces=useFilAcces(),relire=useRelireFil();const [erreur,setErreur]=useState('');const [valeur,setValeur]=useState<boolean|null>(null),[occupe,setOccupe]=useState(false);
 const q=useQuery({queryKey:['fil','interdit',user?.id,affaire,client],enabled:acces.data?.voir===true,queryFn:()=>rpcFil<{valeur:boolean;modifier:boolean}>('fil_sans_photo',{_affaire:affaire??null,_client:client??null}),retry:false});
 if(!q.data||!acces.data?.voir)return null;
 return <section aria-label="Photos interdites" className="rounded-xl border p-3"><label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={valeur??q.data.valeur} disabled={!q.data.modifier||occupe} onChange={e=>{const v=e.target.checked;setValeur(v);setOccupe(true);void rpcFil('fil_sans_photo',{_affaire:affaire??null,_client:client??null,_valeur:v}).then(()=>relire(),e=>setErreur((e as Error).message)).finally(()=>{setValeur(null);setOccupe(false);});}}/>Pas de photo{client?' — tous les chantiers de ce client':''}</label>{erreur&&<p role="alert">{erreur}</p>}</section>;
}
function PhotoFil({id,index}:{id:string;index:number}){
 const [url,setUrl]=useState(''),[erreur,setErreur]=useState('');
 useEffect(()=>{let vivant=true,objet='';void lirePhotoFil(id).then(b=>{objet=URL.createObjectURL(b);if(vivant)setUrl(objet);else URL.revokeObjectURL(objet);},()=>{if(vivant)setErreur('Photo retirée ou fil fermé.');});return()=>{vivant=false;if(objet)URL.revokeObjectURL(objet);};},[id]);
 return <div className="aspect-[4/3] overflow-hidden rounded-lg bg-muted">{url?<img src={url} alt={`Photo de l’équipe ${index+1}`} width={1024} height={768} loading={index===0?'eager':'lazy'} fetchPriority={index===0?'high':'auto'} className="h-full w-full object-contain"/>:<p className="p-4" role="status">{erreur||'Lecture de la photo…'}</p>}</div>;
}
function PublicationFil({p,relire,surErreur}:{p:Publication;relire:()=>void;surErreur:(e:string)=>void}){
 const {user}=useAuth();const [details,setDetails]=useState(false),[texte,setTexte]=useState(''),[modification,setModification]=useState(false),[occupe,setOccupe]=useState(false);
 const d=useQuery({queryKey:['fil','details',user?.id,p.id],enabled:details,queryFn:()=>rpcFil<{clous:string[];reponses:{id:string;prenom:string;texte:string;date:string}[]}>('fil_details',{_publication:p.id}),retry:false});
 const geste=(g:Record<string,unknown>)=>{setOccupe(true);void rpcFil('fil_geste',{_cle:crypto.randomUUID(),_geste:g}).then(()=>{relire();setTexte('');setModification(false);},e=>surErreur((e as Error).message)).finally(()=>setOccupe(false));};
 return <article className="space-y-3 rounded-2xl border bg-card p-3 sm:p-4" aria-label={`Publication de ${p.prenom}`}>
  <header><h2 className="font-semibold">{p.affaire?`${p.affaire.numero} — ${p.affaire.nom}`:'Sans chantier'}</h2><p className="text-sm text-muted-foreground">{p.prenom} · {new Date(p.date).toLocaleDateString('fr-FR')}</p></header>
  {p.photos.map((f,i)=><div key={f.id} className="space-y-1"><PhotoFil id={f.id} index={i}/><Button variant="ghost" className="min-h-11" disabled={occupe} onClick={()=>geste({genre:'retrait',id:f.id})}>Demander le retrait</Button>{p.retirable&&<Button variant="ghost" disabled={occupe} onClick={()=>geste({genre:"corbeille",id:f.id})}>Retirer cette photo</Button>}</div>)}
  {p.texte&&<p className="whitespace-pre-wrap break-words">{p.texte}</p>}
  <div className="flex flex-wrap gap-2"><Button variant={p.mon_clou?'default':'outline'} disabled={occupe} aria-pressed={p.mon_clou} onClick={()=>geste({genre:'clou',id:p.id,valeur:!p.mon_clou})}>{p.mon_clou?'Retirer mon clou':'Donner un clou'}</Button><Button variant="ghost" onClick={()=>setDetails(!details)}>{p.clous} clou{p.clous===1?'':'s'} · Répondre</Button>{p.modifiable&&<Button variant="ghost" onClick={()=>{setModification(true);setTexte(p.texte);}}>Corriger mon mot</Button>}{p.mien&&<Button variant="ghost" disabled={occupe} onClick={()=>geste({genre:'retirer',id:p.id})}>Retirer ma publication</Button>}</div>
  {(details||modification)&&<div className="space-y-3 border-t pt-3">{d.data&&<><p>{d.data.clous.join(', ')||'Aucun clou pour le moment.'}</p>{d.data.reponses.map(r=><p key={r.id} className="break-words"><strong>{r.prenom}</strong> : {r.texte}</p>)}</>}<label className="block text-sm font-medium">{modification?'Mon mot':'Ma réponse'}<Textarea maxLength={300} value={texte} onChange={e=>setTexte(e.target.value)}/></label><Button disabled={occupe||(!modification&&!texte.trim())} onClick={()=>geste({genre:modification?'modifier':'repondre',id:p.id,texte})}>{modification?'Enregistrer mon mot':'Répondre'}</Button></div>}
 </article>;
}
function PosterFil({affaire,surFin}:{affaire?:string;surFin:()=>void}){
 const {user}=useAuth();const [b,setB]=useState<BrouillonFil>(()=>({cle:'',affaire:affaire??null,texte:'',photos:[]}));const [pret,setPret]=useState(false);const [q,setQ]=useState(''),[etat,setEtat]=useState(''),[occupe,setOccupe]=useState(false),[urls,setUrls]=useState<string[]>([]);
 const choix=useQuery({queryKey:['fil','choix',user?.id,q,b.affaire],queryFn:()=>rpcFil<ChoixChantier[]>('fil_choix',{_q:q,_selection:b.affaire}),retry:false});
 useEffect(()=>{if(!user)return;setPret(false);let vivant=true;void lireBrouillonFil(user.id).then(c=>{if(vivant){setB(c??{cle:crypto.randomUUID(),affaire:affaire??null,texte:'',photos:[]});setPret(true);}},()=>{if(vivant){setB({cle:crypto.randomUUID(),affaire:affaire??null,texte:'',photos:[]});setPret(true);}});return()=>{vivant=false;};},[user,affaire]);
 useEffect(()=>{const u=b.photos.map(p=>URL.createObjectURL(p));setUrls(u);return()=>u.forEach(URL.revokeObjectURL);},[b.photos]);
 const modifier=(next:BrouillonFil)=>{setB(next);if(user)void garderBrouillonFil(user.id,next).then(()=>setEtat(next.photos.length ? 'Photos gardées sur cet appareil.' : 'Brouillon gardé sur cet appareil.')).catch(()=>setEtat('Le stockage de cet appareil est indisponible. Gardez cette page ouverte.'));};
 useEffect(()=>{const c=choix.data?.find(c=>c.id===b.affaire);if(pret&&c&&!b.chantier&&user){const next={...b,chantier:{numero:c.numero,nom:c.nom}};setB(next);void garderBrouillonFil(user.id,next);}},[choix.data,b,user,pret]);
 const prevu=choix.data?.find(c=>c.prevu);
 if(!pret)return <p role="status">Lecture du brouillon…</p>;
 return <section aria-label="Nouvelle publication" className="space-y-3 rounded-2xl border bg-card p-4">
  <h2 className="text-lg font-semibold">Poster une photo</h2><p className="text-sm text-muted-foreground">{rappel} Une à quatre photos. Elles sont allégées et leurs données cachées sont retirées.</p>
  {prevu&&!b.affaire&&<Button variant="outline" onClick={()=>modifier({...b,affaire:prevu.id,chantier:{numero:prevu.numero,nom:prevu.nom}})}>Chantier prévu aujourd’hui : {prevu.numero} {prevu.nom}</Button>}
  <p role="status">Chantier choisi : {b.affaire ? b.chantier ? `${b.chantier.numero} — ${b.chantier.nom}` : choix.data?.find(c=>c.id===b.affaire) ? `${choix.data.find(c=>c.id===b.affaire)!.numero} — ${choix.data.find(c=>c.id===b.affaire)!.nom}` : "Chantier à choisir de nouveau" : "Sans chantier"}</p>
  <label className="block font-medium">Chercher le chantier<Input value={q} onChange={e=>setQ(e.target.value)} placeholder="Numéro ou nom"/></label>
  <div role="group" aria-label="Choisir le chantier" className="max-h-48 overflow-auto"><label className="flex min-h-11 items-center gap-2"><input type="radio" name="chantier-fil" checked={!b.affaire} onChange={()=>modifier({...b,affaire:null,chantier:undefined})}/>Sans chantier</label>{choix.data?.map(c=><label key={c.id} className="flex min-h-11 items-center gap-2"><input type="radio" name="chantier-fil" checked={b.affaire===c.id} disabled={c.interdit} onChange={()=>modifier({...b,affaire:c.id,chantier:{numero:c.numero,nom:c.nom}})}/>{c.numero} {c.nom}{c.interdit?' — Pas de photo':''}</label>)}</div>
  <label className="block font-medium">Prendre ou choisir les photos<input className="mt-2 block w-full min-w-0 text-sm" type="file" accept="image/*" multiple disabled={occupe} onChange={e=>{const fichiers=Array.from(e.target.files??[]);if(fichiers.length+b.photos.length>4){setEtat('Quatre photos au maximum.');return;}if(fichiers.some(f=>f.size>25*1024*1024)){setEtat('Une photo de 25 Mo au maximum avant allègement.');return;}setOccupe(true);void Promise.all(fichiers.map(f=>enJpeg(f))).then(photos=>{modifier({...b,photos:[...b.photos,...photos]});setEtat('Photos gardées sur cet appareil.');},()=>setEtat('Image illisible. Choisissez une vraie photo.')).finally(()=>setOccupe(false));}}/></label>
  <div className="grid grid-cols-2 gap-2">{urls.map((u,i)=><div key={u}><img src={u} width={320} height={240} alt={`Photo à poster ${i+1}`} className="aspect-[4/3] w-full object-contain rounded-lg bg-muted"/><Button variant="ghost" onClick={()=>modifier({...b,photos:b.photos.filter((_,j)=>i!==j)})}>Retirer la photo {i+1}</Button></div>)}</div>
  <label className="block font-medium">Un mot (facultatif)<Textarea maxLength={300} value={b.texte} onChange={e=>modifier({...b,texte:e.target.value})}/></label>
  <p role="status" className="break-words text-sm">{etat}</p><Button disabled={occupe||!b.cle||b.photos.length===0} onClick={()=>{setOccupe(true);setEtat('Envoi…');void (async()=>{if(!user)throw new Error('Reconnectez-vous.');await garderBrouillonFil(user.id,b);await posterFil(b);await effacerBrouillonFil(user.id);surFin();})().catch(e=>setEtat(`${(e as Error).message} Les photos restent sur cet appareil ; réessayez.`)).finally(()=>setOccupe(false));}}>Publier</Button>
 </section>;
}
