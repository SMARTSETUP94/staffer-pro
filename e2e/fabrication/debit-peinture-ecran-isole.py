# Lot 2.29 sur la tablette : plan de débit, « Découpée » en Menuiserie, teintes et étapes en Peinture.
# Composants réels, SQL proposé en mémoire, données inventées, aucun réseau extérieur.
# Lancer après : bun e2e/fabrication/isolated-server.ts (banc neuf).
import asyncio, json, re
from pathlib import Path
from playwright.async_api import async_playwright, expect

BASE = 'http://127.0.0.1:8081'
OUT = Path('/tmp/browser/debit-peinture-ecran'); OUT.mkdir(parents=True, exist_ok=True)
H = {'Origin': BASE, 'Content-Type': 'application/json'}
FICHES = Path('src/lib/fabrication/__tests__/fiches')
lire = lambda nom: json.loads((FICHES / f'{nom}.json').read_text())
TAILLES = [(1280, 800), (1024, 768), (800, 1280), (768, 1024), (390, 844), (360, 740)]
# Ce qui est fait ailleurs se relit toutes les 10 s quand la pièce est ouverte.
RELECTURE = 15_000


async def post(ctx, nom, data=None):
    r = await ctx.request.post(BASE + '/__recette/' + nom, headers=H, data=json.dumps(data or {}))
    assert r.ok, await r.text()
    return await r.json()


async def ouvrir(page, metier):
    await expect(page.get_by_role('heading', name=metier, exact=True)).to_be_visible()
    region = page.get_by_role('region', name='Pièces du chantier', exact=True)
    for _ in range(8):
        await expect(region.locator('article').first).to_be_visible()
        bouton = region.get_by_role('button', name='Ouvrir Comptoir fictif', exact=True)
        if await bouton.count():
            break
        await page.get_by_role('button', name='Page suivante', exact=True).click()
    await bouton.click()
    await expect(page.get_by_role('heading', level=2).filter(has_text='Comptoir fictif')).to_be_visible()


async def sans_debordement(page, nom):
    largeur = await page.evaluate('document.documentElement.scrollWidth - innerWidth')
    assert largeur <= 0, f'{nom} déborde de {largeur} points'


async def main():
    async with async_playwright() as p:
        navigateur = await p.chromium.launch(headless=True)
        admin = await navigateur.new_context(viewport={'width': 1280, 'height': 1800}, reduced_motion='reduce')
        erreurs, pages = [], []

        async def route(r):
            if r.request.url.startswith(BASE) or r.request.url.startswith(('data:', 'blob:')):
                await r.continue_()
            else:
                erreurs.append('réseau extérieur ' + r.request.url); await r.abort()

        async def contexte(ctx=None):
            ctx = ctx or await navigateur.new_context(viewport={'width': 1280, 'height': 800}, reduced_motion='reduce')
            await ctx.route('**/*', route)
            page = await ctx.new_page(); pages.append(page)
            page.on('pageerror', lambda e: erreurs.append(str(e)))
            return ctx, page

        async def lien(libelle, metier):
            comptes = (await post(admin, 'listScreenAccounts'))['postes']
            if not any(x['libelle'] == libelle for x in comptes):
                await post(admin, 'editScreenAccount', {'action': 'enregistrer', 'poste': None, 'libelle': libelle, 'metiers': [metier]})
                comptes = (await post(admin, 'listScreenAccounts'))['postes']
            poste = next(x for x in comptes if x['libelle'] == libelle)
            return BASE + '/atelier-ecran/l/' + (await post(admin, 'editScreenAccount', {'action': 'lien', 'poste': poste['id']}))['jeton']

        try:
            _, bureau = await contexte(admin)
            cnc1_lien, cnc2_lien = await lien('Numérique 1', 4), await lien('Numérique 2', 4)
            menuiserie_lien, peinture_lien = await lien('Menuiserie 1', 1), await lien('Peinture 1', 3)
            piece = (await post(admin, 'ajouter-piece', {'nom': 'Comptoir fictif', 'quantite': 1, 'metiers': [1, 3, 4]}))['id']

            ctx1, cnc1 = await contexte(); ctx2, cnc2 = await contexte()
            _, menuiserie = await contexte(); _, peinture = await contexte()

            await cnc1.goto(cnc1_lien); await ouvrir(cnc1, 'Numérique')
            await expect(cnc1.get_by_role('button', name='Plan', exact=True)).to_be_visible()
            await expect(cnc1.get_by_role('button', name='Plan de débit', exact=True)).to_have_count(0)
            await peinture.goto(peinture_lien); await ouvrir(peinture, 'Peinture')
            await expect(peinture.get_by_role('button', name='Teintes', exact=True)).to_have_count(0)
            for page in (cnc1, peinture):
                await expect(page.get_by_role('alert')).to_have_count(0)
            print('ok 1 : sans le SQL, écrans inchangés et sans message')

            await post(admin, 'activer-suivi'); await post(admin, 'activer-fiches'); await post(admin, 'activer-debit')
            await cnc1.reload(); await ouvrir(cnc1, 'Numérique')
            await expect(cnc1.get_by_role('button', name='Plan de débit', exact=True)).to_have_count(0)
            debit = lire('debit-essai'); debit['objets']['A']['piece'] = piece
            await post(admin, 'deposer-fiche', {'piece': None, 'genre': 'debit', 'contenu': debit})
            await post(admin, 'deposer-fiche', {'piece': piece, 'genre': 'montage', 'contenu': lire('comptoir-essai')})
            await post(admin, 'deposer-fiche', {'piece': piece, 'genre': 'finition', 'contenu': lire('finition-essai')})

            # ── Deux tablettes au Numérique ─────────────────────────────────────────
            await cnc1.reload(); await ouvrir(cnc1, 'Numérique')
            await expect(cnc1.get_by_role('button', name='Plan de débit', exact=True)).to_have_attribute('aria-pressed', 'true')
            compte1 = cnc1.get_by_role('status').filter(has_text='découpés')
            await expect(compte1).to_have_text('0 sur 2 découpés')
            await expect(cnc1.get_by_role('img', name=re.compile(r'^Panneau \d+, MDF standard 19 mm'))).to_be_visible()
            await cnc1.screenshot(path=str(OUT / 'debit-1280.png'))
            await cnc1.get_by_role('button', name='C’est découpé', exact=True).click()
            await expect(cnc1.get_by_role('button', name='Découpé', exact=True)).to_have_attribute('aria-pressed', 'true')
            await expect(compte1).to_have_text('1 sur 2 découpés')
            await cnc2.goto(cnc2_lien); await ouvrir(cnc2, 'Numérique')
            await expect(cnc2.get_by_role('status').filter(has_text='découpés')).to_have_text('1 sur 2 découpés')
            print('ok 2 : un panneau découpé sur une tablette, la seconde le lit')

            for page in (cnc1, cnc2):
                await page.get_by_role('button', name='Tout le chantier', exact=True).click()
                await page.get_by_role('button', name=re.compile(r'^Panneau \d+, MDF standard 10 mm')).click()
                await expect(page.get_by_role('group', name='Exemplaires découpés')).to_contain_text('0 sur 3')
            g1, g2 = (x.get_by_role('group', name='Exemplaires découpés') for x in (cnc1, cnc2))

            async def figer(r):
                await r.abort()
            # La seconde tablette ne relit pas le temps du geste : elle part d'un compte périmé.
            await ctx2.route('**/__recette/readScreenAtelier', figer)
            await g1.get_by_role('button', name='Un de plus', exact=True).click()
            await expect(g1).to_contain_text('1 sur 3')
            await g2.get_by_role('button', name='Un de plus', exact=True).click()
            await expect(cnc2.get_by_role('alert').filter(has_text='Une autre tablette')).to_be_visible()
            await expect(g2).to_contain_text('1 sur 3')
            await g2.get_by_role('button', name='Un de plus', exact=True).click()
            await expect(g2).to_contain_text('2 sur 3')
            await ctx2.unroute('**/__recette/readScreenAtelier', figer)
            await expect(g1).to_contain_text('2 sur 3', timeout=RELECTURE)
            print('ok 3 : compte périmé refusé et dit, puis les deux tablettes se rejoignent')

            envois = []

            async def perdre(r):
                envois.append(r.request.post_data_json)
                if len(envois) == 1:
                    await r.fetch(); await r.abort()
                else:
                    await r.continue_()
            await ctx1.route('**/__recette/mutateScreen', perdre)
            await g1.get_by_role('button', name='Un de plus', exact=True).click()
            await expect(g1).to_contain_text('3 sur 3')
            async with cnc1.expect_response('**/__recette/readScreenAtelier', timeout=RELECTURE):
                pass
            await expect(g1).to_contain_text('3 sur 3')
            await expect(cnc1.get_by_role('alert')).to_have_count(0)
            assert len(envois) == 2 and envois[0]['operation'] == envois[1]['operation'], envois
            await ctx1.unroute('**/__recette/mutateScreen', perdre)
            lu = await post(admin, 'base', {'sql': "SELECT faits,par FROM fabrication_panneaux WHERE cle='787c39420c38f1ec'"})
            assert lu == [{'faits': 3, 'par': 'Numérique 1'}], lu
            print('ok 4 : réponse perdue, même envoi refait, compté une fois')

            await cnc1.get_by_role('button', name='Ce qui en sort', exact=True).click()
            await cnc1.get_by_role('dialog').get_by_role('button', name=re.compile('^B1')).click()
            await expect(cnc1.get_by_role('img', name='Plan de la pièce B1')).to_be_visible()
            await expect(cnc1.get_by_role('dialog')).to_have_count(1)
            await cnc1.screenshot(path=str(OUT / 'piece-cotee.png'), animations='disabled')
            await cnc1.get_by_role('dialog').get_by_role('button', name='Fermer', exact=True).click()
            await expect(cnc1.get_by_role('dialog')).to_have_count(0)
            await cnc1.get_by_role('button', name='Matière', exact=True).click()
            await expect(cnc1.get_by_role('heading', name='Panneaux à sortir du stock')).to_be_visible()
            await cnc1.screenshot(path=str(OUT / 'matiere.png'))
            await cnc1.get_by_role('button', name='Plan de débit', exact=True).click()
            print('ok 5 : ce qui sort du panneau, plan coté et matière')

            # ── Menuiserie ──────────────────────────────────────────────────────────
            await menuiserie.goto(menuiserie_lien); await ouvrir(menuiserie, 'Menuiserie')
            await expect(menuiserie.get_by_role('button', name='Réunir', exact=True)).to_have_attribute('aria-pressed', 'true')
            await expect(menuiserie.get_by_role('button', name=re.compile('^A1 Plateau'))).to_contain_text('Découpée')
            await expect(menuiserie.get_by_role('button', name=re.compile('^A8 Étagère'))).to_contain_text('1 sur 2 découpées')
            await menuiserie.screenshot(path=str(OUT / 'reunir.png'))
            print('ok 6 : Réunir dit ce qui est découpé, repère par repère')

            apercu = await admin.new_page(); pages.append(apercu)
            apercu.on('pageerror', lambda e: erreurs.append(str(e)))
            await apercu.goto(BASE + '/apercu-ecran-cadre?metier=4'); await ouvrir(apercu, 'Numérique')
            await expect(apercu.get_by_role('status').filter(has_text='découpés')).to_have_text('1 sur 2 découpés')
            await expect(apercu.get_by_role('button', name=re.compile('^(C’est découpé|Découpé)$'))).to_be_disabled()
            print('ok 7 : aperçu du bureau identique, rien à toucher')

            # ── La référence choisie au bureau se voit en Peinture ──────────────────
            await peinture.reload(); await ouvrir(peinture, 'Peinture')
            await expect(peinture.get_by_role('button', name='Teintes', exact=True)).to_have_attribute('aria-pressed', 'true')
            await expect(peinture.get_by_text('Le chef n’a pas encore choisi la référence.')).to_be_visible()
            await expect(peinture.get_by_role('button', name='Étapes', exact=True)).to_have_count(0)
            await bureau.goto(BASE + '/bureau')
            await bureau.get_by_role('tab', name='Teintes (1 à choisir)').click()
            await bureau.get_by_role('textbox', name='Référence').fill('9005')
            await bureau.get_by_role('button', name='Choisir', exact=True).click()
            await expect(bureau.get_by_text('RAL 9005', exact=True)).to_be_visible()
            await expect(peinture.get_by_role('heading', name='RAL 9005', exact=True)).to_be_visible(timeout=RELECTURE)
            await expect(peinture.get_by_text(re.compile('^Choisie par '))).to_be_visible()
            await expect(peinture.get_by_text('Le chef n’a pas encore choisi la référence.')).to_have_count(0)
            await peinture.get_by_role('group', name='Couches').get_by_role('button', name='2', exact=True).click()
            await peinture.get_by_role('group', name='Un litre couvre').get_by_role('button', name='10 m²', exact=True).click()
            await expect(peinture.get_by_role('cell', name='1,5 L', exact=True)).to_be_visible()
            # Dans le tableau des litres, la référence s'écrit en entier.
            await expect(peinture.get_by_role('cell', name='RAL 9005', exact=True)).to_be_visible()
            await peinture.screenshot(path=str(OUT / 'teintes-1280.png'))
            print('ok 8 : RAL 9005 choisi au bureau, lu en Peinture, 1,5 L pour deux couches')

            await peinture.get_by_role('button', name='Où peindre', exact=True).click()
            await expect(peinture.get_by_role('heading', name='Pièce par pièce')).to_be_visible()
            await expect(peinture.get_by_role('row', name=re.compile('A3 Façade'))).to_contain_text('2 faces')
            await expect(peinture.get_by_role('row', name=re.compile('A2 Doublage du plateau'))).to_contain_text('Non')
            await peinture.get_by_role('button', name='Faces à peindre', exact=True).click()
            await expect(peinture.get_by_role('listitem').filter(has_text='2 faces')).to_be_visible()
            await expect(peinture.locator('.ae-pe-vue canvas')).to_be_visible()
            await peinture.screenshot(path=str(OUT / 'ou-peindre.png'))
            print('ok 9 : où peindre, volume et tableau')

            await bureau.goto(BASE + '/etapes-demo')
            await bureau.get_by_role('button', name='Ajouter une étape').click()
            await bureau.get_by_role('textbox', name='Étape 1', exact=True).fill('Étape fictive')
            await bureau.get_by_role('button', name='Enregistrer').click()
            await expect(bureau.get_by_text('Étapes enregistrées')).to_be_visible()
            await peinture.get_by_role('button', name='Étapes', exact=True).click(timeout=RELECTURE)
            etape = peinture.get_by_role('button', name=re.compile('Étape fictive'))
            await etape.click()
            await expect(etape).to_have_attribute('aria-pressed', 'true')
            await expect(etape).to_contain_text('Fait par Peinture 1')
            await expect(peinture.get_by_role('status').filter(has_text='faite')).to_have_text('1 sur 1 étape faite')
            await peinture.screenshot(path=str(OUT / 'etapes.png'))
            print('ok 10 : une étape réglée au bureau, cochée à la Peinture')

            # ── Six tailles ─────────────────────────────────────────────────────────
            await peinture.get_by_role('button', name='Teintes', exact=True).click()
            for w, h in TAILLES:
                for page, nom in ((cnc1, 'debit'), (peinture, 'teintes')):
                    await page.set_viewport_size({'width': w, 'height': h})
                    await expect(page.get_by_role('button', name='Plan de débit' if nom == 'debit' else 'Teintes', exact=True)).to_be_visible()
                    await sans_debordement(page, f'{nom} {w}×{h}')
                    await page.screenshot(path=str(OUT / f'{nom}-{w}-{h}.png'))
                await expect(cnc1.get_by_role('group', name='Exemplaires découpés')).to_be_visible()
                print(f'ok taille {w} × {h}')
            await cnc1.set_viewport_size({'width': 1280, 'height': 800})

            # ── Plan remplacé pendant la découpe ────────────────────────────────────
            avant = (await post(admin, 'base', {'sql': "SELECT id FROM fabrication_fiches WHERE genre='debit' AND retire_le IS NULL"}))[0]['id']
            debit['lots'][1]['pan'][1]['cle'] = 'aaaaaaaaaaaaaaaa'
            await post(admin, 'deposer-fiche', {'piece': None, 'genre': 'debit', 'contenu': debit, 'vue': avant})
            await expect(cnc1.get_by_text('Le plan de débit a changé.')).to_be_visible(timeout=RELECTURE)
            await cnc1.get_by_role('button', name='Tout le chantier', exact=True).click()
            await cnc1.get_by_role('button', name=re.compile(r'^Panneau \d+, MDF standard 10 mm')).click()
            await expect(cnc1.get_by_role('group', name='Exemplaires découpés')).to_contain_text('3 sur 3')
            print('ok 11 : plan remplacé, message, panneaux identiques toujours comptés')
            assert not erreurs, erreurs
            print('TOUT OK')
        except Exception:
            for i, page in enumerate(pages):
                print('FAILED', i, page.url)
                await page.screenshot(path=str(OUT / f'echec-{i}.png'))
            print(await pages[-1].locator('body').aria_snapshot()); print(erreurs)
            raise
        finally:
            await navigateur.close()


asyncio.run(main())
