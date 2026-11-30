import { createFileRoute } from '@tanstack/react-router';
import { ComptesEcran } from '@/components/atelier-ecran/ComptesEcran';
import { requireCapability } from '@/lib/capability-guard';
export const Route=createFileRoute('/_app/parametres/comptes-ecran')({
 beforeLoad:()=>requireCapability('section.admin'),
 head:()=>({meta:[{title:'Comptes écran atelier — Paramètres Setup Paris'},{name:'description',content:'Gestion administrateur des postes écran atelier, de leur lien permanent et de leur appairage.'},{property:'og:title',content:'Comptes écran atelier — Setup Paris'},{property:'og:description',content:'Postes, métiers, liens permanents et révocation des sessions écran atelier.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),
 component:ComptesEcran,
});
