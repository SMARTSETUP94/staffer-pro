import asyncio,json,urllib.request
from pathlib import Path
from playwright.async_api import async_playwright,expect
from PIL import Image
ROOT=Path('/tmp/browser/fil');ROOT.mkdir(exist_ok=True);Image.new('RGB',(240,160),(100,130,190)).save(ROOT/'photo.png')
APP='http://127.0.0.1:8103';BANC='http://127.0.0.1:8102'
def setup(mode):
 return json.loads(urllib.request.urlopen(BANC+'/__banc/setup?mode='+mode).read())
expect.set_options(timeout=15000)
async def main():
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(headless=True)
  context=await browser.new_context(viewport={'width':390,'height':844})
  page=await context.new_page();errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
  try:
   setup('ferme');await page.goto(APP);await expect(page.get_by_text('BANC FICTIF — aucun compte réel',exact=True)).to_be_visible();await expect(page.get_by_role('button',name='Poster',exact=True)).to_have_count(0)
   await page.get_by_role('button',name='Réglages (banc)',exact=True).click();await expect(page.get_by_role('heading',name='Réglages du fil',exact=True)).to_be_visible();await page.get_by_role('button',name='Ouvert',exact=True).click()
   await page.get_by_role('button',name='Le fil (banc)',exact=True).click();await expect(page.get_by_role('button',name='Poster',exact=True)).to_be_visible();print('1 OK : fermé invisible, réglages admin, ouvert avec accord')
   await page.get_by_role('button',name='Poster',exact=True).click();await page.get_by_label('Prendre ou choisir les photos',exact=True).set_input_files(str(ROOT/'photo.png'))
   await expect(page.get_by_text('Photos gardées sur cet appareil.',exact=True)).to_be_visible();await page.get_by_label('Un mot (facultatif)',exact=True).fill('Beau décor collectif')
   await page.get_by_role('group',name='Choisir le chantier',exact=True).get_by_role('radio',name='6101 Vitrine fictive',exact=True).check()
   await page.get_by_role('button',name='Publier',exact=True).click();await expect(page.get_by_role('article',name='Publication de Gabin',exact=True)).to_be_visible();await expect(page.get_by_role('img',name='Photo de l’équipe 1',exact=True)).to_be_visible();print('2 OK : photo allégée et publication sur le chantier')
   for width in [360,390,1366]:
    await page.set_viewport_size({'width':width,'height':844 if width<500 else 1800});await expect(page.get_by_role('heading',name='Le fil',exact=True)).to_be_visible();assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');await page.screenshot(path=str(ROOT/f'fil-{width}.png'))
   await page.get_by_role('button',name='Donner un clou',exact=True).click();await expect(page.get_by_role('button',name='Retirer mon clou',exact=True)).to_be_visible();await page.get_by_role('button',name='1 clou · Répondre',exact=True).click()
   await page.get_by_label('Ma réponse',exact=True).fill('Bravo à tous');await page.get_by_role('button',name='Répondre',exact=True).click();await expect(page.get_by_text('Gabin : Bravo à tous',exact=True)).to_be_visible();print('3 OK : clou, prénom et réponse')
   await page.get_by_role('button',name='Demander le retrait',exact=True).click();await expect(page.get_by_role('article',name='Publication de Gabin',exact=True)).to_have_count(0);await expect(page.get_by_text('Retrait demandé',exact=False)).to_be_visible();await page.get_by_role('button',name='Remettre',exact=True).click();await expect(page.get_by_role('article',name='Publication de Gabin',exact=True)).to_be_visible();print('4 OK : retrait immédiat puis remise')
   await page.get_by_role('button',name='Chantier (banc)',exact=True).click();await expect(page.get_by_role('heading',name='Photos de l’équipe',exact=True)).to_be_visible();await page.get_by_role('checkbox',name='Pas de photo',exact=True).check();await expect(page.get_by_role('article',name='Publication de Gabin',exact=True)).to_have_count(0);print('5 OK : Pas de photo masque le chantier')
   await page.get_by_role('checkbox',name='Pas de photo',exact=True).uncheck();await expect(page.get_by_role('article',name='Publication de Gabin',exact=True)).to_be_visible()
   await page.get_by_role('button',name='Poster',exact=True).click();await page.get_by_label('Prendre ou choisir les photos',exact=True).set_input_files(str(ROOT/'photo.png'));await expect(page.get_by_text('Photos gardées sur cet appareil.',exact=True)).to_be_visible()
   await context.set_offline(True);await page.get_by_role('button',name='Publier',exact=True).click();await expect(page.get_by_role('status').filter(has_text='Les photos restent sur cet appareil')).to_be_visible();await context.set_offline(False);await page.reload();await page.get_by_role('button',name='Poster',exact=True).click();await expect(page.get_by_role('img',name='Photo à poster 1',exact=True)).to_be_visible();print('6 OK : coupure réseau, photo gardée et retrouvée')
   assert not errors,errors
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'erreur.png'));raise
  finally:await browser.close()
asyncio.run(main())
