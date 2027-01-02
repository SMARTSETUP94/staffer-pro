import asyncio,json,urllib.request
from pathlib import Path
from playwright.async_api import async_playwright,expect
APP='http://127.0.0.1:8103'
ROOT=Path('/tmp/browser/solidite-fil')
ROOT.mkdir(parents=True,exist_ok=True)
expect.set_options(timeout=15000)
async def main():
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(headless=True)
  context=await browser.new_context(viewport={'width':1280,'height':1800})
  page=await context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  try:
   urllib.request.urlopen('http://127.0.0.1:8102/__banc/setup?mode=ouvert').read()
   await page.goto(APP);await expect(page.get_by_role('button',name='Poster',exact=True)).to_be_visible();await page.get_by_role('button',name='Poster',exact=True).click()
   await page.get_by_role('group',name='Choisir le chantier',exact=True).get_by_role('radio',name='6101 Vitrine fictive',exact=True).check()
   await expect(page.get_by_role('status').filter(has_text='Chantier choisi : 6101 — Vitrine fictive')).to_be_visible()
   await page.get_by_label('Chercher le chantier',exact=True).fill('introuvable')
   await expect(page.get_by_role('status').filter(has_text='Chantier choisi : 6101 — Vitrine fictive')).to_be_visible()
   await page.get_by_role('textbox',name='Un mot (facultatif)',exact=True).fill('Le bar est posé, 2,40 m de haut')
   await expect(page.get_by_role('status').filter(has_text='Brouillon gardé sur cet appareil.')).to_be_visible()
   await page.reload();await page.get_by_role('button',name='Poster',exact=True).click()
   await expect(page.get_by_role('textbox',name='Un mot (facultatif)',exact=True)).to_have_value('Le bar est posé, 2,40 m de haut')
   await expect(page.get_by_role('status').filter(has_text='Chantier choisi : 6101 — Vitrine fictive')).to_be_visible()
   print('1 OK : nom/numéro conservés, recherche et brouillon restauré')
   for width in [360,390,1366]:
    await page.set_viewport_size({'width':width,'height':844 if width<500 else 1800})
    await expect(page.get_by_role('heading',name='Poster une photo',exact=True)).to_be_visible()
    assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    await page.screenshot(path=str(ROOT/f'poster-{width}.png'))
   await context.route('**/rest/v1/rpc/fil_etat',lambda r:r.fulfill(status=503,content_type='application/json',body='{"message":"Indisponible"}'))
   await page.reload()
   await expect(page.get_by_role('alert')).to_have_text('Le fil a besoin du réseau. Ton brouillon reste sur cet appareil.')
   await expect(page.get_by_role('button',name='Réessayer',exact=True)).to_be_visible()
   await context.unroute('**/rest/v1/rpc/fil_etat')
   await page.get_by_role('button',name='Réessayer',exact=True).click()
   await expect(page.get_by_role('button',name='Poster',exact=True)).to_be_visible()
   await page.get_by_role('button',name='Poster',exact=True).click()
   await expect(page.get_by_role('textbox',name='Un mot (facultatif)',exact=True)).to_have_value('Le bar est posé, 2,40 m de haut')
   print('2 OK : serveur muet, message réseau, réessai et brouillon intact')
   await page.get_by_label('Chercher le chantier',exact=True).focus();await page.keyboard.press('Tab');assert await page.evaluate('document.activeElement!==document.body')
   assert not errors,errors
   print('3 OK : 360/390/1366 sans débordement et clavier')
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'erreur.png'));raise
  finally:await browser.close()
asyncio.run(main())
