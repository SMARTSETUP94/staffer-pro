// Standalone localhost-only test server. Never imported by src or the production Vite config.
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { mkdirSync,writeFileSync,rmSync,readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { jsPDF } from 'jspdf';
import { createIsolatedDatabase,AFFAIRE,DOCUMENT } from './isolated-db';
import { createScreenGateway,hashScreenToken,newScreenToken } from '../../src/lib/fabrication/ecran-core.server';
import { screenLiveStream } from '../../src/lib/fabrication/ecran-live.server';
import { screenRequestSchema,jetonLien,resumeNavigateur } from '../../src/lib/fabrication/ecran-contracts';
import { createApercuGateway } from '../../src/lib/fabrication/apercu-gateway';
import { lirePiecesTous,METIERS_ATELIER } from '../../src/lib/fabrication/ecran-tous';
import { lireSuiviMetiers,notePrefixee } from '../../src/lib/fabrication/ecran-suivi';
import { ScreenAccessError } from '../../src/lib/fabrication/ecran-core.server';
import { fabricationSchema,heuresSchema,historiqueSchema,documentSchema,signalementSchema } from '../../src/lib/fabrication/contracts';
import { z } from 'zod';
import { traiterVisuels,fichiers } from './visuels-recette';
import { traiterCarnet,traiterCarnetTablette,traiterPhoto,photoBureau,tablette,photos } from './carnet-recette';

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

// Plans fictifs pour le lecteur PDF : 30 pages, A0, fichier abîmé, mot de passe.
function planEssai(type:string):Buffer{
  if(type==='abime')return Buffer.from('%PDF-1.7\nceci n’est pas un plan');
  const doc=new jsPDF({orientation:'landscape',format:type==='a0'?'a0':'a4',...(type==='protege'?{encryption:{userPassword:'secret',ownerPassword:'autre'}}:{})});
  const pages=type==='trente'?30:1;
  for(let n=1;n<=pages;n++){if(n>1)doc.addPage();const l=doc.internal.pageSize.getWidth(),h=doc.internal.pageSize.getHeight();doc.setFontSize(type==='a0'?120:28);doc.text(`PLAN FICTIF ${type.toUpperCase()} · PAGE ${n}`,20,type==='a0'?60:20);doc.setLineWidth(type==='a0'?2:0.6);doc.rect(20,type==='a0'?90:35,l-40,h-(type==='a0'?120:50));for(let x=40;x<l-40;x+=40){doc.line(x,type==='a0'?90:35,x,h-30);}doc.setFontSize(type==='a0'?14:6);doc.text('Détail fin : perçage Ø8 à 35 mm du chant',40,h/2);}
  return Buffer.from(doc.output('arraybuffer'));
}
let planServi:Buffer=pdfBytes;
const sonneries=async()=>Number((await bank.db.query<{n:number}>(`SELECT count(*)::int n FROM realtime.test_events WHERE event='changement' AND topic LIKE 'fabrication:metier:%'`)).rows[0]?.n??0);
// Comme l'API de la base : une fonction pas encore créée répond PGRST202.
const suiviGateway=createScreenGateway({rpc:async(name,args)=>{try{return await bank.rpc(name,args);}catch(error){if(/does not exist/.test((error as Error).message))throw new ScreenAccessError('absente','PGRST202');throw error;}}});
let simultaneous: {resolve:()=>void}[]=[];
let raceEnabled=false;
const mutations: unknown[]=[];
let apercuLectures=0;
const server=await createServer({
  configFile:false,envFile:false,root:temp,
  plugins:[react(),tailwind(),{
    // Vite seul sert les fichiers de pdf.js tels quels au lieu de leur adresse : on la donne, comme la construction du projet.
    name:'isolated-pdf-adresses',enforce:'pre' as const,
    resolveId:(id:string)=>/^pdfjs-dist\/.*\?url$/.test(id)?`\0adresse:${id.slice(0,-4)}`:null,
    load:(id:string)=>id.startsWith('\0adresse:')?`export default "/@fs/${project}/node_modules/${id.slice('\0adresse:'.length)}"`:null,
  },{
    name:'isolated-fabrication-api',
    configureServer(vite){vite.middlewares.use(async(req,res,next)=>{
      const url=new URL(req.url??'/', 'http://127.0.0.1:8081');
      if(!url.pathname.startsWith('/__recette/')&&!url.pathname.startsWith('/api/public/atelier/')&&url.pathname!=='/api/carnet/photo')return next();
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
        // Lot 2.32 : les photos du carnet, comme les deux routes (tablette : cookie ; bureau : session du compte).
        if(url.pathname==='/api/public/atelier/carnet-photo'||url.pathname==='/api/carnet/photo'){
          const id=url.searchParams.get('photo')??'';let octets:Uint8Array|undefined;
          if(url.pathname==='/api/carnet/photo'){if(req.headers.authorization!=='Bearer essai'){res.statusCode=404;res.end();return;}octets=await photoBureau(bank,id);}
          else{const {h}=await poste();const chemin=await tablette(bank).photoChemin(h,id);octets=chemin?photos.get(chemin):undefined;}
          if(!octets){res.statusCode=404;res.end();return;}res.setHeader('Content-Type','image/jpeg');res.setHeader('Cache-Control','private, no-store');res.end(Buffer.from(octets));return;
        }
        // Lot 2.31 : fichiers des visuels, comme /api/public/atelier/visuel (tablette) et le lien temporaire du bureau.
        if(url.pathname==='/api/public/atelier/visuel'){
          const {h}=await poste();const f=await suiviGateway.visuelFichier(h,9,url.searchParams.get('visuel')??'');if(!f){res.statusCode=404;res.end();return;}
          if(url.searchParams.get('vignette')){const b=f.vignette?.split(',')[1];if(!b){res.statusCode=404;res.end();return;}res.setHeader('Content-Type','image/jpeg');res.end(Buffer.from(b,'base64'));return;}
          const lu=fichiers.get(f.storage_path.replace('essai/',''));res.setHeader('Content-Type',f.mime_type);res.end(lu?.octets??planServi);return;
        }
        if(url.pathname.startsWith('/__recette/fichier/')){const lu=fichiers.get(url.pathname.split('/').pop()!);res.setHeader('Content-Type',lu?.mime??'application/pdf');res.end(lu?.octets??planServi);return;}
        if(url.pathname==='/api/public/atelier/document'){
          const {h}=await poste();const piece=url.searchParams.get('piece')??'';const docs=await bank.gateway.documents(h,Number(url.searchParams.get('metier')),piece);
          if(!docs.lignes.some(d=>d.id===url.searchParams.get('document')))throw new Error('Document refusé');
          res.setHeader('Content-Type','application/pdf');res.setHeader('Cache-Control','no-store');res.setHeader('Content-Disposition','inline; filename="02A-plan-fictif.pdf"');res.end(planServi);return;
        }
        const name=url.pathname.split('/').pop();
        // Aperçu bureau : plan fictif servi sans cookie de poste (en production : lien temporaire signé).
        if(name==='apercu-document'){res.setHeader('Content-Type','application/pdf');res.setHeader('Cache-Control','no-store');res.end(planServi);return;}
        if(name==='fixture'){json({postes:bank.postes,affaire:AFFAIRE,piece:bank.planPiece,pieces:bank.pieces});return;}
        const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(Buffer.from(chunk));
        if(name==='envoyerPhotoEcran'||name==='envoyerPhotoBureau'){
          const form=await new Request('http://127.0.0.1',{method:'POST',headers:{'content-type':String(req.headers['content-type'])},body:Buffer.concat(chunks)}).formData();
          json(await traiterPhoto(bank,name,form,async()=>(await poste()).h));return;
        }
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
        if(name==='activer-fiches'){await bank.db.exec("CREATE SCHEMA IF NOT EXISTS extensions; CREATE OR REPLACE FUNCTION extensions.digest(text,text) RETURNS bytea LANGUAGE sql IMMUTABLE AS $$SELECT sha256(convert_to($1,'UTF8'))$$;");const sql=readFileSync(resolve(project,'docs/propositions/fiches-atelier-a-approuver.sql'),'utf8');await bank.db.exec(sql.slice(0,sql.indexOf('-- ═══════════ PARTIE B')));json({ok:true});return;}
        // Lot 2.29, après « activer-fiches » : le banc n'a pas le connecteur, la sonde du lot 2.27 est donc une doublure.
        if(name==='activer-debit'){await bank.db.exec("CREATE OR REPLACE FUNCTION public.mcp_fiches_atelier_pretes() RETURNS boolean LANGUAGE sql AS 'SELECT false'");await bank.db.exec(readFileSync(resolve(project,'docs/propositions/debit-peinture-a-approuver.sql'),'utf8'));json({ok:true});return;}
        // Bureau : mêmes réponses que teintes.functions, null tant que la fonction manque.
        if(name==='lireTeintes'||name==='choisirTeinte'||name==='lireEtapesPeinture'||name==='enregistrerEtapesPeinture'){
          const [fonction,valeurs]:[string,Record<string,unknown>]=name==='lireTeintes'?['fabrication_teintes_lire',{_affaire:d.affaireId}]:name==='choisirTeinte'?['fabrication_teinte_choisir',{_affaire:d.affaireId,_cle:d.cle,_nuancier:d.nuancier,_code:d.code}]:name==='lireEtapesPeinture'?['fabrication_gamme_lire',{_metier:3}]:['fabrication_gamme_ecrire',{_metier:3,_etapes:JSON.stringify(d.etapes)}];
          try{const avant=await sonneries();const rendu=await bank.rpc(fonction,valeurs,true);if(await sonneries()>avant)bank.listeners.forEach(fn=>fn());json(rendu);}catch(error){if((name==='lireTeintes'||name==='lireEtapesPeinture')&&/does not exist/.test((error as Error).message)){json(null);return;}throw error;}return;
        }
        if(name==='deposer-fiche'){const contenu=d.contenu??JSON.parse(readFileSync(resolve(project,'src/lib/fabrication/__tests__/fiches/cloison-essai.json'),'utf8'));const lu=await bank.rpc('fabrication_fiche_deposer',{_affaire:AFFAIRE,_piece:d.piece,_genre:d.genre??'montage',_contenu:contenu,_vue:d.vue??null},true);bank.listeners.forEach(fn=>fn());json(lu);return;}
        const visuel=await traiterVisuels(bank,project,name??'',d);if(visuel!==undefined){json(visuel);return;}
        const carnet=await traiterCarnet(bank,project,name??'',d);if(carnet!==undefined){json(carnet);return;}
        const carnetTablette=await traiterCarnetTablette(bank,name??'',d,async()=>(await poste()).h);if(carnetTablette!==undefined){json(carnetTablette);return;}
        if(name==='activer-suivi'){await bank.db.exec(readFileSync(resolve(project,'drizzle/migrations/0235_ecran_suivi.sql'),'utf8'));bank.listeners.forEach(fn=>fn());json({ok:true});return;}
        if(name==='plan'){planServi=d.base64?Buffer.from(String(d.base64),'base64'):d.type==='a4'?pdfBytes:planEssai(String(d.type));json({taille:planServi.length});return;}
        if(name==='ajouter-piece'){const ids=await bank.rpc('fabrication_liste_ajouter',{_affaire:AFFAIRE,_lignes:JSON.stringify([{nom:d.nom,quantite:d.quantite,metiers:d.metiers}])},true) as string[];bank.listeners.forEach(fn=>fn());json({id:ids[0]});return;}
        if(name==='document-plan'){await bank.rpc('fabrication_document_rattacher',{_affaire:AFFAIRE,_piece:d.piece,_document:DOCUMENT,_usage:'plan'},true);json({ok:true});return;}
        if(name==='base'){const r=await bank.db.query(d.sql as string);json(JSON.parse(JSON.stringify(r.rows)));return;}
        if(name==='rouvrir'){const v=(await bank.db.query<{validation_id:string}>('SELECT validation_id FROM fabrication_piece_metiers WHERE piece_id=$1 AND metier_id=$2',[d.piece,d.metier])).rows[0]?.validation_id;await bank.rpc('fabrication_rouvrir',{_piece:d.piece,_metier:d.metier,_validation:v,_motif:'Essai inventé',_annuler:false},true);json({ok:true});return;}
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
        if(name==='readApercuFiche'||name==='readApercuFicheContenu'){const apercu=createApercuGateway(async()=>{throw new Error('hors périmètre');},undefined,undefined,async args=>{try{return await bank.rpc('fabrication_ecran_apercu_fiche',args,true);}catch(error){if(/does not exist/.test((error as Error).message))return null;throw error;}});json(name==='readApercuFiche'?await apercu.fiche(d.metier,d.piece):await apercu.ficheContenu(d.metier,d.piece,d.fiche));return;}
        // Lot 2.29 : plan de débit, découpe et finition de l'aperçu, null tant que la fonction manque.
        if(name==='readApercuAtelier'||name==='readApercuAtelierContenu'){
          const ouNull=(fonction:string)=>async(args:object)=>{try{return await bank.rpc(fonction,Object.fromEntries(Object.entries(args).filter(([,v])=>v!==undefined)),true);}catch(error){if(/does not exist/.test((error as Error).message))return null;throw error;}};
          const apercu=createApercuGateway(async()=>{throw new Error('hors périmètre');},undefined,undefined,ouNull('fabrication_ecran_apercu_fiche'),ouNull('fabrication_ecran_apercu_atelier'));
          if(name==='readApercuAtelier'){apercuLectures++;json({debit:d.quoi==='debit'?await apercu.debit(d.metier,d.piece):null,decoupe:d.quoi==='decoupe'?await apercu.decoupe(d.metier,d.piece):null,finition:d.quoi==='finition'?await apercu.finition(d.metier,d.piece):null});return;}
          json({debit:d.quoi==='debit'?await apercu.debitContenu(d.metier,d.piece,d.fiche):null,finition:d.quoi==='finition'?await apercu.finitionContenu(d.metier,d.piece,d.fiche):null});return;
        }
        if(name==='readApercuSuivi'){apercuLectures++;const apercu=createApercuGateway(async()=>{throw new Error('hors périmètre');},undefined,async args=>{try{return await bank.rpc('fabrication_ecran_apercu_suivi',args,true);}catch(error){if(/does not exist/.test((error as Error).message))return null;throw error;}});json(await lireSuiviMetiers(m=>apercu.suivi(m,d.affaire),d.metier===0?METIERS_ATELIER:[d.metier]));return;}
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
        if(name==='readScreenVisuels'){json(await suiviGateway.visuels(h,9,d.piece??null));return;}
        if(name==='imprimerVisuel'){json(await suiviGateway.visuelImprimer(h,9,d.visuel,d.fichier,d.de,d.a,d.operation,d.prenom??''));return;}
        if(name==='readScreen'){
          const data=screenRequestSchema.parse(d);
          if(data.piece){const detail=await bank.gateway.piece(h,data.metier,data.piece);const docs=await bank.gateway.documents(h,data.metier,data.piece);json({kind:'piece',detail,documents:docs.lignes.map(({storage_path:_,...doc})=>({...doc,url:`/api/public/atelier/document?piece=${data.piece}&metier=${data.metier}&document=${doc.id}`}))});return;}
          if(data.affaire){json({kind:'pieces',...await bank.gateway.pieces(h,data.metier,data.affaire,data.tout,data.debut)});return;}
          json({kind:'chantiers',...await bank.gateway.chantiers(h,data.metier,data.debut)});return;
        }
        if(name==='readScreenFiche'){json(await suiviGateway.fiche(h,d.metier,d.piece));return;}
        if(name==='readScreenFicheContenu'){json(await suiviGateway.ficheContenu(h,d.metier,d.piece,d.fiche));return;}
        if(name==='readScreenAtelier'){json({debit:d.quoi==='debit'?await suiviGateway.debit(h,d.metier,d.piece):null,decoupe:d.quoi==='decoupe'?await suiviGateway.decoupe(h,d.metier,d.piece):null,finition:d.quoi==='finition'?await suiviGateway.finition(h,d.metier,d.piece):null});return;}
        if(name==='readScreenAtelierContenu'){json({debit:d.quoi==='debit'?await suiviGateway.debitContenu(h,d.metier,d.piece,d.fiche):null,finition:d.quoi==='finition'?await suiviGateway.finitionContenu(h,d.metier,d.piece,d.fiche):null});return;}
        if(name==='readScreenTous'){json(await lirePiecesTous({pieces:(m,affaire,debut)=>bank.gateway.pieces(h,m,affaire,true,debut),chaines:(m,affaire,debut)=>bank.gateway.chaines(h,m,affaire,debut)},d.affaire));return;}
        if(name==='readScreenSuivi'){json(await lireSuiviMetiers(m=>suiviGateway.suivi(h,m,d.affaire),d.metier===0?METIERS_ATELIER:[d.metier]));return;}
        if(name==='readScreenReglages'){json(await bank.gateway.reglages(h));return;}
        if(name==='readScreenChaines'){json((await bank.gateway.chaines(h,d.metier,d.affaire)).lignes);return;}
        if(name==='readScreenPlanning'){json(await bank.gateway.planning(h,d.metier));return;}
        if(name==='readScreenEvents'){json((await bank.gateway.direct(h,d.metier,d.depuis)).lignes);return;}
        if(name==='mutateScreen'){
          if(d.action==='cocher'||d.action==='tout_decocher'){const coches=d.action==='cocher'?await suiviGateway.cocher(h,d.metier,d.piece,d.fiche,d.cle,d.coche,d.prenom??''):await suiviGateway.toutDecocher(h,d.metier,d.piece,d.fiche);json({done:null,geste:null,coches,serverNow:new Date().toISOString()});return;}
          if(d.action==='panneau'){const panneau=await suiviGateway.panneau(h,d.metier,d.piece,d.fiche,d.cle,d.de,d.a,d.operation,d.prenom??'');json({done:null,geste:null,coches:null,panneau,serverNow:new Date().toISOString()});return;}
          const avant=await sonneries();const prevenir=async()=>{if(await sonneries()>avant)bank.listeners.forEach(fn=>fn());};
          if(d.action==='terminer'){
            // Let both real browser requests arrive before either SQL call starts.
            if(raceEnabled)await new Promise<void>(resolve=>{simultaneous.push({resolve});if(simultaneous.length===2){raceEnabled=false;const waiting=simultaneous;simultaneous=[];waiting.forEach(w=>w.resolve());}});
            const done=await suiviGateway.donePar(h,d.metier,d.piece,d.prenom??'');mutations.push({action:'terminer',piece:d.piece,metier:d.metier,...done});bank.listeners.forEach(fn=>fn());json({done,geste:null,serverNow:new Date().toISOString()});return;
          }
          let geste=null;
          if(d.action==='annuler')await bank.gateway.undo(h,d.metier,d.piece,d.validation);
          else if(d.action==='signaler')await bank.gateway.problem(h,d.metier,d.piece,d.motif,notePrefixee(d.prenom,d.note),d.operation);
          else if(d.action==='commencer')geste=await suiviGateway.commencer(h,d.metier,d.piece,d.prenom??'');
          else if(d.action==='compter')geste=await suiviGateway.compter(h,d.metier,d.piece,d.ecart,d.operation,d.prenom??'');
          else if(d.action==='pas_commence')await suiviGateway.pasCommence(h,d.metier,d.piece);
          else throw new Error('Action refusée');
          await prevenir();json({done:null,geste,serverNow:new Date().toISOString()});return;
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
    {find:'@/lib/fabrication/teintes.functions',replacement:resolve(project,'e2e/fabrication/isolated-client.ts')},
    {find:'@/lib/visuels/visuels.functions',replacement:resolve(project,'e2e/fabrication/isolated-client.ts')},
    {find:'@/lib/carnet/carnet.functions',replacement:resolve(project,'e2e/fabrication/isolated-client.ts')},
    {find:'@/lib/carnet/ecran.functions',replacement:resolve(project,'e2e/fabrication/isolated-client.ts')},
    {find:'@/lib/liens/liens.functions',replacement:resolve(project,'e2e/fabrication/isolated-client.ts')},
    {find:'@/hooks/use-feature-flag',replacement:resolve(project,'e2e/fabrication/isolated-flag.ts')},
    {find:'@/integrations/supabase/client',replacement:resolve(project,'e2e/fabrication/isolated-supabase.ts')},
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