import {describe,it,expect} from "vitest";
import {joursAtelier,joursChefAtelier,libelleJourAtelier,mentionChef,nomsBarre,plagesAtelier,type PresenceAtelier} from "../atelier-personnes";
const presence=(date:string):PresenceAtelier=>({id:date,date,affaire_id:"a",metier_id:1,employe_id:"p",dispos_intervenant_id:null,badge_atelier:null});
describe("personnes atelier",()=>{
 it("exclut le 11 novembre et le week-end",()=>expect(joursAtelier("2026-11-09","2026-11-15")).toEqual(["2026-11-09","2026-11-10","2026-11-12","2026-11-13"]));
 it("filtre les jours précis et doublons",()=>expect(joursAtelier("2026-11-09","2026-11-15",["2026-11-10","2026-11-10","2026-11-11","2026-11-14"])).toEqual(["2026-11-10"]));
 it("refuse une période inversée ou trop longue",()=>{expect(joursAtelier("2026-11-10","2026-11-09")).toEqual([]);expect(joursAtelier("2026-01-01","2026-12-31")).toEqual([]);});
 it("limite les noms à trois et +N",()=>{const ps=[0,1,2,3].map(i=>({id:String(i),prenom:`P${i}`,nom:"Nom",origine:"employe" as const,actif:true}));expect(nomsBarre(ps.map(p=>({...presence("2026-11-10"),employe_id:p.id})),ps)).toBe("P0 N., P1 N., P2 N. · +1");});
 it("préserve les jours non affectés dans le Gantt",()=>{const r=plagesAtelier([presence("2026-11-09"),presence("2026-11-12")]);expect(r.map(x=>x.jours)).toEqual([1,1]);});
 it("relie une présence autour du férié sans le compter",()=>{const r=plagesAtelier([presence("2026-11-10"),presence("2026-11-12")]);expect(r).toHaveLength(1);expect(r[0]?.jours).toBe(2);});
 it("chef du jour : étoile devant le nom, jours comptés par chantier, mention de barre",()=>{
  const ps=[{id:"p",prenom:"Alice",nom:"Martin",origine:"employe" as const,actif:true},{id:"q",prenom:"Bruno",nom:"Durand",origine:"employe" as const,actif:true}];
  const rows=[{...presence("2026-11-09"),est_chef_jour:true},presence("2026-11-10"),{...presence("2026-11-09"),id:"x",employe_id:"q"},{...presence("2026-11-12"),id:"y",affaire_id:"b",est_chef_jour:true}];
  expect(nomsBarre(rows.filter(r=>r.affaire_id==="a"),ps)).toBe("★ Alice M., Bruno D.");
  expect(nomsBarre([{...presence("2026-11-09"),id:"x",employe_id:"q"},{...presence("2026-11-09"),est_chef_jour:true}],ps)).toBe("★ Alice M., Bruno D.");
  expect(joursChefAtelier(rows,"a","p")).toEqual(["2026-11-09"]);expect(joursChefAtelier(rows,"a","q")).toEqual([]);
  expect(plagesAtelier(rows.filter(r=>r.affaire_id==="a"&&r.employe_id==="p"))[0]?.chefs).toBe(1);
  expect(mentionChef(0,2)).toBe("");expect(mentionChef(2,2)).toBe("★ chef");expect(mentionChef(1,2)).toBe("★ chef 1/2 j");
 });
 it("jours précis : « lun. 23/11 », « mar. 24/11 »",()=>{expect(libelleJourAtelier("2026-11-23")).toBe("lun. 23/11");expect(libelleJourAtelier("2026-11-24")).toBe("mar. 24/11");});
});
