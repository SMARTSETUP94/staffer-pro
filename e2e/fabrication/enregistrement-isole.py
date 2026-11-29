import asyncio,json
from playwright.async_api import async_playwright
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);page=await b.new_page(viewport={'width':1366,'height':1080});writes=[]
  page.on('request',lambda r:writes.append(r.url) if r.method=='POST' and ('modifierFabrication' in r.url or 'saveScreenDescription' in r.url) else None)
  await page.goto('http://127.0.0.1:8081/bureau');await page.get_by_role('heading',name='Fabrication',exact=True).wait_for();await page.get_by_role('button',name='Arche d’entrée',exact=True).click();await page.wait_for_timeout(500);dlg=page.get_by_role('dialog');await dlg.get_by_label('Emplacement scénographie').fill('Emplacement fictif unifié');await dlg.get_by_label('Description technique courte').fill('Description fictive unifiée');await dlg.get_by_role('checkbox',name='Numérique',exact=True).check();print('WRITES_BEFORE_SAVE',len(writes));assert len(writes)==0
  await dlg.get_by_role('button',name='Enregistrer',exact=True).click();await page.wait_for_timeout(900);print('SAVED_REQUESTS',len(writes));assert len(writes)==3
  await page.keyboard.press('Escape');await page.get_by_role('button',name='Arche d’entrée',exact=True).click();await page.wait_for_timeout(500);dlg=page.get_by_role('dialog');print('RELU',await dlg.get_by_label('Emplacement scénographie').input_value(),await dlg.get_by_label('Description technique courte').input_value());assert await dlg.get_by_label('Description technique courte').input_value()=='Description fictive unifiée';assert await dlg.get_by_role('checkbox',name='Numérique',exact=True).is_checked();await page.screenshot(path='/tmp/browser/fab-recette/save-isole-1366.png');await b.close()
asyncio.run(main())
