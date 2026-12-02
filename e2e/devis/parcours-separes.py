# Parcours navigateur du banc fictif « devis séparés » (127.0.0.1:8084, base jetable locale banc6, données 100 % fictives).
import asyncio, re
from pathlib import Path
from playwright.async_api import async_playwright, expect
OUT = Path('/dev-server/captures-devis-separes'); BASE = 'http://127.0.0.1:8084/'
expect.set_options(timeout=15_000)
async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        erreurs = []
        async def ouvrir(largeur, hauteur, affaire='9909', extra=''):
            ctx = await browser.new_context(viewport={'width': largeur, 'height': hauteur})
            page = await ctx.new_page()
            page.on('pageerror', lambda e: erreurs.append(str(e)))
            page.on('console', lambda m: erreurs.append(m.text) if m.type == 'error' and 'status of 400' not in m.text else None)
            await ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith(BASE) else r.abort())
            await page.goto(f'{BASE}?moi=chargee&affaire={affaire}{extra}')
            await expect(page.get_by_role('button', name='Nouveau devis', exact=True)).to_be_visible()
            return page
        ligne = lambda page, numero: page.get_by_role('row').filter(has_text=numero)
        totaux = lambda page: page.get_by_label('Totaux des devis de l’affaire')
        page = None
        try:
            # ================= 1 366 px : parcours complet =================
            page = await ouvrir(1366, 900)
            await expect(page.get_by_role('heading', name='Devis de l’affaire (4)')).to_be_visible()
            await expect(totaux(page)).to_contain_text('En cours : 15 000 à 21 000 € HT')
            await expect(totaux(page)).to_contain_text('une seule est comptée')
            await expect(page.get_by_role('row', name='Devis 9909', exact=True)).to_contain_text('Principal')
            await expect(page.get_by_role('row', name='Devis 9910', exact=True)).to_contain_text('Option9910« Variante bois massif »Option du devis 9909· choix entre options')
            await expect(page.get_by_role('row', name='Devis 9911', exact=True)).to_contain_text('Option du devis 9909')
            await expect(page.get_by_role('row', name='Devis 9912', exact=True)).to_contain_text('Lot9912« Lot éclairage »')
            await expect(ligne(page, '9909-R1')).to_contain_text('Remplacé')
            await expect(ligne(page, '9910-R1')).to_contain_text('R1')
            await page.screenshot(path=str(OUT / '1366-1-liste-options.png'), animations='disabled')
            print('1366 ok liste groupée par devis, fourchette du choix d’options')

            # --- Fenêtre « Nouveau devis séparé… » ---
            await page.get_by_role('button', name='Nouveau devis séparé…').click()
            dlg = page.get_by_role('dialog', name='Nouveau devis séparé')
            creer = dlg.get_by_role('button', name='Créer le brouillon')
            await expect(creer).to_be_disabled()
            await dlg.get_by_role('radio', name=re.compile('^Avenant')).check()
            await dlg.get_by_label('Intitulé court').fill('Estrade')
            await expect(dlg.get_by_role('status')).to_contain_text('n’a pas de version signée')
            await expect(creer).to_be_disabled()
            await dlg.get_by_role('radio', name=re.compile('^Lot')).check()
            await dlg.get_by_label('Intitulé court').fill('ab')
            await expect(dlg.get_by_role('status')).to_contain_text('Intitulé obligatoire')
            await dlg.get_by_label('Intitulé court').fill('Lot mobilier')
            await expect(creer).to_be_enabled()
            await page.screenshot(path=str(OUT / '1366-2-nouveau-devis-separe.png'), animations='disabled')
            await creer.click()
            await expect(page.get_by_role('heading', name='Devis de l’affaire (5)')).to_be_visible()
            await expect(page.get_by_role('row', name='Devis 9914', exact=True)).to_contain_text('Lot9914« Lot mobilier »')
            await expect(ligne(page, '9914-R1')).to_contain_text('Brouillon')
            await expect(page.get_by_label('Devis ouvert')).to_contain_text('9914-R1')
            await expect(page.get_by_label('Devis ouvert')).to_contain_text('Lot — Lot mobilier')
            print('1366 ok création d’un lot : nouveau numéro 9914-R1, brouillon, devis existants intacts')

            # --- Option signée : les autres sortent en « Non retenue » ---
            await ligne(page, '9910-R1').click()
            await expect(page.get_by_label('Devis ouvert')).to_contain_text('Option du devis 9909 — Variante bois massif')
            await page.get_by_role('button', name='Banc : signer 9910-R1').click()
            await expect(ligne(page, '9910-R1')).to_contain_text('Signé')
            await expect(ligne(page, '9911-R1')).to_contain_text('Non retenue')
            await expect(ligne(page, '9909-R2')).to_contain_text('Non retenue')
            await expect(ligne(page, '9909-R1')).to_contain_text('Remplacé')
            await expect(ligne(page, '9912-R1')).to_contain_text('Brouillon')
            await expect(totaux(page)).to_contain_text('Signé : 15 000 € HT')
            await expect(totaux(page)).to_contain_text('En cours : 3 000 € HT')
            await ligne(page, '9911-R1').click()
            await expect(page.get_by_label('Devis ouvert')).to_contain_text('Option non retenue : le devis 9910-R1 a été signé')
            await page.screenshot(path=str(OUT / '1366-3-option-signee-non-retenue.png'), animations='disabled')
            print('1366 ok option signée : autres options « Non retenue », journal, lot intact, totaux')
            await page.context.close()

            # --- Chantier signé : avenant ---
            page = await ouvrir(1366, 900, '6001')
            await expect(page.get_by_role('heading', name='Devis de l’affaire (2)')).to_be_visible()
            av = page.get_by_role('row').filter(has_text='« Estrade supplémentaire »')
            await expect(av).to_contain_text('Avenant au devis DS-FICTIF-1-1')
            await expect(totaux(page)).to_contain_text('Signé : 400 € HT')
            await expect(totaux(page)).to_contain_text('En cours : 500 € HT')
            await expect(page.get_by_role('row', name=re.compile('^DS-FICTIF-1-1 R1'))).to_contain_text('Signé')
            await page.screenshot(path=str(OUT / '1366-4-chantier-avenant.png'), animations='disabled')
            print('1366 ok chantier signé : avenant envoyé, principal toujours signé, totaux')
            await page.context.close()

            # --- Base pas encore mise à jour : rien de nouveau n’apparaît ---
            page = await ouvrir(1366, 900, '9909', '&fonction=absente')
            await expect(page.get_by_role('heading', name='Devis', exact=True)).to_be_visible()
            await expect(ligne(page, '9909-R2')).to_be_visible()
            await expect(page.get_by_role('button', name='Nouveau devis séparé…')).to_have_count(0)
            await expect(totaux(page)).to_have_count(0)
            await expect(page.get_by_text('Non retenue')).to_have_count(0)
            await page.screenshot(path=str(OUT / '1366-5-avant-migration.png'), animations='disabled')
            print('1366 ok avant migration : liste d’avant, aucun bouton ni total nouveau')
            await page.context.close()

            # ================= 390 px : mêmes écrans, état après le parcours =================
            page = await ouvrir(390, 844)
            await expect(page.get_by_role('heading', name='Devis de l’affaire (5)')).to_be_visible()
            await expect(totaux(page)).to_contain_text('Signé : 15 000 € HT')
            await expect(ligne(page, '9911-R1')).to_contain_text('Non retenue')
            await page.screenshot(path=str(OUT / '390-1-liste.png'), animations='disabled')
            await page.get_by_role('button', name='Nouveau devis séparé…').click()
            dlg = page.get_by_role('dialog', name='Nouveau devis séparé')
            await dlg.get_by_role('radio', name=re.compile('^Option')).check()
            await expect(dlg.get_by_text('Le devis de référence fait partie du choix')).to_be_visible()
            await dlg.get_by_label('Intitulé court').fill('Variante tissu')
            await expect(dlg.get_by_role('button', name='Créer le brouillon')).to_be_enabled()
            boite = await dlg.bounding_box()
            assert boite and boite['x'] >= 0 and boite['x'] + boite['width'] <= 390, boite
            await page.screenshot(path=str(OUT / '390-2-nouveau-devis-separe.png'), animations='disabled')
            await dlg.get_by_role('button', name='Annuler').click()
            await expect(page.get_by_role('heading', name='Devis de l’affaire (5)')).to_be_visible()
            print('390 ok liste, totaux, fenêtre dans l’écran, annulation sans création')
            await page.context.close()
            page = await ouvrir(390, 844, '6001')
            await expect(totaux(page)).to_contain_text('En cours : 500 € HT')
            await page.screenshot(path=str(OUT / '390-3-chantier-avenant.png'), animations='disabled')
            print('390 ok chantier signé avec avenant')
            assert not erreurs, erreurs
            print('PARCOURS « DEVIS SÉPARÉS » RÉUSSI')
        except Exception:
            if page:
                print('ÉCHEC à', page.url); print(await page.locator('body').aria_snapshot())
                await page.screenshot(path=str(OUT / 'echec.png'))
            print('erreurs console :', erreurs)
            raise
        await browser.close()
asyncio.run(main())
