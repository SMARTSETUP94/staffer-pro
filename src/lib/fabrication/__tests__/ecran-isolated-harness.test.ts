import { afterAll,beforeAll,describe,expect,it } from 'vitest';
import { createIsolatedDatabase,AFFAIRE } from '../../../../e2e/fabrication/isolated-db';
import { hashScreenToken,newScreenToken } from '../ecran-core.server';
let bank:Awaited<ReturnType<typeof createIsolatedDatabase>>;
beforeAll(async()=>{bank=await createIsolatedDatabase(process.cwd());},30000);
afterAll(async()=>{await bank?.close();});
describe('Banc isolé — appairage DTO et requêtes simultanées',()=>{
  it('appaire deux postes fictifs séparés et retourne un DTO JSON sans résultat PostgreSQL',async()=>{
    const hashes:string[]=[];
    for(const poste of bank.postes){
      const h=await hashScreenToken(newScreenToken());hashes.push(h);
      const id=await bank.gateway.pair(await hashScreenToken(poste.ticket),h);
      expect(typeof id).toBe('string');
      const identity=await bank.gateway.identity(h);
      expect(JSON.parse(JSON.stringify(identity))).toEqual({poste_id:poste.id,libelle:poste.libelle,metier_ids:[3]});
      expect((await bank.gateway.chantiers(h,3)).lignes).toHaveLength(2);
    }
    const first=hashes[0],second=hashes[1];if(!first||!second)throw new Error('Sessions absentes');
    const results=await Promise.all([bank.gateway.done(first,3,bank.planPiece),bank.gateway.done(second,3,bank.planPiece)]);
    expect(results.filter(r=>!r.deja_termine)).toHaveLength(1);
    expect(results.filter(r=>r.deja_termine)).toHaveLength(1);
    expect(results[0]?.par).toBe(results[1]?.par);
    const {rows}=await bank.db.query<{n:number}>(`SELECT count(*)::int n FROM fabrication_journal WHERE piece_id=$1 AND metier_id=3 AND evenement='termine'`,[bank.planPiece]);
    expect(rows[0]?.n).toBe(1);
    expect((await bank.gateway.pieces(second,3,AFFAIRE,true)).lignes.find(p=>p.id===bank.planPiece)?.par).toBe(results[0]?.par);
  });
});