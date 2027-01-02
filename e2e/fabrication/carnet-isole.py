# Lot 2.32 : le carnet de teintes au bureau et sur la tablette Peinture. Composants réels, SQL proposé en mémoire,
# données inventées, aucun réseau extérieur. Lancer après : bun e2e/fabrication/isolated-server.ts (banc neuf).
import asyncio, json, re, struct, zlib
from pathlib import Path
from playwright.async_api import async_playwright, expect

BASE = 'http://127.0.0.1:8081'
OUT = Path('/tmp/browser/carnet'); OUT.mkdir(parents=True, exist_ok=True)
H = {'Origin': BASE, 'Content-Type': 'application/json'}
AFFAIRE = '00000000-0000-0000-0000-000000000010'
FINITION = json.loads(Path('src/lib/fabrication/__tests__/fiches/finition-essai.json').read_text())
expect.set_options(timeout=20_000)


def png(px, py):
    def bloc(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    lignes = b''.join(b'\x00' + b'\x3a\x7c\xa5' * px for _ in range(py))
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

        async def contexte(largeur, hauteur, qui):
            ctx = await navigateur.new_context(viewport={'width': largeur, 'height': hauteur}, reduced_motion='reduce')

            async def route(r):
                u = r.request.url
                if u.startswith(BASE) or u.startswith(('data:', 'blob:')):
                    if '/__recette/' in u: appels.append((qui, u.split('/__recette/')[1]))
                    await r.continue_()
                else:
                    erreurs.append('réseau extérieur ' + u); await r.abort()
            await ctx.route('**/*', route)
            page = await ctx.new_page()
            page.on('pageerror', lambda e: erreurs.append(str(e)))
            return ctx, page

        bureau_ctx, bureau = await contexte(1366, 900, 'bureau')
        tab_ctx, tab = await contexte(1280, 800, 'tablette')
        page = bureau
        combien = lambda qui, nom: sum(1 for a in appels if a == (qui, nom))
        try:
            await post(bureau_ctx, 'activer-suivi')  # en production depuis le lot 2.25
            await post(bureau_ctx, 'activer-fiches')
            await post(bureau_ctx, 'activer-debit')
            fixture = await post(bureau_ctx, 'fixture')
            piece = fixture['piece']
            await post(bureau_ctx, 'deposer-fiche', {'piece': piece, 'genre': 'finition', 'contenu': FINITION})
            await post(bureau_ctx, 'base', {'sql': f"INSERT INTO fabrication_affichages(affaire_id,affiche,modifie_par) VALUES('{AFFAIRE}',true,'00000000-0000-0000-0000-000000000001') ON CONFLICT (affaire_id) DO UPDATE SET affiche=true RETURNING 1"})
            poste = next(x['id'] for x in (await post(bureau_ctx, 'listScreenAccounts'))['postes'] if x['libelle'] == 'Peinture 1')
            lien = await post(bureau_ctx, 'editScreenAccount', {'action': 'lien', 'poste': poste})

            async def ouvrir_piece():
                await tab.get_by_role('button', name='Objets', exact=True).click()
                await tab.get_by_role('button', name=re.compile('^Ouvrir 02A')).first.click()
                await tab.get_by_role('button', name='Teintes', exact=True).click()

            # ── Sans le SQL : rien ne change, une seule sonde de chaque côté ──
            await bureau.goto(BASE + '/bureau')
            await bureau.get_by_role('tab', name=re.compile('^Teintes')).click()
            await expect(bureau.get_by_text('La référence choisie ici vaut pour tout le chantier', exact=False)).to_be_visible()
            await expect(bureau.get_by_role('button', name='Faire la fiche des teintes')).to_have_count(0)
            await expect(bureau.get_by_role('button', name='Garder cette teinte')).to_have_count(0)
            page = tab
            await tab.goto(BASE + '/atelier-ecran/l/' + lien['jeton'])
            await expect(tab.get_by_role('heading', name='Peinture', exact=True)).to_be_visible()
            await ouvrir_piece()
            await expect(tab.get_by_text('La couleur de l’écran trompe', exact=False)).to_be_visible()
            await expect(tab.get_by_role('button', name='Garder cette teinte')).to_have_count(0)
            await tab.get_by_role('button', name='Pièces', exact=True).click()
            await ouvrir_piece()
            await expect(tab.get_by_role('button', name='Carnet', exact=True)).to_have_count(0)
            assert combien('tablette', 'lireTeintesEcran') == 1, appels
            assert combien('bureau', 'carnetPret') == 1 and combien('bureau', 'lireTeintesChantier') == 0, appels
            print('ok 1 : sans SQL, rien de plus à l\'écran, une seule sonde par côté')

            # ── Avec le SQL : garder la teinte d'une pièce, avec recette et photo ──
            await post(bureau_ctx, 'activer-carnet')
            await tab.reload()
            await expect(tab.get_by_role('button', name='Ça sèche', exact=True)).to_be_visible()
            await ouvrir_piece()
            await tab.get_by_role('button', name='Garder cette teinte').click()
            form = tab.get_by_role('form', name='Garder une teinte')
            await expect(form.get_by_label('Nom de la teinte')).to_have_value('Peinture satinée au pistolet')
            await form.get_by_label('Nom de la teinte').fill('Bleu du comptoir')
            await form.get_by_role('button', name='RAL', exact=True).click()
            await form.get_by_label('Numéro de la référence').fill('5015')
            await form.get_by_role('button', name='Ajouter un composant').click()
            await form.get_by_label('Composant 1', exact=True).fill('Base laque')
            await form.get_by_label('Quantité 1', exact=True).fill('2')
            await form.get_by_label('Unité 1', exact=True).fill('L')
            await form.get_by_label('Séchage avant de manipuler (heures)').fill('12')
            await form.get_by_label('Photo de la teinte').set_input_files({'name': 'teinte.png', 'mimeType': 'image/png', 'buffer': png(600, 400)})
            await expect(form.get_by_role('img', name='Photo à envoyer')).to_be_visible()
            await sans_debordement(tab, 'tablette formulaire')
            await tab.screenshot(path=str(OUT / 'tablette-formulaire.png'))
            await form.get_by_role('button', name='Enregistrer la fiche').click()
            await expect(tab.get_by_text('Fiche enregistrée.')).to_be_visible()
            await expect(tab.get_by_role('heading', name='Bleu du comptoir')).to_be_visible()
            await expect(tab.get_by_role('img', name=re.compile('^Photo de'))).to_have_count(1)
            assert await tab.get_by_role('img', name=re.compile('^Photo de')).evaluate('i => i.complete && i.naturalWidth > 0')
            await tab.screenshot(path=str(OUT / 'tablette-fiche.png'))
            await tab.get_by_role('button', name='Teintes', exact=True).first.click()
            print('ok 2 : fiche gardée avec recette et photo')

            # ── Le carnet, la recherche, la photo pendant une coupure ──
            await tab.get_by_role('button', name='Pièces', exact=True).click()
            await tab.get_by_role('button', name='Carnet', exact=True).click()
            carnet = tab.get_by_label('Carnet de teintes')
            await carnet.get_by_role('searchbox', name='Chercher dans le carnet').fill('ral 5015')
            await expect(carnet.get_by_text('1 teinte, les plus récentes d’abord')).to_be_visible()
            await tab.screenshot(path=str(OUT / 'tablette-carnet.png'))
            await carnet.get_by_role('button', name=re.compile('Bleu du comptoir')).click()
            await expect(carnet.get_by_role('cell', name='2 L')).to_be_visible()

            async def coupe(r): await r.abort()
            await tab.route('**/__recette/envoyerPhotoEcran', coupe)
            await carnet.get_by_label('Ajouter une photo à la fiche').set_input_files({'name': 'b.png', 'mimeType': 'image/png', 'buffer': png(300, 300)})
            await expect(tab.get_by_text('1 envoi gardé sur la tablette', exact=False)).to_be_visible()
            await tab.screenshot(path=str(OUT / 'tablette-attente.png'))
            await tab.unroute('**/__recette/envoyerPhotoEcran', coupe)
            await tab.evaluate("window.dispatchEvent(new Event('online'))")
            await expect(tab.get_by_text('1 envoi gardé sur la tablette', exact=False)).to_have_count(0)
            await expect(carnet.get_by_role('img', name=re.compile('^Photo de'))).to_have_count(2)
            print('ok 3 : recherche, fiche, photo gardée pendant la coupure puis partie une fois')

            # ── Séchage : le chef règle la durée au bureau ──
            page = bureau
            await bureau.goto(BASE + '/ecrans-demo')
            await bureau.get_by_role('tab', name='Étapes de peinture').click()
            for i, nom in enumerate(['Apprêt', 'Laque'], start=1):
                await bureau.get_by_role('button', name='Ajouter une étape').click()
                await bureau.get_by_role('textbox', name=f'Étape {i}', exact=True).fill(nom)
            await bureau.get_by_label('Heures à attendre après l’étape 1').fill('4')
            await bureau.get_by_role('button', name='Enregistrer', exact=True).click()
            await expect(bureau.get_by_text('Étapes enregistrées')).to_be_visible()
            page = tab
            await tab.get_by_role('button', name='Objets', exact=True).click()
            await ouvrir_piece()
            await tab.get_by_role('button', name='Étapes', exact=True).click()
            await tab.get_by_role('button', name=re.compile('Apprêt')).click()
            await expect(tab.get_by_role('button', name=re.compile('Apprêt')).get_by_text('Sèche jusqu’à', exact=False)).to_be_visible()
            await expect(tab.get_by_role('button', name=re.compile('Laque')).get_by_text('C’est peut-être encore frais')).to_be_visible()
            await expect(tab.get_by_role('status').filter(has_text='Sèche jusqu’à')).to_be_visible()
            await tab.screenshot(path=str(OUT / 'tablette-etapes.png'))
            await tab.get_by_role('button', name='Pièces', exact=True).click()
            await tab.get_by_role('button', name='Ça sèche', exact=True).click()
            seche = tab.get_by_label('Ça sèche')
            await expect(seche.get_by_text('Prête à', exact=False)).to_be_visible()
            await expect(seche.get_by_text('Camille')).to_have_count(0)
            await tab.screenshot(path=str(OUT / 'tablette-seche.png'))
            print('ok 4 : « Sèche jusqu’à », avertissement sur la suivante, « Ça sèche » sans nom')

            # ── Échantillon demandé au bureau, « Fait » sur la tablette ──
            page = bureau
            await bureau.goto(BASE + '/bureau')
            await bureau.get_by_role('tab', name=re.compile('^Teintes')).click()
            zone = bureau.get_by_role('region', name=re.compile('^Échantillon '))
            await zone.get_by_label('Voulu le').fill('2027-01-15')
            await zone.get_by_label('Pour qui').fill('Cliente fictive')
            await zone.get_by_role('button', name='Demander un échantillon').click()
            await expect(zone.get_by_text('Échantillon : Demandé')).to_be_visible()
            page = tab
            await tab.get_by_role('button', name='Objets', exact=True).click()
            await ouvrir_piece()
            demandes = tab.get_by_role('region', name='Échantillons demandés')
            await expect(demandes.get_by_text('Pour le 15 janvier 2027', exact=False)).to_be_visible()
            await tab.screenshot(path=str(OUT / 'tablette-echantillon.png'))
            await demandes.get_by_role('button', name='Fait', exact=True).click()
            await expect(tab.get_by_text('Échantillon noté « Fait ».')).to_be_visible()
            await expect(demandes).to_have_count(0)
            page = bureau
            await bureau.reload()
            await bureau.get_by_role('tab', name=re.compile('^Teintes')).click()
            await expect(zone.get_by_text('Échantillon : Fait')).to_be_visible()
            await zone.get_by_role('button', name='Marquer « Envoyé »').click()
            await expect(zone.get_by_role('button', name='Accepté')).to_be_visible()
            await expect(bureau.get_by_text('Dans le carnet')).to_be_visible()
            await expect(bureau.get_by_role('button', name='Demander l’accord du client')).to_have_count(0)
            print('ok 5 : demandé, fait sur la tablette, envoyé ; sans interrupteur, pas de demande d\'accord')

            # ── La fiche des teintes, rangée dans les documents ──
            await bureau.get_by_role('button', name='Faire la fiche des teintes').click()
            await expect(bureau.get_by_text('Fiche rangée dans les documents du chantier')).to_be_visible()
            docs = await post(bureau_ctx, 'base', {'sql': "SELECT filename FROM affaire_documents WHERE mime_type='application/pdf' AND filename LIKE 'Fiche des teintes%'"})
            assert len(docs) == 1, docs
            print('ok 6 : fiche des teintes en PDF dans les documents')

            for largeur, hauteur in [(1366, 900), (390, 844), (360, 740)]:
                await bureau.set_viewport_size({'width': largeur, 'height': hauteur})
                await sans_debordement(bureau, f'bureau teintes {largeur}')
                await bureau.screenshot(path=str(OUT / f'bureau-teintes-{largeur}.png'), full_page=True)

            # ── Le carnet au bureau, au clavier : nouvelle fiche, correction, anciennes versions ──
            await bureau.set_viewport_size({'width': 1366, 'height': 900})
            await bureau.goto(BASE + '/ecrans-demo')
            await bureau.get_by_role('tab', name='Carnet de teintes').click()
            neuve = bureau.get_by_role('button', name='Nouvelle fiche')
            await neuve.focus()
            await bureau.keyboard.press('Enter')
            form = bureau.get_by_role('form', name='Garder une teinte')
            await form.get_by_label('Nom de la teinte').fill('Béton ciré gris')
            await form.get_by_role('button', name='Béton', exact=True).click()
            await form.get_by_label('Nom de la teinte').press('Enter')
            await expect(bureau.get_by_role('heading', name='Béton ciré gris')).to_be_visible()
            await expect(bureau.get_by_text('Sans référence')).to_be_visible()
            await bureau.get_by_role('button', name='Corriger').click()
            form = bureau.get_by_role('form', name='Corriger la fiche')
            await form.get_by_label('Un mot').fill('Deux passes croisées')
            await form.get_by_role('button', name='Enregistrer la fiche').click()
            await expect(bureau.get_by_text('Deux passes croisées')).to_be_visible()
            await bureau.get_by_role('button', name='Anciennes versions').click()
            await expect(bureau.get_by_role('list', name='Anciennes versions').get_by_text('Version 1', exact=False)).to_be_visible()
            for largeur, hauteur in [(1366, 900), (390, 844), (360, 740)]:
                await bureau.set_viewport_size({'width': largeur, 'height': hauteur})
                await sans_debordement(bureau, f'bureau carnet {largeur}')
                await bureau.screenshot(path=str(OUT / f'bureau-carnet-{largeur}.png'), full_page=True)
            print('ok 7 : au clavier, fiche neuve puis corrigée, ancienne version gardée ; 360, 390, 1366 sans débordement')

            # ── Les largeurs de la tablette ──
            page = tab
            await tab.get_by_role('button', name='Pièces', exact=True).click()
            await tab.get_by_role('button', name='Carnet', exact=True).click()
            for largeur, hauteur in [(1366, 768), (1024, 768), (390, 844), (360, 740)]:
                await tab.set_viewport_size({'width': largeur, 'height': hauteur})
                await sans_debordement(tab, f'tablette carnet {largeur}')
                await tab.screenshot(path=str(OUT / f'tablette-carnet-{largeur}.png'))
            await tab.get_by_role('button', name='Objets', exact=True).click()
            await tab.get_by_role('button', name=re.compile('^Ouvrir 02A')).first.click()
            await tab.get_by_role('button', name='Teintes', exact=True).click()
            await tab.get_by_role('button', name='Les plus proches').click()
            await expect(tab.get_by_text('À comparer avec un échantillon, l’écran ne suffit pas.')).to_be_visible()
            await sans_debordement(tab, 'tablette teintes 360')
            await tab.screenshot(path=str(OUT / 'tablette-teintes-360.png'), full_page=True)
            print('ok 8 : tablette en paysage et téléphone sans débordement, les plus proches et leur phrase')

            assert not erreurs, erreurs
            print('TOUT OK')
        except Exception:
            print('FAILED at', page.url)
            print((await page.locator('body').aria_snapshot())[:7000])
            await page.screenshot(path=str(OUT / 'echec.png'))
            raise
        finally:
            await navigateur.close()

asyncio.run(main())
