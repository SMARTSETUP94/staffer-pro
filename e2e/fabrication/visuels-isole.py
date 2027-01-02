# Lot 2.31 : les visuels au bureau et sur la tablette Impression. Composants réels, SQL proposé en mémoire,
# données inventées, aucun réseau extérieur. Lancer après : bun e2e/fabrication/isolated-server.ts (banc neuf).
import asyncio, io, json, re, struct, zlib
from pathlib import Path
from playwright.async_api import async_playwright, expect
from pypdf import PdfWriter
from pypdf.generic import RectangleObject

BASE = 'http://127.0.0.1:8081'
OUT = Path('/tmp/browser/visuels'); OUT.mkdir(parents=True, exist_ok=True)
H = {'Origin': BASE, 'Content-Type': 'application/json'}
AFFAIRE = '00000000-0000-0000-0000-000000000010'
expect.set_options(timeout=20_000)


def pdf_dixieme():
    """240 × 120 mm avec 5 mm de fond perdu déclaré : l'échelle 1/10 d'un 2400 × 1200."""
    pt = 72 / 25.4
    w = PdfWriter(); page = w.add_blank_page(width=250 * pt, height=130 * pt)
    page.trimbox = RectangleObject([5 * pt, 5 * pt, 245 * pt, 125 * pt])
    b = io.BytesIO(); w.write(b); return b.getvalue()


def png(px, py):
    def bloc(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    lignes = b''.join(b'\x00' + b'\x20\x60\xa0' * px for _ in range(py))
    return b'\x89PNG\r\n\x1a\n' + bloc(b'IHDR', struct.pack('>IIBBBBB', px, py, 8, 2, 0, 0, 0)) + bloc(b'IDAT', zlib.compress(lignes)) + bloc(b'IEND', b'')


async def post(ctx, nom, data=None):
    r = await ctx.request.post(BASE + '/__recette/' + nom, headers=H, data=json.dumps(data or {}))
    assert r.ok, await r.text()
    return await r.json()


async def sans_debordement(page, nom):
    largeur = await page.evaluate('document.documentElement.scrollWidth - innerWidth')
    assert largeur <= 0, f'{nom} déborde de {largeur} points'


async def main():
    async with async_playwright() as p:
        navigateur = await p.chromium.launch(headless=True)
        erreurs, appels = [], []

        async def contexte(largeur, hauteur):
            ctx = await navigateur.new_context(viewport={'width': largeur, 'height': hauteur}, reduced_motion='reduce')

            async def route(r):
                u = r.request.url
                if u.startswith(BASE) or u.startswith(('data:', 'blob:')):
                    if '/__recette/' in u: appels.append(u.split('/__recette/')[1])
                    await r.continue_()
                else:
                    erreurs.append('réseau extérieur ' + u); await r.abort()
            await ctx.route('**/*', route)
            page = await ctx.new_page()
            page.on('pageerror', lambda e: erreurs.append(str(e)))
            page.on('console', lambda m: m.type == 'error' and print('CONSOLE', m.text.split('\n')[0][:200]))
            return ctx, page

        bureau_ctx, bureau = await contexte(1366, 900)
        page = bureau
        try:
            # ── Sans le SQL : rien ne change, un seul appel de sonde ──
            await bureau.goto(BASE + '/bureau')
            await expect(bureau.get_by_role('tab', name='Objets & repères')).to_be_visible()
            await expect(bureau.get_by_role('tab', name=re.compile('^Visuels'))).to_have_count(0)
            assert appels.count('visuelsPrets') == 1 and 'lireVisuels' not in appels, appels
            print('ok 1 : sans SQL, pas d\'onglet Visuels, une seule sonde')

            # La tablette Impression, sans le SQL : une seule sonde, ni « La file » ni onglet.
            await post(bureau_ctx, 'editScreenAccount', {'action': 'enregistrer', 'poste': None, 'libelle': 'Impression 0', 'metiers': [9]})
            poste0 = next(x['id'] for x in (await post(bureau_ctx, 'listScreenAccounts'))['postes'] if x['libelle'] == 'Impression 0')
            lien0 = await post(bureau_ctx, 'editScreenAccount', {'action': 'lien', 'poste': poste0})
            avant_ctx, avant = await contexte(1280, 800)
            page = avant
            await avant.goto(BASE + '/atelier-ecran/l/' + lien0['jeton'])
            await expect(avant.get_by_role('heading', name='Impression UV', exact=True)).to_be_visible()
            await avant.get_by_role('button', name='Planning', exact=True).click()
            await avant.get_by_role('button', name='Objets', exact=True).click()
            await expect(avant.get_by_text('Aucun chantier à faire.').first).to_be_visible()
            await expect(avant.get_by_role('button', name='La file', exact=True)).to_have_count(0)
            assert appels.count('readScreenVisuels') == 1, appels.count('readScreenVisuels')
            await avant_ctx.close()
            page = bureau
            print('ok 1 bis : tablette sans SQL inchangée, une seule sonde')

            mise = await post(bureau_ctx, 'activer-visuels')
            await bureau.goto(BASE + '/bureau')
            await bureau.get_by_role('tab', name=re.compile('^Visuels')).click()
            zone = bureau.get_by_role('region', name='Visuels du chantier')
            await expect(zone.get_by_text('Aucun visuel pour ce chantier.')).to_be_visible()

            # ── Au clavier : une ligne à la main ──
            await zone.get_by_role('button', name='Ajouter une ligne').focus()
            await bureau.keyboard.press('Enter')
            d = bureau.get_by_role('dialog', name='Ajouter un visuel')
            await expect(d.get_by_label('Nom', exact=True)).to_be_visible()
            await d.get_by_label('Nom', exact=True).fill('Fond de scène')
            await d.get_by_label('Largeur (mm)').fill('2400')
            await d.get_by_label('Hauteur (mm)').fill('1200')
            await d.get_by_label('Exemplaires').fill('2')
            await d.get_by_label('Matière').fill('PVC')
            await d.get_by_label('Exemplaires').press('Enter')
            fond = zone.get_by_role('article', name='Fond de scène')
            await expect(fond.get_by_text('2 400 × 1 200 mm')).to_be_visible()
            print('ok 2 : ligne ajoutée au clavier')

            # ── Coller, puis une ligne par pièce ──
            await zone.get_by_role('button', name='Coller plusieurs lignes').click()
            d = bureau.get_by_role('dialog', name='Coller plusieurs lignes')
            await d.get_by_role('textbox', name='Lignes à coller').fill('Totem 4000x2500 x1 mat\nPanneau C 240x120')
            await d.get_by_role('button', name='Relire').click()
            await expect(d.get_by_text('1 comprise, 1 à reprendre.')).to_be_visible()
            await expect(d.get_by_text('Unité à préciser', exact=False)).to_be_visible()
            await bureau.screenshot(path=str(OUT / 'bureau-collage.png'))
            await d.get_by_role('button', name='Ajouter 1 ligne').click()
            await expect(zone.get_by_role('article', name='Totem')).to_be_visible()
            await zone.get_by_role('button', name=re.compile('^Une ligne par pièce')).click()
            d = bureau.get_by_role('dialog', name='Une ligne par pièce')
            await d.get_by_role('button', name=re.compile('^Ajouter')).click()
            await expect(zone.get_by_text('à vérifier').first).to_be_visible()
            print('ok 3 : collage relu, ligne douteuse non ajoutée, lignes par pièce « à vérifier »')

            # ── Fichier déposé et contrôlé, puis « Bon à imprimer » ──
            await fond.get_by_label('Fichier de Fond de scène').set_input_files({'name': 'fond-1-10.pdf', 'mimeType': 'application/pdf', 'buffer': pdf_dixieme()})
            await expect(fond.get_by_text('C’est bon')).to_be_visible()
            await expect(fond.get_by_text('échelle 1/10', exact=False)).to_be_visible()
            await expect(fond.get_by_text('Reçu : Camille', exact=False)).to_be_visible()
            totem = zone.get_by_role('article', name='Totem')
            await totem.get_by_label('Fichier de Totem').set_input_files({'name': 'totem.png', 'mimeType': 'image/png', 'buffer': png(400, 250)})
            await expect(totem.get_by_text('À vérifier', exact=True)).to_be_visible()
            await expect(totem.get_by_text('points par pouce', exact=False)).to_be_visible()
            await fond.get_by_role('button', name='Bon à imprimer', exact=True).click()
            await expect(fond.get_by_text('Bon à imprimer : Camille', exact=False)).to_be_visible()
            await expect(fond.get_by_text('0 sur 2')).to_be_visible()
            print('ok 4 : dépôt, contrôle dans le navigateur, bon à imprimer')

            # ── Lés, relance, deux personnes à la fois ──
            await totem.get_by_role('button', name='Actions Totem').click()
            await bureau.get_by_role('menuitem', name='Calculer les lés').click()
            d = bureau.get_by_role('dialog', name='Lés · Totem')
            await d.get_by_label('Largeur de la bobine (mm)').fill('1370')
            await expect(d.get_by_text('raccord à 1 360 mm depuis la gauche', exact=False)).to_be_visible()
            await bureau.screenshot(path=str(OUT / 'bureau-les.png'))
            await d.get_by_role('button', name='Garder pour la tablette').click()
            await expect(totem.get_by_text('3 lés verticaux', exact=False)).to_be_visible()
            await expect(zone.get_by_role('status').filter(has_text='manque')).to_be_visible()
            await zone.get_by_role('button', name='Préparer la relance').click()
            d = bureau.get_by_role('dialog', name='Relance à copier')
            await expect(d.get_by_role('textbox', name='Texte de la relance')).to_have_value(re.compile('Il nous manque'))
            await bureau.keyboard.press('Escape')
            await expect(d).to_have_count(0)
            await totem.get_by_role('button', name='Actions Totem').click()
            await bureau.get_by_role('menuitem', name='Modifier').click()
            d = bureau.get_by_role('dialog', name='Modifier le visuel')
            await d.get_by_label('Un mot').fill('mon mot')
            await post(bureau_ctx, 'base', {'sql': "UPDATE visuels SET finition='satiné', version=version+1, maj_par='Sam' WHERE nom='Totem' RETURNING 1"})
            await d.get_by_role('button', name='Enregistrer', exact=True).click()
            await expect(d.get_by_role('alert').filter(has_text='Sam a changé cette ligne')).to_be_visible()
            await d.get_by_role('button', name='Enregistrer mes changements par-dessus').click()
            await expect(totem.get_by_text('« mon mot »')).to_be_visible()
            await expect(totem.get_by_text('satiné', exact=False)).to_be_visible()
            print('ok 5 : lés, relance, conflit montré puis tranché sans perdre la finition du collègue')

            for largeur, hauteur in [(1366, 900), (390, 844), (360, 740)]:
                await bureau.set_viewport_size({'width': largeur, 'height': hauteur})
                await sans_debordement(bureau, f'bureau {largeur}')
                await bureau.screenshot(path=str(OUT / f'bureau-{largeur}.png'))
            print('ok 6 : bureau sans débordement à 1366, 390 et 360')

            # ── La tablette Impression ──
            lien = await post(bureau_ctx, 'editScreenAccount', {'action': 'lien', 'poste': mise['poste']})
            tab_ctx, tab = await contexte(1280, 800)
            page = tab
            await tab.goto(BASE + '/atelier-ecran/l/' + lien['jeton'])
            await expect(tab.get_by_role('heading', name='Impression UV', exact=True)).to_be_visible()
            await tab.get_by_role('button', name='La file', exact=True).click()
            file = tab.get_by_role('region', name='La file d’impression')
            carte = file.get_by_role('article', name='Fond de scène')
            await expect(carte.get_by_role('button', name='C’est imprimé (1 sur 2)')).to_be_visible()
            await expect(file.get_by_role('article', name='Totem').get_by_text('Pas encore « Bon à imprimer »')).to_be_visible()
            await tab.screenshot(path=str(OUT / 'tablette-file-1280.png'))
            await carte.get_by_role('button', name='C’est imprimé (1 sur 2)').click()
            await expect(carte.get_by_text('Imprimé 1 sur 2')).to_be_visible()
            await carte.get_by_role('button', name='Annuler le dernier').click()
            await expect(carte.get_by_role('button', name='C’est imprimé (1 sur 2)')).to_be_visible()
            await carte.get_by_role('button', name='C’est imprimé (1 sur 2)').click()
            await expect(carte.get_by_text('Imprimé 1 sur 2')).to_be_visible()
            # Une autre tablette est passée : rien n'est écrasé, le vrai compte revient.
            await post(bureau_ctx, 'base', {'sql': "UPDATE visuels SET imprimes=2, version=version+1 WHERE nom='Fond de scène' RETURNING 1"})
            await carte.get_by_role('button', name='Annuler le dernier').click()
            await expect(tab.get_by_text('Ce visuel vient de changer', exact=False)).to_be_visible()
            print('ok 7 : la file, imprimé exemplaire par exemplaire, annulable, sans écraser')
            await carte.get_by_role('button', name='Voir le fichier').click()
            d = tab.get_by_role('dialog', name='Fond de scène')
            await expect(d.get_by_role('img', name='Page 1')).to_be_visible()
            await tab.keyboard.press('Escape')
            await file.get_by_role('article', name='Totem').get_by_role('button', name='3 lés').click()
            await expect(file.get_by_text('Lé 2 :', exact=False)).to_be_visible()
            await tab.screenshot(path=str(OUT / 'tablette-les-1280.png'))
            for largeur, hauteur in [(1024, 768), (390, 844), (360, 740)]:
                await tab.set_viewport_size({'width': largeur, 'height': hauteur})
                await sans_debordement(tab, f'tablette file {largeur}')
                await tab.screenshot(path=str(OUT / f'tablette-file-{largeur}.png'))
            await tab.set_viewport_size({'width': 1280, 'height': 800})
            print('ok 8 : fichier en grand, lés, paysage et téléphone sans débordement')

            # ── La pièce ouverte : onglet Visuels ──
            await tab.get_by_role('button', name='Objets', exact=True).click()
            piece = mise['pieces'][0]
            ouvrir = tab.get_by_role('button', name=re.compile('^Ouvrir '))
            await expect(ouvrir.first).to_be_visible()
            await ouvrir.first.click()
            await expect(tab.get_by_role('button', name='Visuels', exact=True)).to_be_visible()
            await expect(tab.get_by_role('button', name='Visuels', exact=True)).to_have_attribute('aria-pressed', 'true')
            await tab.screenshot(path=str(OUT / 'tablette-piece-1280.png'))
            await tab.get_by_role('button', name='Plan', exact=True).click()
            await expect(tab.get_by_role('button', name='Plan', exact=True)).to_have_attribute('aria-pressed', 'true')
            print('ok 9 : onglet Visuels sur la pièce, le plan reste à un toucher')

            assert not erreurs, erreurs
            print('TOUT OK')
        except Exception:
            print('FAILED at', page.url)
            print((await page.locator('body').aria_snapshot())[:6000])
            await page.screenshot(path=str(OUT / 'echec.png'))
            raise
        finally:
            await navigateur.close()

asyncio.run(main())
