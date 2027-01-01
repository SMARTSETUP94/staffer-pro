# Lot 2.27 : composants réels, fonctions proposées en mémoire, aucun réseau extérieur.
import asyncio, json, re
from pathlib import Path
from playwright.async_api import async_playwright, expect
BASE='http://127.0.0.1:8081'
OUT=Path('/tmp/browser/fiche-montage');OUT.mkdir(parents=True,exist_ok=True)
H={'Origin':BASE,'Content-Type':'application/json'}
async def post(ctx,nom,data=None):
    r=await ctx.request.post(BASE+'/__recette/'+nom,headers=H,data=json.dumps(data or {}))
    assert r.ok, await r.text()
    return await r.json()
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        admin=await browser.new_context()
        fixture=await post(admin,'fixture')
        comptes=(await post(admin,'listScreenAccounts'))['postes']
        poste=next(x for x in comptes if x['libelle']=='Peinture 1')
        lien=(await post(admin,'editScreenAccount',{'action':'lien','poste':poste['id']}))['jeton']
        piece=(await post(admin,'ajouter-piece',{'nom':'Montage fictif','quantite':1,'metiers':[1,3]}))['id']
        erreurs=[]
        async def contexte(w,h):
            ctx=await browser.new_context(viewport={'width':w,'height':h},reduced_motion='reduce')
            async def route(r):
                if r.request.url.startswith(BASE) or r.request.url.startswith(('data:','blob:')):await r.continue_()
                else:erreurs.append('réseau extérieur '+r.request.url);await r.abort()
            await ctx.route('**/*',route)
            ctx.on('page',lambda page:page.on('pageerror',lambda e:erreurs.append(str(e))))
            return ctx
        async def ouvrir(page):
            await expect(page.get_by_role('heading',name='Peinture',exact=True)).to_be_visible()
            region=page.get_by_role('region',name='Pièces du chantier',exact=True)
            for i in range(8):
                await expect(region.locator('article').first).to_be_visible()
                bouton=region.get_by_role('button',name='Ouvrir Montage fictif',exact=True)
                if await bouton.count():break
                await page.get_by_role('button',name='Page suivante',exact=True).click()
            await bouton.click()
            await expect(page.get_by_role('heading',level=2).filter(has_text='Montage fictif')).to_be_visible()
        ctx=await contexte(1280,800);page=await ctx.new_page()
        try:
            await page.goto(BASE+'/atelier-ecran/l/'+lien)
            await ouvrir(page)
            await expect(page.get_by_role('button',name='Réunir',exact=True)).to_have_count(0)
            await expect(page.get_by_role('alert')).to_have_count(0)
            print('ok 1 : fonctions absentes, écran inchangé')
            await post(admin,'activer-suivi')
            await post(admin,'activer-fiches')
            f=await post(admin,'deposer-fiche',{'piece':piece})
            await page.reload();await ouvrir(page)
            await expect(page.get_by_role('button',name='Réunir',exact=True)).to_be_visible()
            await expect(page.get_by_role('button',name='Plan',exact=True)).to_have_attribute('aria-pressed','true')
            await page.get_by_role('button',name='Réunir',exact=True).click()
            ligne=page.get_by_role('button',name=re.compile('B1.*Parement'))
            await ligne.click();await expect(ligne).to_have_attribute('aria-pressed','true')
            await expect(page.get_by_role('status').filter(has_text='lignes cochées')).to_contain_text('1 sur')
            print('ok 2 : fiche ouverte, coche gardée')
            await page.get_by_role('button',name='Monter',exact=True).click()
            await expect(page.get_by_text('Étape 1 sur 8',exact=True)).to_be_visible()
            await page.get_by_role('button',name='Étape suivante',exact=True).click()
            await expect(page.get_by_text('Étape 2 sur 8',exact=True)).to_be_visible()
            await page.get_by_role('button',name='Un problème ici',exact=True).click()
            dialogue=page.get_by_role('dialog')
            await expect(dialogue.locator('textarea')).to_have_value(re.compile('.*Étape 2.*',re.S))
            await dialogue.get_by_role('button',name='Close',exact=True).click()
            print('ok 3 : montage et signalement depuis l’étape courante')
            await page.get_by_role('button',name='Guide',exact=True).click()
            await expect(page.locator('.ae-fm-guide > li')).to_have_count(8)
            await expect(page.locator('.ae-fm-guide img')).to_have_count(8)
            await page.screenshot(path=str(OUT/'guide-1280.png'))
            print('ok 4 : huit images du guide')
            # Changement relu à l’ouverture : la nouvelle fiche reprend à la première étape.
            nouvelle=json.loads(Path('src/lib/fabrication/__tests__/fiches/cloison-essai.json').read_text())
            nouvelle['objet']['consigne']='Consigne remplacée fictive'
            await post(admin,'deposer-fiche',{'piece':piece,'vue':f['fiche_id'],'contenu':nouvelle})
            await page.get_by_role('button',name='Pièces',exact=True).click();await ouvrir(page)
            await page.get_by_role('button',name='Monter',exact=True).click()
            await expect(page.get_by_text('Étape 1 sur 8',exact=True)).to_be_visible()
            print('ok 5 : fiche remplacée, retour à la première étape')
            for w,h in [(1280,800),(1024,768),(800,1280),(768,1024),(390,844),(360,740)]:
                await page.set_viewport_size({'width':w,'height':h})
                await expect(page.get_by_role('button',name='Étape suivante',exact=True)).to_be_visible()
                await expect(page.get_by_role('heading',name=nouvelle['modules'][0]['S'][0]['t'],exact=True)).to_be_visible()
                assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'débordement {w}'
                await page.screenshot(path=str(OUT/f'monter-{w}-{h}.png'))
                print(f'ok taille {w} × {h}')
            await page.set_viewport_size({'width':1280,'height':800})
            await page.get_by_role('button',name='Pièces',exact=True).click()
            await page.get_by_role('navigation',name='Métier affiché',exact=True).get_by_role('button',name=re.compile(r'^Menuiserie \d+ à faire$')).click()
            await expect(page.get_by_role('heading',name='Menuiserie',exact=True)).to_be_visible()
            await ouvrir_menuiserie(page)
            await expect(page.get_by_role('button',name='Réunir',exact=True)).to_have_attribute('aria-pressed','true')
            print('ok 6 : Menuiserie ouvre Réunir')
            vue=await ctx.new_page();await vue.goto(BASE+'/apercu-ecran-cadre?metier=3')
            await ouvrir(vue);await vue.get_by_role('button',name='Réunir',exact=True).click()
            await expect(vue.get_by_role('button',name=re.compile('B1.*Parement'))).to_be_disabled()
            print('ok 7 : aperçu identique, aucune coche possible')
            modules=json.loads(Path('src/lib/fabrication/__tests__/fiches/comptoir-essai.json').read_text())
            modules['modules'][0]['nom']='Module 1';modules['modules'][0]['q']=4
            nouvelle_id=(await post(admin,'base',{'sql':f"SELECT id FROM fabrication_fiches WHERE piece_id='{piece}' AND retire_le IS NULL"}))[0]['id']
            await post(admin,'deposer-fiche',{'piece':piece,'vue':nouvelle_id,'contenu':modules})
            await page.get_by_role('button',name='Pièces',exact=True).click();await ouvrir_menuiserie(page)
            await expect(page.get_by_text(re.compile('Le chef n’a pas encore choisi comment ça tient'))).to_be_visible()
            await page.get_by_role('button',name='Monter',exact=True).click()
            await page.get_by_role('button',name='Étape 8',exact=True).click()
            compte=page.get_by_role('group',name='Modules montés',exact=True)
            await expect(compte).to_contain_text('0 sur 4')
            await compte.get_by_role('button',name='Un de plus',exact=True).click()
            await expect(compte).to_contain_text('1 sur 4')
            await compte.get_by_role('button',name='Un de plus',exact=True).click()
            await expect(compte).to_contain_text('2 sur 4')
            print('ok 8 : fixation non choisie et deux modules sur quatre')
            sans=await contexte(390,844)
            await sans.add_init_script("""const origine=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){if(t==='webgl'||t==='webgl2'||t==='experimental-webgl')return null;return origine.call(this,t,...a);};Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>[],cancel:()=>{},addEventListener:()=>{},removeEventListener:()=>{}}});""")
            texte=await sans.new_page();await texte.goto(BASE+'/atelier-ecran/l/'+lien);await ouvrir(texte)
            await texte.get_by_role('button',name='Monter',exact=True).click()
            await expect(texte.get_by_text('Cet appareil n’affiche pas la 3D. Les étapes se lisent à côté.',exact=True)).to_be_visible()
            await expect(texte.get_by_role('button',name='Lire à voix haute',exact=True)).to_have_count(0)
            await expect(texte.get_by_text('Étape 1 sur 8',exact=True)).to_be_visible()
            await texte.get_by_role('button',name='Guide',exact=True).click()
            await expect(texte.get_by_text('Cet appareil n’affiche pas la 3D. Les étapes restent à lire.',exact=True)).to_be_visible()
            await expect(texte.locator('.ae-fm-guide > li')).to_have_count(8)
            print('ok 9 : sans 3D et sans voix, textes et repères restent')
            assert not erreurs,erreurs
            print('TOUT OK')
        except Exception:
            print('FAILED',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
        finally:await browser.close()
async def ouvrir_menuiserie(page):
    region=page.get_by_role('region',name='Pièces du chantier',exact=True)
    await expect(region.locator('article').first).to_be_visible()
    await region.get_by_role('button',name='Ouvrir Montage fictif',exact=True).click()
    await expect(page.get_by_role('heading',level=2).filter(has_text='Montage fictif')).to_be_visible()
asyncio.run(main())
