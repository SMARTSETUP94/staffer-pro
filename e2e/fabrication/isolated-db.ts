// Test-only: in-memory PostgreSQL, no network client and no production credentials.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FIXTURE_SQL, SEED_SQL, AFFAIRE, ACTEUR } from '../../src/lib/fabrication/__tests__/fixture';
import { createScreenGateway } from '../../src/lib/fabrication/ecran-core.server';
import { PLANNING_FIXTURE_SQL,PLANNING_SEED_SQL } from '../../src/lib/fabrication/__tests__/planning-fixture';

export { AFFAIRE, ACTEUR };
export const SECOND_AFFAIRE = '00000000-0000-0000-0000-000000000011';
export const DOCUMENT = '00000000-0000-0000-0000-000000000091';
export async function createIsolatedDatabase(root: string) {
  const db = new PGlite();
  await db.exec(FIXTURE_SQL);
  await db.exec(PLANNING_FIXTURE_SQL);
  await db.exec(`ALTER TABLE affaire_documents ADD COLUMN uploaded_by uuid;
    CREATE SCHEMA realtime;
    CREATE TABLE realtime.test_events(topic text,event text,payload jsonb,private boolean);
    CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean)
      RETURNS void LANGUAGE sql AS $$INSERT INTO realtime.test_events VALUES(topic,event,payload,private)$$;`);
  for (const file of ['fabrication-etape-1-v2.sql','fabrication-etape-2.sql','fabrication-badges-sources.sql','fabrication-ecran-planning-additif.sql','fabrication-ecran-planning-couleur-chef-additif.sql','ecran-apercu-a-approuver.sql','ecran-lien-permanent-a-approuver.sql','ecran-tous-metiers-a-approuver.sql']) {
    await db.exec(readFileSync(resolve(root, 'docs/propositions', file), 'utf8'));
  }
  // Migration 0168 exécutée telle quelle : les déclencheurs écrivent leurs signaux dans realtime.test_events.
  await db.exec(readFileSync(resolve(root, 'drizzle/migrations/0168_fabrication_ecran_planning_temps_reel.sql'), 'utf8'));
  const listeners = new Set<() => void>();
  async function rpc(name: string, args: Record<string, unknown> = {}, admin = false) {
    if (!/^(fabrication|visuels)_[a-z_]+$/.test(name)) throw new Error('RPC interdite');
    const entries = Object.entries(args);
    if (entries.some(([key]) => !/^_[a-z_]+$/.test(key))) throw new Error('Argument interdit');
    const result = await db.transaction(async tx => {
      await tx.query(`SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
        [admin ? ACTEUR : '', JSON.stringify({role: admin ? 'authenticated' : 'service_role'})]);
      const { rows } = await tx.query<{result: unknown}>(
        `SELECT public.${name}(${entries.map(([key], i) => `${key} => $${i+1}`).join(',')}) result`,
        entries.map(([,value]) => Array.isArray(value) ? value : value));
      const row = rows[0]; if (!row) throw new Error('Résultat absent');
      // Only a plain JSON DTO crosses the local HTTP boundary, never a PGlite result/stream.
      return JSON.parse(JSON.stringify(row.result)) as unknown;
    });
    if (/terminer|annuler|signaler|revoquer|traiter|lien_generer/.test(name)) listeners.forEach(fn => fn());
    return result;
  }
  const gateway = createScreenGateway({rpc: (name,args) => rpc(name,args)});
  await db.exec(SEED_SQL);
  await db.exec(PLANNING_SEED_SQL);
  await db.query(`UPDATE affaires SET phase='signe',numero='REC-6001',nom='Pavillon des formes · fictif',date_montage='2026-12-03' WHERE id=$1`, [AFFAIRE]);
  await db.query(`INSERT INTO affaires(id,phase,numero,nom,date_montage,typologie) VALUES($1,'signe','REC-6002','Galerie des couleurs · fictif','2026-12-14','fabrication')`, [SECOND_AFFAIRE]);
  const add = async (affaire: string, lignes: unknown[]) => rpc('fabrication_liste_ajouter', {_affaire:affaire,_lignes:JSON.stringify(lignes)}, true) as Promise<string[]>;
  const roots = await add(AFFAIRE, [
    {nom:'Modules arrondis',quantite:3,metiers:[1,3],dimensions:'1200 × 800 × 240 mm',finition:'Laque satinée — vert sauge'},
    {nom:'Socle central',quantite:1,metiers:[1,3],emplacement:'Zone centrale',dimensions:'1800 × 900 × 400 mm',finition:'Blanc mat'},
    {nom:'Arche d’entrée',quantite:1,metiers:[2,3],emplacement:'Entrée',dimensions:'2400 × 2100 mm',finition:'Rouge signal'},
  ]);
  const group = roots[0]; if (!group) throw new Error('Groupe absent');
  const reperes = ['02A','03A','06A'].map((code,i)=>({code,emplacement:`Niveau 1 · travée ${i+1}`,dimensions:'1200 × 800 × 240 mm'}));
  await rpc('fabrication_eclater',{_piece:group,_version:1,_reperes:JSON.stringify(reperes)},true);
  await add(SECOND_AFFAIRE,[
    {nom:'Panneau accueil',quantite:1,metiers:[1,3],dimensions:'2000 × 1000 mm',finition:'Bleu mat'},
    {nom:'Présentoir bas',quantite:1,metiers:[1,3],dimensions:'900 × 600 × 850 mm',finition:'Blanc mat'},
    {nom:'Cadre scénographique',quantite:1,metiers:[2,3],dimensions:'1500 × 1500 mm',finition:'Noir satiné'},
  ]);
  const pieces = (await db.query<{id:string;code:string|null}>(`SELECT id,code FROM fabrication_pieces WHERE NOT est_groupe AND supprime_le IS NULL ORDER BY code NULLS LAST,id`)).rows;
  for (const p of pieces.filter(p=>p.code==='02A'||p.code==='03A')) {
    await rpc('fabrication_terminer',{_piece:p.id,_metier:1},true);
    await db.query(`UPDATE fabrication_pieces SET note_atelier='Contrôler les chants avant la deuxième couche. Conserver les perçages libres.',description_atelier='Module cintré autoportant, assemblage démontable. Plan de recette entièrement fictif.' WHERE id=$1`,[p.id]);
  }
  const planPiece=pieces.find(p=>p.code==='02A'); if(!planPiece)throw new Error('Repère absent');
  await db.query(`INSERT INTO affaire_documents(id,affaire_id,filename,mime_type,taille_bytes,storage_path,uploaded_by) VALUES($1,$2,'02A-plan-fictif.pdf','application/pdf',1024,'recette/02A-plan.pdf',$3)`,[DOCUMENT,AFFAIRE,ACTEUR]);
  await rpc('fabrication_document_rattacher',{_affaire:AFFAIRE,_piece:planPiece.id,_document:DOCUMENT,_usage:'plan'},true);
  const postes: {id:string;libelle:string;ticket:string}[]=[];
  const {hashScreenToken,newScreenToken}=await import('../../src/lib/fabrication/ecran-core.server');
  for(const libelle of ['Peinture 2','Peinture 1']) {
    const id=await rpc('fabrication_ecran_poste_enregistrer',{_poste:null,_libelle:libelle,_metiers:[3]},true) as string;
    const ticket=newScreenToken();await rpc('fabrication_ecran_appairage_creer',{_poste:id,_empreinte:await hashScreenToken(ticket)},true);
    postes.push({id,libelle,ticket});
  }
  // Relais local : remplace le transport Cloud ; ne prévient les écrans que si le déclencheur a émis un signal.
  async function ecrirePlanning(sqlText: string, params: unknown[] = []) {
    const compte = async () => Number((await db.query<{n: number}>(`SELECT count(*)::int n FROM realtime.test_events WHERE event='changement' AND topic LIKE 'fabrication:metier:%'`)).rows[0]?.n ?? 0);
    const avant = await compte(); await db.query(sqlText, params); const signaux = await compte() - avant;
    if (signaux > 0) listeners.forEach(fn => fn());
    return signaux;
  }
  return {db,rpc,gateway,listeners,ecrirePlanning,postes,planPiece:planPiece.id,pieces,close:()=>db.close()};
}