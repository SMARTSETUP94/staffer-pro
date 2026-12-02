# Parcours navigateur du banc fictif « Déplacer un devis » (127.0.0.1:8084, base jetable locale banc4).
import asyncio, sys
from pathlib import Path
from playwright.async_api import async_playwright, expect
OUT = Path('/dev-server/captures-devis-deplacer'); BASE = 'http://127.0.0.1:8084/'
async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        erreurs = []
        async def ouvrir(largeur, hauteur, moi):
            ctx = await browser.new_context(viewport={'width': largeur, 'height': hauteur})
            page = await ctx.new_page()
            page.on('pageerror', lambda e: erreurs.append(str(e)))
            page.on('console', lambda m: erreurs.append(m.text) if m.type == 'error' and 'status of 400' not in m.text else None)
            await ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith(BASE) else r.abort())
            await page.goto(f'{BASE}?moi={moi}')
            await expect(page.get_by_role('heading', name='6001 · Chantier fictif 1')).to_be_visible()
            return page
        async def fenetre(page, numero):
            await page.get_by_role('button', name=f'Actions du devis {numero}', exact=True).click()
            await page.get_by_role('menuitem', name='Déplacer vers une autre affaire…').click()
            dlg = page.get_by_role('dialog'); await expect(dlg.get_by_text('Conséquences détectées')).to_be_visible()
            await expect(dlg.get_by_text('Vérification en cours…')).to_have_count(0)
            return dlg
        async def cible(dlg, recherche, nom):
            await dlg.get_by_role('textbox', name='Affaire cible').fill(recherche)
            await dlg.get_by_role('option', name=nom).click()
            await expect(dlg.get_by_role('button', name='Changer')).to_be_visible()
            await expect(dlg.get_by_text('Choisissez l’affaire cible pour voir')).to_have_count(0)
        async def motif(page, dlg, libelle):
            await dlg.get_by_role('combobox', name='Motif du déplacement').click()
            await page.get_by_role('option', name=libelle, exact=True).click()
        def affaire(page, numero): return page.locator(f'section[aria-label="Affaire {numero}"]')
        page = None
        try:
            # --- Droits : un commercial qui n'est chargé d'aucune des affaires ne voit aucune action ---
            page = await ouvrir(1366, 768, 'autre')
            await page.get_by_role('button', name='Actions du devis DS-FICTIF-1-1', exact=True).click()
            await expect(page.get_by_text('Aucune action disponible pour vous sur ce devis.')).to_be_visible()
            await expect(page.get_by_role('menuitem', name='Déplacer vers une autre affaire…')).to_have_count(0)
            await page.context.close(); print('0 ok : sans droit, aucune action')

            # --- Cas 1 (1 366 px, chargée d'affaires) : devis brouillon, origine vidée puis archivée ---
            page = await ouvrir(1366, 768, 'chargee')
            dlg = await fenetre(page, '9907-R1')
            confirmer = dlg.get_by_role('button', name='Déplacer le devis')
            await expect(confirmer).to_be_disabled()
            await expect(dlg.get_by_role('option', name='6006')).to_have_count(0)  # affaire d'un autre chargé : jamais proposée
            await cible(dlg, 'fictive 8', '9908 · Opportunité fictive 8')
            await expect(dlg.get_by_text('Le devis 9907-R1 part avec ses options, notes et 1 ligne. Le numéro est conservé.')).to_be_visible()
            await expect(dlg.get_by_text('Après le déplacement, plus rien ne sera rattaché à l’affaire d’origine.')).to_be_visible()
            await expect(dlg.get_by_label('Archiver l’affaire d’origine si elle est vide')).to_be_checked()
            await expect(confirmer).to_be_disabled(); print('1 ok : sans motif, confirmation impossible')
            await motif(page, dlg, 'Autre'); await expect(dlg.get_by_text('Précisez le motif.')).to_be_visible(); await expect(confirmer).to_be_disabled()
            await motif(page, dlg, 'Erreur de rattachement')
            await page.screenshot(path=OUT / '1366-1-brouillon-fenetre.png')
            await expect(confirmer).to_be_enabled(); await confirmer.click()
            await expect(affaire(page, '9908').locator('[data-devis="9907-R1"]')).to_be_visible()
            await expect(affaire(page, '9908').get_by_text('Déplacé de 9907 · Opportunité fictive 7 vers 9908 · Opportunité fictive 8')).to_be_visible()
            await expect(affaire(page, '9908').get_by_text('par Chloé Exemple · motif : Erreur de rattachement · affaire d’origine archivée')).to_be_visible()
            await expect(affaire(page, '9907').get_by_text('Opportunité · ARCHIVÉE')).to_be_visible()
            await expect(affaire(page, '9907').get_by_text('Aucun devis.')).to_be_visible()
            await page.screenshot(path=OUT / '1366-1-brouillon-origine-archivee.png')
            print('2 ok : brouillon déplacé, numéro conservé, origine vidée et archivée, historique tracé')

            # --- Cas 2 : devis signé avec 2 versions ; refus vers une opportunité, puis vers un chantier signé ---
            dlg = await fenetre(page, 'DS-FICTIF-5-1-R2')
            await cible(dlg, '9908', '9908 · Opportunité fictive 8')
            await expect(dlg.get_by_text('Ce devis est signé et l’affaire cible est encore une opportunité').or_(dlg.get_by_text("Ce devis est signé et l'affaire cible est encore une opportunité"))).to_be_visible()
            await motif(page, dlg, 'Regroupement'); await expect(confirmer).to_be_disabled()
            await page.screenshot(path=OUT / '1366-2-signe-vers-opportunite-bloque.png')
            await dlg.get_by_role('button', name='Changer').click()
            await cible(dlg, '6001', '6001 · Chantier fictif 1')
            await expect(dlg.get_by_text('Toute la famille part : 2 versions (DS-FICTIF-5-1, DS-FICTIF-5-1-R2)')).to_be_visible()
            await expect(dlg.get_by_text('DS-FICTIF-5-1 passe du rang R1 au rang R2 ; DS-FICTIF-5-1-R2 passe du rang R2 au rang R3. Les numéros ne changent pas.')).to_be_visible()
            await expect(dlg.get_by_text('2 pièces de fabrication reprises de ce devis, dont 0 validation atelier : ils suivent le devis')).to_be_visible()
            await expect(dlg.get_by_text('il compte désormais dans le chiffre signé de l’affaire 6001, qui reste signée')).to_be_visible()
            await page.screenshot(path=OUT / '1366-2-signe-deux-versions-fenetre.png')
            await expect(confirmer).to_be_enabled(); await confirmer.click()
            c1 = affaire(page, '6001')
            await expect(c1.locator('[data-devis="DS-FICTIF-5-1"]')).to_be_visible(); await expect(c1.locator('[data-devis="DS-FICTIF-5-1-R2"]')).to_be_visible()
            await expect(c1.get_by_text('Chantier signé · Chiffre signé : 800 € HT · Fabrication : 4 pièces, 0 validation(s)')).to_be_visible()
            await expect(affaire(page, '6005').get_by_text('Chantier signé · ARCHIVÉE · Chiffre signé : 0 € HT · Fabrication : 0 pièces')).to_be_visible()
            await c1.screenshot(path=OUT / '1366-2-signe-deux-versions-apres.png')
            print('3 ok : famille de 2 versions déplacée, cible reste signée, chiffre signé 400 → 800, origine archivée')

            # --- Cas 3 : devis avec objets de fabrication (validation, signalement, ancienne fabrication) ---
            dlg = await fenetre(page, 'DS-FICTIF-4-1')
            await cible(dlg, '6002', '6002 · Chantier fictif 2')
            await expect(dlg.get_by_text('2 pièces de fabrication reprises de ce devis, dont 1 validation atelier et 1 signalement ; 3 objets de l’ancienne fabrication : ils suivent le devis, rien n’est supprimé.')).to_be_visible()
            await motif(page, dlg, 'Regroupement')
            await page.screenshot(path=OUT / '1366-3-fabrication-fenetre.png')
            await confirmer.click()
            await expect(affaire(page, '6002').get_by_text('Fabrication : 5 pièces, 1 validation(s)')).to_be_visible()
            await expect(affaire(page, '6004').get_by_text('ARCHIVÉE · Chiffre signé : 0 € HT · Fabrication : 0 pièces, 0 validation(s)')).to_be_visible()
            await affaire(page, '6002').screenshot(path=OUT / '1366-3-fabrication-apres.png')
            await page.context.close(); print('4 ok : pièces et validation suivent le devis, sans doublon')

            # --- Cas 4 (admin) : devis transféré à Pennylane, client différent ---
            page = await ouvrir(1366, 768, 'admin')
            dlg = await fenetre(page, 'DS-FICTIF-3-1'); confirmer = dlg.get_by_role('button', name='Déplacer le devis')
            await cible(dlg, 'deux', '6006 · Chantier fictif 6')
            await expect(dlg.get_by_text('Devis déjà transféré à Pennylane (D-FICTIF-0001) : à corriger aussi dans Pennylane. Staffing n’y fait aucune action.')).to_be_visible()
            await expect(dlg.get_by_text('Client différent : le devis est au nom de « Client fictif Un », l’affaire cible est au nom de « Client fictif Deux ».')).to_be_visible()
            await motif(page, dlg, 'Erreur de rattachement'); await expect(confirmer).to_be_disabled()
            await dlg.get_by_label('Prendre le client de l’affaire cible : Client fictif Deux').check()
            await page.screenshot(path=OUT / '1366-4-pennylane-client-different.png')
            await expect(confirmer).to_be_enabled(); await confirmer.click()
            c6 = affaire(page, '6006')
            await expect(c6.locator('[data-devis="DS-FICTIF-3-1"]').get_by_text('Pennylane D-FICTIF-0001')).to_be_visible()
            await expect(c6.get_by_text('client de l’affaire cible repris · affaire d’origine archivée')).to_be_visible()
            await page.context.close(); print('5 ok : Pennylane signalé sans action, choix du client obligatoire et tracé')

            # --- 390 px : fenêtre lisible, sans défilement horizontal ---
            page = await ouvrir(390, 844, 'admin')
            dlg = await fenetre(page, 'DS-FICTIF-2-1')
            await cible(dlg, '6001', '6001 · Chantier fictif 1')
            await expect(dlg.get_by_text('Restent sur l’affaire d’origine, car rattachés à l’affaire et non au devis')).to_be_visible()
            await expect(dlg.get_by_text('L’affaire d’origine ne sera pas archivée')).to_be_visible()
            await motif(page, dlg, 'Regroupement')
            assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'défilement horizontal à 390 px'
            box = await dlg.bounding_box(); assert box and box['x'] >= 0 and box['x'] + box['width'] <= 390, 'fenêtre hors écran à 390 px'
            await page.screenshot(path=OUT / '390-fenetre-haut.png')
            await dlg.get_by_role('button', name='Déplacer le devis').scroll_into_view_if_needed()
            await page.screenshot(path=OUT / '390-fenetre-bas.png')
            await dlg.get_by_role('button', name='Annuler').click()
            await expect(page.get_by_role('dialog')).to_have_count(0)
            await affaire(page, '6005').scroll_into_view_if_needed()
            await page.screenshot(path=OUT / '390-origine-archivee.png')
            print('6 ok : 390 px sans débordement, origine non vide non archivée, annulation sans écriture')
            assert not erreurs, erreurs
        except Exception:
            if page: print(await page.locator('body').aria_snapshot())
            raise
        finally:
            await browser.close()
asyncio.run(main())
