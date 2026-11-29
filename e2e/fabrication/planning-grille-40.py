import asyncio
from pathlib import Path
from playwright.async_api import async_playwright
OUT=Path('/tmp/browser/planning-grille')
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  for width,height in [(1920,1080),(1366,768),(390,844)]:
   ctx=await b.new_context(viewport={'width':width,'height':height});page=await ctx.new_page();errs=[];page.on('pageerror',lambda e:errs.append(str(e)))
   await page.goto('http://127.0.0.1:8081/planning-40',wait_until='networkidle')
   await page.locator('.ae-grille-row').first.wait_for()
   assert 1 <= await page.locator('.ae-grille-row').count() <= 8
   await page.screenshot(path=str(OUT/f'metier-{width}.png'))
   await page.get_by_role('button',name='Tout l’atelier',exact=True).click()
   await page.get_by_role('heading',name='Qui est où – Atelier',exact=True).wait_for()
   await page.screenshot(path=str(OUT/f'atelier-{width}.png'))
   metrics=await page.evaluate('''() => {const el=document.querySelector('.ae-grille-body');return {page:document.querySelector('[aria-label="Page du planning"]').textContent,rows:document.querySelectorAll('.ae-grille-row').length,rowHeight:document.querySelector('.ae-grille-row').getBoundingClientRect().height,font:getComputedStyle(document.querySelector('.ae-grille-name')).fontSize,overflow:el.scrollHeight>el.clientHeight,body:el.clientHeight,documentOverflow:document.documentElement.scrollHeight>innerHeight||document.documentElement.scrollWidth>innerWidth}}''')
   print(width,height,metrics)
   assert not metrics['overflow'] and not metrics['documentOverflow']
   assert metrics['rowHeight']==32 and metrics['font']=='20px'
   assert '37 présents' in await page.locator('.ae-grille-head').inner_text()
   assert 'Modules arrondis' not in await page.locator('.ae-grille-body').inner_text()
   assert await page.locator('.ae-grille-extra').count()>0
   assert 'Absent' not in await page.locator('.ae-planning').inner_text()
   assert 'Matin' not in await page.locator('.ae-grille-head').inner_text()
   assert 'Après-midi' not in await page.locator('.ae-grille-head').inner_text()
   visible=await page.locator('.ae-grille-block').evaluate_all('(els)=>[...new Set(els.map(e=>e.firstChild.textContent))].sort()')
   legend=await page.locator('.ae-grille-legend b').all_text_contents()
   assert sorted(legend)==visible
   await page.clock.install()
   start=await page.get_by_label('Page du planning').inner_text()
   await page.clock.fast_forward(16000)
   assert await page.get_by_label('Page du planning').inner_text()==start
   await page.get_by_role('button',name='Reprendre les pages automatiques').click()
   await page.clock.run_for(15500)
   changed=await page.get_by_label('Page du planning').inner_text()
   assert changed!=start
   await page.screenshot(path=str(OUT/f'atelier-page2-{width}.png'))
   await page.locator('.ae-grille-name').first.click()
   await page.clock.run_for(16000)
   assert await page.get_by_label('Page du planning').inner_text()==changed
   print('Rotation 15s / pause au toucher:',width,'OK','erreurs',errs)
   assert not errs
   await ctx.close()
  await b.close()
asyncio.run(main())
