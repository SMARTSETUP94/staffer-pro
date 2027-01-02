# Lot 2.29 au bureau : « Teintes » et « Étapes de peinture », composants réels, SQL proposé en mémoire, aucun réseau extérieur.
# Lancer après : bun e2e/fabrication/isolated-server.ts (banc neuf).
import asyncio, json, re
from pathlib import Path
from playwright.async_api import async_playwright, expect

BASE = 'http://127.0.0.1:8081'
OUT = Path('/tmp/browser/debit-peinture'); OUT.mkdir(parents=True, exist_ok=True)
H = {'Origin': BASE, 'Content-Type': 'application/json'}
FINITION = json.loads(Path('src/lib/fabrication/__tests__/fiches/finition-essai.json').read_text())


async def post(ctx, nom, data=None):
    r = await ctx.request.post(BASE + '/__recette/' + nom, headers=H, data=json.dumps(data or {}))
    assert r.ok, await r.text()
    return await r.json()


async def main():
    async with async_playwright() as p:
        navigateur = await p.chromium.launch(headless=True)
        ctx = await navigateur.new_context(viewport={'width': 1280, 'height': 1800})
        erreurs = []

        async def route(r):
            if r.request.url.startswith(BASE) or r.request.url.startswith(('data:', 'blob:')):
                await r.continue_()
            else:
                erreurs.append('réseau extérieur ' + r.request.url); await r.abort()
        await ctx.route('**/*', route)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: erreurs.append(str(e)))
        historique = page.get_by_role('tab', name='Historique des validations')
        teintes = page.get_by_role('tab', name=re.compile('^Teintes'))

        await page.goto(BASE + '/bureau')
        await expect(historique).to_be_visible()
        await expect(teintes).to_have_count(0)
        await page.goto(BASE + '/etapes-demo')
        await expect(page.get_by_text('Onglet absent')).to_be_visible()
        print('1 ok : sans le SQL, aucun onglet nouveau')

        await post(ctx, 'activer-fiches')
        await post(ctx, 'activer-debit')
        await page.goto(BASE + '/bureau')
        await expect(historique).to_be_visible()
        await expect(teintes).to_have_count(0)
        print('2 ok : SQL appliqué mais rien à peindre, toujours pas d’onglet')

        piece = (await post(ctx, 'ajouter-piece', {'nom': 'Comptoir fictif', 'quantite': 1, 'metiers': [3]}))['id']
        await post(ctx, 'deposer-fiche', {'piece': piece, 'genre': 'finition', 'contenu': FINITION})
        await page.goto(BASE + '/bureau')
        await page.get_by_role('tab', name='Teintes (1 à choisir)').click()
        await expect(page.get_by_text('Référence à choisir')).to_be_visible()
        champ = page.get_by_role('textbox', name='Référence')
        await champ.fill('90')
        await page.get_by_role('button', name='Choisir', exact=True).click()
        await expect(page.get_by_text('Une référence RAL a quatre chiffres')).to_be_visible()
        await champ.fill('9005')
        await page.get_by_role('button', name='Choisir', exact=True).click()
        await expect(page.get_by_text('RAL 9005', exact=True)).to_be_visible()
        await expect(page.get_by_text(re.compile('^choisie par '))).to_be_visible()
        await expect(page.get_by_role('tab', name='Teintes', exact=True)).to_be_visible()
        await page.screenshot(path=str(OUT / 'teintes.png'))
        await page.set_viewport_size({'width': 390, 'height': 844})
        # Constat, sans correction ici (écran fourni tel quel) : la barre d'onglets dépasse sur un téléphone.
        print('   à 390 points, la page fait', await page.evaluate('document.documentElement.scrollWidth'), 'points de large')
        await page.screenshot(path=str(OUT / 'teintes-390.png'))
        await page.set_viewport_size({'width': 1280, 'height': 1800})
        await page.get_by_role('button', name='Effacer le choix').click()
        await expect(page.get_by_text('Référence à choisir')).to_be_visible()
        print('3 ok : RAL incomplet refusé, RAL 9005 choisi pour le chantier puis effacé')

        await page.goto(BASE + '/etapes-demo')
        await expect(page.get_by_text('Aucune étape réglée.')).to_be_visible()
        await page.get_by_role('button', name='Ajouter une étape').click()
        await expect(page.get_by_role('button', name='Enregistrer')).to_be_disabled()
        await page.get_by_role('textbox', name='Étape 1', exact=True).fill('Étape fictive')
        await page.get_by_role('button', name='Enregistrer').click()
        await expect(page.get_by_text('Étapes enregistrées')).to_be_visible()
        await page.reload()
        await expect(page.get_by_role('textbox', name='Étape 1', exact=True)).to_have_value('Étape fictive')
        await page.screenshot(path=str(OUT / 'etapes.png'))
        print('4 ok : étapes vides au départ, une étape réglée et relue')
        assert not erreurs, erreurs
        print('TOUT OK')
        await navigateur.close()


asyncio.run(main())
