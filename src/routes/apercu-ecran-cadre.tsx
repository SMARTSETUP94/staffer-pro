import { createFileRoute } from '@tanstack/react-router';
import { AtelierEcran } from '@/components/atelier-ecran/AtelierEcran';
import { ATELIER_METIERS } from '@/lib/fabrication/contracts';
import '@/lib/fabrication/ecran.css';
// Page nue affichée dans le cadre de « Aperçu des écrans ». Les lectures exigent un utilisateur connecté et autorisé ;
// `vue=atelier` est lu par l'écran lui-même, comme sur une tablette d'entrée.
export const Route=createFileRoute('/apercu-ecran-cadre')({
 ssr:false,
 validateSearch:(search:Record<string,unknown>)=>({metier:Number(search['metier']),...(search['vue']==='atelier'?{vue:'atelier' as const}:{})}),
 head:()=>({meta:[{title:'Aperçu d’un écran atelier — Set Up Staffing'},{name:'description',content:'Aperçu en lecture seule d’un écran de l’atelier.'},{property:'og:title',content:'Aperçu d’un écran atelier — Set Up Staffing'},{property:'og:description',content:'Aperçu en lecture seule d’un écran de l’atelier.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex,nofollow'},{name:'color-scheme',content:'only light'}]}),
 component:CadreApercu,
});
function CadreApercu() {
 const {metier,vue}=Route.useSearch();const choix=ATELIER_METIERS.find(m=>m.id===metier);
 if(!choix)return <main className="p-6"><p role="alert">Écran inconnu.</p></main>;
 return <AtelierEcran initialIdentity={null} apercu={{metier:choix.id,atelier:vue==='atelier'}}/>;
}
