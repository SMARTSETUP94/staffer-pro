import { createFileRoute } from '@tanstack/react-router';
import { requireCapability } from '@/lib/capability-guard';
import { useAuth } from '@/lib/auth-context';
import { ApercuEcrans } from '@/components/atelier-ecran/ApercuEcrans';
import { apercuAutorise,cadreApercuRecherche,ecranApercu } from '@/lib/fabrication/apercu';

export const Route=createFileRoute('/_app/apercu-ecrans')({
 ssr:false,
 validateSearch:(search:Record<string,unknown>)=>({ecran:typeof search['ecran']==='string'?search['ecran']:undefined}),
 beforeLoad:()=>requireCapability('section.affaires'),
 head:()=>({meta:[{title:'Aperçu des écrans — Set Up Staffing'},{name:'description',content:'Aperçu en lecture seule de ce qu’affichent les écrans de l’atelier, par métier.'},{property:'og:title',content:'Aperçu des écrans — Set Up Staffing'},{property:'og:description',content:'Objets, planning et « Qui est où » des écrans atelier, sans appairer de tablette.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),
 component:PageApercu,
});
function PageApercu() {
 const {ecran}=Route.useSearch();const navigate=Route.useNavigate();const {roles}=useAuth();
 if(!apercuAutorise(roles))return <main className="p-6"><h1 className="text-2xl font-semibold">Aperçu des écrans</h1><p role="alert" className="mt-2 text-sm text-muted-foreground">Page réservée aux admins, aux chefs et au bureau d’études.</p></main>;
 return <ApercuEcrans ecran={ecranApercu(ecran)} onEcranChange={choix=>{void navigate({to:'.',search:{ecran:choix.id},replace:true});}} cadreUrl={choix=>`/apercu-ecran-cadre?${new URLSearchParams(Object.entries(cadreApercuRecherche(choix)).map(([k,v])=>[k,String(v)])).toString()}`}/>;
}
