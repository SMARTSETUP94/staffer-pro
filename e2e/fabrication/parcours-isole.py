import asyncio,json,time
from pathlib import Path
from playwright.async_api import async_playwright,expect
BASE='http://127.0.0.1:8081'
OUT=Path('/tmp/browser/fabrication-isolee/screenshots')
OUT.mkdir(parents=True,exist_ok=True)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  errors=[];blocked=[]
  contexts=[];pages=[]
  for i in range(2):
   context=await browser.new_context(viewport={'width':1920,'height':1080})
   async def guard(route):
    if route.request.url.startswith(BASE) or route.request.url.startswith(('data:','blob:','chrome-extension:','chrome:')): await route.continue_()
    else: blocked.append(route.request.url);await route.abort()
   await context.route('**/*',guard)
   page=await context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
   contexts.append(context);pages.append(page)
  fixture=await (await contexts[0].request.get(BASE+'/__recette/fixture')).json()
  async def post(page,name,data):
   return await page.evaluate('''async ({name,data})=>{const r=await fetch('/__recette/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});if(!r.ok)throw new Error(await r.text());return r.json();}''',{'name':name,'data':data})
  a,b=pages
  for i,page in enumerate(pages):
   await page.goto(BASE,wait_until='networkidle')
   await page.get_by_role('textbox',name='Appairage').fill(fixture['postes'][i]['ticket'])
   await page.get_by_role('button',name='Connecter ce poste').click()
   await expect(page.get_by_role('button',name='Ouvrir 02A')).to_be_visible(timeout=30000)
   await expect(page.get_by_role('button',name='Terminer – Peinture · 02A')).to_be_enabled()
   cookies=await contexts[i].cookies(BASE)
   cookie=next(c for c in cookies if c['name']=='setup_atelier_session')
   assert cookie['httpOnly'] and cookie['expires']>time.time()+29*86400
   print('Appairage confirmé',fixture['postes'][i]['libelle'],'cookie HttpOnly 30 jours')
  # Session persists after full page navigation, unlike a component-only mock.
  await b.reload(wait_until='domcontentloaded')
  await expect(b.get_by_role('button',name='Terminer – Peinture · 02A')).to_be_enabled()
  assert await a.locator('.ae-chantier').count()==2
  assert await a.locator('.ae-piece').count()==5
  await a.screenshot(path=str(OUT/'liste-1920.png'))
  await a.get_by_role('button',name='Ouvrir 02A').click()
  await expect(a.locator('iframe[title="02A-plan-fictif.pdf"]')).to_be_visible()
  pdf_url=await a.locator('iframe').get_attribute('src')
  pdf=await contexts[0].request.get(BASE+pdf_url)
  assert pdf.status==200 and (await pdf.body()).startswith(b'%PDF-')
  await a.wait_for_timeout(1800)
  await a.screenshot(path=str(OUT/'fiche-1920.png'))
  await a.get_by_role('button',name='Problème → BE',exact=True).click()
  await a.get_by_role('button',name='Cote à vérifier',exact=True).click()
  await a.get_by_role('textbox',name='Précision du problème').fill('Recette fictive : confirmer la cote 1200 mm avant peinture.')
  await expect(a.get_by_role('button',name='Cote à vérifier',exact=True)).to_have_attribute('aria-pressed','true')
  await a.wait_for_timeout(350)
  await a.screenshot(path=str(OUT/'probleme-1920.png'))
  await a.get_by_role('button',name='Transmettre au BE').click()
  await expect(a.get_by_text('Signalement transmis au bureau d’études',exact=True)).to_be_visible()
  await a.get_by_role('button',name='Pièces',exact=True).click()
  # Actual simultaneous browser requests gated on both arrivals at the local server.
  await post(a,'race',{})
  await asyncio.gather(a.get_by_role('button',name='Terminer – Peinture · 02A').click(),b.get_by_role('button',name='Terminer – Peinture · 02A').click())
  await expect(a.get_by_role('button',name='Ouvrir 02A')).to_have_count(0)
  await expect(b.get_by_role('button',name='Ouvrir 02A')).to_have_count(0)
  evidence=await post(a,'evidence',{})
  results=[r for r in evidence['mutations'] if r['piece']==fixture['piece']]
  assert len(results)==2 and sum(not r['deja_termine'] for r in results)==1
  winner=next(r for r in results if not r['deja_termine'])['par']
  assert all(r['par']==winner for r in results)
  winning_page=a if winner=='Peinture 2' else b
  losing_page=b if winner=='Peinture 2' else a
  await expect(losing_page.get_by_text('Peinture : déjà terminé par '+winner,exact=True)).to_be_visible()
  await expect(losing_page.get_by_text('En direct : 02A terminé sur '+winner,exact=True)).to_be_visible()
  await winning_page.get_by_role('button',name='Annuler').click()
  await expect(a.get_by_role('button',name='Ouvrir 02A')).to_be_visible()
  await expect(b.get_by_role('button',name='Ouvrir 02A')).to_be_visible()
  print('Validation simultanée : gagnant',winner,'; perdant et relais local confirmés ; annulation dans 6 s relue sur les deux écrans')
  # Separate completion: undo disappears after the six-second window.
  await a.get_by_role('button',name='Terminer – Peinture · 03A').click()
  await expect(b.get_by_text('En direct : 03A terminé sur Peinture 2',exact=True)).to_be_visible()
  await expect(a.get_by_role('button',name='Annuler')).to_be_visible()
  await expect(a.get_by_role('button',name='Annuler')).to_have_count(0,timeout=10000)
  await b.get_by_role('button',name='Tout',exact=True).click()
  await b.get_by_role('button',name='Ouvrir 03A').click()
  await expect(b.get_by_text('par Peinture 2',exact=False).first).to_be_visible()
  print('Délai 6 s écoulé ; état terminé et auteur relus sur Peinture 1')
  # Real bureau components read the same disposable PostgreSQL via bureau RPCs.
  office=await browser.new_context(viewport={'width':1366,'height':1080})
  await office.route('**/*',guard)
  bureau=await office.new_page();bureau.on('pageerror',lambda e:errors.append(str(e)))
  await bureau.goto(BASE+'/bureau',wait_until='networkidle')
  await bureau.get_by_role('button',name='Déplier Modules arrondis').click()
  await expect(bureau.get_by_role('button',name='03A Peinture terminé',exact=True)).to_be_visible()
  await bureau.screenshot(path=str(OUT/'bureau-1366.png'))
  await bureau.get_by_role('button',name='Plans et notes 02A',exact=True).click()
  await bureau.get_by_role('tab',name='Signalements').click()
  await expect(bureau.get_by_text('Recette fictive : confirmer la cote 1200 mm avant peinture.',exact=True)).to_be_visible()
  await expect(bureau.get_by_text('Non traité',exact=False)).to_be_visible()
  await bureau.screenshot(path=str(OUT/'bureau-signalement-preuve.png'))
  print('Signalement relu côté bureau sur la même base jetable')
  # Revocation uses admin SQL and normal 15s control/doorbell, no browser-side forced state.
  start=time.monotonic()
  await post(b,'revoke',{'poste':fixture['postes'][0]['id']})
  await expect(a.get_by_role('textbox',name='Appairage')).to_be_visible(timeout=16000)
  await expect(a.get_by_text('Poste désactivé, métier retiré ou session révoquée.',exact=True)).to_be_visible()
  elapsed=time.monotonic()-start
  assert elapsed<=15.5
  await a.screenshot(path=str(OUT/'revocation-preuve.png'))
  await expect(b.get_by_text('par Peinture 2',exact=False).first).to_be_visible()
  print('Révocation observée après',round(elapsed,2),'s ; second poste toujours actif')
  evidence=await post(b,'evidence',{})
  done=[r for r in evidence['validations'] if r['piece_id']==fixture['piece'] and r['evenement']=='termine' and r['acteur_libelle'].startswith('Peinture')]
  undone=[r for r in evidence['validations'] if r['piece_id']==fixture['piece'] and r['evenement']=='annule']
  assert len(done)==1 and len(undone)==1
  assert len(evidence['signals'])==1
  assert not errors,errors
  assert not blocked,blocked
  summary={'winner':winner,'revocation_seconds':round(elapsed,2),'errors':errors,'nonlocal_requests':blocked,'evidence':evidence,'pdf_bytes':len(await pdf.body()),'screenshots':{'liste':[1920,1080],'fiche':[1920,1080],'probleme':[1920,1080],'bureau':[1366,1080]},'transport':'SSE local, Cloud non exercé','concurrency':'Deux requêtes HTTP simultanées, exécution SQL sérialisée par PGlite (pas deux connexions PostgreSQL)'}
  Path('/tmp/browser/fabrication-isolee/resultats.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2))
  await browser.close()
asyncio.run(main())
