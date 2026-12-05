# Parcours navigateur du banc fictif « numérotation XXXX-YY-RN » (127.0.0.1:8084, base jetable locale banc6, données 100 % fictives).
# Préalable : bash e2e/devis/banc-separes.sh (charge docs/propositions/devis-numerotation-a-approuver.sql), puis un aller-retour fictif d'un lot.
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright, expect
OUT = Path('/dev-server/captures-devis-numerotation'); BASE = 'http://127.0.0.1:8084/'
expect.set_options(timeout=15_000)
async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        erreurs = []
        async def ouvrir(largeur, hauteur):
            ctx = await browser.new_context(viewport={'width': largeur, 'height': hauteur})
            page = await ctx.new_page()
            page.on('pageerror', lambda e: erreurs.append(str(e)))
            await ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith(BASE) else r.abort())
            await page.goto(f'{BASE}?moi=chargee&affaire=9909')
            await expect(page.get_by_role('button', name='Nouveau devis', exact=True)).to_be_visible()
            return page
        page = await ouvrir(1366, 900)
        # Le principal d'avant garde 9909 ; le lot revenu d'un déplacement porte le rang suivant et son ancien numéro.
        await expect(page.get_by_role('row', name='Devis 9909', exact=True)).to_contain_text('Principal')
        await expect(page.get_by_text('(anciennement 6001-', exact=False).first).to_be_visible()
        await page.screenshot(path=str(OUT / '1366-1-liste.png'), animations='disabled', full_page=True)
        # Nouveau devis séparé : texte de la fenêtre, puis numéro de l'affaire + rang suivant.
        avant = await page.get_by_role('row').count()
        await page.get_by_role('button', name='Nouveau devis séparé…').click()
        dlg = page.get_by_role('dialog', name='Nouveau devis séparé')
        await expect(dlg).to_contain_text('garde le numéro de l’affaire, suivi de son rang')
        await page.screenshot(path=str(OUT / '1366-2-fenetre.png'), animations='disabled')
        await dlg.get_by_role('radio', name='Lot').check()
        await dlg.get_by_label('Intitulé court').fill('Lot fictif signalétique')
        await dlg.get_by_role('button', name='Créer le brouillon').click()
        await expect(page.get_by_label('Devis ouvert')).to_contain_text('9909-06-R1')
        await expect(page.get_by_text('Lot fictif signalétique').first).to_be_visible()
        numeros = await page.locator('tr[aria-label^="Devis 9909-"]').evaluate_all('rs => rs.map(r => r.getAttribute("aria-label"))')
        print('1366 devis de l’affaire :', numeros)
        assert all(n.startswith('Devis 9909-') for n in numeros) and len(numeros) >= 3, numeros
        await page.screenshot(path=str(OUT / '1366-3-apres-creation.png'), animations='disabled', full_page=True)
        m = await ouvrir(390, 844)
        await expect(m.get_by_text('Lot fictif signalétique').first).to_be_visible()
        await expect(m.get_by_text('(anciennement 6001-', exact=False).first).to_be_visible()
        debord = await m.evaluate('document.documentElement.scrollWidth - window.innerWidth')
        await m.screenshot(path=str(OUT / '390-1-liste.png'), animations='disabled', full_page=True)
        print('390 ok, débordement horizontal de la page :', debord, 'px')
        print('erreurs de page :', erreurs)
        await browser.close()
asyncio.run(main())
