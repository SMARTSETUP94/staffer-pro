import {describe,it,expect,vi} from 'vitest';
import {authenticateCronRequest} from '@/integrations/supabase/cron-auth';
import type {SupabaseClient} from '@supabase/supabase-js';
import {traiterRelevePlanifie,executerReleve,comptePeutRelever,resumerRapport,type ReleveServices} from '../releve.server';
function banc(garde:boolean|null=false){
 let enCours=false,termine=false;const s:ReleveServices={
  etat:async()=>garde===null?null:{garde},planification:async()=>new Response('Refus',{status:401}),ancien:()=>false,
  prendre:async()=>{if(enCours||termine)return {existe:true,cle:null};enCours=true;return {existe:true,cle:crypto.randomUUID()};},
  finir:vi.fn(async(_cle,reussi)=>{enCours=false;termine=reussi;}),relever:vi.fn(async()=>({report:{logistique:{fetched:0,inserted:0,errors:[]},devis:{fetched:0,inserted:0,errors:[]}}})),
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

 describe('rapport et libération',()=>{
 it('une boîte sur deux lue, chaque morceau en erreur compté sans détail rendu',async()=>{
 const s=banc();s.relever=async()=>({report:{logistique:{fetched:3,inserted:2,errors:['incident mail']},devis:{error:'incident boîte'},outlook:{errors:['incident agenda']},classement_pj:{un:'a_reprendre',error:'incident classement'}}});
 const r=await executerReleve(s);expect(r).toEqual({ok:true,deja_fait:false,nouveaux:2,soucis:5});expect(s.finir).toHaveBeenCalledWith(expect.any(String),true);
 });
 it('aucune boîte lue : 503, verrou libéré sans minute, relance immédiate',async()=>{
 const s=banc(true);s.planification=async()=>null;s.relever=vi.fn(async()=>({report:{logistique:{error:'indisponible'},devis:{error:'indisponible'}}}));
 const r=await traiterRelevePlanifie(new Request('http://localhost'),s);expect(r.status).toBe(503);expect(await r.json()).toEqual({ok:false,deja_fait:false,soucis:2,error:'Le relevé est indisponible'});expect(s.finir).toHaveBeenCalledWith(expect.any(String),false);
 await executerReleve(s);expect(s.relever).toHaveBeenCalledTimes(2);
 });
 it('interruption : faux et relance immédiate',async()=>{const s=banc();s.relever=vi.fn(async()=>{throw Error('interruption');});expect((await executerReleve(s)).ok).toBe(false);await executerReleve(s);expect(s.relever).toHaveBeenCalledTimes(2);expect(s.finir).toHaveBeenCalledWith(expect.any(String),false);});
 it('tâche : seulement les trois compteurs',async()=>{const s=banc(true);s.planification=async()=>null;expect(await (await traiterRelevePlanifie(new Request('http://localhost'),s)).json()).toEqual({ok:true,deja_fait:false,soucis:0});});
 it('rapport vide ne confirme pas une lecture',()=>expect(resumerRapport({})).toEqual({ok:false,deja_fait:false,nouveaux:0,soucis:2}));
 it('classement partiel signalé',()=>expect(resumerRapport({report:{logistique:{fetched:0},devis:{fetched:0},classement_pj:{un:'partiel',deux:'classe'}}})).toEqual({ok:true,deja_fait:false,nouveaux:0,soucis:1}));
 });
