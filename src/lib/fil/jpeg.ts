/** Retire tous les APP et commentaires, même entre scans d'un JPEG progressif. */
export function photoSansMetadonnees(b:Uint8Array):Uint8Array<ArrayBuffer>|null{
 if(b.length<20||b.length>5*1024*1024||b[0]!==255||b[1]!==216)return null;
 let i=2,taille=false,scan=false;const morceaux:Uint8Array[]=[b.subarray(0,2)];
 while(i<b.length){
  if(scan){const debut=i;while(i<b.length){if(b[i]!==255){i++;continue;}const m=b[i+1];if(m===0||m===255||(m!==undefined&&m>=208&&m<=215)){i+=2;continue;}break;}morceaux.push(b.subarray(debut,i));scan=false;}
  if(i+1>=b.length||b[i]!==255)return null;const m=b[i+1]!;
  if(m===217){if(!taille||i+2!==b.length)return null;morceaux.push(b.subarray(i,i+2));const sortie=new Uint8Array(morceaux.reduce((n,p)=>n+p.length,0));let j=0;for(const p of morceaux){sortie.set(p,j);j+=p.length;}return sortie;}
  if(i+4>b.length)return null;const longueur=(b[i+2]!<<8)|b[i+3]!;if(longueur<2||i+2+longueur>b.length)return null;
  if(m>=192&&m<=207&&![196,200,204].includes(m)){if(longueur<8)return null;const h=(b[i+5]!<<8)|b[i+6]!,l=(b[i+7]!<<8)|b[i+8]!;if(!h||!l||h*l>40_000_000)return null;taille=true;}
  if(!(m>=224&&m<=239)&&m!==254)morceaux.push(b.subarray(i,i+2+longueur));i+=2+longueur;if(m===218)scan=true;
 }
 return null;
}
