import {useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {toast} from "sonner";
import {MoreHorizontal,Plus,Star} from "lucide-react";
import {definirChefAtelier,modifierPersonneAtelier} from "@/lib/atelier-personnes.functions";
import {joursAtelier,joursChefAtelier,libelleJourAtelier,nomAtelier,identiteAtelier,type PersonneAtelier,type PresenceAtelier} from "@/lib/atelier-personnes";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Badge} from "@/components/ui/badge";
import {Checkbox} from "@/components/ui/checkbox";
import {Select,SelectTrigger,SelectValue,SelectContent,SelectItem} from "@/components/ui/select";
import {DropdownMenu,DropdownMenuContent,DropdownMenuItem,DropdownMenuSeparator,DropdownMenuTrigger} from "@/components/ui/dropdown-menu";
import {ContextMenu,ContextMenuContent,ContextMenuItem,ContextMenuSeparator,ContextMenuTrigger} from "@/components/ui/context-menu";
type Action={type:"ajouter"|"retirer"|"chef"|"nonchef";personne:string};
const TITRES={ajouter:"Ajouter une personne",retirer:"Retirer du chantier",chef:"Désigner chef du jour",nonchef:"Retirer le chef du jour"} as const;
const BOUTONS={ajouter:"Ajouter",retirer:"Confirmer le retrait",chef:"Désigner",nonchef:"Retirer l’étoile"} as const;
export function PersonnesAtelier({affaire,metier,debut,fin,personnes,presences,editable,onSaved}:{affaire:string;metier:number;debut:string;fin:string;personnes:PersonneAtelier[];presences:PresenceAtelier[];editable:boolean;onSaved:()=>Promise<unknown>}){
 const modifier=useServerFn(modifierPersonneAtelier),definirChef=useServerFn(definirChefAtelier);
 const [action,setAction]=useState<Action|null>(null),[search,setSearch]=useState(""),[mode,setMode]=useState("barre"),[start,setStart]=useState(debut),[end,setEnd]=useState(fin),[jours,setJours]=useState<string[]>([]),[badge,setBadge]=useState<"interim"|"renfort">("renfort"),[chefAjout,setChefAjout]=useState(false),[saving,setSaving]=useState(false);
 const ps=presences.filter(p=>p.affaire_id===affaire&&p.metier_id===metier&&p.date>=debut&&p.date<=fin);
 const ids=[...new Set(ps.map(identiteAtelier))];
 const begin=(type:Action["type"],personne="")=>{setAction({type,personne});setMode("barre");setStart(debut);setEnd(fin);setJours([]);setSearch("");setChefAjout(false);};
 const selected=personnes.find(p=>p.id===action?.personne);
 const dates=joursAtelier(start,end,mode==="jours"?jours:undefined);
 const submit=async()=>{if(!action||!selected)return;setSaving(true);try{
   const periode={debut:start,fin:end,...(mode==="jours"?{jours}:{})};
   if(action.type==="chef"||action.type==="nonchef"){
     const n=await definirChef({data:{affaire,personne:selected.id,...periode,chef:action.type==="chef"}});await onSaved();setAction(null);
     if(n)toast.success(action.type==="chef"?`Chef du jour désigné sur ${n} jour(s)`:`Étoile retirée sur ${n} jour(s)`);else toast.info(action.type==="chef"?"Déjà chef du jour, ou absent de l’atelier ces jours-là":"Aucune étoile à retirer sur ces jours");
     return;
   }
   const retirer=action.type==="retirer";
   const n=await modifier({data:{affaire,metier,personne:selected.id,origine:selected.origine,...(selected.origine==="dispos"?{badge}:{}),...periode,retirer}});
   let chefs=0;if(!retirer&&chefAjout)chefs=await definirChef({data:{affaire,personne:selected.id,...periode,chef:true}});
   await onSaved();setAction(null);toast.success(`${n} jour(s) ${retirer?"retiré(s)":"ajouté(s)"}${chefs?` · chef du jour sur ${chefs} jour(s)`:""}`);
 }catch(e){toast.error(e instanceof Error?e.message:"Enregistrement impossible");}finally{setSaving(false);}};
 return <section className="space-y-3 border-t pt-3"><h3 className="font-semibold">Personnes · {ps.length} j/h de présence</h3>{ids.map(id=>{
   const p=personnes.find(p=>p.id===id),rows=ps.filter(p=>identiteAtelier(p)===id),nom=p?nomAtelier(p):"Personne";
   const chefs=joursChefAtelier(presences,affaire,id).filter(j=>j>=debut&&j<=fin);
   const ligne=<div className="flex flex-wrap items-center gap-2 text-sm"><span className="min-w-0 break-words">{chefs.length>0&&<Star aria-label="Chef du jour" className="mr-1 inline size-3.5 fill-warning text-warning"/>}{nom} · {rows.length} j/h{chefs.length>0&&<span className="text-muted-foreground"> · chef {chefs.length} j</span>}</span>{rows.some(p=>p.badge_atelier)&&<Badge variant="secondary">{rows[0]?.badge_atelier==="interim"?"Intérim":"Renfort"}</Badge>}{editable&&<><DropdownMenu><DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="size-8" aria-label={`Options ${nom}`}><MoreHorizontal className="size-4"/></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onClick={()=>begin("chef",id)}>Désigner chef du jour</DropdownMenuItem>{chefs.length>0&&<DropdownMenuItem onClick={()=>begin("nonchef",id)}>Retirer le chef du jour</DropdownMenuItem>}<DropdownMenuSeparator/><DropdownMenuItem className="text-destructive focus:text-destructive" onClick={()=>begin("retirer",id)}>Retirer du chantier…</DropdownMenuItem></DropdownMenuContent></DropdownMenu></>}</div>;
   return editable?<ContextMenu key={id}><ContextMenuTrigger asChild>{ligne}</ContextMenuTrigger><ContextMenuContent><ContextMenuItem onClick={()=>begin("chef",id)}>Désigner chef du jour</ContextMenuItem>{chefs.length>0&&<ContextMenuItem onClick={()=>begin("nonchef",id)}>Retirer le chef du jour</ContextMenuItem>}<ContextMenuSeparator/><ContextMenuItem className="text-destructive focus:text-destructive" onClick={()=>begin("retirer",id)}>Retirer du chantier…</ContextMenuItem></ContextMenuContent></ContextMenu>:<div key={id}>{ligne}</div>;
 })}{!ids.length&&<p className="text-sm text-muted-foreground">Aucune personne affectée.</p>}{editable&&!action&&<Button size="sm" variant="outline" onClick={()=>begin("ajouter")}><Plus className="mr-1 h-4 w-4"/>Personne</Button>}
 {editable&&action&&<div className="space-y-3 border-t pt-3"><h4 className="text-sm font-semibold">{TITRES[action.type]}{action.type!=="ajouter"&&selected?` · ${nomAtelier(selected)}`:""}</h4>{action.type==="ajouter"&&<><Input aria-label="Rechercher une personne" placeholder="Rechercher une personne…" value={search} onChange={e=>setSearch(e.target.value)}/><div className="max-h-40 overflow-y-auto">{personnes.filter(p=>p.actif&&`${p.prenom} ${p.nom}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(p=><Button key={p.id} className="mb-1 h-auto w-full justify-start whitespace-normal text-left" variant={action.personne===p.id?"secondary":"ghost"} onClick={()=>setAction({...action,personne:p.id})}>{p.prenom} {p.nom}{p.origine==="dispos"&&<Badge className="ml-2" variant="outline">Dispos</Badge>}</Button>)}</div></>}
 <Select value={mode} onValueChange={v=>{setMode(v);if(v==="barre"){setStart(debut);setEnd(fin);}}}><SelectTrigger aria-label="Période de présence"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="barre">Toute la barre</SelectItem><SelectItem value="periode">Période</SelectItem><SelectItem value="jours">Jours précis</SelectItem></SelectContent></Select>
 {mode!=="barre"&&<div className="grid grid-cols-2 gap-2"><Label>Début<Input aria-label="Début présence" type="date" value={start} min={debut} max={fin} onChange={e=>setStart(e.target.value)}/></Label><Label>Fin<Input aria-label="Fin présence" type="date" value={end} min={debut} max={fin} onChange={e=>setEnd(e.target.value)}/></Label></div>}
 {mode==="jours"&&<div className="flex max-h-32 flex-wrap gap-3 overflow-y-auto">{joursAtelier(start,end).map(j=><Label key={j} className="flex items-center gap-2 text-xs"><Checkbox checked={jours.includes(j)} onCheckedChange={v=>setJours(old=>v?[...old,j]:old.filter(x=>x!==j))}/>{libelleJourAtelier(j)}</Label>)}</div>}
 {action.type==="ajouter"&&selected?.origine==="dispos"&&<Select value={badge} onValueChange={v=>setBadge(v as "interim"|"renfort")}><SelectTrigger aria-label="Badge intervenant"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="interim">Intérim</SelectItem><SelectItem value="renfort">Renfort</SelectItem></SelectContent></Select>}
 {action.type==="ajouter"&&<Label className="flex items-center gap-2 text-sm"><Checkbox checked={chefAjout} onCheckedChange={v=>setChefAjout(v===true)}/>Chef du jour</Label>}
 {(action.type==="chef"||(action.type==="ajouter"&&chefAjout))&&<p className="text-xs text-muted-foreground">Un seul chef par chantier et par jour à l’atelier : l’ancien chef de ces jours-là est remplacé.</p>}
 <p className="text-xs text-muted-foreground">{dates.length} j/h · week-ends et fériés exclus</p>{action.type==="retirer"&&selected&&<p role="alert" className="text-sm text-destructive">{nomAtelier(selected)} sera retiré(e) de ce chantier sur {dates.length} jour(s). Rien n’est retiré avant la confirmation.</p>}<div className="flex flex-wrap gap-2"><Button variant={action.type==="retirer"?"destructive":"default"} disabled={saving||!selected||!dates.length} onClick={submit}>{BOUTONS[action.type]}</Button><Button variant="outline" disabled={saving} onClick={()=>setAction(null)}>Annuler</Button></div></div>}</section>;
}
