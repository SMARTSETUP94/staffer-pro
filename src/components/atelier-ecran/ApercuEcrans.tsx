import { useEffect,useRef,useState } from 'react';
import { ChevronLeft,ChevronRight,ExternalLink,MonitorPlay } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select,SelectTrigger,SelectValue,SelectContent,SelectItem } from '@/components/ui/select';
import { ECRANS_APERCU,type EcranApercu } from '@/lib/fabrication/apercu';
import { ATELIER_METIERS } from '@/lib/fabrication/contracts';

const LARGEUR=1920,HAUTEUR=1080;
/** Cadre 16:9 : l'écran est rendu en 1920 × 1080 dans sa propre page, puis réduit à la largeur disponible. */
export function ApercuEcrans({ecran,onEcranChange,cadreUrl}:{ecran:EcranApercu;onEcranChange:(ecran:EcranApercu)=>void;cadreUrl:(ecran:EcranApercu)=>string}) {
 const cadre=useRef<HTMLDivElement>(null);const [largeur,setLargeur]=useState(0);
 useEffect(()=>{const el=cadre.current;if(!el)return;const mesurer=()=>setLargeur(el.clientWidth);mesurer();const observer=new ResizeObserver(mesurer);observer.observe(el);return()=>observer.disconnect();},[]);
 const echelle=largeur/LARGEUR;const url=cadreUrl(ecran);
 const rang=ECRANS_APERCU.findIndex(e=>e.id===ecran.id);const voisin=(pas:number)=>ECRANS_APERCU[(rang+pas+ECRANS_APERCU.length)%ECRANS_APERCU.length]??ecran;
 const pastille=ATELIER_METIERS.find(m=>m.id===ecran.metier)?.fond??'bg-primary';
 return <main className="min-w-0 space-y-4 p-4 md:p-6">
  <header className="flex items-start gap-3"><MonitorPlay className="mt-1 h-6 w-6 shrink-0 text-primary"/><div className="min-w-0"><h1 className="text-2xl font-semibold">Aperçu des écrans</h1><p className="mt-1 text-sm text-muted-foreground">Ce qu’affiche une tablette de l’atelier, sans en appairer une. Lecture seule : rien n’est validé ni enregistré depuis cette page.</p></div></header>
  {/* Sélecteur collé en haut pendant le défilement : on sait toujours quel écran on regarde. */}
  <div className="sticky top-0 z-20 -mx-4 flex flex-wrap items-center gap-2 border-b border-border bg-background px-4 py-2 md:-mx-6 md:px-6">
   <Button variant="outline" size="icon" className="min-h-11 min-w-11 shrink-0" aria-label={`Écran précédent : ${voisin(-1).nom}`} title={voisin(-1).nom} onClick={()=>onEcranChange(voisin(-1))}><ChevronLeft/></Button>
   <span aria-hidden="true" className={`size-4 shrink-0 rounded-full ${ecran.atelier?'bg-primary':pastille}`}/>
   <Select value={ecran.id} onValueChange={id=>{const choix=ECRANS_APERCU.find(e=>e.id===id);if(choix)onEcranChange(choix);}}><SelectTrigger aria-label="Écran à afficher" className="min-h-11 min-w-0 flex-1 text-base font-semibold sm:w-64 sm:flex-none"><SelectValue/></SelectTrigger><SelectContent>{ECRANS_APERCU.map(e=><SelectItem key={e.id} value={e.id}>{e.nom}</SelectItem>)}</SelectContent></Select>
   <Button variant="outline" size="icon" className="min-h-11 min-w-11 shrink-0" aria-label={`Écran suivant : ${voisin(1).nom}`} title={voisin(1).nom} onClick={()=>onEcranChange(voisin(1))}><ChevronRight/></Button>
   <Button asChild variant="outline" className="min-h-11 shrink-0 sm:ml-auto"><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink/>Ouvrir en grand</a></Button>
  </div>
  <div ref={cadre} className="relative w-full overflow-hidden rounded-md border border-border bg-muted" style={{height:largeur?Math.round(largeur*HAUTEUR/LARGEUR):undefined,aspectRatio:largeur?undefined:'16 / 9'}}>
   {largeur>0&&<iframe key={url} src={url} title={`Aperçu de l’écran ${ecran.nom}`} allow="fullscreen" className="absolute left-0 top-0 origin-top-left border-0" style={{width:LARGEUR,height:HAUTEUR,transform:`scale(${echelle})`}}/>}
  </div>
  <p className="text-xs text-muted-foreground">Cadre 16:9 à l’échelle d’un écran 1920 × 1080. Les données se relisent toutes les 30 secondes.</p>
 </main>;
}
