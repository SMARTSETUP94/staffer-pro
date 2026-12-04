# Parcours navigateur du banc fictif « dimensions des matériaux » (127.0.0.1:8084, base jetable locale banc7, données 100 % fictives).
# Relancer `bash e2e/devis/banc-materiaux.sh` avant chaque passage : le parcours écrit dans la base du banc.
import asyncio, re
from pathlib import Path
from playwright.async_api import async_playwright, expect
OUT = Path('/dev-server/captures-devis-materiaux'); OUT.mkdir(exist_ok=True); BASE = 'http://127.0.0.1:8084/'
expect.set_options(timeout=15_000)
async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        erreurs = []
        async def ouvrir(largeur, hauteur, extra=''):
            ctx = await browser.new_context(viewport={'width': largeur, 'height': hauteur})
            page = await ctx.new_page()
            page.on('pageerror', lambda e: erreurs.append(str(e)))
            page.on('console', lambda m: erreurs.append(m.text) if m.type == 'error' and 'status of 400' not in m.text else None)
            await ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith(BASE) else r.abort())
            await page.goto(f'{BASE}?moi=chargee{extra}', wait_until='domcontentloaded')
            await expect(page.get_by_role('heading', name='Matériaux', exact=True)).to_be_visible()
            return page
        def rang(page, designation):  # ligne(s) du tableau Matériaux portant exactement cette désignation
            return page.get_by_role('row').filter(has=page.get_by_text(designation, exact=True))
        pastilles = lambda page: page.get_by_text('épaisseur à vérifier', exact=True)
        async def largeur_ok(page, tag):
            deborde = await page.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1')
            assert not deborde, f'{tag} : la page déborde en largeur'
        page = None
        try:
            for (l, h, tag) in [(1366, 768, '1366'), (390, 844, '390')]:
                # ====== Base d'avant la migration : rien de nouveau n'apparaît, rien ne casse ======
                page = await ouvrir(l, h, '&fonction=absente')
                await expect(page.get_by_test_id('materiau-dimensions')).to_have_count(0)
                await expect(pastilles(page)).to_have_count(0)
                await expect(page.get_by_role('button', name='Vérifié', exact=True)).to_have_count(0)
                await expect(rang(page, 'Tasseau fictif — 27×27').get_by_text('Fournisseur fictif Un · TF-27 · ml', exact=False)).to_be_visible()
                await page.screenshot(path=str(OUT / f'{tag}-0-avant-migration.png'), animations='disabled')
                print(f'{tag} ok avant migration : éditeur inchangé (unité sur la ligne fournisseur, aucune pastille)')
                await page.context.close()

                # ====== Devis déjà envoyé : dimensions visibles, jamais de pastille ======
                page = await ouvrir(l, h, '&devis=envoye')
                await expect(page.get_by_role('heading', name='9909-R2 · Envoyé')).to_be_visible()
                await expect(rang(page, 'Panneau fictif — 2800×2070').get_by_test_id('materiau-dimensions')).to_have_text('ép. 12 mm · 2800 × 2070 mm · m²')
                await expect(pastilles(page)).to_have_count(0)
                await expect(page.get_by_role('button', name='Vérifié', exact=True)).to_have_count(0)
                await page.screenshot(path=str(OUT / f'{tag}-1-devis-envoye.png'), animations='disabled')
                print(f'{tag} ok devis envoyé : dimensions affichées, aucune pastille')
                await page.context.close()

                # ====== Brouillon : ligne de dimensions, pastilles ======
                page = await ouvrir(l, h)
                await expect(page.get_by_role('heading', name='9909-R1 · Brouillon')).to_be_visible()
                anciennes = rang(page, 'Panneau fictif — 2800×2070')           # lignes d'avant la migration : désignation non réécrite
                await expect(anciennes).to_have_count(2)
                await expect(anciennes.nth(0).get_by_test_id('materiau-dimensions')).to_have_text('ép. 19 mm · 2800 × 2070 mm · m²')        # ajout humain : pas de pastille
                await expect(anciennes.nth(1).get_by_test_id('materiau-dimensions')).to_contain_text('ép. 19 mm · 2800 × 2070 mm · m²')     # remplissage de Claude
                await expect(anciennes.nth(1).get_by_text('épaisseur à vérifier', exact=True)).to_be_visible()
                await expect(rang(page, 'Tasseau fictif — 27×27').get_by_test_id('materiau-dimensions')).to_have_text('ép. 27 mm · 2400 mm · ml')
                await expect(rang(page, 'Vis fictives').get_by_test_id('materiau-dimensions')).to_have_count(0)                                # rien de connu : pas de ligne
                await expect(rang(page, 'Colle fictive').get_by_test_id('materiau-dimensions')).to_have_text('u')
                await expect(rang(page, 'Panneau fictif 30 mm — 2800×2070').get_by_test_id('materiau-dimensions')).to_have_text('ép. 30 mm · 2800 × 2070 mm · m²')  # épaisseur confirmée par Claude
                sup = rang(page, 'Panneau fictif 12 mm — 2800×2070')
                if tag == '1366': await expect(sup.get_by_text('épaisseur à vérifier', exact=True)).to_be_visible()
                await expect(page.get_by_label('Note du devis')).to_contain_text('Épaisseur supposée : Panneau fictif 12 mm — 2800×2070 (objet « Comptoir fictif »)')
                await expect(page.get_by_text(re.compile(r'null|undefined|NaN'))).to_have_count(0)
                await largeur_ok(page, tag)
                await page.get_by_role('heading', name='Matériaux', exact=True).scroll_into_view_if_needed()
                await page.screenshot(path=str(OUT / f'{tag}-2-brouillon-dimensions-pastilles.png'), animations='disabled')
                await anciennes.nth(1).screenshot(path=str(OUT / f'{tag}-2b-ligne-a-verifier.png'), animations='disabled')
                if tag == '1366':
                    await expect(pastilles(page)).to_have_count(2)
                    print('1366 ok brouillon : dimensions sous la désignation, 2 pastilles (ligne reprise + épaisseur supposée)')
                    # --- « Vérifié » lève la pastille de la ligne ---
                    await sup.get_by_role('button', name='Vérifié', exact=True).click()
                    await expect(sup.get_by_text('épaisseur à vérifier', exact=True)).to_have_count(0)
                    await expect(pastilles(page)).to_have_count(1)
                    await expect(sup.get_by_test_id('materiau-dimensions')).to_have_text('ép. 12 mm · 2800 × 2070 mm · m²')
                    await page.screenshot(path=str(OUT / '1366-3-apres-verifie.png'), animations='disabled')
                    print('1366 ok « Vérifié » : pastille levée, dimensions conservées')
                else:
                    await expect(pastilles(page)).to_have_count(1)   # l'autre a été levée par le parcours à 1 366 px
                    print('390 ok brouillon : dimensions sur plusieurs lignes sans coupure, page sans débordement')

                # ====== Fenêtre d'ajout : pastille d'épaisseur et « existe en … » ======
                await page.get_by_role('button', name='Matériau', exact=True).click()
                dlg = page.get_by_role('dialog')
                await dlg.get_by_placeholder('mdf 19, tube 40x40x2, dibond 3 blanc…').fill('panneau fictif')
                r19 = dlg.get_by_role('button').filter(has_text='Fournisseur fictif Un').filter(has_text='2800×2070').filter(has=page.get_by_test_id('pastille-epaisseur').get_by_text('19 mm', exact=True))
                await expect(r19).to_have_count(1)
                await expect(r19.get_by_test_id('mention-epaisseurs')).to_have_text('existe en 12 · 19 · 30 mm')
                autre_format = dlg.get_by_role('button').filter(has_text='2440×1220')
                await expect(autre_format.get_by_test_id('pastille-epaisseur')).to_have_text('19 mm')
                await expect(autre_format.get_by_test_id('mention-epaisseurs')).to_have_count(0)            # ce format n'existe qu'en une épaisseur
                await page.evaluate("Promise.all(document.getAnimations().map(a => a.finished.catch(() => null)))")
                await page.screenshot(path=str(OUT / f'{tag}-4-recherche-epaisseurs.png'), animations='disabled')
                r30 = dlg.get_by_role('button').filter(has=page.get_by_test_id('pastille-epaisseur').get_by_text('30 mm', exact=True))
                await r30.click()
                await expect(dlg.get_by_test_id('pastille-epaisseur')).to_have_text('30 mm')
                await expect(dlg.get_by_test_id('mention-epaisseurs')).to_have_text('existe en 12 · 19 · 30 mm')
                await page.screenshot(path=str(OUT / f'{tag}-5-article-choisi.png'), animations='disabled')
                avant = await rang(page, 'Panneau fictif 30 mm — 2800×2070').count()
                await dlg.get_by_role('button', name='Ajouter', exact=True).click()
                await expect(dlg).to_have_count(0)
                await expect(rang(page, 'Panneau fictif 30 mm — 2800×2070')).to_have_count(avant + 1)     # ajout par une personne : désignation avec épaisseur, aucun refus
                await expect(pastilles(page)).to_have_count(1)                                              # … et pas de pastille
                await largeur_ok(page, tag)
                print(f'{tag} ok fenêtre d\'ajout : pastille d\'épaisseur, « existe en 12 · 19 · 30 mm », ajout humain sans pastille')
                # --- Produit à épaisseur unique : aucune mention ---
                await page.get_by_role('button', name='Matériau', exact=True).click()
                dlg = page.get_by_role('dialog')
                await dlg.get_by_placeholder('mdf 19, tube 40x40x2, dibond 3 blanc…').fill('tasseau fictif')
                tasseau = dlg.get_by_role('button').filter(has_text='Tasseau fictif')
                await expect(tasseau.get_by_test_id('pastille-epaisseur')).to_have_text('27 mm')
                await expect(tasseau.get_by_test_id('mention-epaisseurs')).to_have_count(0)
                # --- Accès rapide « Dans ce devis » : mêmes pastilles ---
                await dlg.get_by_role('tab', name='Dans ce devis').click()
                rapide = dlg.get_by_role('tabpanel').get_by_role('button').filter(has_text='Panneau fictif').filter(has=page.get_by_test_id('pastille-epaisseur').get_by_text('30 mm', exact=True))
                await expect(rapide.get_by_test_id('mention-epaisseurs')).to_have_text('existe en 12 · 19 · 30 mm')
                await page.evaluate("Promise.all(document.getAnimations().map(a => a.finished.catch(() => null)))")
                await page.screenshot(path=str(OUT / f'{tag}-6-acces-rapides.png'), animations='disabled')
                print(f'{tag} ok épaisseur unique sans mention ; accès rapides avec pastille')
                await page.context.close()
            page = None
            assert not erreurs, f'Erreurs navigateur : {erreurs[:5]}'
            print('PARCOURS MATÉRIAUX : TERMINÉ sans erreur navigateur')
        except Exception:
            if page:
                print('URL :', page.url); print(await page.locator('body').aria_snapshot()); await page.screenshot(path=str(OUT / 'echec.png'))
            print('ERREURS :', erreurs[:5]); raise
        finally:
            await browser.close()
asyncio.run(main())
