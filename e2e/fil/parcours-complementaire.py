import asyncio,json,urllib.request
from pathlib import Path
from playwright.async_api import async_playwright,expect
from PIL import Image
ROOT=Path('/tmp/browser/fil');Image.new('RGB',(2800,2500),(90,140,170)).save(ROOT/'image-20mo.bmp');assert (ROOT/'image-20mo.bmp').stat().st_size>20_000_000
APP='http://127.0.0.1:8103';BANC='http://127.0.0.1:8102'
def setup(mode):return json.loads(urllib.request.urlopen(BANC+'/__banc/setup?mode='+mode).read())
expect.set_options(timeout=15000)
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);c=await b.new_context(viewport={'width':390,'height':844});page=await c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  try:
   setup('ouvert');await page.goto(APP);await expect(page.get_by_role('button',name='Poster',exact=True)).to_be_visible();await page.get_by_role('button',name='Poster',exact=True).click();await page.get_by_label('Prendre ou choisir les photos',exact=True).set_input_files(str(ROOT/'image-20mo.bmp'));await expect(page.get_by_text('Photos gardées sur cet appareil.',exact=True)).to_be_visible()
   await page.get_by_label('Un mot (facultatif)',exact=True).fill('Essai de grande photo');await page.get_by_role('button',name='Publier',exact=True).click();await expect(page.get_by_role('article',name='Publication de Gabin',exact=True).filter(has_text='Essai de grande photo')).to_be_visible();print('7 OK : vraie image de 20 Mo allégée et publiée')
   token=json.loads(urllib.request.urlopen(BANC+'/__banc/token').read())['access_token'];headers={'Authorization':'Bearer '+token}
   r=await c.request.post(APP+'/rest/v1/rpc/fil_lire',headers=headers,data={});photos=(await r.json())[0]['photos'];url=APP+'/api/public/fil/photo?id='+photos[0]['id'];r=await c.request.get(url,headers=headers);assert r.status==200
   setup('ferme');r=await c.request.get(url,headers=headers);assert r.status==404;print('8 OK : adresse gardée refusée après fermeture')
   setup('ouvert');await page.reload();await expect(page.get_by_role('button',name='Relire',exact=True)).to_be_visible();article=page.get_by_role('article',name='Publication de Gabin',exact=True).filter(has_text='Essai de grande photo');await expect(article).to_be_visible();await article.get_by_role('button',name='Demander le retrait',exact=True).click();await expect(article).to_have_count(0);r=await c.request.get(url,headers=headers);assert r.status==404;print('9 OK : adresse gardée refusée après retrait')
   await page.get_by_role('button',name='Client (banc)',exact=True).click();await expect(page.get_by_role('checkbox',name='Pas de photo — tous les chantiers de ce client',exact=True)).to_be_visible();await page.get_by_role('checkbox',name='Pas de photo — tous les chantiers de ce client',exact=True).check();await expect(page.get_by_role('checkbox')).to_be_checked();await page.keyboard.press('Tab');assert await page.evaluate('document.activeElement.tagName')!='BODY';print('10 OK : client sans photo et navigation clavier')
   assert not errors,errors
  except Exception:
   print(await page.locator('body').aria_snapshot());raise
  finally:await b.close()
asyncio.run(main())
