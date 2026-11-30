// Standalone localhost-only test server. Never imported by src or the production Vite config.
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { mkdirSync,writeFileSync,rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { jsPDF } from 'jspdf';
import { createIsolatedDatabase,AFFAIRE,DOCUMENT } from './isolated-db';
import { hashScreenToken,newScreenToken } from '../../src/lib/fabrication/ecran-core.server';
import { screenLiveStream } from '../../src/lib/fabrication/ecran-live.server';
import { screenRequestSchema,jetonLien,resumeNavigateur } from '../../src/lib/fabrication/ecran-contracts';
import { createApercuGateway } from '../../src/lib/fabrication/apercu-gateway';
import { lirePiecesTous } from '../../src/lib/fabrication/ecran-tous';
import { fabricationSchema,heuresSchema,historiqueSchema,documentSchema,signalementSchema } from '../../src/lib/fabrication/contracts';
import { z } from 'zod';

const project=process.cwd();
const temp='/tmp/browser/fabrication-isolee/runtime';
mkdirSync(temp,{recursive:true});
const bank=await createIsolatedDatabase(project);
writeFileSync(resolve(temp,'index.html'),`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Recette isolée — Atelier</title></head><body><div id="root"></div><script type="module" src="/@fs/${project}/e2e/fabrication/isolated-app.tsx"></script></body></html>`);
// Synthetic dimensioned plan, generated in memory, not an actual client document.
const pdf=new jsPDF({orientation:'landscape',format:'a4'});
pdf.setFontSize(20);pdf.text('02A — MODULE ARRONDI',20,22);
pdf.setFontSize(10);pdf.text('PLAN FICTIF · RECETTE ISOLEE · AUCUNE DONNEE CLIENT',20,31);
pdf.setLineWidth(0.6);pdf.rect(55,60,120,80);pdf.line(55,140,80,155);pdf.line(175,140,200,155);pdf.line(80,155,200,155);pdf.line(175,60,200,75);pdf.line(200,75,200,155);pdf.line(175,60,200,75);
pdf.setLineWidth(0.2);pdf.line(55,48,175,48);pdf.line(55,44,55,54);pdf.line(175,44,175,54);pdf.text('1200 mm',100,44);pdf.line(40,60,40,140);pdf.line(35,60,45,60);pdf.line(35,140,45,140);pdf.text('800 mm',18,100);pdf.text('240 mm',185,171);
pdf.text('FINITION : LAQUE SATINEE',20,185);pdf.text('EMPLACEMENT : NIVEAU 1 / TRAVEE 1',20,193);
const pdfBytes=Buffer.from(pdf.output('arraybuffer'));
await bank.db.query('UPDATE affaire_documents SET taille_bytes=$1 WHERE id=$2',[pdfBytes.length,DOCUMENT]);

let simultaneous: {resolve:()=>void}[]=[];
let raceEnabled=false;
const mutations: unknown[]=[];
let apercuLectures=0;
const server=await createServer({
  configFile:false,envFile:false,root:temp,
  plugins:[react(),tailwind(),{
    name:'isolated-fabrication-api',
    configureServer(vite){vite.middlewares.use(async(req,res,next)=>{
      const url=new URL(req.url??'/', 'http://127.0.0.1:8081');
      if(!url.pathname.startsWith('/__recette/')&&!url.pathname.startsWith('/api/public/atelier/'))return next();
      const json=(data:unknown,status=200)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(data));};
      const hash=async()=>{const token=(req.headers.cookie??'').split(';').map(x=>x.trim()).find(x=>x.startsWith('setup_atelier_session='))?.slice('setup_atelier_session='.length);if(!token)throw new Error('Session absente');return hashScreenToken(token);};
      const context=async()=>{const h=await hash();const {vue,...identity}=await bank.gateway.session(h);return {h,identity,vue};};
      // Comme screenPosteContext en production : l'écran d'entrée n'a accès qu'au planning.
      const poste=async()=>{const c=await context();if(c.vue!=='poste')throw new Error('Écran d’entrée : planning uniquement');return c;};
      try{
        if(url.pathname==='/api/public/atelier/direct'){
          const {h,identity}=await context();const metier=Number(url.searchParams.get('metier'));
          const autorise=async(metiers:readonly number[])=>metiers.includes(metier)||(await bank.gateway.reglages(h)).tous_metiers;if(!await autorise(identity.metier_ids))throw new Error('Métier refusé');
          const abort=new AbortController();res.on('close',()=>abort.abort());
          const stream=screenLiveStream({verify:async()=>{try{return autorise((await bank.gateway.identity(h)).metier_ids);}catch{return false;}},subscribe:async(change,ready)=>{bank.listeners.add(change);queueMicrotask(ready);return()=>bank.listeners.delete(change);}},abort.signal);
          res.setHeader('Content-Type','text/event-stream');res.setHeader('Cache-Control','no-store');res.flushHeaders();
          const reader=stream.getReader();while(true){const chunk=await reader.read();if(chunk.done)break;res.write(chunk.value);}res.end();return;
        }
        if(url.pathname==='/api/public/atelier/document'){
          const {h}=await poste();const piece=url.searchParams.get('piece')??'';const docs=await bank.gateway.documents(h,Number(url.searchParams.get('metier')),piece);
          if(!docs.lignes.some(d=>d.id===url.searchParams.get('document')))throw new Error('Document refusé');
          res.setHeader('Content-Type','application/pdf');res.setHeader('Cache-Control','no-store');res.setHeader('Content-Disposition','inline; filename="02A-plan-fictif.pdf"');res.end(pdfBytes);return;
        }
        const name=url.pathname.split('/').pop();
        // Aperçu bureau : plan fictif servi sans cookie de poste (en production : lien temporaire signé).
        if(name==='apercu-document'){res.setHeader('Content-Type','application/pdf');res.setHeader('Cache-Control','no-store');res.end(pdfBytes);return;}
        if(name==='fixture'){json({postes:bank.postes,affaire:AFFAIRE,piece:bank.planPiece,pieces:bank.pieces});return;}
        const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(Buffer.from(chunk));
        const d=JSON.parse(Buffer.concat(chunks).toString()||'{}');
        if(req.method!=='POST'||req.headers.origin!=='http://127.0.0.1:8081')throw new Error('Origine refusée');
        if(name==='planning-affectation'){
          // Écritures directes fictives sur assignations, comme le ferait le Planning atelier du bureau.
          const pole=d.terrain?null:'atelier';let signaux=0;
          if(d.action==='ajouter'){await bank.db.query(`INSERT INTO employes(id,prenom,nom,metier_principal_id) VALUES('00000000-0000-0000-0000-000000000199','Denis','Fictif',3) ON CONFLICT DO NOTHING`);
            signaux=await bank.ecrirePlanning(`INSERT INTO assignations(employe_id,affaire_id,metier_id,date,demi_journee,pole_planning) VALUES('00000000-0000-0000-0000-000000000199',$1,3,(clock_timestamp() AT TIME ZONE 'Europe/Paris')::date,'JOURNEE',$2)`,[AFFAIRE,pole]);}
          else if(d.action==='chef')signaux=await bank.ecrirePlanning(`UPDATE assignations SET est_chef_jour=$1 WHERE employe_id='00000000-0000-0000-0000-000000000199' AND pole_planning='atelier'`,[Boolean(d.chef)]);
          else signaux=await bank.ecrirePlanning(`DELETE FROM assignations WHERE employe_id='00000000-0000-0000-0000-000000000199' AND pole_planning IS NOT DISTINCT FROM $1`,[pole]);
          json({signaux});return;
        }
        if(name==='race'){raceEnabled=true;json({ok:true});return;}
        if(name==='revoke'){await bank.rpc('fabrication_ecran_poste_revoquer',{_poste:d.poste,_desactiver:true},true);json({ok:true});return;}
        if(name==='evidence'){json({apercuLectures,ecritures:(await bank.db.query(`SELECT ((SELECT count(*) FROM fabrication_journal)+(SELECT count(*) FROM fabrication_ecran_sessions)+(SELECT count(*) FROM fabrication_signalements))::int n`)).rows[0],mutations,validations:(await bank.db.query(`SELECT piece_id,metier_id,code_piece,acteur_libelle,evenement,reference_operation FROM fabrication_journal WHERE evenement IN ('termine','annule','signalement') ORDER BY survenu_le`)).rows,signals:(await bank.db.query('SELECT id,piece_id,motif,note,traite_le FROM fabrication_signalements')).rows});return;}
        if(name==='pairScreen'){
          const token=newScreenToken();const h=await hashScreenToken(token);await bank.gateway.pair(await hashScreenToken(d.ticket),h);const {vue,...identity}=await bank.gateway.session(h);
          res.setHeader('Set-Cookie',`setup_atelier_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`);json({identity,vue});return;
        }
        // Lien permanent : même enchaînement que screenOpenLink (reprise de la session du lien, sinon nouvelle session journalisée).
        if(name==='openScreenLink'){
          const jeton=jetonLien(String(d.jeton??''));if(!jeton){json({identity:null,vue:'poste',etat:'revoquee'});return;}
          const actuel=(req.headers.cookie??'').split(';').map(x=>x.trim()).find(x=>x.startsWith('setup_atelier_session='))?.slice('setup_atelier_session='.length)??null;
          try{const nouveau=newScreenToken();const o=await bank.gateway.openLink(await hashScreenToken(jeton),actuel?await hashScreenToken(actuel):null,await hashScreenToken(nouveau),resumeNavigateur(req.headers['user-agent']));
            const token=o.nouvelle||!actuel?nouveau:actuel;const {vue,...identity}=await bank.gateway.session(await hashScreenToken(token));
            res.setHeader('Set-Cookie',`setup_atelier_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`);json({identity,vue,etat:'active'});
          }catch{json({identity:null,vue:'poste',etat:'revoquee'});}
          return;
        }
        if(name==='listScreenAccounts'){
          const postes=(await bank.db.query('SELECT id,libelle,metier_ids,actif,cree_le,modifie_le,taille_cartes,theme,metier_defaut FROM fabrication_ecran_postes ORDER BY libelle,id')).rows;
          json(JSON.parse(JSON.stringify({postes,liens:await bank.rpc('fabrication_ecran_liens_etat',{},true)})));return;
        }
        if(name==='editScreenAccount'){
          if(d.action==='lien'){const jeton=newScreenToken();await bank.rpc('fabrication_ecran_lien_generer',{_poste:d.poste,_empreinte:await hashScreenToken(jeton),_entree:d.poste===null},true);json({ticket:null,expire:null,jeton});return;}
          if(d.action==='revoquer'){await bank.rpc('fabrication_ecran_poste_revoquer',{_poste:d.poste,_desactiver:d.desactiver},true);json({ticket:null,expire:null,jeton:null});return;}
          if(d.action==='enregistrer'){await bank.rpc('fabrication_ecran_poste_enregistrer',{_poste:d.poste,_libelle:d.libelle,_metiers:d.metiers},true);json({ticket:null,expire:null,jeton:null});return;}
          if(d.action==='reglages'){await bank.rpc('fabrication_ecran_poste_reglages',{_poste:d.poste,_taille:d.taille,_theme:d.theme,_metier_defaut:d.metierDefaut??null},true);json({ticket:null,expire:null,jeton:null});return;}
          throw new Error('Action hors périmètre');
        }
        if(name==='journal-liens'){json((await bank.db.query(`SELECT p.libelle poste,s.navigateur,s.revoque_le IS NOT NULL revoquee,s.lien_id IS NOT NULL par_lien FROM fabrication_ecran_sessions s JOIN fabrication_ecran_postes p ON p.id=s.poste_id ORDER BY s.cree_le`)).rows);return;}
        if(name==='identifyScreen'){try{const c=await context();json({identity:c.identity,vue:c.vue,etat:'active'});}catch{json({identity:null,vue:'poste',etat:(req.headers.cookie??'').includes('setup_atelier_session=')?'revoquee':'absente'});}return;}
        const admin=(rpc:string,args:Record<string,unknown>)=>bank.rpc(rpc,args,true);
        if(name==='lireFabrication'){
          const fab=fabricationSchema.parse(await admin('fabrication_lire',{_affaire:d.affaireId,_debut:0,_limite:200}));
          const docs=z.object({total:z.number(),lignes:z.array(documentSchema)}).parse(await admin('fabrication_documents_lire',{_affaire:d.affaireId,_piece:null,_debut:0,_limite:200}));
          json({...fab,origines:[],ecarts:[],plans:Object.fromEntries(fab.pieces.map(p=>[p.id,docs.lignes.filter(doc=>doc.piece_id===p.id||doc.piece_id===null||doc.piece_id===p.groupe_id).length]))});return;
        }
        if(name==='lireHeuresFabrication'){json(heuresSchema.parse(await admin('fabrication_heures_lire',{_affaire:d.affaireId,_debut:0,_limite:500})));return;}
        if(name==='lireHistoriqueFabrication'){json(historiqueSchema.parse(await admin('fabrication_historique_lire',{_affaire:d.affaireId,_debut:0,_limite:500})));return;}
        if(name==='lirePanneauFabrication'){
          const docs=z.object({total:z.number(),lignes:z.array(documentSchema)}).parse(await admin('fabrication_documents_lire',{_affaire:d.affaireId,_piece:d.pieceId,_debut:0,_limite:200}));
          const sig=z.object({total:z.number(),lignes:z.array(signalementSchema)}).parse(await admin('fabrication_signalements_lire',{_affaire:d.affaireId,_piece:d.pieceId,_debut:0,_limite:200}));
          const hist=historiqueSchema.parse(await admin('fabrication_historique_lire',{_affaire:d.affaireId,_debut:0,_limite:500}));
          const descr=await bank.db.query<{description_atelier:string|null}>('SELECT description_atelier FROM fabrication_pieces WHERE id=$1',[d.pieceId]);
          json({description:descr.rows[0]?.description_atelier??null,documents:docs.lignes.map(doc=>({...doc,url:null})),signalements:sig.lignes,historique:hist.lignes.filter(j=>j.piece_id===d.pieceId),historiqueTotal:hist.total});return;
        }
        if(name==='saveScreenDescription'){await admin('fabrication_description_enregistrer',{_piece:d.piece,_description:d.description});json({saved:true});return;}
        if(name==='modifierFabrication'&&['piece','metiers','heures','ajouter','eclater','reprendre'].includes(d.action)){
          if(d.action==='piece'){const id=await admin('fabrication_piece_enregistrer',{_affaire:d.affaireId,_piece:d.pieceId,_version:d.version,_valeurs:d.valeurs});json({id,ids:[]});return;}
          if(d.action==='metiers'){const id=await admin('fabrication_metiers_enregistrer',{_piece:d.pieceId,_metiers:d.metiers});json({id,ids:[]});return;}
          if(d.action==='heures'){const id=await admin('fabrication_heures_enregistrer',{_piece:d.pieceId,_metier:d.metierId,_heures_unite:d.heures});json({id,ids:[]});return;}
          if(d.action==='ajouter'){const ids=await admin('fabrication_liste_ajouter',{_affaire:d.affaireId,_lignes:d.lignes});json({id:null,ids});return;}
          if(d.action==='eclater'){const ids=await admin('fabrication_eclater',{_piece:d.pieceId,_version:d.version,_reperes:d.reperes});json({id:null,ids});return;}
          const result=await admin('fabrication_reprendre_devis',{_affaire:d.affaireId});json(result);return;
        }
        if(name==='modifierFabrication'&&d.action==='traiter'){await admin('fabrication_signalement_traiter',{_signalement:d.signalement,_reponse:d.reponse});json({id:null,ids:[]});return;}
        // Aperçu : fonction proposée exécutée sous l'identité bureau fictive, sans cookie ni session de poste.
        if(name==='readApercu'||name==='readApercuPlanning'||name==='readApercuChaines'||name==='readApercuTous'){
          apercuLectures++;const apercu=createApercuGateway(args=>bank.rpc('fabrication_ecran_apercu',Object.fromEntries(Object.entries(args).filter(([,v])=>v!==undefined)),true));
          if(name==='readApercuTous'){const chaines=createApercuGateway(async()=>{throw new Error('hors périmètre');},args=>bank.rpc('fabrication_ecran_apercu_chaines',args,true));json(await lirePiecesTous({pieces:(m,affaire,debut)=>apercu.pieces(m,affaire,true,debut),chaines:(m,affaire,debut)=>chaines.chaines(m,affaire,debut)},d.affaire));return;}
          if(name==='readApercuChaines'){json((await createApercuGateway(async()=>{throw new Error('hors périmètre');},args=>bank.rpc('fabrication_ecran_apercu_chaines',args,true)).chaines(d.metier,d.affaire)).lignes);return;}
          if(name==='readApercuPlanning'){json(await apercu.planning(d.metier));return;}
          const data=screenRequestSchema.parse(d);
          if(data.piece){const detail=await apercu.piece(data.metier,data.piece);const docs=await apercu.documents(data.metier,data.piece);json({kind:'piece',detail,documents:docs.lignes.map(({storage_path:_,...doc})=>({...doc,url:'/__recette/apercu-document'}))});return;}
          if(data.affaire){json({kind:'pieces',...await apercu.pieces(data.metier,data.affaire,data.tout,data.debut)});return;}
          json({kind:'chantiers',...await apercu.chantiers(data.metier,data.debut)});return;
        }
        const {h}=name==='readScreenPlanning'?await context():await poste();
        if(name==='readScreen'){
          const data=screenRequestSchema.parse(d);
          if(data.piece){const detail=await bank.gateway.piece(h,data.metier,data.piece);const docs=await bank.gateway.documents(h,data.metier,data.piece);json({kind:'piece',detail,documents:docs.lignes.map(({storage_path:_,...doc})=>({...doc,url:`/api/public/atelier/document?piece=${data.piece}&metier=${data.metier}&document=${doc.id}`}))});return;}
          if(data.affaire){json({kind:'pieces',...await bank.gateway.pieces(h,data.metier,data.affaire,data.tout,data.debut)});return;}
          json({kind:'chantiers',...await bank.gateway.chantiers(h,data.metier,data.debut)});return;
        }
        if(name==='readScreenTous'){json(await lirePiecesTous({pieces:(m,affaire,debut)=>bank.gateway.pieces(h,m,affaire,true,debut),chaines:(m,affaire,debut)=>bank.gateway.chaines(h,m,affaire,debut)},d.affaire));return;}
        if(name==='readScreenReglages'){json(await bank.gateway.reglages(h));return;}
        if(name==='readScreenChaines'){json((await bank.gateway.chaines(h,d.metier,d.affaire)).lignes);return;}
        if(name==='readScreenPlanning'){json(await bank.gateway.planning(h,d.metier));return;}
        if(name==='readScreenEvents'){json((await bank.gateway.direct(h,d.metier,d.depuis)).lignes);return;}
        if(name==='mutateScreen'){
          if(d.action==='terminer'){
            // Let both real browser requests arrive before either SQL call starts.
            if(raceEnabled)await new Promise<void>(resolve=>{simultaneous.push({resolve});if(simultaneous.length===2){raceEnabled=false;const waiting=simultaneous;simultaneous=[];waiting.forEach(w=>w.resolve());}});
            const done=await bank.gateway.done(h,d.metier,d.piece);mutations.push({action:'terminer',piece:d.piece,metier:d.metier,...done});json({done,serverNow:new Date().toISOString()});return;
          }
          if(d.action==='annuler')await bank.gateway.undo(h,d.metier,d.piece,d.validation);
          else if(d.action==='signaler')await bank.gateway.problem(h,d.metier,d.piece,d.motif,d.note,d.operation);
          else throw new Error('Action refusée');
          json({done:null,serverNow:new Date().toISOString()});return;
        }
        throw new Error('Action inconnue');
      }catch(error){console.error('Recette:',error instanceof Error?error.message:'erreur');json({error:error instanceof Error?error.message:'Action refusée'},401);}
    });},
  }],
  resolve:{alias:[
    {find:'@tanstack/react-start',replacement:resolve(project,'e2e/fabrication/isolated-start.ts')},
    {find:'@/lib/fabrication/ecran.functions',replacement:resolve(project,'e2e/fabrication/isolated-client.ts')},
    {find:'@/lib/fabrication/apercu.functions',replacement:resolve(project,'e2e/fabrication/isolated-client.ts')},
    {find:'@/lib/fabrication/bureau.functions',replacement:resolve(project,'e2e/fabrication/isolated-client.ts')},
    {find:'@/lib/auth-context',replacement:resolve(project,'e2e/fabrication/isolated-auth.ts')},
    {find:'@',replacement:resolve(project,'src')},
  ]},
  server:{host:'127.0.0.1',port:8081,strictPort:true,fs:{allow:[project,temp]}},
  optimizeDeps:{include:[]},
});
await server.listen();console.log('Banc isolé prêt sur 127.0.0.1:8081 — PostgreSQL en mémoire uniquement');
let closing=false;
async function close(){if(closing)return;closing=true;await server.close();await bank.close();rmSync(temp,{recursive:true,force:true});console.log('Banc détruit : PostgreSQL fermé, sessions et fichiers temporaires supprimés');process.exit(0);}
process.on('SIGTERM',()=>{void close();});process.on('SIGINT',()=>{void close();});