import { useEffect } from 'react';
import { createFileRoute,useRouter } from '@tanstack/react-router';
import { openScreenLink } from '@/lib/fabrication/ecran.functions';
import { AtelierEcran } from '@/components/atelier-ecran/AtelierEcran';
import '@/lib/fabrication/ecran.css';
// Lien permanent d'un poste : ouvre l'écran sans saisie. Le jeton n'est ni indexé ni transmis comme référent.
export const Route=createFileRoute('/atelier-ecran_/l/$jeton')({
 loader:({params})=>openScreenLink({data:{jeton:params.jeton}}),
 head:()=>({meta:[{title:'Poste de fabrication — Écran atelier Setup Paris'},{name:'description',content:'Écran atelier Setup Paris ouvert par lien permanent.'},{property:'og:title',content:'Poste de fabrication — Setup Paris'},{property:'og:description',content:'Écran atelier tactile : pièces, plans, validations et présences quotidiennes.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex,nofollow'},{name:'color-scheme',content:'only light'},{name:'referrer',content:'no-referrer'}]}),
 component:EcranParLien,
 errorComponent:()=><main className="ae-pair"><div className="ae-pair-inner"><h1>Écran atelier</h1><p role="alert" className="text-destructive">Écran momentanément indisponible. Rechargez la page.</p></div></main>,
 notFoundComponent:()=><main className="ae-pair"><div className="ae-pair-inner"><h1>Écran atelier</h1><p role="alert" className="text-destructive">Lien indisponible.</p></div></main>,
});
function EcranParLien(){
 const data=Route.useLoaderData();const router=useRouter();
 // Panne passagère à l'ouverture : nouvel essai seul, sans intervention sur la tablette.
 useEffect(()=>{if(data.etat!=='indisponible')return;const t=setTimeout(()=>{void router.invalidate();},15_000);return()=>clearTimeout(t);},[data,router]);
 const message=data.etat==='indisponible'?'Écran momentanément indisponible. Nouvel essai dans quelques secondes…':'Lien indisponible : il a été régénéré ou le poste est désactivé.';
 return <AtelierEcran key={data.identity?.poste_id??data.etat} initialIdentity={data.identity} initialVue={data.vue} message={message}/>;
}
