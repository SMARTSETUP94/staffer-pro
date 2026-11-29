import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright
OUT=Path('/tmp/browser/planning-atelier')
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await browser.new_context(viewport={'width':1366,'height':768})
  page=await context.new_page();planning_calls=[];page.on('request',lambda r:planning_calls.append(r.url) if r.url.endswith('/readScreenPlanning') else None);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  await page.goto('http://127.0.0.1:8081',wait_until='networkidle')
  fixture=await (await page.request.get('http://127.0.0.1:8081/__recette/fixture')).json()
  await page.get_by_label('Appairage',exact=True).fill(fixture['postes'][0]['ticket'])
  await page.get_by_role('button',name='Connecter ce poste').click()
  await page.get_by_role('button',name='Planning',exact=True).click()
  await page.get_by_role('region',name='Planning des personnes atelier').wait_for()
  await page.get_by_text('Alice M.',exact=True).first.wait_for()
  print('Metier premier:',await page.locator('.ae-planning-metier h2').all_text_contents())
  print('Jours:',await page.locator('.ae-planning-metier').first.locator('h3').all_text_contents())
  print('Absents:',await page.locator('.ae-planning-absents').inner_text())
  assert 'MOTIF_SECRET' not in await page.locator('body').inner_text()
  for width,height in [(1366,768),(1920,1080),(390,844)]:
   await page.set_viewport_size({'width':width,'height':height});await page.screenshot(path=str(OUT/f'planning-{width}.png'))
   overflow=await page.evaluate('document.documentElement.scrollWidth > innerWidth')
   assert not overflow,f'Overflow {width}'
   print('Format:',width,height,'sans debordement')
  await page.set_viewport_size({'width':1366,'height':768})
  await page.get_by_role('button',name='Qui est où – Atelier',exact=True).click()
  print('Plein ecran:',await page.evaluate('Boolean(document.fullscreenElement)'))
  await page.screenshot(path=str(OUT/'plein-ecran.png'))
  await page.evaluate('document.exitFullscreen()')
  await page.clock.install()
  await page.get_by_role('button',name='Planning',exact=True).click()
  before=len(planning_calls)
  await page.clock.fast_forward(60000)
  await page.get_by_role('button',name='Planning',exact=True).click()
  async with page.expect_response(lambda r:r.url.endswith('/readScreenPlanning')):
   await page.clock.fast_forward(61000)
  assert len(planning_calls)>before
  print('Rafraichissement 120s: requete observee')
  assert await page.get_by_role('button',name='Planning',exact=True).get_attribute('aria-pressed')=='true'
  await page.get_by_role('button',name='Planning',exact=True).click()
  await page.clock.resume()
  await page.evaluate('''() => { const realNow = Date.now.bind(Date); Date.now = () => realNow() + 121000; }''')
  await page.wait_for_function('''document.querySelector('button[aria-pressed=true]')?.textContent==='Objets' ''')
  assert await page.get_by_role('button',name='Objets',exact=True).get_attribute('aria-pressed')=='true'
  print('Retour automatique a 120s: objets')
  await page.screenshot(path=str(OUT/'retour-objets.png'))
  await page.get_by_role('button',name='Planning',exact=True).click()
  await page.get_by_role('region',name='Planning des personnes atelier').wait_for()
  await page.screenshot(path=str(OUT/'planning-retour.png'))
  print('Erreurs navigateur:',errors)
  assert not errors
  await browser.close()
asyncio.run(main())
