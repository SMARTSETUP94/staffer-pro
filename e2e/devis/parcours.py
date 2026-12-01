# Parcours navigateur du banc fictif « devis signé → refusé » (127.0.0.1:8084, base jetable locale).
import asyncio, sys
from pathlib import Path
from playwright.async_api import async_playwright, expect
OUT = Path('/tmp/browser/devis-refus'); BASE = 'http://127.0.0.1:8084/'
async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        erreurs = []
        async def ouvrir(largeur, hauteur, moi, fonction='presente'):
            ctx = await browser.new_context(viewport={'width': largeur, 'height': hauteur})
            page = await ctx.new_page()
            page.on('pageerror', lambda e: erreurs.append(str(e)))
            page.on('console', lambda m: erreurs.append(m.text) if m.type == 'error' and fonction != 'absente' else None)
            await ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith(BASE) else r.abort())
            await page.goto(f'{BASE}?moi={moi}&fonction={fonction}')
            await expect(page.get_by_role('heading', name='6001 · Chantier fictif 1')).to_be_visible()
            return page
        async def fenetre(page, numero):
            await page.locator(f'[data-devis="{numero}"]').get_by_role('button', name='Refusé (après signature)…').click()
            dlg = page.get_by_role('dialog'); await expect(dlg.get_by_text('Conséquences détectées')).to_be_visible()
            await expect(dlg.get_by_text('Vérification en cours…')).to_have_count(0)
            return dlg
        async def motif(page, dlg, libelle):
            await dlg.get_by_role('combobox', name='Motif du refus').click()
            await page.get_by_role('option', name=libelle, exact=True).click()
        page = None
        try:
            # --- Fonction absente : aucun bouton, à 1 366 et 390 px ---
            for l, h in ((1366, 768), (390, 844)):
                page = await ouvrir(l, h, 'chargee', 'absente')
                await expect(page.locator('main')).to_have_attribute('data-refus-disponible', 'false')
                await expect(page.get_by_role('button', name='Refusé (après signature)…')).to_have_count(0)
                await page.screenshot(path=OUT / f'{l}-fonction-absente-bouton-masque.png')
                await page.context.close()
            print('0 ok : fonction absente, bouton masqué à 1 366 et 390 px')
            # --- 1 366 px, chargée d'affaires : fonction présente, bouton visible ---
            page = await ouvrir(1366, 768, 'chargee')
            await expect(page.locator('main')).to_have_attribute('data-refus-disponible', 'true')
            await expect(page.locator('[data-devis="DS-FICTIF-1-1"]').get_by_role('button', name='Refusé (après signature)…')).to_be_visible()
            await page.screenshot(path=OUT / '1366-fonction-presente-bouton-visible.png')
            print('0 bis ok : fonction présente, bouton visible')
            dlg = await fenetre(page, 'DS-FICTIF-1-1')
            await expect(dlg.get_by_text('C’était le seul devis signé du chantier 6001. Le chantier reste signé : phase, planning, écrans atelier et fabrication inchangés. Seuls le chiffre signé et les totaux baissent.')).to_be_visible()
            c1 = page.locator('section[aria-label="Chantier 6001"]')
            await expect(c1.get_by_text('Phase du chantier : Signé · Chiffre signé : 400 € HT')).to_be_visible()
            await expect(dlg.get_by_text('2 pièces de fabrication reprises de ce devis, dont 0 validation atelier. Rien n’est supprimé ni modifié.')).to_be_visible()
            confirmer = dlg.get_by_role('button', name='Passer en refusé')
            await expect(confirmer).to_be_disabled(); print('1 ok : sans motif, confirmation impossible')
            await motif(page, dlg, 'Autre')
            await expect(dlg.get_by_text('Précisez le motif.')).to_be_visible(); await expect(confirmer).to_be_disabled()
            await expect(dlg.get_by_role('button', name='Refuser et créer une nouvelle version')).to_be_disabled()
            await page.screenshot(path=OUT / '1366-seul-devis-signe-motif-obligatoire.png')
            await motif(page, dlg, 'Annulation client')
            await dlg.get_by_label('Précision (facultative)').fill('Client fictif désisté')
            await expect(confirmer).to_be_enabled(); await confirmer.click()
            l1 = page.locator('[data-devis="DS-FICTIF-1-1"]')
            await expect(l1.get_by_text('Refusé', exact=True)).to_be_visible()
            await expect(l1.get_by_text('par Chloé Exemple · motif : Annulation client — Client fictif désisté')).to_be_visible()
            await expect(l1.get_by_role('button', name='Refusé (après signature)…')).to_have_count(0)
            await expect(c1.get_by_text('Phase du chantier : Signé · Chiffre signé : 0 € HT')).to_be_visible()
            await c1.screenshot(path=OUT / '1366-seul-devis-refuse-chantier-reste-signe.png')
            await expect(page.locator('section[aria-label="Chantier 6001"]').get_by_text('Fabrication : 2 pièces · 0 validation(s) atelier')).to_be_visible()
            print('2 ok : seul devis signé refusé, motif/auteur/date tracés, fabrication intacte')
            dlg = await fenetre(page, 'DS-FICTIF-2-1')
            await expect(dlg.get_by_text('1 autre devis signé reste sur ce chantier.')).to_be_visible()
            await expect(dlg.get_by_text('Le chantier reste signé')).to_have_count(0)
            c2 = page.locator('section[aria-label="Chantier 6002"]')
            await expect(c2.get_by_text('Phase du chantier : Signé · Chiffre signé : 1 000 € HT')).to_be_visible()
            await page.screenshot(path=OUT / '1366-deux-devis-signes.png')
            await motif(page, dlg, 'Erreur de saisie'); await dlg.get_by_role('button', name='Passer en refusé').click()
            await expect(page.locator('[data-devis="DS-FICTIF-2-1"]').get_by_text('motif : Erreur de saisie')).to_be_visible()
            await expect(page.locator('[data-devis="DS-FICTIF-2-SUP"]').get_by_text('Signé', exact=True)).to_be_visible()
            await expect(c2.get_by_text('Phase du chantier : Signé · Chiffre signé : 600 € HT')).to_be_visible()
            await c2.screenshot(path=OUT / '1366-deux-devis-signes-apres.png')
            print('3 ok : supplément resté signé')
            dlg = await fenetre(page, 'DS-FICTIF-3-1')
            await expect(dlg.get_by_text('Devis déjà transféré à Pennylane (D-FICTIF-0001) : à annuler ou corriger aussi dans Pennylane. Staffing n’y fait aucune action.')).to_be_visible()
            await expect(dlg.get_by_role('link', name='Ouvrir dans Pennylane')).to_be_visible()
            await expect(dlg.get_by_role('button', name='Passer en refusé')).to_be_in_viewport(ratio=1)
            await page.screenshot(path=OUT / '1366-pennylane.png')
            await motif(page, dlg, 'Autre'); await dlg.get_by_label('Précision (obligatoire)').fill('Erreur fictive de client')
            await dlg.get_by_role('button', name='Passer en refusé').click()
            await expect(page.locator('[data-devis="DS-FICTIF-3-1"]').get_by_text('motif : Autre — Erreur fictive de client')).to_be_visible()
            await expect(page.locator('section[aria-label="Chantier 6003"]').get_by_text('Phase du chantier : Signé · Chiffre signé : 0 € HT')).to_be_visible()
            print('4 ok : devis Pennylane refusé avec avertissement')
            await page.screenshot(path=OUT / '1366-apres-refus-historique.png')
            await page.context.close()
            # --- 390 px, chargée d'affaires : objets validés + nouvelle version ---
            page = await ouvrir(390, 844, 'chargee')
            dlg = await fenetre(page, 'DS-FICTIF-4-1')
            await expect(dlg.get_by_text('2 pièces de fabrication reprises de ce devis, dont 1 validation atelier. Rien n’est supprimé ni modifié.')).to_be_visible()
            await expect(dlg.get_by_text('Le chantier reste signé')).to_be_visible()
            await expect(page.locator('section[aria-label="Chantier 6004"]').get_by_text('Phase du chantier : Signé · Chiffre signé : 400 € HT')).to_be_visible()
            raccourci = dlg.get_by_role('button', name='Refuser et créer une nouvelle version')
            await expect(dlg.get_by_role('button', name='Passer en refusé')).to_be_in_viewport(ratio=1); await page.screenshot(path=OUT / '390-objets-valides.png')
            largeur = await page.evaluate('document.documentElement.scrollWidth'); assert largeur <= 390, f'débordement horizontal {largeur}'
            await raccourci.click()
            await expect(page.get_by_role('status').filter(has_text='Nouvelle version ouverte : DS-FICTIF-4-1-R2')).to_be_visible()
            await expect(page.locator('[data-devis="DS-FICTIF-4-1"]').get_by_text('motif : Renégociation après signature · nouvelle version créée')).to_be_visible()
            await expect(page.locator('[data-devis="DS-FICTIF-4-1-R2"]').get_by_text('Brouillon', exact=True)).to_be_visible()
            await expect(page.locator('section[aria-label="Chantier 6004"]').get_by_text('Fabrication : 2 pièces · 1 validation(s) atelier')).to_be_visible()
            await expect(page.locator('section[aria-label="Chantier 6004"]').get_by_text('Phase du chantier : Signé · Chiffre signé : 0 € HT')).to_be_visible()
            await page.locator('section[aria-label="Chantier 6004"]').screenshot(path=OUT / '390-nouvelle-version.png')
            print('5 ok : refus + nouvelle version brouillon, pièces et validation conservées')
            await page.context.close()
            # --- Autre commercial : pas d'action ; admin : bandeaux Fabrication ---
            page = await ouvrir(1366, 768, 'autre')
            await expect(page.get_by_role('button', name='Refusé (après signature)…')).to_have_count(0); print('6 ok : action absente pour un autre commercial')
            await page.context.close()
            for l, h in ((1366, 768), (390, 844)):
                page = await ouvrir(l, h, 'admin')
                await expect(page.get_by_text('Devis DS-FICTIF-1-1 non signé (refusé après signature) — objets conservés à titre indicatif')).to_be_visible()
                await expect(page.get_by_text('Devis DS-FICTIF-4-1 non signé (refusé après signature) — objets conservés à titre indicatif')).to_be_visible()
                await page.screenshot(path=OUT / f'{l}-bandeaux-fabrication.png'); await page.context.close()
            print('7 ok : bandeau « devis non signé » sur les chantiers sans devis signé')
            assert not erreurs, erreurs
            print('PARCOURS OK')
        except Exception:
            if page:
                print('URL', page.url); print(await page.locator('body').aria_snapshot()); await page.screenshot(path=OUT / 'failure.png')
            print('erreurs console', erreurs); raise
        finally:
            await browser.close()
asyncio.run(main())
