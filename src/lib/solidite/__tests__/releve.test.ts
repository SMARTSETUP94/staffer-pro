import {describe,it,expect,vi} from 'vitest';
import {authenticateCronRequest} from '@/integrations/supabase/cron-auth';
import type {SupabaseClient} from '@supabase/supabase-js';
import {traiterRelevePlanifie,executerReleve,comptePeutRelever,type ReleveServices} from '../releve.server';
function banc(garde:boolean|null=false){
 let enCours=false,termine=false;const s:ReleveServices={
  etat:async()=>garde===null?null:{garde},planification:async()=>new Response('Refus',{status:401}),ancien:()=>false,
  prendre:async()=>{if(enCours||termine)return {existe:true,cle:null};enCours=true;return {existe:true,cle:crypto.randomUUID()};},
  finir:async()=>{enCours=false;termine=true;},relever:vi.fn(async()=>({})),
 };return s;
}
describe('relevé sans interruption et sans appel fournisseur avant droits',()=>{
 it.each([null,false,true])('sans en-tête et appel faux refusés (%s)',async garde=>{const s=banc(garde);expect((await traiterRelevePlanifie(new Request('http://localhost'),s)).status).toBe(401);expect(s.relever).not.toHaveBeenCalled();});
 it.each([null,false])('ancienne voie conservée avant la bascule (%s)',async garde=>{const s=banc(garde);s.ancien=()=>true;expect((await traiterRelevePlanifie(new Request('http://localhost'),s)).status).toBe(200);expect(s.relever).toHaveBeenCalledTimes(1);});
 it.each([false,true])('en-tête public seul : bascule %s',async garde=>{const valeur=crypto.randomUUID();const s=banc(garde);s.ancien=r=>r.headers.get('apikey')===valeur;const r=await traiterRelevePlanifie(new Request('http://localhost',{headers:{apikey:valeur}}),s);expect(r.status).toBe(garde?401:200);expect(s.relever).toHaveBeenCalledTimes(garde?0:1);});
 it('ancienne voie fermée après SQL et bascule, planification gardée acceptée',async()=>{const s=banc(true);s.ancien=()=>true;expect((await traiterRelevePlanifie(new Request('http://localhost'),s)).status).toBe(401);s.planification=async()=>null;expect((await traiterRelevePlanifie(new Request('http://localhost'),s)).status).toBe(200);});
 it('deux appels simultanés et un relevé fini depuis moins d’une minute : un seul travail',async()=>{const s=banc();const r=await Promise.all([executerReleve(s),executerReleve(s)]);expect(r.filter(x=>x.deja_fait)).toHaveLength(1);expect((await executerReleve(s)).deja_fait).toBe(true);expect(s.relever).toHaveBeenCalledTimes(1);});
 it('vérificateur réel : credential fausse refusée, bonne acceptée, rien conservé',async()=>{const precedente=process.env['LOVABLE_CRON_SECRET'];const ancienne=process.env['LOVABLE_CRON_SECRET_PREVIOUS'];const valeur=crypto.randomUUID();process.env['LOVABLE_CRON_SECRET']=valeur;delete process.env['LOVABLE_CRON_SECRET_PREVIOUS'];try{const s=banc(true);s.planification=authenticateCronRequest;const faux=new Request('http://localhost',{headers:{Authorization:`Bearer ${crypto.randomUUID()}`}});expect((await traiterRelevePlanifie(faux,s)).status).toBe(401);expect(s.relever).not.toHaveBeenCalled();const juste=new Request('http://localhost',{headers:{Authorization:`Bearer ${valeur}`}});expect((await traiterRelevePlanifie(juste,s)).status).toBe(200);expect(s.relever).toHaveBeenCalledTimes(1);}finally{if(precedente===undefined)delete process.env['LOVABLE_CRON_SECRET'];else process.env['LOVABLE_CRON_SECRET']=precedente;if(ancienne!==undefined)process.env['LOVABLE_CRON_SECRET_PREVIOUS']=ancienne;}});
 it('erreur de contrôle ferme la porte sans fournisseur',async()=>{const s=banc();s.etat=async()=>{throw Error('Indisponible');};expect((await traiterRelevePlanifie(new Request('http://localhost'),s)).status).toBe(503);expect(s.relever).not.toHaveBeenCalled();});
 it.each([[false,true,false],[true,false,false],[true,true,true]])('droit %s compte actif %s : %s',async(droit,actif,attendu)=>{const c={rpc:async()=>({data:droit,error:null}),from:()=>({select:()=>({eq:()=>({eq:()=>({limit:async()=>({data:actif?[{}]:[],error:null})})})})})} as unknown as SupabaseClient;expect(await comptePeutRelever(c,'inventé',{})).toBe(attendu);expect(await comptePeutRelever(c,'inventé',{client_id:'connecteur'})).toBe(false);});
});
