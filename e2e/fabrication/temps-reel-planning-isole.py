# Signal temps réel du planning (migration 0168 telle quelle) sur le banc fictif : ajout, chef, retrait, ligne terrain.
# Redémarrer le banc avant chaque exécution. Le transport Cloud est remplacé par le relais local du banc.
import asyncio, time
from pathlib import Path
from playwright.async_api import async_playwright, expect
OUT=Path('/tmp/browser/temps-reel-0168'); BASE='http://127.0.0.1:8081'
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await browser.new_context(viewport={'width':1366,'height':768})
  page=await context.new_page(); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
  await page.goto(BASE)
  fixture=await (await page.request.get(BASE+'/__recette/fixture')).json()
  await page.get_by_label('Code ou lien d’appairage',exact=True).fill(fixture['postes'][0]['ticket'])
  await page.get_by_role('button',name='Connecter ce poste').click()
  await page.get_by_role('button',name='Planning',exact=True).click()
  region=page.get_by_role('region',name='Planning des personnes atelier')
  await expect(region.locator('.ae-pl-row').first).to_be_visible()
  denis=region.locator('.ae-pl-row').filter(has_text='Denis')
  await expect(denis).to_have_count(0)
  async def ecrire(**d):
   r=await page.request.post(BASE+'/__recette/planning-affectation',data=d,headers={'origin':BASE}); return (await r.json())['signaux']
  t=time.monotonic(); n=await ecrire(action='ajouter')
  await expect(denis).to_have_count(1,timeout=5000); print(f'check 1 ok: ajout visible en {time.monotonic()-t:.1f} s, {n} signaux')
  await page.screenshot(path=str(OUT/'ajout-1366.png'))
  t=time.monotonic(); n=await ecrire(action='chef',chef=True)
  await expect(denis.locator('.ae-pl-chef')).to_have_count(1,timeout=5000); print(f'check 2 ok: badge chef visible en {time.monotonic()-t:.1f} s, {n} signaux')
  t=time.monotonic(); n=await ecrire(action='chef',chef=False)
  await expect(denis.locator('.ae-pl-chef')).to_have_count(0,timeout=5000); print(f'check 3 ok: badge chef retiré en {time.monotonic()-t:.1f} s, {n} signaux')
  t=time.monotonic(); n=await ecrire(action='retirer')
  await expect(denis).to_have_count(0,timeout=5000); print(f'check 4 ok: retrait visible en {time.monotonic()-t:.1f} s, {n} signaux')
  await page.screenshot(path=str(OUT/'retrait-1366.png'))
  n1=await ecrire(action='ajouter',terrain=True); n2=await ecrire(action='retirer',terrain=True)
  assert n1==0 and n2==0,(n1,n2); print('check 5 ok: ligne terrain, aucun signal')
  assert not errors,errors
  await browser.close()
asyncio.run(main())
