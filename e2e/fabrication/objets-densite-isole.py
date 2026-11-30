# Vue Objets : densité selon le nombre de pièces, sans défilement, pagination. Page d'essai du banc fictif (pièces inventées).
import asyncio, re
from pathlib import Path
from playwright.async_api import async_playwright, expect
OUT=Path('/tmp/browser/objets-densite'); BASE='http://127.0.0.1:8081'
ECRANS=((1920,1080),(1366,768),(1280,800))
# La grille affichée a été calculée pour la taille actuelle de la zone (aucun locator ne montre cet état).
STABLE='''()=>{const z=document.querySelector('.ae-ob-zone');return z&&z.dataset.calcul===`${z.clientWidth}x${z.clientHeight}`}'''
MESURE='''()=>{const z=document.querySelector('.ae-ob-zone'),w=document.querySelector('.ae-ob'),r=z.getBoundingClientRect();
 const visibles=[...z.querySelectorAll('article')];
 const dedans=visibles.every(a=>{const b=a.getBoundingClientRect();return b.top>=r.top-1&&b.bottom<=r.bottom+1&&b.left>=r.left-1&&b.right<=r.right+1;});
 const polices=[...w.querySelectorAll('*')].filter(e=>e.getClientRects().length&&[...e.childNodes].some(c=>c.nodeType===3&&c.textContent.trim())).map(e=>parseFloat(getComputedStyle(e).fontSize));
 const cibles=[...w.querySelectorAll('button')].map(b=>b.getBoundingClientRect()).filter(b=>b.width>0);
 const ok=[...z.querySelectorAll('.ae-done')].map(b=>b.getBoundingClientRect());
 const rangees=[...z.querySelectorAll('.ae-ob-rangee')].filter(x=>x.dataset.repere!=='true');
 return {zone:[Math.round(r.width),Math.round(r.height)],cartes:visibles.length,dedans,defile:z.scrollHeight>z.clientHeight+1||w.scrollHeight>w.clientHeight+1||document.documentElement.scrollHeight>innerHeight+1,
  policeMin:Math.min(...polices),cibleMin:Math.min(...cibles.map(b=>Math.min(b.width,b.height))),okMin:ok.length?Math.min(...ok.map(b=>Math.min(b.width,b.height))):null,
  colonnes:rangees.length?Math.max(...rangees.map(x=>x.children.length)):0,densite:w.dataset.densite,titres:z.querySelectorAll('.ae-ob-titre').length}}'''
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  for largeur,hauteur in ECRANS:
   context=await browser.new_context(viewport={'width':largeur,'height':hauteur}); page=await context.new_page(); errors=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   try:
    attendu={3:'grande',10:'moyenne',24:'compacte',60:'compacte'}
    for n in (3,10,24,60):
     await page.goto(f'{BASE}/objets-demo?n={n}')
     zone=page.get_by_role('region',name='Pièces du chantier')
     await expect(zone.locator('article').first).to_be_visible()
     await page.wait_for_function(STABLE)
     m=await page.evaluate(MESURE)
     assert m['densite']==attendu[n],m
     assert m['dedans'] and not m['defile'],('défilement ou carte coupée',n,m)
     assert m['cibleMin']>=56,m
     if m['densite']!='grande': assert m['okMin']>=64,m
     if largeur==1920: assert m['policeMin']>=18,m
     if n<=24: assert m['cartes']==n,m; await expect(page.get_by_label('Page des pièces')).to_have_count(0)
     else:
      total=int(re.search(r'/(\d+)',await page.get_by_label('Page des pièces').inner_text()).group(1)); assert total>1
     if largeur==1920 and n==10: assert m['colonnes']==4,m
     if largeur==1920 and n==24: assert m['colonnes'] in (5,6),m
     print(f'check ok {largeur}×{hauteur} n={n}: {m["densite"]}, {m["cartes"]} cartes sur {m["colonnes"]} colonnes, zone {m["zone"]}, police min {m["policeMin"]:.1f}px, cible min {m["cibleMin"]:.0f}px, ✓ {m["okMin"]}, sans défilement')
     await page.screenshot(path=str(OUT/f'objets-{n}-{largeur}x{hauteur}.png'))
    # Repères éclatés : 24 pièces dont 11 repères d'un même objet
    await page.goto(f'{BASE}/objets-demo?n=24&reperes=11')
    await expect(page.locator('.ae-ob-titre')).to_contain_text('Modules arrondis niveau 1'); await expect(page.locator('.ae-ob-titre b')).to_have_text('0/11')
    await expect(page.locator('.ae-ob-repere')).to_have_count(11)
    m=await page.evaluate(MESURE); assert m['dedans'] and not m['defile'] and m['cartes']==24,m
    print(f'check ok {largeur}×{hauteur} repères: en-tête « Modules arrondis niveau 1 · 0/11 », 11 tuiles, 24 pièces sans défilement')
    await page.screenshot(path=str(OUT/f'objets-reperes-{largeur}x{hauteur}.png'))
    # Valider un repère : la tuile laisse sa place vide, les autres ne bougent pas, le compteur passe à 1/11
    cible=page.get_by_role('button',name='Ouvrir 05A',exact=True); avant=await cible.bounding_box()
    await page.get_by_role('button',name='Terminer – Menuiserie · 03A',exact=True).click()
    await expect(page.locator('.ae-ob-titre b')).to_have_text('1/11'); await expect(page.get_by_role('button',name='Terminer – Menuiserie · 03A',exact=True)).to_have_count(0)
    assert await cible.bounding_box()==avant,'les tuiles ont bougé après validation'
    await page.get_by_role('button',name='Ouvrir 05A',exact=True).click(); await expect(page.get_by_test_id('fiche-ouverte')).to_have_text('Fiche 05A')
    print(f'check ok {largeur}×{hauteur} validation: place laissée vide, aucune tuile déplacée, 1/11, toucher une tuile ouvre sa fiche')
    # Réglage forcé du poste
    await page.goto(f'{BASE}/objets-demo?n=24&taille=grande'); await expect(page.locator('article.ae-piece').first).to_be_visible()
    await page.wait_for_function(STABLE)
    m=await page.evaluate(MESURE); assert m['densite']=='grande' and m['dedans'] and not m['defile'],m
    await expect(page.get_by_label('Page des pièces')).to_be_visible()
    await page.goto(f'{BASE}/objets-demo?n=3&taille=compacte'); await expect(page.locator('.ae-ob-tuile')).to_have_count(3)
    print(f'check ok {largeur}×{hauteur} réglage: « grande » forcé à 24 pièces (pages), « compacte » forcé à 3 pièces')
    assert errors==[],errors
   except Exception:
    await page.screenshot(path=str(OUT/'failure.png')); raise
   finally: await context.close()
  # Pagination à 1366×768 : 60 pièces
  context=await browser.new_context(viewport={'width':1366,'height':768}); page=await context.new_page()
  await page.clock.install(); await page.goto(f'{BASE}/objets-demo?n=60')
  libelle=page.get_by_label('Page des pièces'); await expect(libelle).to_have_text(re.compile(r'^Page 1/\d+$'))
  total=int((await libelle.inner_text()).split('/')[1])
  premier=await page.locator('.ae-ob-zone article button.ae-ob-fiche').first.get_attribute('aria-label')
  await page.clock.fast_forward(15_000); await expect(libelle).to_have_text(f'Page 2/{total}')
  print(f'check ok pagination: page suivante automatique après 15 s (2/{total}), barre de progression présente: {await page.locator(".ae-pl-progress").count()==1}')
  await page.get_by_role('button',name='Page suivante').click(); await expect(libelle).to_have_text(f'Page {3 if total>2 else 1}/{total}')
  await page.get_by_role('button',name='Page précédente').click(); await expect(libelle).to_have_text(f'Page 2/{total}')
  await page.clock.fast_forward(45_000); await expect(libelle).to_have_text(f'Page 2/{total}')
  print('check ok pause: boutons ‹ › ; écran touché → aucune rotation pendant 45 s')
  await page.clock.fast_forward(16_000); await page.clock.fast_forward(15_000); await expect(libelle).not_to_have_text(f'Page 2/{total}')
  print('check ok reprise: la rotation reprend 60 s après le dernier toucher')
  # Validation en filtre « À faire » : la page en cours ne saute pas ; recalcul à la page suivante
  await page.goto(f'{BASE}/objets-demo?n=60'); await expect(libelle).to_have_text(f'Page 1/{total}')
  # La ligne des pages n'apparaît qu'avec plusieurs pages : attendre que le calcul corresponde à la zone définitive.
  await page.wait_for_function("(()=>{const z=document.querySelector('.ae-ob-zone');return Boolean(z)&&z.dataset.calcul===Math.floor(z.clientWidth)+'x'+Math.floor(z.clientHeight)})()")
  boutons=page.locator('.ae-ob-zone .ae-done'); nb=await boutons.count()
  noms=[await page.locator('.ae-ob-zone .ae-ob-fiche').nth(i).get_attribute('aria-label') for i in (2,3)]
  boite=await page.get_by_role('button',name=noms[1],exact=True).bounding_box()
  await boutons.nth(2).click(); await expect(boutons).to_have_count(nb-1)
  assert await page.get_by_role('button',name=noms[1],exact=True).bounding_box()==boite; await expect(libelle).to_have_text(f'Page 1/{total}')
  await expect(page.locator('.ae-ob-vide')).to_have_count(1)
  await page.screenshot(path=str(OUT/'objets-60-validation-1366x768.png'))
  await page.get_by_role('button',name='Page suivante').click(); await page.get_by_role('button',name='Page précédente').click()
  await expect(page.locator('.ae-ob-vide')).to_have_count(0); await expect(boutons).to_have_count(nb)
  assert premier==await page.locator('.ae-ob-zone article button.ae-ob-fiche').first.get_attribute('aria-label')
  print('check ok validation paginée: place vide sans saut de page ; au changement de page la grille est recalculée (page de nouveau pleine)')
  await context.close(); await browser.close()
asyncio.run(main())
