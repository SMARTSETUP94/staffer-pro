import { createRoot } from 'react-dom/client';
import { QueryClient,QueryClientProvider } from '@tanstack/react-query';
import { AtelierEcran } from '../../src/components/atelier-ecran/AtelierEcran';
import { FabricationBureau } from '../../src/components/fabrication-bureau/FabricationBureau';
import { Toaster } from '../../src/components/ui/sonner';
import { useEffect,useState } from 'react';
import { PlanningEcran } from '../../src/components/atelier-ecran/PlanningEcran';
import { planningFictif,type CasPlanning } from './planning-fictif-fixture';
import { ApercuEcrans } from '../../src/components/atelier-ecran/ApercuEcrans';
import { ecranApercu,cadreApercuRecherche } from '../../src/lib/fabrication/apercu';
import { ATELIER_METIERS } from '../../src/lib/fabrication/contracts';
import { ComptesEcran } from '../../src/components/atelier-ecran/ComptesEcran';
import { openScreenLink } from './isolated-client';
import '../../src/styles.css';
import '../../src/lib/fabrication/ecran.css';
const root=document.getElementById('root');if(!root)throw new Error('Racine absente');
const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
function PlanningDemo(){const q=new URLSearchParams(location.search);const cas=(q.get('cas')??'lundi') as CasPlanning;const [tout,setTout]=useState(q.get('vue')!=='metier');const [now,setNow]=useState(new Date());const injecte=(window as unknown as {__PLANNING_LECTURE__?:ReturnType<typeof planningFictif>}).__PLANNING_LECTURE__;const data=injecte??planningFictif(cas);
 useEffect(()=>{const t=setInterval(()=>setNow(new Date()),1000);return()=>clearInterval(t);},[]);
 return <main className={`atelier-ecran ae-planning-active ${tout?'ae-planning-tout':''}`}><header className="ae-header bg-metier-menuiserie"><div><h1>Menuiserie</h1><div className="ae-poste">SET UP · VITRY · RECETTE FICTIVE</div></div><time>{now.toLocaleTimeString('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'})}</time></header><nav className="ae-view-tabs"><button>Objets</button><button>Planning</button></nav><PlanningEcran planning={data} today={data.today} metier={1} tout={tout} onToutChange={setTout} loading={false} error={null}/></main>;}
// Mêmes composants que les routes /apercu-ecrans et /apercu-ecran-cadre, sans routeur.
function PageApercu(){const [ecran,setEcran]=useState(()=>ecranApercu(new URLSearchParams(location.search).get('ecran')));return <ApercuEcrans ecran={ecran} onEcranChange={setEcran} cadreUrl={choix=>`/apercu-ecran-cadre?${new URLSearchParams(Object.entries(cadreApercuRecherche(choix)).map(([k,v])=>[k,String(v)])).toString()}`}/>;}
function CadreApercu(){const q=new URLSearchParams(location.search);const choix=ATELIER_METIERS.find(m=>m.id===Number(q.get('metier')));return choix?<AtelierEcran initialIdentity={null} apercu={{metier:choix.id,atelier:q.get('vue')==='atelier'}}/>:<p role="alert">Écran inconnu.</p>;}
// Même enchaînement que la route /atelier-ecran/l/$jeton : ouverture par lien puis écran, sans saisie.
function EcranParLien(){const [data,setData]=useState<{identity:Parameters<typeof AtelierEcran>[0]['initialIdentity'];vue:'poste'|'atelier';etat:string}|null>(null);
 useEffect(()=>{void openScreenLink({data:{jeton:location.pathname.slice('/atelier-ecran/l/'.length)}}).then(setData);},[]);
 if(!data)return <p>Ouverture…</p>;
 return <AtelierEcran key={data.identity?.poste_id??data.etat} initialIdentity={data.identity} initialVue={data.vue} message="Lien indisponible : il a été régénéré ou le poste est désactivé."/>;}
createRoot(root).render(<QueryClientProvider client={queryClient}>{location.pathname==='/planning-demo'?<PlanningDemo/>:location.pathname==='/bureau'?<main className="mx-auto max-w-7xl p-8"><header className="mb-6 border-b border-border pb-4"><p className="text-xs text-muted-foreground">SET UP · RECETTE ISOLÉE — DONNÉES FICTIVES</p><h1 className="mt-2 text-2xl font-semibold">REC-6001 · Pavillon des formes</h1></header><FabricationBureau affaireId="00000000-0000-0000-0000-000000000010"/></main>:location.pathname==='/apercu-ecrans'?<PageApercu/>:location.pathname==='/apercu-ecran-cadre'?<CadreApercu/>:location.pathname.startsWith('/atelier-ecran/l/')?<EcranParLien/>:location.pathname==='/comptes-ecran'?<ComptesEcran/>:<AtelierEcran initialIdentity={null}/>}<Toaster/></QueryClientProvider>);