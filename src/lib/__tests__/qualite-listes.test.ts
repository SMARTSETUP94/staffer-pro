import { describe,it,expect } from "vitest";
import { trierUrgence,EMPLOYES_PROTEGES,clientsProbables } from "../qualite-listes";
describe("Qualité — règles Gabin",()=>{
  it("priorise date événement puis ancienneté demande",()=>{
    expect(trierUrgence([{id:"sans",evenement:null,demande:"2026-01-01"},{id:"recent",evenement:"2026-11-09",demande:"2026-11-08"},{id:"ancien",evenement:"2026-11-09",demande:"2026-10-01"},{id:"tard",evenement:"2026-11-15",demande:"2026-01-01"}]).map(x=>x.id)).toEqual(["ancien","recent","tard","sans"]);
  });
  it("maintient Français Kévin, Ravi Dylan et Touré Amadou inactifs",()=>{
    expect(EMPLOYES_PROTEGES.has("28370e42-020d-4168-b9ad-fdb89124d6b2")).toBe(true);
    expect(EMPLOYES_PROTEGES.has("a4f657ea-49b8-430b-a3b1-fb000f8afc28")).toBe(true);
    expect(EMPLOYES_PROTEGES.has("9aad1e59-df05-4da8-9c70-cc4e630cc101")).toBe(true);
    expect(EMPLOYES_PROTEGES.has("autre")).toBe(false);
  });
  it("ne rapproche pas deux clients uniquement sur gmail",()=>{
    const a={id:"a",nom:"Alpha",actif:true,siret:null,domaines_email:[],email:"a@gmail.com"};
    expect(clientsProbables(a,{...a,id:"b",nom:"Beta",email:"b@gmail.com"})).toBe(false);
    expect(clientsProbables({...a,siret:"95311689400015"},{...a,id:"b",nom:"Beta",siret:"95311689400023"})).toBe(true);
  });
});
import { signesSansDevisSigne, LIBELLE_RENEGOCIATION, LIBELLE_SIGNE_SANS_DEVIS } from "../qualite-listes";
describe("Qualité — chantier signé sans devis signé",()=>{
  const aff=(id:string,phase="signe")=>({id,phase});
  const dv=(id:string,affaire_id:string,statut_redaction:string,redige_dans_staffing=true)=>({id,affaire_id,statut_redaction,redige_dans_staffing});
  const refus=(devis_id:string,affaire_id:string,motif_code:string,nouvelle_version_id:string|null,cree_le:string)=>({devis_id,affaire_id,motif_code,nouvelle_version_id,cree_le});
  it("signale un chantier signé dont aucun devis n'est signé, pas les autres",()=>{
    const r=signesSansDevisSigne([aff("a"),aff("b"),aff("c","opportunite"),aff("d")],[dv("1","a","refuse"),dv("2","b","signe"),dv("3","b","refuse"),dv("4","c","refuse"),dv("5","d","refuse",false)],[]);
    expect(r.map(x=>x.affaire.id)).toEqual(["a"]);
    expect(r[0]?.libelle).toBe(LIBELLE_SIGNE_SANS_DEVIS);
  });
  it("renégociation : libellé dédié et lien vers la nouvelle version quand elle existe",()=>{
    const r=signesSansDevisSigne([aff("a")],[dv("1","a","refuse"),dv("2","a","brouillon")],[refus("1","a","renegociation","2","2026-12-01")]);
    expect(r[0]?.libelle).toBe("Devis refusé pour renégociation — nouvelle version à signer");
    expect(r[0]?.nouvelleVersion?.id).toBe("2");
    const sans=signesSansDevisSigne([aff("a")],[dv("1","a","refuse")],[refus("1","a","renegociation","2","2026-12-01")]);
    expect(sans[0]?.libelle).toBe(LIBELLE_RENEGOCIATION);
    expect(sans[0]?.nouvelleVersion).toBeNull();
  });
  it("autres motifs : libellé actuel, et seul le dernier refus du chantier compte",()=>{
    for(const m of ["erreur_saisie","annulation_client","autre"]) expect(signesSansDevisSigne([aff("a")],[dv("1","a","refuse")],[refus("1","a",m,null,"2026-12-01")])[0]?.libelle).toBe(LIBELLE_SIGNE_SANS_DEVIS);
    const r=signesSansDevisSigne([aff("a")],[dv("1","a","refuse"),dv("2","a","refuse")],[refus("1","a","renegociation","2","2026-12-01"),refus("2","a","annulation_client",null,"2026-12-02")]);
    expect(r[0]?.libelle).toBe(LIBELLE_SIGNE_SANS_DEVIS);
  });
  it("disparaît dès que la nouvelle version est signée",()=>{
    expect(signesSansDevisSigne([aff("a")],[dv("1","a","refuse"),dv("2","a","signe")],[refus("1","a","renegociation","2","2026-12-01")])).toEqual([]);
  });
});
