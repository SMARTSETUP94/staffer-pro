import asyncio
from pathlib import Path
from playwright.async_api import async_playwright,expect
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);c=await b.new_context(viewport={'width':390,'height':844});page=await c.new_page();appels=[]
  page.on('request',lambda r: appels.append(r.url) if '/rest/v1/rpc/fil_' in r.url else None)
  try:
   await page.goto('http://127.0.0.1:8103/?absent');await expect(page.get_by_text('BANC FICTIF — aucun compte réel',exact=True)).to_be_visible();await expect(page.get_by_role('heading',name='Le fil',exact=True)).to_have_count(0)
   for nom in ['Chantier (banc)','Client (banc)','Réglages (banc)']:
    await page.get_by_role('button',name=nom,exact=True).click();await expect(page.get_by_role('heading')).to_have_count(0)
   assert appels==[],appels;print('OK : sans SQL, aucun écran du fil et aucun appel du fil')
   await page.goto('http://localhost:8080/fil');await expect(page.get_by_role('heading',name='Le fil',exact=True)).to_have_count(0)
   assert not [a for a in appels if a.startswith('http://localhost:8080')];print('OK : aperçu réel, aucun fil ouvert sans session/SQL')
  except Exception:
   print(await page.locator('body').aria_snapshot());raise
  finally:await b.close()
asyncio.run(main())
