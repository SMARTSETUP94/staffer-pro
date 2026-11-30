import { createFileRoute } from '@tanstack/react-router';
import { identifyScreen } from '@/lib/fabrication/ecran.functions';
import { AtelierEcran } from '@/components/atelier-ecran/AtelierEcran';
import '@/lib/fabrication/ecran.css';
export const Route=createFileRoute('/atelier-ecran')({
 loader:()=>identifyScreen(),
 head:()=>({meta:[{title:'Poste de fabrication — Écran atelier Setup Paris'},{name:'description',content:'Pièces, plans techniques et planning quotidien des personnes de l’atelier Setup Paris.'},{property:'og:title',content:'Poste de fabrication — Setup Paris'},{property:'og:description',content:'Écran atelier tactile : pièces, plans, validations et présences quotidiennes.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex,nofollow'},{name:'color-scheme',content:'only light'}]}),
 component:()=>{const data=Route.useLoaderData();return <AtelierEcran initialIdentity={data.identity} initialVue={data.vue}/>;},
});
