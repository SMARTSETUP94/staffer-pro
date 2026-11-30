# Réglage « Taille des cartes » par poste : Comptes écran → écran réel ouvert par lien permanent. Banc fictif, redémarré avant exécution.
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright, expect
OUT=Path('/tmp/browser/objets-densite'); BASE='http://127.0.0.1:8081'
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  ctx=await browser.new_context(viewport={'width':1366,'height':768}); admin=await ctx.new_page()
  await admin.goto(BASE+'/comptes-ecran')
  ligne=admin.locator('div.py-5').filter(has=admin.get_by_role('heading',name='Peinture 1',exact=True))
  choix=ligne.get_by_role('combobox',name='Taille des cartes Peinture 1')
  await expect(choix).to_contain_text('Automatique')
  await ligne.get_by_role('region',name='Lien permanent Peinture 1').get_by_role('button',name='Créer le lien').click()
  url=await ligne.get_by_test_id('lien-permanent-url').inner_text()
  tab=await browser.new_context(viewport={'width':1280,'height':800}); ecran=await tab.new_page(); await ecran.clock.install()
  await ecran.goto(url)
  zone=ecran.get_by_role('region',name='Pièces du chantier')
  await expect(zone.locator('article.ae-piece').first).to_be_visible()
  nb=await zone.locator('article').count(); assert nb<=6,nb
  print(f'check 1 ok: poste en automatique, {nb} pièces → grandes cartes sur l’écran réel')
  await choix.click(); options=await admin.get_by_role('option').all_text_contents(); assert options==['Automatique','Grande','Compacte'],options
  await admin.get_by_role('option',name='Compacte').click()
  await expect(admin.get_by_text('Taille des cartes enregistrée')).to_be_visible(); await expect(choix).to_contain_text('Compacte')
  await admin.screenshot(path=str(OUT/'comptes-ecran-taille-1366.png'))
  await ecran.clock.fast_forward(61_000)
  await expect(zone.locator('article.ae-ob-carte').first).to_be_visible(); await expect(zone.locator('article.ae-piece')).to_have_count(0)
  await expect(ecran.get_by_role('heading',name='Peinture',exact=True)).to_be_visible()
  print('check 2 ok: « Compacte » choisi dans Comptes écran → l’écran passe en tuiles en moins d’une minute, sans déconnexion')
  await ecran.screenshot(path=str(OUT/'ecran-reel-compacte-1280x800.png'))
  await choix.click(); await admin.get_by_role('option',name='Automatique').click(); await expect(choix).to_contain_text('Automatique')
  await ecran.clock.fast_forward(61_000); await expect(zone.locator('article.ae-piece').first).to_be_visible()
  print('check 3 ok: retour à « Automatique » → grandes cartes de nouveau')
  m=await browser.new_context(viewport={'width':390,'height':844}); mp=await m.new_page(); await mp.goto(BASE+'/comptes-ecran')
  await expect(mp.get_by_role('combobox',name='Taille des cartes Peinture 1')).to_be_visible()
  assert await mp.evaluate('document.documentElement.scrollWidth<=innerWidth'),'débordement à 390 px'
  await mp.screenshot(path=str(OUT/'comptes-ecran-taille-390.png')); print('check 4 ok: réglage visible à 390 px sans débordement')
  await browser.close()
asyncio.run(main())
