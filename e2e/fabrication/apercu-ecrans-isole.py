# Aperçu des écrans + champ d'appairage sur le banc fictif local (base en mémoire). Redémarrer le banc avant chaque exécution.
import asyncio, re
from pathlib import Path
from playwright.async_api import async_playwright, expect
OUT=Path('/tmp/browser/apercu-ecrans'); BASE='http://127.0.0.1:8081'
async def evidence(page): return await (await page.request.post(BASE+'/__recette/evidence',headers={'Origin':BASE,'Content-Type':'application/json'},data='{}')).json()
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  # Un chef du jour fictif en Peinture, comme le poserait le Planning atelier du bureau.
  prep=await browser.new_context()
  for corps in ('{"action":"ajouter"}','{"action":"chef","chef":true}'):
   r=await prep.request.post(BASE+'/__recette/planning-affectation',headers={'Origin':BASE,'Content-Type':'application/json'},data=corps); assert r.ok,await r.text()
  await prep.close()
  for largeur,hauteur in ((1366,768),(390,844)):
   context=await browser.new_context(viewport={'width':largeur,'height':hauteur})
   page=await context.new_page();errors=[];ecritures=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.on('request',lambda r:ecritures.append(r.url) if re.search(r'/(mutateScreen|pairScreen|uploadScreenPhoto)$',r.url) else None)
   try:
    await page.goto(BASE+'/apercu-ecrans?ecran=peinture')
    avant=await evidence(page)
    await expect(page.get_by_role('heading',name='Aperçu des écrans',exact=True)).to_be_visible()
    await expect(page.get_by_role('combobox',name='Écran à afficher')).to_contain_text('Peinture')
    cadre=page.frame_locator('iframe[title="Aperçu de l’écran Peinture"]')
    await expect(cadre.get_by_role('status').filter(has_text='Aperçu — lecture seule')).to_be_visible()
    await expect(cadre.get_by_role('heading',name='Peinture',exact=True)).to_be_visible()
    await expect(cadre.get_by_role('button',name=re.compile('REC-6001'))).to_be_visible()
    terminer=cadre.get_by_role('button',name=re.compile('^Terminer '))
    await expect(terminer.first).to_be_visible(); await expect(terminer.first).to_be_disabled()
    boite=await page.locator('iframe').bounding_box(); interne=await page.frames[1].evaluate('[innerWidth,innerHeight]')
    assert interne==[1920,1080],interne
    assert abs(boite['width']/boite['height']-16/9)<0.02,boite
    assert boite['width']<=largeur and await page.evaluate('document.documentElement.scrollWidth<=innerWidth'),'débordement'
    print(f'check 1 ok ({largeur}px): cadre 16:9 {round(boite["width"])}×{round(boite["height"])}, écran interne 1920×1080, bandeau lecture seule, Terminer désactivé')
    await page.screenshot(path=str(OUT/f'apercu-objets-{largeur}.png'))
    await cadre.get_by_role('button',name=re.compile('^Ouvrir ')).first.click()
    await expect(cadre.get_by_role('button',name='Terminer – Peinture',exact=True)).to_be_disabled()
    await expect(cadre.get_by_role('button',name='Problème → BE')).to_be_disabled()
    await expect(cadre.get_by_label('Photo atelier')).to_be_disabled()
    print(f'check 2 ok ({largeur}px): fiche — Terminer, Photo et Problème → BE visibles mais désactivés')
    await page.screenshot(path=str(OUT/f'apercu-fiche-{largeur}.png'))
    await cadre.get_by_role('button',name='Planning',exact=True).click()
    await expect(cadre.get_by_role('region',name='Planning des personnes atelier').locator('.ae-pl-row').first).to_be_visible()
    await expect(cadre.locator('.ae-pl-chef').first).to_be_visible()
    print(f'check 3 ok ({largeur}px): onglet Planning, badge chef présent')
    await page.screenshot(path=str(OUT/f'apercu-planning-{largeur}.png'))
    await page.get_by_role('combobox',name='Écran à afficher').click()
    options=await page.get_by_role('option').all_text_contents()
    assert options==['Numérique','Métallerie','Menuiserie','Peinture','Impression UV','Tapisserie','Qui est où – Atelier'],options
    await page.get_by_role('option',name='Qui est où – Atelier').click()
    atelier=page.frame_locator('iframe[title="Aperçu de l’écran Qui est où – Atelier"]')
    await expect(atelier.get_by_role('heading',name='Qui est où – Atelier',exact=True,level=1)).to_be_visible()
    await expect(atelier.get_by_role('heading',level=1)).to_have_count(1)  # « Peinture » ne reste qu'en tête de groupe du planning
    await expect(atelier.get_by_role('button',name='Ce métier')).to_have_count(0)
    await expect(atelier.get_by_role('button',name='Tout l’atelier')).to_have_count(0)
    await expect(atelier.get_by_role('button',name='Objets',exact=True)).to_have_count(0)
    assert await atelier.locator('header.ae-header').evaluate('e=>e.classList.contains("bg-primary")'),'bandeau non neutre'
    await expect(atelier.get_by_role('region',name='Planning des personnes atelier').locator('.ae-pl-row').first).to_be_visible()
    await expect(atelier.get_by_role('status').filter(has_text='Aperçu — lecture seule')).to_be_visible()
    print(f'check 4 ok ({largeur}px): sélecteur à 7 choix, bandeau neutre « Qui est où – Atelier », sans « Ce métier » ni onglets')
    await page.screenshot(path=str(OUT/f'apercu-qui-est-ou-{largeur}.png'))
    apres=await evidence(page)
    assert apres['ecritures']==avant['ecritures'],(avant['ecritures'],apres['ecritures'])
    assert apres['apercuLectures']>avant['apercuLectures'] and ecritures==[],ecritures
    assert await context.cookies()==[],'cookie de poste créé'
    print(f'check 5 ok ({largeur}px): aucune écriture (journal, sessions, signalements inchangés), aucun cookie de poste')
    # Champ d'appairage
    await page.goto(BASE+'/')
    champ=page.get_by_label('Code ou lien d’appairage',exact=True)
    await expect(champ).to_be_visible()
    attributs=await champ.evaluate('e=>[e.type,e.name,e.autocomplete,e.getAttribute("autocorrect"),e.getAttribute("autocapitalize"),e.getAttribute("spellcheck"),e.hasAttribute("data-1p-ignore"),e.getAttribute("data-lpignore")]')
    assert attributs==['text','code-appairage','off','off','off','false',True,'true'],attributs
    await expect(page.locator('input[type=password]')).to_have_count(0)
    await champ.fill('MotDePasse-Fictif!2026')
    await expect(page.get_by_role('button',name='Connecter ce poste')).to_be_disabled()
    assert ecritures==[],'saisie invalide envoyée'
    print(f'check 6 ok ({largeur}px): champ texte « code-appairage », aucun champ mot de passe, saisie invalide jamais envoyée')
    await page.screenshot(path=str(OUT/f'appairage-{largeur}.png'))
    fixture=await (await page.request.get(BASE+'/__recette/fixture')).json()
    await champ.fill(f'https://exemple.test/atelier-ecran#appairage={fixture["postes"][0 if largeur==1366 else 1]["ticket"]}')
    await page.get_by_role('button',name='Connecter ce poste').click()
    await expect(page.get_by_role('heading',name='Peinture',exact=True)).to_be_visible()
    await expect(page.get_by_text('Aperçu — lecture seule')).to_have_count(0)
    print(f'check 7 ok ({largeur}px): le lien complet collé appaire le poste ; pas de bandeau aperçu sur un vrai poste')
    assert errors==[],errors
   except Exception:
    print('URL',page.url);print(await page.locator('body').aria_snapshot())
    for f in page.frames[1:]: print('CADRE',f.url);print(await f.locator('body').aria_snapshot())
    await page.screenshot(path=str(OUT/'failure.png'));raise
   await context.close()
  await browser.close()
asyncio.run(main())
