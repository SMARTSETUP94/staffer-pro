# Tous les métiers sur chaque tablette : onglets de métiers, onglet « Tous », deux tablettes sur le même lien, journal, aperçu.
# Banc fictif local (base en mémoire), à redémarrer avant chaque exécution.
import asyncio, json, re
from pathlib import Path
from playwright.async_api import async_playwright, expect
OUT=Path('/tmp/browser/tous-metiers'); BASE='http://127.0.0.1:8081'; H={'Origin':BASE,'Content-Type':'application/json'}
METIERS=['Numérique','Métallerie','Menuiserie','Peinture','Impression UV','Tapisserie']
async def post(ctx,nom,corps):
 r=await ctx.request.post(f'{BASE}/__recette/{nom}',headers=H,data=json.dumps(corps)); assert r.ok,await r.text(); return await r.json()
def onglets(page): return page.get_by_role('navigation',name='Métier affiché')
def onglet(page,nom): return onglets(page).get_by_role('button',name=re.compile('^'+nom))
def zone(page): return page.get_by_role('region',name='Pièces du chantier')
def carte(page,code): return zone(page).locator('article').filter(has_text=code)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True); erreurs=[]
  admin=await browser.new_context()
  postes={x['libelle']:x for x in (await post(admin,'listScreenAccounts',{}))['postes']}
  poste=postes['Peinture 1']; assert poste['metier_ids']==[3]
  await post(admin,'editScreenAccount',{'action':'reglages','poste':poste['id'],'taille':'automatique','theme':'clair','metierDefaut':3})
  lien=f"{BASE}/atelier-ecran/l/{(await post(admin,'editScreenAccount',{'action':'lien','poste':poste['id']}))['jeton']}"
  async def tablette(largeur,hauteur):
   ctx=await browser.new_context(viewport={'width':largeur,'height':hauteur}); page=await ctx.new_page()
   page.on('pageerror',lambda e:erreurs.append(str(e))); await page.goto(lien); return ctx,page
  ctxA,a=await tablette(1920,1080); ctxB,b=await tablette(1280,800)

  # 1. Même lien, poste « Peinture » : les six métiers et « Tous » sont proposés ; premier affichage = métier par défaut.
  for page in (a,b):
   await expect(page.get_by_role('heading',name='Peinture',exact=True)).to_be_visible()
   for nom in METIERS: await expect(onglet(page,nom)).to_be_visible()
   await expect(onglet(page,'Tous')).to_be_visible()
   await expect(onglet(page,'Peinture')).to_have_attribute('aria-pressed','true')
  print('check 1 ok : six onglets de métiers + « Tous » sur un poste Peinture, ouverture sur le métier par défaut')

  # 2. Tablette A passe en Menuiserie ; la tablette B ne bouge pas.
  await onglet(a,'Menuiserie').click()
  await expect(a.get_by_role('heading',name='Menuiserie',exact=True)).to_be_visible()
  await expect(carte(a,'06A').locator('.ae-badge')).to_contain_text('À FAIRE')
  await expect(carte(a,'06A').locator('.ae-metier-ligne')).to_have_text('Menuiserie')
  await expect(b.get_by_role('heading',name='Peinture',exact=True)).to_be_visible()
  await expect(onglet(b,'Peinture')).to_have_attribute('aria-pressed','true')
  await a.screenshot(path=str(OUT/'tablette-a-menuiserie-1920.png'))
  print('check 2 ok : A en Menuiserie, B reste en Peinture')

  # 3. Une validation sur chacune, chacune dans son métier.
  await carte(a,'06A').get_by_role('button',name='Terminer – Menuiserie · 06A').click()
  await expect(a.get_by_role('status')).to_contain_text('Terminé ✓ · Menuiserie · Peinture 1')
  await carte(b,'02A').get_by_role('button',name='Terminer – Peinture · 02A').click()
  await expect(b.get_by_role('status')).to_contain_text('Terminé ✓ · Peinture · Peinture 1')
  await b.screenshot(path=str(OUT/'tablette-b-peinture-1280.png'))
  journal=[(v['code_piece'],v['metier_id'],v['acteur_libelle'],v['evenement']) for v in (await post(admin,'evidence',{}))['validations'] if v['acteur_libelle']=='Peinture 1']
  assert journal==[('06A',1,'Peinture 1','termine'),('02A',3,'Peinture 1','termine')],journal
  print('check 3 ok : journal =',journal)

  # 4. Le choix de métier est propre à la tablette et survit au rechargement.
  await a.reload()
  await expect(a.get_by_role('heading',name='Menuiserie',exact=True)).to_be_visible()
  await expect(onglet(a,'Menuiserie')).to_have_attribute('aria-pressed','true')
  await expect(b.get_by_role('heading',name='Peinture',exact=True)).to_be_visible()
  print('check 4 ok : A rechargée reste en Menuiserie, B en Peinture')

  # 5. Onglet « Tous » sur B : état de chaque métier, aucune validation directe, pastille + confirmation.
  await onglet(b,'Tous').click()
  await expect(b.get_by_role('heading',name='Tous les métiers',exact=True)).to_be_visible()
  # À 1280×800 les quatre pièces à faire tiennent sur deux pages : 06A est sur la seconde.
  await b.get_by_role('button',name='Page suivante').click(); await expect(b.get_by_label('Page des pièces')).to_have_text('Page 2/2')
  c06=carte(b,'06A')
  try: await expect(c06).to_be_visible()
  except AssertionError: print(await b.locator('body').aria_snapshot()); await b.screenshot(path=str(OUT/'failure.png')); raise
  await expect(zone(b).get_by_role('button',name=re.compile('^Terminer –'))).to_have_count(0)
  await expect(c06.get_by_role('button',name='Menuiserie : terminé')).to_be_visible()
  await expect(c06.locator('.ae-badge')).to_contain_text('À FAIRE')
  await b.screenshot(path=str(OUT/'tablette-b-tous-1280.png'))
  await c06.get_by_role('button',name='Menuiserie : terminé').click()
  await expect(b.get_by_role('status')).to_contain_text('Menuiserie : terminé · par Peinture 1')
  await c06.get_by_role('button',name='Peinture : à faire — valider').click()
  dialogue=b.get_by_role('dialog',name='Terminer – Peinture ?')
  await expect(dialogue).to_contain_text('Vous validez 06A'); await expect(dialogue).to_contain_text('pour le métier Peinture')
  await b.screenshot(path=str(OUT/'tablette-b-confirmation-1280.png'))
  avant=len((await post(admin,'evidence',{}))['validations'])
  await dialogue.get_by_role('button',name='Annuler').click(); await expect(dialogue).to_have_count(0)
  assert len((await post(admin,'evidence',{}))['validations'])==avant
  await c06.get_by_role('button',name='Peinture : à faire — valider').click()
  await b.get_by_role('dialog',name='Terminer – Peinture ?').get_by_role('button',name='Terminer – Peinture').click()
  await expect(b.get_by_role('status')).to_contain_text('Terminé ✓ · Peinture · Peinture 1')
  dernier=(await post(admin,'evidence',{}))['validations'][-1]
  assert (dernier['code_piece'],dernier['metier_id'],dernier['acteur_libelle'])==('06A',3,'Peinture 1'),dernier
  # A (Menuiserie) n'a pas changé d'onglet ; la pièce validée en Peinture par B y est toujours « terminée » pour la Menuiserie.
  await expect(a.get_by_role('heading',name='Menuiserie',exact=True)).to_be_visible()
  print('check 5 ok : « Tous » — pastilles, confirmation qui rappelle le métier, annulation sans écriture, journal 06A/Peinture')

  # 6. Téléphone 390 px : onglets collés en haut pendant le défilement, cibles ≥ 48 px, « Tous » utilisable.
  ctxC=await browser.new_context(viewport={'width':390,'height':844},color_scheme='dark'); c=await ctxC.new_page(); c.on('pageerror',lambda e:erreurs.append(str(e)))
  await c.goto(lien); await expect(c.get_by_role('heading',name='Peinture',exact=True)).to_be_visible()
  await expect(onglet(c,'Peinture')).to_be_visible()
  hauteurs=await onglets(c).locator('button').evaluate_all('els=>els.map(e=>e.getBoundingClientRect().height)'); assert len(hauteurs)==7 and min(hauteurs)>=48,hauteurs
  await c.screenshot(path=str(OUT/'telephone-peinture-390.png'))
  await onglet(c,'Tous').scroll_into_view_if_needed(); await onglet(c,'Tous').click()
  await expect(c.get_by_role('heading',name='Tous les métiers',exact=True)).to_be_visible()
  await expect(zone(c).locator('article').first).to_be_visible()
  await c.evaluate("(document.scrollingElement||document.documentElement).scrollTo(0,600);document.querySelectorAll('.ae-work,.ae-ob-zone,.atelier-ecran').forEach(e=>e.scrollTo(0,600))")
  haut=await onglets(c).evaluate('e=>e.getBoundingClientRect().top'); assert 0<=haut<200,haut
  await expect(c.get_by_role('heading',name='Tous les métiers',exact=True)).to_be_in_viewport()
  pastilles=await zone(c).locator('.ae-chaine-action .ae-pastille').evaluate_all('els=>els.map(e=>e.getBoundingClientRect().height)'); assert pastilles and min(pastilles)>=56,pastilles
  assert await c.evaluate("!document.documentElement.classList.contains('dark')")
  await c.screenshot(path=str(OUT/'telephone-tous-390.png'))
  print('check 6 ok : 390 px — bandeau et onglets collés en haut, pastilles ≥ 56 px, thème clair')

  # 7. Aperçu du bureau : mêmes onglets, « Tous » compris, lecture seule.
  ctxD=await browser.new_context(viewport={'width':1920,'height':1080}); d=await ctxD.new_page(); d.on('pageerror',lambda e:erreurs.append(str(e)))
  ecrit=(await post(admin,'evidence',{}))['ecritures']
  await d.goto(BASE+'/apercu-ecran-cadre?metier=3')
  await expect(d.get_by_role('heading',name='Peinture',exact=True)).to_be_visible(); await expect(d.get_by_text('Aperçu — lecture seule')).to_be_visible()
  for nom in METIERS+['Tous']: await expect(onglet(d,nom)).to_be_visible()
  await onglet(d,'Métallerie').click(); await expect(d.get_by_role('heading',name='Métallerie',exact=True)).to_be_visible()
  await expect(zone(d).get_by_role('button',name=re.compile('^Terminer – Métallerie')).first).to_be_disabled()
  await onglet(d,'Tous').click(); await expect(d.get_by_role('heading',name='Tous les métiers',exact=True)).to_be_visible()
  await expect(zone(d).get_by_role('button',name=re.compile('à faire — valider$')).first).to_be_disabled()
  await d.screenshot(path=str(OUT/'apercu-tous-1920.png'))
  assert (await post(admin,'evidence',{}))['ecritures']==ecrit
  print('check 7 ok : aperçu identique (onglets + « Tous »), boutons inactifs, aucune écriture')

  # 8. Comptes écran : métier par défaut du poste.
  ctxE=await browser.new_context(viewport={'width':1366,'height':900}); e=await ctxE.new_page(); await e.goto(BASE+'/comptes-ecran')
  await expect(e.get_by_role('combobox',name='Métier par défaut Peinture 1')).to_have_text('Peinture')
  await expect(e.get_by_role('combobox',name='Métier par défaut Peinture 2')).to_have_text('Aucun')
  await e.get_by_role('combobox',name='Métier par défaut Peinture 1').scroll_into_view_if_needed(); await e.screenshot(path=str(OUT/'comptes-metier-defaut-1366.png'))
  print('check 8 ok : réglage « Métier par défaut » dans Comptes écran')
  assert erreurs==[],erreurs
  await browser.close()
asyncio.run(main())
