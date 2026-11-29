import { createFileRoute } from '@tanstack/react-router';
import { requireCapability } from '@/lib/capability-guard';
import { FabricationBureau } from '@/components/fabrication-bureau/FabricationBureau';
export const Route=createFileRoute('/_app/affaires/$affaireId/fabrication')({
 ssr:false,
 beforeLoad:()=>requireCapability('section.affaires'),
 head:()=>({meta:[{title:'Fabrication par chantier — Set Up Staffing'},{name:'description',content:'Pièces et repères, métiers atelier, plans et historique de fabrication du chantier.'},{property:'og:title',content:'Fabrication par chantier — Set Up Staffing'},{property:'og:description',content:'Suivi de fabrication des pièces, repères et validations du chantier.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),
 component:()=>{const {affaireId}=Route.useParams();return <FabricationBureau affaireId={affaireId}/>;},
});
