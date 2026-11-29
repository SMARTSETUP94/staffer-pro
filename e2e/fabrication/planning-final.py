# Recette navigateur du planning écran sur le banc fictif local (127.0.0.1:8081). Aucune requête vers la production.
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright, expect
OUT=Path('/tmp/browser/planning-final'); BASE='http://127.0.0.1:8081/planning-demo'
METRICS='''() => {const bodies=[...document.querySelectorAll('.ae-pl-body')];const row=document.querySelector('.ae-pl-row');const name=document.querySelector('.ae-pl-name');const leg=document.querySelector('.ae-pl-legend');
 return {rows:bodies.map(b=>b.querySelectorAll('.ae-pl-row').length),lines:bodies.map(b=>b.children.length),rowH:row?.getBoundingClientRect().height,font:name?getComputedStyle(name).fontSize:null,
 bodyOverflow:bodies.some(b=>b.scrollHeight>b.clientHeight+1),docOverflow:document.documentElement.scrollHeight>innerHeight||document.documentElement.scrollWidth>innerWidth,
 legendOverflow:leg?leg.scrollHeight>leg.clientHeight+1:false,clipped:[...document.querySelectorAll('.ae-pl-bloc b')].filter(b=>b.scrollWidth>b.clientWidth+1).length}}'''
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  for w,h in [(1920,1080),(1366,768),(390,844)]:
   for cas in ['lundi','samedi','quarante-cinq']:
    ctx=await b.new_context(viewport={'width':w,'height':h});page=await ctx.new_page();errs=[]
    page.on('pageerror',lambda e:errs.append(str(e)));page.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'favicon' not in m.location.get('url','') else None)
    await page.clock.install()
    await page.goto(f'{BASE}?cas={cas}&vue=atelier')
    await expect(page.get_by_role('heading',name='Qui est où – Atelier',exact=True)).to_be_visible()
    await expect(page.locator('.ae-pl-row').first).to_be_visible()
    await page.clock.run_for(300)
    m=await page.evaluate(METRICS);pages=await page.get_by_label('Page du planning').inner_text() if await page.get_by_label('Page du planning').count() else 'Page 1/1'
    print(w,h,cas,'atelier',pages,m)
    await page.screenshot(path=str(OUT/f'atelier-{cas}-{w}.png'))
    assert not m['bodyOverflow'] and not m['docOverflow'] and not m['legendOverflow'] and m['clipped']==0, m
    if w>=1366: assert m['rowH']==44, m
    if w==1920: assert m['font']=='24px' and max(m['lines'])>=16, m
    head=page.locator('.ae-pl-col').first.locator('.ae-pl-head')
    await expect(head.locator('.ae-pl-today h3 span').first).to_have_text('Aujourd’hui')
    await expect(head).to_contain_text('présents'); await expect(page.locator('.ae-pl')).not_to_contain_text('Absent'); await expect(page.locator('.ae-pl')).not_to_contain_text('absents')
    await expect(page.locator('.ae-pl-chef').first).to_have_text('★ chef')
    await expect(head.locator('.ae-pl-weekend')).to_have_count(1 if cas=='samedi' else 0)
    await expect(page.locator('.ae-pl-col').first.locator('.ae-pl-body')).not_to_contain_text('Galerie des couleurs')
    await page.screenshot(path=str(OUT/f'atelier-{cas}-{w}.png'))
    if pages!='Page 1/1':
     await page.clock.run_for(15200)
     await expect(page.get_by_label('Page du planning')).not_to_have_text(pages)
     second=await page.get_by_label('Page du planning').inner_text()
     if cas=='quarante-cinq': await page.screenshot(path=str(OUT/f'atelier-{cas}-{w}-page2.png'))
     await page.locator('.ae-pl-name').first.click()            # toucher : pause 60 s
     await page.clock.run_for(45000)
     await expect(page.get_by_label('Page du planning')).to_have_text(second)
     await page.clock.run_for(15500+15500)                      # fin de pause puis rotation
     await expect(page.get_by_label('Page du planning')).not_to_have_text(second)
     print('  rotation 15 s, pause 60 s au toucher, reprise OK')
    # écran métier
    await page.goto(f'{BASE}?cas={cas}&vue=metier')
    await expect(page.get_by_role('button',name='Tout l’atelier',exact=True)).to_be_visible()
    await expect(page.locator('.ae-pl-row').first).to_be_visible()
    await page.clock.run_for(300)
    m=await page.evaluate(METRICS);print(w,h,cas,'métier',m)
    assert not m['bodyOverflow'] and not m['docOverflow'] and m['clipped']==0 and m['rowH']<=74, m
    await expect(page.locator('.ae-pl-legend')).to_have_count(0)
    if w>=1366: await expect(page.locator('.ae-pl-nom').first).to_be_visible()
    await page.screenshot(path=str(OUT/f'metier-{cas}-{w}.png'))
    assert not errs, errs
    await ctx.close()
  await b.close()
asyncio.run(main())
