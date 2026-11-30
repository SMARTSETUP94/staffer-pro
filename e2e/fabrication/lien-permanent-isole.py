# Lien permanent des écrans sur le banc fictif local (base en mémoire). Redémarrer le banc avant chaque exécution.
import asyncio, re, time
from pathlib import Path
from playwright.async_api import async_playwright, expect
OUT=Path('/tmp/browser/lien-permanent'); BASE='http://127.0.0.1:8081'
H={'Origin':BASE,'Content-Type':'application/json'}
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  bureau=await browser.new_context(viewport={'width':1366,'height':768}); admin=await bureau.new_page(); errors=[]
  admin.on('pageerror',lambda e:errors.append(str(e)))
  ecrans=[]
  try:
   fixture=await (await bureau.request.get(BASE+'/__recette/fixture')).json(); nom=fixture['postes'][0]['libelle']; poste_id=fixture['postes'][0]['id']
   await admin.goto(BASE+'/comptes-ecran')
   bloc=admin.get_by_role('region',name=f'Lien permanent {nom}',exact=True)
   await expect(bloc.get_by_text('Aucun lien créé pour l’instant.')).to_be_visible()
   await expect(bloc.get_by_text('Toute personne qui a ce lien voit l’écran et peut valider des pièces. Ne le partagez qu’avec l’atelier. Régénérez-le en cas de doute.')).to_be_visible()
   await expect(bloc.get_by_role('button',name='Copier le lien')).to_be_disabled()
   await expect(admin.get_by_role('button',name='Appairer par QR code').first).to_be_visible()
   await bloc.get_by_role('button',name='Créer le lien').click()
   url=await bloc.get_by_test_id('lien-permanent-url').inner_text()
   assert re.fullmatch(re.escape(BASE)+r'/atelier-ecran/l/[0-9a-f]{64}',url),'format du lien'
   await expect(bloc.get_by_role('button',name='Copier le lien')).to_be_enabled()
   print('check 1 ok: lien créé au format /atelier-ecran/l/<64 hex>, avertissement affiché, QR code conservé en second')
   await bloc.screenshot(path=str(OUT/'bloc-lien-1366.png'))

   # Deux navigateurs ouvrent le même lien, sans aucune saisie.
   for largeur,hauteur in ((1366,768),(390,844)):
    c=await browser.new_context(viewport={'width':largeur,'height':hauteur}); pg=await c.new_page(); pg.on('pageerror',lambda e:errors.append(str(e)))
    await pg.goto(url)
    await expect(pg.get_by_role('heading',name='Peinture',exact=True)).to_be_visible()
    # Téléphone : les chantiers sont dans une liste déroulante.
    if largeur<=700: await expect(pg.get_by_role('combobox',name='Chantier')).to_contain_text('REC-6001')
    else: await expect(pg.get_by_role('button',name=re.compile('REC-6001'))).to_be_visible()
    await expect(pg.get_by_label('Code ou lien d’appairage')).to_have_count(0)
    await expect(pg.get_by_text('En direct').first).to_be_visible()
    await pg.screenshot(path=str(OUT/f'ecran-par-lien-{largeur}.png')); ecrans.append(pg)
   print('check 2 ok: le lien ouvre directement l’écran Peinture à 1366 et 390 px, sans champ de saisie')
   await ecrans[0].reload()
   await expect(ecrans[0].get_by_role('heading',name='Peinture',exact=True)).to_be_visible()
   journal=await (await bureau.request.post(BASE+'/__recette/journal-liens',headers=H,data='{}')).json()
   assert len(journal)==2 and all(j['par_lien'] and j['poste']==nom and j['navigateur'] and 'Chrome' in j['navigateur'] for j in journal),journal
   assert url.rsplit('/',1)[1] not in str(journal)
   print(f'check 3 ok: rechargement sans nouvelle session ; journal = 2 ouvertures ({journal[0]["navigateur"]}), sans le jeton')
   # Une pièce se valide comme sur un poste appairé.
   await ecrans[0].get_by_role('button',name=re.compile('^Terminer ')).first.click()
   await expect(ecrans[0].get_by_text(re.compile('Terminé ✓'))).to_be_visible()
   print('check 4 ok: validation d’une pièce depuis l’écran ouvert par lien')

   # Choix d'affichage propres à chaque tablette ; données partagées synchronisées.
   a,b=ecrans
   await b.reload(); await expect(b.get_by_role('combobox',name='Chantier').locator('option:checked')).to_contain_text('REC-6001')
   await a.get_by_role('button',name='Tout',exact=True).click()
   await a.get_by_role('button',name=re.compile('REC-6002')).click()
   await expect(a.get_by_role('button',name=re.compile('REC-6002'))).to_have_attribute('aria-pressed','true')
   await expect(b.get_by_role('combobox',name='Chantier').locator('option:checked')).to_contain_text('REC-6001')
   await expect(b.get_by_role('button',name='À faire',exact=True)).to_have_attribute('aria-pressed','true')
   await a.reload()
   await expect(a.get_by_role('button',name=re.compile('REC-6002'))).to_have_attribute('aria-pressed','true')
   await expect(a.get_by_role('button',name='Tout',exact=True)).to_have_attribute('aria-pressed','true')
   await expect(b.get_by_role('combobox',name='Chantier').locator('option:checked')).to_contain_text('REC-6001')
   print('check 4b ok: chantier REC-6002 et filtre Tout choisis sur la tablette A, gardés après rechargement ; tablette B inchangée (REC-6001, À faire)')
   await a.get_by_role('button',name='Planning',exact=True).click()
   await a.get_by_role('button',name='Tout l’atelier',exact=True).click()
   await a.reload()
   await expect(a.get_by_role('heading',name='Qui est où – Atelier',exact=True)).to_be_visible()
   await expect(b.get_by_role('button',name='Objets',exact=True)).to_have_attribute('aria-pressed','true')
   await a.get_by_role('button',name='Ce métier',exact=True).click(); await a.get_by_role('button',name='Objets',exact=True).click()
   print('check 4c ok: onglet Planning et « Tout l’atelier » gardés sur A après rechargement ; B reste sur Objets')
   # Donnée partagée : une pièce validée sur A apparaît sur B, qui garde son propre chantier.
   # B est un téléphone : ses chantiers sont dans une liste déroulante, avec le nombre de pièces à faire.
   option=b.get_by_role('combobox',name='Chantier').locator('option').filter(has_text='REC-6002'); avant=await option.text_content()
   await a.get_by_role('button',name=re.compile('^Terminer ')).first.click()
   await expect(a.get_by_text(re.compile('Terminé ✓'))).to_be_visible()
   assert '3 à faire' in avant,avant
   await expect(option).to_contain_text('2 à faire')
   await expect(b.get_by_role('combobox',name='Chantier').locator('option:checked')).to_contain_text('REC-6001')
   await a.screenshot(path=str(OUT/'tablette-A-1366.png')); await b.screenshot(path=str(OUT/'tablette-B-390.png'))
   memoire=await a.evaluate("Object.entries(localStorage).filter(([k])=>k.startsWith('ae-affichage:')).map(([,v])=>v).join('')")
   assert 'affaire' in memoire and url.rsplit('/',1)[1] not in memoire
   print('check 4d ok: pièce validée sur A (REC-6002) visible sur B sans que B change de chantier ; choix mémorisés dans le navigateur seulement')

   # Régénérer : l’ancien lien est coupé et les écrans reviennent à l’accueil.
   await admin.reload()
   bloc=admin.get_by_role('region',name=f'Lien permanent {nom}',exact=True)
   await expect(bloc.get_by_text(re.compile('2 sessions actives'))).to_be_visible()
   await expect(bloc.get_by_text('Le lien n’est affiché qu’au moment où il est créé. Pour le copier à nouveau, régénérez-le.')).to_be_visible()
   await bloc.get_by_text(re.compile('Dernières ouvertures')).click()
   await admin.screenshot(path=str(OUT/'comptes-ecran-1366.png'))
   await bloc.get_by_role('button',name='Régénérer le lien').click()
   dialogue=admin.get_by_role('dialog'); await expect(dialogue.get_by_text(re.compile('déconnectés en moins de 15 secondes'))).to_be_visible()
   debut=time.monotonic(); await dialogue.get_by_role('button',name='Régénérer le lien').click()
   for pg in ecrans:
    await expect(pg.get_by_label('Code ou lien d’appairage')).to_be_visible(timeout=15000)
    await expect(pg.get_by_text('REC-6001')).to_have_count(0)
   duree=time.monotonic()-debut; assert duree<15,duree
   await ecrans[1].screenshot(path=str(OUT/'ecran-coupe-390.png'))
   nouveau=await bloc.get_by_test_id('lien-permanent-url').inner_text(); assert nouveau!=url
   await ecrans[0].goto(url)
   await expect(ecrans[0].get_by_role('alert')).to_have_text('Lien indisponible : il a été régénéré ou le poste est désactivé.')
   await ecrans[0].goto(nouveau); await expect(ecrans[0].get_by_role('heading',name='Peinture',exact=True)).to_be_visible()
   print(f'check 5 ok: régénération — écrans vidés et revenus à l’accueil en {duree:.1f} s, ancien lien refusé, nouveau lien valide')

   # Désactiver le poste coupe le lien ; le réactiver le rétablit.
   r=await bureau.request.post(BASE+'/__recette/editScreenAccount',headers=H,data='{"action":"revoquer","poste":"%s","desactiver":true}'%poste_id); assert r.ok
   await expect(ecrans[0].get_by_label('Code ou lien d’appairage')).to_be_visible(timeout=15000)
   await ecrans[0].goto(nouveau); await expect(ecrans[0].get_by_role('alert')).to_have_text('Lien indisponible : il a été régénéré ou le poste est désactivé.')
   await admin.reload(); await expect(admin.get_by_role('region',name=f'Lien permanent {nom}',exact=True).get_by_text('Poste désactivé : le lien est coupé.')).to_be_visible()
   r=await bureau.request.post(BASE+'/__recette/editScreenAccount',headers=H,data='{"action":"revoquer","poste":"%s","desactiver":false}'%poste_id); assert r.ok
   await ecrans[0].goto(nouveau); await expect(ecrans[0].get_by_role('heading',name='Peinture',exact=True)).to_be_visible()
   print('check 6 ok: poste désactivé = écran coupé et lien refusé ; poste réactivé = lien de nouveau valide')

   # Écran d’entrée « Qui est où – Atelier ».
   await admin.reload()
   entree=admin.get_by_role('region',name='Lien permanent Écran d’entrée',exact=True)
   await expect(entree.get_by_text('Toute personne qui a ce lien voit le planning de l’atelier.',exact=False)).to_be_visible()
   await entree.get_by_role('button',name='Créer le lien').click()
   lien_entree=await entree.get_by_test_id('lien-permanent-url').inner_text()
   await entree.get_by_role('button',name='QR code du lien').click()
   await expect(admin.get_by_role('img',name='QR code du lien permanent')).to_be_visible(); await admin.keyboard.press('Escape')
   for largeur,hauteur in ((1366,768),(390,844)):
    c=await browser.new_context(viewport={'width':largeur,'height':hauteur}); pg=await c.new_page(); pg.on('pageerror',lambda e:errors.append(str(e)))
    await pg.goto(lien_entree)
    await expect(pg.get_by_role('heading',name='Qui est où – Atelier',exact=True,level=2)).to_be_visible(); await expect(pg.get_by_role('heading',name='Qui est où – Atelier',exact=True,level=1)).to_be_visible()
    await expect(pg.get_by_role('region',name='Planning des personnes atelier')).to_be_visible()
    await expect(pg.get_by_role('button',name='Objets',exact=True)).to_have_count(0)
    await expect(pg.get_by_role('button',name=re.compile('^Terminer'))).to_have_count(0)
    await pg.screenshot(path=str(OUT/f'entree-par-lien-{largeur}.png'))
    for nom_fn,corps in (('readScreen','{"metier":3}'),('mutateScreen','{"action":"terminer","metier":3,"piece":"%s"}'%fixture['piece']),('readScreenEvents','{"metier":3,"depuis":"2026-01-01T00:00:00.000Z"}'),('readScreenReglages','{}')):
     refus=await c.request.post(f'{BASE}/__recette/{nom_fn}',headers=H,data=corps); assert refus.status==401,(nom_fn,refus.status)
    ok=await c.request.post(BASE+'/__recette/readScreenPlanning',headers=H,data='{"metier":3}'); assert ok.ok
    await c.close()
   print('check 7 ok: lien d’entrée — planning « Qui est où – Atelier » seul à 1366 et 390 px ; objets, événements et validation refusés par le serveur')

   # Page des comptes à 390 px.
   mobile=await browser.new_context(viewport={'width':390,'height':844}); m=await mobile.new_page(); m.on('pageerror',lambda e:errors.append(str(e)))
   await m.goto(BASE+'/comptes-ecran')
   await expect(m.get_by_role('region',name=f'Lien permanent {nom}',exact=True).get_by_role('button',name='Régénérer le lien')).to_be_visible()
   assert await m.evaluate('document.documentElement.scrollWidth<=innerWidth'),'débordement à 390 px'
   await m.screenshot(path=str(OUT/'comptes-ecran-390.png'))
   await m.get_by_role('region',name=f'Lien permanent {nom}',exact=True).screenshot(path=str(OUT/'bloc-lien-390.png'))
   print('check 8 ok: page Comptes écran à 390 px sans débordement')
   assert not errors,errors
   print('check 9 ok: aucune erreur de page')
  except Exception:
   for i,pg in enumerate([admin,*ecrans]):
    print('URL',re.sub(r'[0-9a-f]{64}','<jeton>',pg.url)); print(await pg.locator('body').aria_snapshot()); await pg.screenshot(path=str(OUT/f'failure-{i}.png'))
   raise
  finally:
   await browser.close()
asyncio.run(main())
