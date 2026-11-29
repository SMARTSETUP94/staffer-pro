import { z } from 'zod';
import { ATELIER_METIERS } from './contracts';

// Lecture de secours : le flux temps réel ne signale pas (encore) les affectations atelier.
export const PLANNING_REFRESH_MS = 30_000;
export const PLANNING_INACTIVITE_MS = 120_000;
// Une ligne par personne, par jour et par affaire. Aucune demi-journée, absence, heure ni identifiant ne sort vers l'écran.
export const planningPresenceSchema = z.object({
 date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
 prenom:z.string(), initiale:z.string().max(1), metier_id:z.number().int(),
 chantier_code:z.string().min(1), chantier_nom:z.string().max(48),
 couleur:z.number().int().min(0).max(11), chef:z.boolean(),
}).strict();
export const screenPlanningSchema = z.object({jours:z.array(z.string()).length(3),total:z.number().int().nonnegative(),lignes:z.array(planningPresenceSchema)}).strict();
export type PlanningPresence = z.infer<typeof planningPresenceSchema>;
export type ScreenPlanning = z.infer<typeof screenPlanningSchema>;
export function joursPlanning(today:string,datesAffectees:readonly string[]) {
 const jours:string[]=[];
 const date=new Date(`${today}T12:00:00Z`);
 for(let i=0;i<9&&jours.length<3;i++) {
  const day=date.toISOString().slice(0,10);const weekend=[0,6].includes(date.getUTCDay());
  if(!weekend||datesAffectees.includes(day))jours.push(day);
  date.setUTCDate(date.getUTCDate()+1);
 }
 return jours;
}
export function metiersPlanning(lignes:readonly PlanningPresence[],prioritaire:number) {
 return [...new Set(lignes.map(p=>p.metier_id))].sort((a,b)=>a===prioritaire?-1:b===prioritaire?1:a-b);
}
export function metierPlanning(id:number) {
 return ATELIER_METIERS.find(m=>m.id===id)??{id,nom:id===6?'Machiniste':id===7?'Logistique':id===8?'Bureau d’études':'Métier à préciser',fond:'bg-muted',couleur:'text-muted-foreground'};
}
export function vueApresInactivite(vue:'objets'|'planning',elapsed:number) {
 return elapsed>=PLANNING_INACTIVITE_MS?'objets':vue;
}