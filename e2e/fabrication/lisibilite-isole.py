# Lisibilité des écrans atelier : métier visible, état des pièces, onglets de métiers, thème clair, téléphone, aperçu.
# Banc fictif local (base en mémoire), à redémarrer avant chaque exécution.
import asyncio, json, re
from pathlib import Path
from playwright.async_api import async_playwright, expect
OUT=Path('/tmp/browser/lisibilite'); BASE='http://127.0.0.1:8081'; H={'Origin':BASE,'Content-Type':'application/json'}
CONTRASTE='''(sel)=>{const cv=document.createElement('canvas');cv.width=cv.height=1;const cx=cv.getContext('2d',{willReadFrequently:true});
 const rgb=c=>{cx.clearRect(0,0,1,1);cx.fillStyle='#fff';cx.fillRect(0,0,1,1);cx.fillStyle=c;cx.fillRect(0,0,1,1);return [...cx.getImageData(0,0,1,1).data].slice(0,3);};
 const lum=([r,g,b])=>{const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;};return .2126*f(r)+.7152*f(g)+.0722*f(b);};
 const fond=el=>{for(let e=el;e;e=e.parentElement){const b=getComputedStyle(e).backgroundColor;if(b&&b!=='rgba(0, 0, 0, 0)'&&b!=='transparent')return b;}return '#fff';};
 return [...document.querySelectorAll(sel)].filter(e=>e.offsetParent).map(e=>{const a=lum(rgb(getComputedStyle(e).color)),b=lum(rgb(fond(e)));return {t:(e.textContent||'').trim().slice(0,28),r:Math.round((Math.max(a,b)+.05)/(Math.min(a,b)+.05)*100)/100};});}'''
CIBLES='.ae-badge b,.ae-badge span,.ae-done,.ae-metier-ligne,.ae-pastille,.ae-compteurs span,.ae-compteurs b,.ae-ob-fait,.ae-ob-par,.ae-ob-attente,.ae-header h1,.ae-poste,.ae-metiers button,.ae-metiers b'
async def post(ctx,nom,corps):
 r=await ctx.request.post(f'{BASE}/__recette/{nom}',headers=H,data=json.dumps(corps)); assert r.ok,await r.text(); return await r.json()
async def contrastes(page,etiquette):
 mesures=await page.evaluate(CONTRASTE,CIBLES); faibles=[m for m in mesures if m['r']<4.5]
 assert mesures and not faibles,(etiquette,faibles)
 print(f'  contrastes {etiquette} : {len(mesures)} textes mesurés, minimum {min(m["r"] for m in mesures)}:1 (AA ≥ 4,5)')
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  admin=await browser.new_context()
  await post(admin,'editScreenAccount',{'action':'enregistrer','poste':None,'libelle':'Bois et peinture fictif','metiers':[1,3]})
  postes={x['libelle']:x['id'] for x in (await post(admin,'listScreenAccounts',{}))['postes']}
  lien={}
  for nom in ('Peinture 1','Bois et peinture fictif'): lien[nom]=f"{BASE}/atelier-ecran/l/{(await post(admin,'editScreenAccount',{'action':'lien','poste':postes[nom]}))['jeton']}"

  # 1. Poste à un seul métier, 1920×1080, appareil réglé en sombre : écran clair, états lisibles.
  ctx=await browser.new_context(viewport={'width':1920,'height':1080},color_scheme='dark'); page=await ctx.new_page(); erreurs=[]; page.on('pageerror',lambda e:erreurs.append(str(e)))
  await page.goto(lien['Peinture 1'])
  await expect(page.get_by_role('heading',name='Peinture',exact=True)).to_be_visible()
  await expect(page.get_by_text('SET UP · Peinture 1',exact=True)).to_be_visible()
  # Depuis le 30/11 : chaque tablette a les onglets des six métiers et « Tous ».
  await expect(page.get_by_role('navigation',name='Métier affiché').get_by_role('button')).to_have_count(7)
  zone=page.get_by_role('region',name='Pièces du chantier')
  c02=zone.locator('article').filter(has_text='02A'); c06=zone.locator('article').filter(has_text='06A')
  await expect(c02.locator('.ae-badge')).to_have_text('À FAIRE'); await expect(c02.locator('.ae-metier-ligne')).to_have_text('Peinture')
  await expect(c02.get_by_role('img',name='Métiers : Menuiserie terminé, Peinture en cours')).to_have_text('Bois ✓Peint ●')
  await expect(c06.locator('.ae-badge')).to_have_text('EN ATTENTEde Menuiserie')
  await expect(c06.get_by_role('img',name='Métiers : Menuiserie en cours, Peinture à venir')).to_be_visible()
  await expect(page.get_by_text('Prête')).to_have_count(0)
  await expect(page.get_by_label(re.compile('^Avancement en Peinture : 5 à faire · 0 terminées$'))).to_be_visible()
  assert await page.evaluate("getComputedStyle(document.documentElement).colorScheme") in ('only light','light only')
  assert await page.evaluate("!document.documentElement.classList.contains('dark')")
  fond=await page.evaluate("(()=>{const cv=document.createElement('canvas');cv.width=cv.height=1;const cx=cv.getContext('2d');cx.fillStyle=getComputedStyle(document.querySelector('.atelier-ecran')).backgroundColor;cx.fillRect(0,0,1,1);return [...cx.getImageData(0,0,1,1).data].slice(0,3)})()")
  assert min(fond)>225,fond
  print(f'check 1 ok: poste mono-métier — bandeau « Peinture », badges À FAIRE / EN ATTENTE de Menuiserie, chaîne des métiers, compteurs ; appareil en sombre → écran clair (fond {fond})')
  await contrastes(page,'1920 à faire / en attente'); await page.screenshot(path=str(OUT/'1920-poste-peinture-a-faire.png'))
  bouton=c02.get_by_role('button',name='Terminer – Peinture · 02A'); await expect(bouton).to_have_text('Terminer – Peinture'); await bouton.click()
  await expect(page.get_by_role('status').filter(has_text='Terminé ✓')).to_be_visible()
  await expect(page.get_by_label(re.compile('^Avancement en Peinture : 4 à faire · 1 terminée$'))).to_be_visible()
  await page.get_by_role('group',name='Pièces affichées').get_by_role('button',name='Tout',exact=True).click()
  await expect(c02.locator('.ae-badge')).to_have_text(re.compile(r'^TERMINÉpar Peinture 1 · \d\d:\d\d$'))
  await expect(c02.get_by_role('button',name=re.compile('^Terminer'))).to_have_count(0)
  await expect(c02.get_by_role('img',name='Métiers : Menuiserie terminé, Peinture terminé')).to_be_visible()
  assert await zone.locator('.ae-ob-zone').evaluate('e=>e.scrollHeight<=e.clientHeight+1'),'défilement dans la zone'
  print('check 2 ok: « Terminer – Peinture » valide la pièce → badge TERMINÉ vert « par Peinture 1 · heure », compteurs 4 à faire · 1 terminée, sans défilement')
  await contrastes(page,'1920 terminé'); await page.screenshot(path=str(OUT/'1920-poste-peinture-tout-termine.png'))
  await c06.get_by_role('button',name='Ouvrir 06A').click()
  await expect(page.locator('.ae-detail-etat .ae-badge')).to_have_text('EN ATTENTEde Menuiserie'); await expect(page.get_by_role('button',name='Terminer – Peinture',exact=True)).to_be_visible()
  await page.screenshot(path=str(OUT/'1920-fiche-en-attente.png')); print('check 3 ok: fiche — même badge, chaîne des métiers et bouton « Terminer – Peinture »')
  assert not erreurs,erreurs; await ctx.close()

  # 2. Tablette 1280×800, même lien.
  ctx=await browser.new_context(viewport={'width':1280,'height':800}); page=await ctx.new_page(); await page.goto(lien['Peinture 1'])
  zone=page.get_by_role('region',name='Pièces du chantier'); await expect(zone.locator('.ae-badge').first).to_be_visible()
  await page.get_by_role('group',name='Pièces affichées').get_by_role('button',name='Tout',exact=True).click(); await expect(zone.locator('.ae-badge[data-etat=termine]')).to_be_visible()
  assert await zone.locator('.ae-ob-zone').evaluate('e=>e.scrollHeight<=e.clientHeight+1'); assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  coupes=await zone.locator('.ae-badge,.ae-done').evaluate_all("els=>els.filter(e=>{const r=e.getBoundingClientRect(),c=e.closest('article').getBoundingClientRect();return r.bottom>c.bottom+1||r.right>c.right+1}).length")
  assert coupes==0,coupes
  await contrastes(page,'1280×800'); await page.screenshot(path=str(OUT/'1280x800-poste-peinture-tout.png')); print('check 4 ok: 1280×800 — à faire, terminé et en attente sur une page, badges et boutons entiers'); await ctx.close()

  # 3. Poste à plusieurs métiers : onglets colorés avec le nombre à faire.
  ctx=await browser.new_context(viewport={'width':1920,'height':1080}); page=await ctx.new_page(); await page.goto(lien['Bois et peinture fictif'])
  onglets=page.get_by_role('navigation',name='Métier affiché')
  await expect(onglets.get_by_role('button')).to_have_count(7)
  bois=onglets.get_by_role('button',name=re.compile('^Menuiserie')); peint=onglets.get_by_role('button',name=re.compile('^Peinture'))
  await expect(bois).to_have_attribute('aria-pressed','true'); await expect(bois.get_by_label(re.compile(r'^\d+ à faire$'))).to_be_visible(); await expect(peint.get_by_label('7 à faire',exact=True)).to_be_visible()
  await expect(page.get_by_role('heading',name='Menuiserie',exact=True)).to_be_visible()
  zone=page.get_by_role('region',name='Pièces du chantier'); await expect(zone.get_by_role('button',name=re.compile('^Terminer – Menuiserie')).first).to_be_visible()
  await contrastes(page,'onglets de métiers'); await page.screenshot(path=str(OUT/'1920-poste-multi-metiers-menuiserie.png'))
  await peint.click(); await expect(peint).to_have_attribute('aria-pressed','true'); await expect(page.get_by_role('heading',name='Peinture',exact=True)).to_be_visible()
  await expect(zone.get_by_role('button',name=re.compile('^Terminer – Peinture')).first).to_be_visible(); await expect(zone.get_by_role('button',name=re.compile('^Terminer – Menuiserie'))).to_have_count(0)
  await page.screenshot(path=str(OUT/'1920-poste-multi-metiers-peinture.png')); print('check 5 ok: poste à 2 métiers — onglets Menuiserie / Peinture avec le nombre à faire ; un appui change bandeau, cartes et bouton'); await ctx.close()

  # 4. Téléphone 390 px, appareil en sombre.
  ctx=await browser.new_context(viewport={'width':390,'height':844},color_scheme='dark',has_touch=True,is_mobile=True); page=await ctx.new_page(); await page.goto(lien['Bois et peinture fictif'])
  liste=page.get_by_role('combobox',name='Chantier'); await expect(liste).to_be_visible(); await expect(page.locator('.ae-chantiers')).to_be_hidden()
  await expect(liste.locator('option')).to_have_count(2)
  options=await liste.locator('option').all_text_contents(); assert len(options)==2 and all('à faire' in o for o in options),options
  onglets=page.get_by_role('navigation',name='Métier affiché'); await onglets.get_by_role('button',name=re.compile('^Peinture')).click()
  zone=page.get_by_role('region',name='Pièces du chantier'); carte=zone.locator('article').filter(has_text='03A')
  await expect(carte.locator('.ae-badge')).to_have_text('À FAIRE'); await expect(carte.get_by_role('img',name=re.compile('^Métiers :'))).to_be_visible(); await expect(carte.get_by_role('button',name='Terminer – Peinture · 03A')).to_be_visible()
  largeurs=await zone.locator('article').evaluate_all('els=>els.map(e=>Math.round(e.getBoundingClientRect().width))'); assert min(largeurs)>=350,largeurs
  assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth'),'débordement à 390 px'
  assert await page.evaluate("getComputedStyle(document.documentElement).colorScheme") in ('only light','light only')
  await contrastes(page,'390 px'); await page.screenshot(path=str(OUT/'390-poste-haut.png'))
  await page.evaluate('window.scrollTo(0,700)'); await expect(page.locator('.ae-haut')).to_be_in_viewport()
  haut=await page.locator('.ae-haut').bounding_box(); assert haut and abs(haut['y'])<1,haut
  await expect(page.get_by_role('heading',name='Peinture',exact=True)).to_be_in_viewport(); await expect(onglets).to_be_in_viewport()
  await page.screenshot(path=str(OUT/'390-poste-defile-bandeau-colle.png'))
  await liste.select_option(index=1); await expect(zone.locator('article').first).to_be_visible(); await expect(page.locator('.ae-compteurs')).to_be_visible()
  print(f'check 6 ok: 390 px — chantiers en liste déroulante ({options[0]} …), cartes pleine largeur {min(largeurs)} px avec badge, chaîne et bouton ; bandeau et onglets collés en haut après défilement ; écran clair malgré le mode sombre'); await ctx.close()

  # 5. Aperçu du bureau : sélecteur collé, flèches ‹ ›, mêmes cartes en lecture seule.
  for largeur,hauteur in ((1366,500),(390,500)):
   ctx=await browser.new_context(viewport={'width':largeur,'height':hauteur}); page=await ctx.new_page(); await page.goto(BASE+'/apercu-ecrans?ecran=peinture')
   choix=page.get_by_role('group',name='Écran à afficher'); pieces=choix.get_by_role('button',name='Écran des pièces',exact=True); await expect(pieces).to_have_attribute('aria-pressed','true'); await expect(choix.get_by_role('button')).to_have_count(2)
   cadre=page.frame_locator('iframe[title="Aperçu de l’écran Peinture"]')
   await expect(cadre.locator('.ae-badge[data-etat=a_faire]').first).to_be_visible(); await expect(cadre.locator('.ae-chaine').first).to_be_visible()
   t=cadre.get_by_role('button',name=re.compile('^Terminer – Peinture')).first; await expect(t).to_be_disabled()
   await page.evaluate("(()=>{let e=document.querySelector('iframe');while(e&&e.scrollHeight<=e.clientHeight+1)e=e.parentElement;(e||document.scrollingElement).scrollTop=1e5;window.scrollTo(0,1e5)})()")
   await expect(choix).to_be_in_viewport(); await expect(page.get_by_role('button',name=re.compile('^Écran (suivant|précédent)'))).to_have_count(0); await expect(page.get_by_role('combobox')).to_have_count(0)
   await page.screenshot(path=str(OUT/f'{largeur}-apercu-selecteur-colle.png'))
   await choix.get_by_role('button',name='Qui est où',exact=True).click(); await expect(page.frame_locator('iframe[title="Aperçu de l’écran Qui est où – Atelier"]').get_by_role('heading',name='Qui est où – Atelier',exact=True,level=1)).to_be_visible(); await expect(pieces).to_have_attribute('aria-pressed','false')
   await pieces.click(); await expect(pieces).to_have_attribute('aria-pressed','true')
   await expect(page.frame_locator('iframe[title="Aperçu de l’écran Menuiserie"]').get_by_role('heading',name='Menuiserie',exact=True)).to_be_visible()
   assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth'); await ctx.close()
  print('check 7 ok: aperçu à 1366 et 390 px — sélecteur à deux choix (« Écran des pièces / Qui est où ») collé en haut après défilement, sans liste ni flèches ; mêmes badges et chaîne ; bouton « Terminer – Peinture » désactivé mais lisible')

  # 6. Réglage contraire par poste : thème sombre choisi dans Comptes écran.
  ctx=await browser.new_context(viewport={'width':1280,'height':800}); page=await ctx.new_page(); await page.clock.install(); await page.goto(lien['Peinture 1'])
  await expect(page.locator('.ae-badge').first).to_be_visible(); assert await page.evaluate("!document.documentElement.classList.contains('dark')")
  await post(admin,'editScreenAccount',{'action':'reglages','poste':postes['Peinture 1'],'taille':'automatique','theme':'sombre'})
  await page.clock.fast_forward(61_000); await page.wait_for_function("document.documentElement.classList.contains('dark')")
  await page.get_by_role('group',name='Pièces affichées').get_by_role('button',name='Tout',exact=True).click(); await expect(page.locator('.ae-badge[data-etat=termine]')).to_be_visible()
  await contrastes(page,'thème sombre du poste'); await page.screenshot(path=str(OUT/'1280x800-theme-sombre-poste.png'))
  print('check 8 ok: thème « Sombre » réglé pour le poste → l’écran bascule en moins d’une minute, sans déconnexion ; contrastes AA')
  await browser.close()
asyncio.run(main())
