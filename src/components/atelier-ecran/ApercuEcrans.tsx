import { useEffect,useRef,useState } from 'react';
import { ExternalLink,MonitorPlay } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select,SelectTrigger,SelectValue,SelectContent,SelectItem } from '@/components/ui/select';
import { ECRANS_APERCU,type EcranApercu } from '@/lib/fabrication/apercu';

const LARGEUR=1920,HAUTEUR=1080;
/** Cadre 16:9 : l'écran est rendu en 1920 × 1080 dans sa propre page, puis réduit à la largeur disponible. */
export function ApercuEcrans({ecran,onEcranChange,cadreUrl}:{ecran:EcranApercu;onEcranChange:(ecran:EcranApercu)=>void;cadreUrl:(ecran:EcranApercu)=>string}) {
 const cadre=useRef<HTMLDivElement>(null);const [largeur,setLargeur]=useState(0);
 useEffect(()=>{const el=cadre.current;if(!el)return;const mesurer=()=>setLargeur(el.clientWidth);mesurer();const observer=new ResizeObserver(mesurer);observer.observe(el);return()=>observer.disconnect();},[]);
 const echelle=largeur/LARGEUR;const url=cadreUrl(ecran);
 return <main className="min-w-0 space-y-4 p-4 md:p-6">
  <header className="flex items-start gap-3"><MonitorPlay className="mt-1 h-6 w-6 shrink-0 text-primary"/><div className="min-w-0"><h1 className="text-2xl font-semibold">Aperçu des écrans</h1><p className="mt-1 text-sm text-muted-foreground">Ce qu’affiche une tablette de l’atelier, sans en appairer une. Lecture seule : rien n’est validé ni enregistré depuis cette page.</p></div></header>
  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 sm:flex sm:flex-wrap">
   <label className="min-w-0 text-sm font-medium">Écran<Select value={ecran.id} onValueChange={id=>{const choix=ECRANS_APERCU.find(e=>e.id===id);if(choix)onEcranChange(choix);}}><SelectTrigger aria-label="Écran à afficher" className="mt-1 w-full sm:w-64"><SelectValue/></SelectTrigger><SelectContent>{ECRANS_APERCU.map(e=><SelectItem key={e.id} value={e.id}>{e.nom}</SelectItem>)}</SelectContent></Select></label>
   <Button asChild variant="outline" className="shrink-0"><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink/>Ouvrir en grand</a></Button>
  </div>
  <div ref={cadre} className="relative w-full overflow-hidden rounded-md border border-border bg-muted" style={{height:largeur?Math.round(largeur*HAUTEUR/LARGEUR):undefined,aspectRatio:largeur?undefined:'16 / 9'}}>
   {largeur>0&&<iframe key={url} src={url} title={`Aperçu de l’écran ${ecran.nom}`} allow="fullscreen" className="absolute left-0 top-0 origin-top-left border-0" style={{width:LARGEUR,height:HAUTEUR,transform:`scale(${echelle})`}}/>}
  </div>
  <p className="text-xs text-muted-foreground">Cadre 16:9 à l’échelle d’un écran 1920 × 1080. Les données se relisent toutes les 30 secondes.</p>
 </main>;
}
