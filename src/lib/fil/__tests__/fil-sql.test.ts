import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
const sql=readFileSync('docs/propositions/fil-1-a-approuver.sql','utf8');
const retour=sql.split('\n').filter(l=>l.startsWith('--RETOUR ')).map(l=>l.slice(9)).join('\n');
import { socle, id, A, M, B, C, CLIENT, CH } from './banc-fil';
const CLE=id(20), PHOTO_HASH='a'.repeat(64);
let db:PGlite;
beforeAll(async()=>{db=new PGlite();await db.exec(socle);});
afterAll(async()=>db.close());
beforeEach(async()=>{await db.exec('RESET ROLE; BEGIN'); await db.exec(sql); return async()=>{await db.exec('RESET ROLE; ROLLBACK');};});
async function appel(u:string,n:string,args:unknown[]=[],oauth=false){await db.exec('RESET ROLE');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[u==='anon'||u==='service'?'':u,JSON.stringify(oauth?{client_id:'claude'}:{})]); await db.exec(`SAVEPOINT geste; SET ROLE ${u==='anon'?'anon':u==='service'?'service_role':'authenticated'}`);try{const r=await db.query<{v:any}>(n,args);await db.exec('RELEASE SAVEPOINT geste');return r.rows[0]?.v;}catch(e){await db.exec('ROLLBACK TO SAVEPOINT geste');throw e;}finally{await db.exec('RESET ROLE');}}
async function ouvrir(){await appel(A,"SELECT fil_reglages($1) v",[{etat:'ouvert'}]);for(const u of [A,M,B])await appel(A,'SELECT fil_reglages($1) v',[{accord_personne:u,accord_date:'2027-01-02'}]);}
async function poster(u=M, cle=CLE){const chemin=`fil/${u}/${cle}/${PHOTO_HASH}.jpg`;await db.query("INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('affaires-photos',$1,'{\"mimetype\":\"image/jpeg\",\"size\":123}')",[chemin]);return appel(u,'SELECT fil_poster($1,$2,$3,$4) v',[cle,CH,'Le décor est prêt',[{chemin}]]);}
const lire=()=>appel(M,'SELECT fil_lire() v');
const photo=async()=>{const p=await lire();return p[0].photos[0].id as string;};
describe('accès et réglage',()=>{
 it('fermé pour tous, admin compris ; réglage admin seulement, anon/connecteur refusés',async()=>{
  expect((await appel(A,'SELECT fil_etat() v')).voir).toBe(false);expect(await appel(M,'SELECT fil_lire() v')).toEqual([]);
  await expect(appel(M,'SELECT fil_reglages() v')).rejects.toThrow('Administrateur');await expect(appel('anon','SELECT fil_etat() v')).rejects.toThrow('permission denied');await expect(appel(A,'SELECT fil_etat() v',[],true)).rejects.toThrow('refusé');
 });
 it('essai seulement pour les comptes listés, accord écrit obligatoire, compte désactivé exclu',async()=>{
  await ouvrir();await appel(A,'SELECT fil_reglages($1) v',[{etat:'essai',comptes:[M]}]);expect((await appel(A,'SELECT fil_etat() v')).voir).toBe(false);expect((await appel(M,'SELECT fil_etat() v')).voir).toBe(true);
  await appel(A,'SELECT fil_reglages($1) v',[{retirer_accord:M}]);expect((await appel(M,'SELECT fil_etat() v')).voir).toBe(false);await expect(appel(C,'SELECT fil_etat() v')).rejects.toThrow('refusé');
 });
 it('tables, helpers et chemins inaccessibles directement',async()=>{
  for(const table of ['fil_options','fil_accords','fil_publications','fil_photos','fil_reponses','fil_clous','fil_gestes','fil_retraits'])await expect(appel(M,`SELECT count(*) v FROM ${table}`)).rejects.toThrow('permission denied');
  await expect(appel(M,'SELECT fil_srv_fichier($1,$2) v',[M,id(50)])).rejects.toThrow('permission denied');await expect(appel('anon','SELECT fil_preparer(NULL,\'\') v')).rejects.toThrow('permission denied');
 });
});
describe('photos, texte, retrait et clous',()=>{
 it('même envoi deux fois donne une publication, 20 par page',async()=>{await ouvrir();const p=await poster();const chemin=`fil/${M}/${CLE}/${PHOTO_HASH}.jpg`;expect(await appel(M,'SELECT fil_poster($1,$2,$3,$4) v',[CLE,CH,'Le décor est prêt',[{chemin}]])).toBe(p);expect((await lire()).length).toBe(1);});
 it.each(['100 €','1200.00','06 12 34 56 78','FR76 3000 6000 0112 3456 7890 189','absence demain','code d’accès 1234','14h'])('texte interdit : %s',async t=>{await ouvrir();await expect(appel(M,'SELECT fil_preparer($1,$2) v',[CH,t])).rejects.toThrow();});
 it.each(['Le bar est posé, 2,40 m de haut','12 panneaux 1220x2440 et 4 châssis 2000x1000','Montant d’angle recollé','Cloison de 3,05 m montée','6105 : plateau fini, 12 panneaux 2440x1220','BA13 1200 2400 posé','Ht 2400, L 1200','Couture du rideau finie','Marge de 10 mm autour du visuel','Vis de sécurité posées','Échelle 1:20 validée'])('mot du métier accepté : %s',async t=>{await ouvrir();expect(await appel(M,'SELECT fil_preparer($1,$2) v',[CH,t])).toBe(true);});
 it.each(['Vendu 350,00','1200 HT','Montant : 1200','marge de 30','06 11 22 33 44','+44 20 7946 0958','FR7630006000011234567890189','FR76 3000 6000 0112 3456 7890 189','12 rue des Lilas','On y est à 7h30','en arrêt maladie','Attention sécurité : port du casque'])('texte sensible refusé : %s',async t=>{await ouvrir();await expect(appel(M,'SELECT fil_preparer($1,$2) v',[CH,t])).rejects.toThrow();});
 it('prospect jamais proposé ni accepté ; une corbeille reste une corbeille',async()=>{await ouvrir();await db.query("UPDATE affaires SET phase='opportunite' WHERE id=$1",[CH]);expect(await appel(M,'SELECT fil_choix() v')).toEqual([]);await expect(appel(M,"SELECT fil_preparer($1,'') v",[CH])).rejects.toThrow('pas encore signé');await db.query("UPDATE affaires SET phase='signe' WHERE id=$1",[CH]);await poster();const f=await photo();await appel(A,'SELECT fil_geste($1,$2) v',[id(301),{genre:'corbeille',id:f}]);await appel(M,'SELECT fil_geste($1,$2) v',[id(302),{genre:'retrait',id:f}]);expect((await db.query('SELECT etat FROM fil_photos WHERE id=$1',[f])).rows[0]).toEqual({etat:'corbeille'});});
 it('chantier/client interdit : pas de transfert, publication cachée et ancienne adresse refusée',async()=>{await ouvrir();await poster();const f=await photo();expect(await appel('service','SELECT fil_srv_fichier($1,$2) v',[M,f])).toContain('fil/');await appel(B,'SELECT fil_sans_photo($1,NULL,true) v',[CH]);await expect(appel(M,"SELECT fil_preparer($1,'') v",[CH])).rejects.toThrow('Pas de photo');expect(await lire()).toEqual([]);expect(await appel('service','SELECT fil_srv_fichier($1,$2) v',[M,f])).toBeNull();await appel(B,'SELECT fil_sans_photo($1,NULL,false) v',[CH]);await appel(B,'SELECT fil_sans_photo(NULL,$1,true) v',[CLIENT]);expect(await lire()).toEqual([]);});
 it('deux ajouts de clou ne comptent qu’une fois, second geste retire',async()=>{await ouvrir();const p=await poster();await appel(M,'SELECT fil_geste($1,$2) v',[id(30),{genre:'clou',id:p,valeur:true}]);await appel(M,'SELECT fil_geste($1,$2) v',[id(31),{genre:'clou',id:p,valeur:true}]);expect((await lire())[0].clous).toBe(1);await appel(M,'SELECT fil_geste($1,$2) v',[id(32),{genre:'clou',id:p,valeur:false}]);expect((await lire())[0].clous).toBe(0);});
 it('retrait sans raison, remise et fermeture : adresse refusée à chaque changement',async()=>{await ouvrir();const p=await poster(),f=await photo();await appel(B,'SELECT fil_geste($1,$2) v',[id(40),{genre:'retrait',id:f}]);expect(await lire()).toEqual([]);expect(await appel('service','SELECT fil_srv_fichier($1,$2) v',[M,f])).toBeNull();await appel(A,'SELECT fil_geste($1,$2) v',[id(41),{genre:'remettre',id:f}]);expect((await lire())[0].id).toBe(p);await appel(A,'SELECT fil_reglages($1) v',[{etat:'ferme'}]);expect(await appel('service','SELECT fil_srv_fichier($1,$2) v',[M,f])).toBeNull();});
 it('auteur corrige une heure puis retire ; fichier en corbeille, pas effacé',async()=>{await ouvrir();const p=await poster();await appel(M,'SELECT fil_geste($1,$2) v',[id(44),{genre:'modifier',id:p,texte:'Bravo'}]);expect((await lire())[0].texte).toBe('Bravo');await db.query("UPDATE fil_publications SET cree_le=now()-interval '2 hours' WHERE id=$1",[p]);await expect(appel(M,'SELECT fil_geste($1,$2) v',[id(45),{genre:'modifier',id:p,texte:'Plus tard'}])).rejects.toThrow('une heure');await appel(M,'SELECT fil_geste($1,$2) v',[id(46),{genre:'retirer',id:p}]);expect(await lire()).toEqual([]);expect((await db.query('SELECT etat FROM fil_photos')).rows[0]).toEqual({etat:'corbeille'});expect((await db.query('SELECT count(*) n FROM storage.objects')).rows[0]).toEqual({n:1});});
 it('20 par page sans doublon, puis la suite ; quatre photos au maximum',async()=>{
  await ouvrir(); for(let i=0;i<21;i++)await poster(M,id(100+i));
  const premiere=await lire();expect(premiere.length).toBe(20);
  const derniere=premiere[19];const suite=await appel(M,'SELECT fil_lire(NULL,$1,$2) v',[derniere.date,derniere.id]);
  expect(suite.length).toBe(1);expect(premiere.map((p:any)=>p.id)).not.toContain(suite[0].id);
  await expect(appel(M,'SELECT fil_poster($1,NULL,\'\',$2) v',[id(199),[]])).rejects.toThrow('Une à quatre');
 });
 it('un refus entre préparation et dépôt, un accord retiré ou compte désactivé referment aussi les fichiers',async()=>{
  await ouvrir();expect(await appel(M,"SELECT fil_preparer($1,'') v",[CH])).toBe(true);
  await appel(B,'SELECT fil_sans_photo($1,NULL,true) v',[CH]);await expect(poster()).rejects.toThrow('Pas de photo');
  await appel(B,'SELECT fil_sans_photo($1,NULL,false) v',[CH]);await poster(M,id(88));const f=await photo();
  await appel(A,'SELECT fil_reglages($1) v',[{retirer_accord:M}]);expect(await appel('service','SELECT fil_srv_fichier($1,$2) v',[M,f])).toBeNull();
  await db.query("UPDATE user_roles SET status='desactive' WHERE user_id=$1",[M]);await expect(lire()).rejects.toThrow('refusé');
 });
 it('réponse rejouée une seule fois, gestion sans accord refusée, corbeille verrouillée avant effacement',async()=>{
  await ouvrir();const p=await poster();const g={genre:'repondre',id:p,texte:'Merci'};
  await appel(M,'SELECT fil_geste($1,$2) v',[id(201),g]);await appel(M,'SELECT fil_geste($1,$2) v',[id(201),g]);
  expect((await appel(M,'SELECT fil_details($1) v',[p])).reponses.length).toBe(1);
  const f=await photo();await appel(A,'SELECT fil_geste($1,$2) v',[id(202),{genre:'corbeille',id:f}]);
  expect(await appel('service','SELECT fil_srv_corbeille($1,$2) v',[A,f])).toContain('fil/');
  await expect(appel(A,'SELECT fil_geste($1,$2) v',[id(203),{genre:'remettre',id:f}])).rejects.toThrow('retrait définitif');
 });
 it('retour en arrière retrouve le schéma initial',async()=>{await ouvrir();await poster();await db.exec(retour);expect((await db.query("SELECT to_regclass('fil_options') v")).rows[0]).toEqual({v:null});expect((await db.query("SELECT count(*) n FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'fil\\_%'")).rows[0]).toEqual({n:0});});
});
