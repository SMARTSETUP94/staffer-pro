/**
 * La page publique « Un lien, une question », écrite en HTML simple : aucune ressource d'un autre site, moins de 150 Ko,
 * lisible par un téléphone ancien (pas de fonctions fléchées, pas de grille CSS dans le script et le style).
 * La même fonction sert à la relecture au bureau : on voit exactement la page que l'autre verra.
 */
import {
  DONNEES_A_VALIDER,
  INVALIDE,
  NOM_OBJET,
  PREUVE_A_VALIDER,
  TEXTES,
  dateLongue,
  type Genre,
  type Langue,
  type ObjetAccord,
} from "./textes";

export type CopieCommande = { projet: string; devis_numero: string; devis_date: string };
export type CopieAccord = {
  objet: ObjetAccord;
  projet: string;
  question: string;
  fichiers: { nom: string }[];
};
export type CopieLivraison = {
  reference: string;
  lignes: { designation: string; quantite: string; unite: string }[];
  date_voulue: string;
  adresse: string;
  chantier: string;
  facturer: { societe: string; adresse: string; siret: string; tva: string };
};
export type Ouverture = {
  genre: Genre;
  langue: Langue;
  copie: CopieCommande | CopieAccord | CopieLivraison;
  expire_le: string;
  fichiers: { id: string; nom: string; mime: string; taille: number }[];
  derniere: { type: "confirme" | "propose" | "retard"; date: string } | null;
};

export const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

export const STYLE = `*{box-sizing:border-box}body{margin:0;background:#f7f5f0;color:#1c1a17;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
main{max-width:34em;margin:0 auto;padding:20px 16px 40px;word-wrap:break-word}.marque{font-weight:700;letter-spacing:.08em;text-transform:uppercase;font-size:13px}
h1{font-size:26px;line-height:1.2;margin:8px 0}h2{font-size:18px;margin:24px 0 8px}.fin{color:#5c564c;font-size:14px}
.bloc{background:#fff;border:1px solid #ddd6c9;border-radius:8px;padding:12px 14px;margin:12px 0}.bloc p{margin:4px 0}
label{display:block;margin:12px 0 4px;font-weight:600}
input[type=text],input[type=date],input[type=email],textarea{display:block;width:100%;padding:10px;font:inherit;color:inherit;background:#fff;border:1px solid #8a8274;border-radius:6px}
input[type=file]{display:block;width:100%;font:inherit;padding:8px 0}
.choix{display:block;background:#fff;border:1px solid #8a8274;border-radius:8px;padding:12px;margin:8px 0;font-weight:600}.choix input{margin-right:10px}
button{display:block;width:100%;margin-top:20px;padding:14px;font:inherit;font-weight:700;color:#fff;background:#1c1a17;border:0;border-radius:8px}
button[disabled]{opacity:.5}input:focus,textarea:focus,button:focus,a:focus{outline:3px solid #b4530f;outline-offset:2px}
a{color:#7a3a0a}table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;padding:6px 4px;border-bottom:1px solid #ddd6c9}
.etat{margin:12px 0;font-weight:600;color:#8a1c12}.merci{font-size:20px;font-weight:700}img.vue{max-width:100%;height:auto;margin-top:8px;border:1px solid #ddd6c9}
.sansjs form,.cache,body:not(.sansjs) .sans{display:none}fieldset{border:0;padding:0;margin:20px 0 0;min-width:0}legend{font-size:18px;font-weight:700;margin:24px 0 8px;padding:0}`;

/** Le script de la page : collecte les champs, dépose les fichiers, envoie la réponse avec une clé par envoi. */
export const SCRIPT = `(function(){
var d=document,b=d.body;b.className=b.className.replace("sansjs","");
var f=d.getElementById("f");if(!f)return;
var jeton=f.getAttribute("data-jeton"),deuxPoints=f.getAttribute("data-deux-points")||":",m=JSON.parse(f.getAttribute("data-messages")),genre=f.getAttribute("data-genre");
var etat=d.getElementById("etat"),bouton=d.getElementById("envoyer"),occupe=false,deposes={},cles={};
function uuid(){var a=[],i,c=window.crypto||window.msCrypto;if(c&&c.getRandomValues){var u=new Uint8Array(16);c.getRandomValues(u);for(i=0;i<16;i++)a.push(u[i])}else{for(i=0;i<16;i++)a.push(Math.floor(Math.random()*256))}
a[6]=a[6]&15|64;a[8]=a[8]&63|128;var h="";for(i=0;i<16;i++){h+=(a[i]+256).toString(16).slice(1);if(i===3||i===5||i===7||i===9)h+="-"}return h}
function dire(t){etat.textContent=t}
function trim(s){return String(s||"").replace(/^\\s+|\\s+$/g,"")}
function jour(s){var x=/^(\\d{1,2})[\\/.-](\\d{1,2})[\\/.-](\\d{4})$/.exec(s);return x?x[3]+"-"+("0"+x[2]).slice(-2)+"-"+("0"+x[1]).slice(-2):s}
function lire(){var c={},i,e,els=f.elements;for(i=0;i<els.length;i++){e=els[i];if(!e.name||e.type==="file")continue;
if(e.type==="radio"){if(e.checked)c[e.name]=e.value}else if(e.type==="checkbox"){c[e.name]=e.checked}else{c[e.name]=trim(e.value)}}
if(genre==="commande"){c.emails=(c.emails||"").split(/[,;\\s]+/).filter(function(x){return x});c.fichiers=[]}
if(genre==="livraison"&&c.date)c.date=jour(c.date);return c}
function envoi(url,corps,json,fin){var x=new XMLHttpRequest();x.open("POST",url);x.timeout=120000;if(json)x.setRequestHeader("Content-Type","application/json");
x.onload=function(){var r={};try{r=JSON.parse(x.responseText)}catch(e){}fin(x.status,r)};x.onerror=x.ontimeout=function(){fin(0,{})};x.send(corps)}
function echec(s,r){occupe=false;bouton.disabled=false;var t=s===0?m.reseau:s===429?m.trop:s===404?m.invalide:r.refus?m[r.refus]||m.panne:m.panne;
if(r.champ){var e=f.elements[r.champ];var l=d.querySelector('[data-pour="'+r.champ+'"]');if(l)t+=deuxPoints+" "+l.textContent;if(e&&e.focus)e.focus()}dire(t)}
function cle(x){return x.name+"|"+x.size+"|"+x.lastModified}
function deposer(liste,i,ids,fin){if(i>=liste.length)return fin(ids);var x=liste[i],k=cle(x);
if(deposes[k]){ids.push(deposes[k]);return deposer(liste,i+1,ids,fin)}
if(!cles[k])cles[k]=uuid();var c=new FormData();c.append("jeton",jeton);c.append("cle",cles[k]);c.append("fichier",x);
envoi("/api/public/liens/fichier",c,false,function(s,r){if(s!==200||!r.id)return echec(s,r);deposes[k]=r.id;ids.push(r.id);deposer(liste,i+1,ids,fin)})}
function retirer(ids){var k,c;for(k in deposes){if(ids.indexOf(deposes[k])<0){c=new FormData();c.append("jeton",jeton);c.append("retirer",deposes[k]);envoi("/api/public/liens/fichier",c,false,function(){});delete deposes[k];delete cles[k]}}}
function garder(v){try{if(v===null)sessionStorage.removeItem("lien-envoi");else sessionStorage.setItem("lien-envoi",v)}catch(e){}}
var dernier=null;try{dernier=JSON.parse(sessionStorage.getItem("lien-envoi"))}catch(e){}
function repondre(c){var corps=JSON.stringify(c);if(!dernier||dernier.corps!==corps||dernier.jeton!==jeton){dernier={cle:uuid(),corps:corps,jeton:jeton};garder(JSON.stringify(dernier))}
envoi("/api/public/liens/repondre",JSON.stringify({jeton:jeton,cle:dernier.cle,contenu:c}),true,function(s,r){if(s!==200||!r.ok)return echec(s,r);
dernier=null;garder(null);f.className="cache";var z=d.getElementById("merci");z.className="";z.focus()})}
f.onsubmit=function(ev){ev.preventDefault();if(occupe)return false;occupe=true;bouton.disabled=true;dire(m.envoi);
var c=lire(),champ=d.getElementById("fichiers"),liste=[],i;
if(champ&&champ.files){for(i=0;i<champ.files.length;i++)liste.push(champ.files[i])}
if(liste.length>5){echec(400,{refus:"nombre"});return false}
for(i=0;i<liste.length;i++){if(liste[i].size>15728640){echec(400,{refus:"taille"});return false}}
if(genre!=="commande"){repondre(c);return false}
if(c.sans_bon&&liste.length){echec(400,{refus:"sans_bon"});return false}
if(!c.sans_bon&&!liste.length){echec(400,{refus:"bon"});return false}
deposer(liste,0,[],function(ids){retirer(ids);c.fichiers=ids;repondre(c)});return false};
})();`;

function champ(
  nom: string,
  libelle: string,
  max: number,
  o: { obligatoire?: boolean; zone?: boolean; type?: string; auto?: string; inactif: boolean },
) {
  const attributs = `id="${nom}" name="${nom}" maxlength="${max}"${o.obligatoire ? " required" : ""}${o.inactif ? " disabled" : ""}${o.auto ? ` autocomplete="${o.auto}"` : ""}`;
  return `<label for="${nom}" data-pour="${nom}">${esc(libelle)}</label>${
    o.zone
      ? `<textarea rows="3" ${attributs}></textarea>`
      : `<input type="${o.type ?? "text"}" ${attributs}>`
  }`;
}

const poids = (n: number, langue: Langue) =>
  n >= 1048576
    ? `${langue === "fr" ? (n / 1048576).toFixed(1).replace(".", ",") : (n / 1048576).toFixed(1)} ${langue === "fr" ? "Mo" : "MB"}`
    : `${Math.max(1, Math.round(n / 1024))} ${langue === "fr" ? "Ko" : "KB"}`;

function corps(o: Ouverture, jeton: string | null): string {
  const t = TEXTES[o.langue];
  const ligne = (titre: string, valeur: string) =>
    valeur
      ? `<p><strong>${esc(titre)}${o.langue === "fr" ? " :" : ":"}</strong> ${esc(valeur)}</p>`
      : "";
  const inactif = jeton === null;
  const c = (nom: string, libelle: string, max: number, plus: Record<string, unknown> = {}) =>
    champ(nom, libelle, max, { ...plus, inactif });
  const radio = (nom: string, valeur: string, libelle: string, coche = false) =>
    `<label class="choix"><input type="radio" name="${nom}" value="${valeur}"${coche ? " checked" : ""}${inactif ? " disabled" : ""} required>${esc(libelle)}</label>`;
  let montre = "";
  let formulaire = "";
  if (o.genre === "commande") {
    const x = o.copie as CopieCommande;
    montre = `<div class="bloc">${ligne(t.projet, x.projet)}${ligne(t.devis, `${x.devis_numero} ${t.du} ${dateLongue(x.devis_date, o.langue)}`)}</div>`;
    formulaire =
      `<label for="fichiers" data-pour="fichiers">${esc(t.bon)}</label><input type="file" id="fichiers" multiple accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"${inactif ? " disabled" : ""}>` +
      `<label class="choix"><input type="checkbox" name="sans_bon"${inactif ? " disabled" : ""}>${esc(t.sansBon)}</label>` +
      c("numero", t.numero, 80) +
      c("mentions", t.mentions, 500, { zone: true }) +
      `<fieldset><legend>${esc(t.aFacturer)}</legend>` +
      c("societe", t.societe, 160, { obligatoire: true, auto: "organization" }) +
      c("adresse", t.adresse, 200, { auto: "street-address" }) +
      c("code_postal", t.codePostal, 12, { auto: "postal-code" }) +
      c("ville", t.ville, 80, { auto: "address-level2" }) +
      c("siren", t.siren, 20) +
      c("tva", t.tva, 20) +
      c("emails", t.emails, 1000) +
      `</fieldset><fieldset><legend>${esc(t.vous)}</legend>` +
      c("nom", t.nom, 100, { obligatoire: true, auto: "name" }) +
      c("fonction", t.fonction, 100, { obligatoire: true, auto: "organization-title" }) +
      `</fieldset>`;
  } else if (o.genre === "accord") {
    const x = o.copie as CopieAccord;
    const documents = inactif
      ? x.fichiers.map((d) => `<p>${esc(d.nom)}</p>`).join("")
      : o.fichiers
          .map((d) => {
            const url = `/api/public/liens/piece/${esc(jeton)}/${esc(d.id)}`;
            return `<p><a href="${url}" target="_blank" rel="noreferrer noopener">${esc(t.voir)}${o.langue === "fr" ? " :" : ":"} ${esc(d.nom)}</a> <span class="fin">(${poids(d.taille, o.langue)})</span>${
              d.mime.startsWith("image/")
                ? `<br><img class="vue" src="${url}" alt="${esc(d.nom)}">`
                : ""
            }</p>`;
          })
          .join("");
    montre = `<div class="bloc">${ligne(t.projet, x.projet)}<p><strong>${esc(NOM_OBJET[o.langue][x.objet])}</strong></p><p>${esc(x.question)}</p></div><h2>${esc(t.documents)}</h2><div class="bloc">${documents}</div>`;
    formulaire =
      `<fieldset><legend data-pour="decision">${esc(t.reponse)}</legend>${radio("decision", "valide", t.valide)}${radio("decision", "changement", t.changement)}</fieldset>` +
      c("mot", t.mot, 1000, { zone: true }) +
      c("nom", t.nom, 100, { obligatoire: true, auto: "name" }) +
      c("fonction", t.fonction, 100, { obligatoire: true, auto: "organization-title" }) +
      `<p class="fin">${esc(PREUVE_A_VALIDER[o.langue])}</p>`;
  } else {
    const x = o.copie as CopieLivraison;
    const lignes = x.lignes
      .map(
        (l) =>
          `<tr><td>${esc(l.designation)}</td><td>${esc(`${l.quantite} ${l.unite}`.trim())}</td></tr>`,
      )
      .join("");
    const f = x.facturer;
    montre =
      `<div class="bloc">${ligne(t.reference, x.reference)}${ligne(t.chantier, x.chantier)}${ligne(t.voulue, dateLongue(x.date_voulue, o.langue))}</div>` +
      `<h2>${esc(t.commande)}</h2><div class="bloc"><table><thead><tr><th>${esc(t.designation)}</th><th>${esc(t.quantite)}</th></tr></thead><tbody>${lignes}</tbody></table></div>` +
      `<h2>${esc(t.livrer)}</h2><div class="bloc"><p>${esc(x.adresse)}</p></div>` +
      `<h2>${esc(t.facturer)}</h2><div class="bloc"><p><strong>${esc(f.societe)}</strong></p>${f.adresse ? `<p>${esc(f.adresse)}</p>` : ""}${ligne("SIRET", f.siret)}${ligne(t.tva, f.tva)}${ligne(t.chantier, x.chantier)}</div>`;
    const deja = o.derniere
      ? `<div class="bloc"><p><strong>${esc(t.derniere[o.derniere.type])} ${esc(dateLongue(o.derniere.date, o.langue))}</strong></p></div>`
      : "";
    formulaire =
      deja +
      `<fieldset><legend data-pour="type">${esc(t.reponse)}</legend>${radio("type", "confirme", t.confirme)}${radio("type", "propose", t.propose)}${o.derniere ? radio("type", "retard", t.retard) : ""}</fieldset>` +
      `<label for="date" data-pour="date">${esc(t.date)}</label><input type="date" id="date" name="date" value="${esc(o.derniere?.date ?? x.date_voulue)}" placeholder="${esc(t.formatDate)}" required${inactif ? " disabled" : ""}>` +
      (o.derniere ? c("raison", t.raison, 500, { zone: true }) : "") +
      c("nom", t.nomFacultatif, 100, { auto: "name" });
  }
  const donnees = jeton
    ? ` data-jeton="${esc(jeton)}" data-genre="${o.genre}" data-deux-points="${o.langue === "fr" ? " :" : ":"}" data-messages="${esc(JSON.stringify(t.messages))}"`
    : "";
  return (
    `<p class="marque">Set Up</p><h1>${esc(t.titre[o.genre])}</h1><p>${esc(t.intro[o.genre])}</p>` +
    `<p class="fin">${esc(t.ouvert)} ${esc(dateLongue(o.expire_le, o.langue))}.</p>${montre}` +
    // Retiré de la vue par le script : reste à l'écran si JavaScript est coupé ou bloqué.
    (jeton ? `<p class="etat sans">${esc(t.sansJs)}</p>` : "") +
    `<form id="f" method="post" action="#"${donnees} aria-label="${esc(t.reponse)}">${formulaire}` +
    `<p class="etat" id="etat" role="status" aria-live="polite"></p><button type="submit" id="envoyer"${inactif ? " disabled" : ""}>${esc(t.envoyer)}</button></form>` +
    `<div id="merci" class="cache" tabindex="-1"><p class="merci">${esc(t.merci)}</p>${
      o.genre === "livraison"
        ? `<p>${esc(t.merciLivraison)}</p>${jeton ? `<p><a href="/demande/${esc(jeton)}">${esc(t.revenir)}</a></p>` : ""}`
        : ""
    }</div><p class="fin">${esc(DONNEES_A_VALIDER[o.langue])}</p>`
  );
}

const document_ = (langue: Langue, titre: string, dedans: string, script: boolean) =>
  `<!doctype html><html lang="${langue}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><link rel="icon" href="data:,"><title>${esc(titre)}</title><style>${STYLE}</style></head><body${script ? ' class="sansjs"' : ""}><main>${dedans}</main>${script ? `<script>${SCRIPT}</script>` : ""}</body></html>`;

/** La page d'un lien. `jeton` null : relecture au bureau, rien n'est actif. */
export const pageDemande = (o: Ouverture, jeton: string | null) =>
  document_(
    o.langue,
    `${TEXTES[o.langue].titre[o.genre]} — Set Up`,
    corps(o, jeton),
    jeton !== null,
  );

export const pageMessage = (titre: string, suite: string, en: string) =>
  document_(
    "fr",
    `${titre} — Set Up`,
    `<p class="marque">Set Up</p><h1>${esc(titre)}</h1><p>${esc(suite)}</p><p class="fin" lang="en">${esc(en)}</p>`,
    false,
  );

export const pageInvalide = () => pageMessage(INVALIDE.titre, INVALIDE.suite, INVALIDE.en);
