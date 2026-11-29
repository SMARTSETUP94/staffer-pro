import { createFileRoute,redirect } from '@tanstack/react-router';
import { requireCapability } from '@/lib/capability-guard';
export const Route=createFileRoute('/_app/fabrication/')({
 ssr:false,
 beforeLoad:async()=>{await requireCapability('section.affaires');throw redirect({to:'/ecrans-atelier',replace:true});},
 head:()=>({meta:[{title:'Écrans atelier — Set Up Staffing'},{name:'description',content:'Accès à la liste des chantiers et aux validations atelier.'},{property:'og:title',content:'Écrans atelier — Set Up Staffing'},{property:'og:description',content:'Chantiers affichés et historique des validations de fabrication.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),
});
