# Lot 2.30 : la page publique sur téléphone et le bureau, vrais composants et vraies adresses, données inventées.
# Lancer après : bun e2e/liens/serveur-isole.ts (banc neuf).
import asyncio, json, re, urllib.request
from pathlib import Path
from playwright.async_api import async_playwright, expect

BASE = 'http://127.0.0.1:8082'
OUT = Path('/tmp/browser/liens-isole'); OUT.mkdir(parents=True, exist_ok=True)
(OUT / 'bon.pdf').write_bytes(b'%PDF-1.7\nbon de commande invente\n%%EOF')
TEL = {'width': 390, 'height': 844}


def etat():
    return json.load(urllib.request.urlopen(urllib.request.Request(BASE + '/__recette/etat', method='POST', data=b'{}')))


async def sans_debordement(page, nom):
    d = await page.evaluate('document.documentElement.scrollWidth - innerWidth')
    assert d <= 0, f'{nom} déborde de {d} points'
    await page.screenshot(path=str(OUT / f'{nom}.png'))


async def creer(bureau, genre, remplir, langue='Français'):
    await bureau.get_by_role('button', name='Nouvelle demande').click()
    boite = bureau.get_by_role('dialog', name='Nouvelle demande')
    await boite.get_by_role('radio', name=genre).check()
    await boite.get_by_role('radio', name=langue, exact=True).check()
    await remplir(boite)
    await boite.get_by_role('button', name='Relire la page').click()
    apercu = bureau.frame_locator('iframe[title="La page telle que l’autre la verra"]')
    await expect(apercu.get_by_role('heading', level=1)).to_be_visible()
    await expect(apercu.get_by_role('button', name=re.compile('^(Envoyer ma réponse|Send my answer)$'))).to_be_disabled()
    await sans_debordement(bureau, f'relecture-{genre.split()[0].lower()}-{bureau.viewport_size["width"]}')
    await boite.get_by_role('button', name='Créer le lien').click()
    url = await boite.get_by_role('textbox', name='Lien').input_value()
    assert re.fullmatch(re.escape(BASE) + '/demande/[0-9a-f]{64}', url), url
    await boite.get_by_role('button', name='Copier le message').click()
    message = await bureau.evaluate('navigator.clipboard.readText()')
    assert url in message and 'Merci' in message or 'Thank you' in message, message
    await boite.get_by_role('button', name='Terminer').click()
    return url


async def main():
    async with async_playwright() as p:
        nav = await p.chromium.launch(headless=True)
        erreurs, exterieur, csp = [], [], []

        async def contexte(**o):
            ctx = await nav.new_context(**o)

            async def route(r):
                if r.request.url.startswith((BASE, 'data:', 'blob:')):
                    await r.fallback()
                else:
                    exterieur.append(r.request.url); await r.abort()
            await ctx.route('**/*', route)
            return ctx

        def surveiller(page):
            page.on('pageerror', lambda e: erreurs.append(str(e)))
            page.on('console', lambda m: csp.append(m.text) if 'Content Security Policy' in m.text else None)

        bctx = await contexte(viewport={'width': 1366, 'height': 900}, permissions=['clipboard-read', 'clipboard-write'])
        bureau = await bctx.new_page(); surveiller(bureau)
        await bureau.goto(BASE + '/bureau')
        await expect(bureau.get_by_text('Aucune demande sur cette affaire.')).to_be_visible()
        await sans_debordement(bureau, 'bureau-vide-1366')

        # --- Commande, au clavier pour l'ouverture.
        await bureau.get_by_role('button', name='Nouvelle demande').focus()
        await bureau.keyboard.press('Enter')
        await expect(bureau.get_by_role('dialog', name='Nouvelle demande')).to_be_visible()
        await bureau.keyboard.press('Escape')
        await expect(bureau.get_by_role('dialog')).to_have_count(0)

        async def rien(_):
            pass
        url_commande = await creer(bureau, 'Commande client', rien)
        await expect(bureau.get_by_role('article').first).to_contain_text('En attente')
        print('ok 1 : commande relue puis créée, message copié')

        tctx = await contexte(viewport=TEL, is_mobile=True, has_touch=True)
        tel = await tctx.new_page(); surveiller(tel)
        await tel.goto(url_commande)
        await expect(tel.get_by_role('heading', name='Votre commande')).to_be_visible()
        await sans_debordement(tel, 'page-commande-390')
        # Rien n'est répondu à l'ouverture.
        assert etat()['reponses'] == 0
        await tel.get_by_label(re.compile('^Votre bon de commande')).set_input_files(str(OUT / 'bon.pdf'))
        await tel.get_by_label('Votre numéro de commande').fill('PO-2027-14')
        await tel.get_by_label('À rappeler sur la facture').fill('Montant 300 € à rappeler')
        await tel.get_by_label('Nom de la société').fill('Maison Fictive SAS')
        await tel.get_by_label('Adresse', exact=True).fill('2 rue Neuve')
        await tel.get_by_label('Code postal').fill('75001')
        await tel.get_by_label('Votre nom').fill('Camille Client')
        await tel.get_by_label('Votre fonction').fill('Acheteuse')
        await tel.get_by_role('button', name='Envoyer ma réponse').click()
        await expect(tel.get_by_role('status')).to_have_text('N’écrivez pas de montant ici.')
        await tel.get_by_label('À rappeler sur la facture').fill('Stand 4')
        await tel.get_by_role('button', name='Envoyer ma réponse').click()
        await expect(tel.get_by_text('Merci, votre réponse est bien arrivée.')).to_be_visible()
        await tel.reload()
        await expect(tel.get_by_role('heading', name='Ce lien n’est plus valable.')).to_be_visible()
        await sans_debordement(tel, 'page-invalide-390')
        assert etat()['reponses'] == 1 and etat()['bons'] == 0
        print('ok 2 : réponse depuis le téléphone avec un PDF, montant refusé, page rouverte fermée')

        # --- Bureau : rien sans clic, puis enregistrer.
        await bureau.reload()
        a_faire = bureau.get_by_role('region', name='À faire')
        await expect(a_faire).to_contain_text('Commande · Pavillon fictif')
        carte = bureau.get_by_role('article').filter(has_text='Commande · Pavillon fictif')
        await expect(carte).to_contain_text('À enregistrer')
        await expect(carte).to_contain_text('Ouvert le')
        await carte.get_by_role('button', name='Voir la réponse').click()
        await expect(carte.get_by_text('Fichier reçu de l’extérieur')).to_be_visible()
        numero = carte.get_by_label('Numéro du bon de commande', exact=True)
        mentions = carte.get_by_label('Mentions à reporter sur la facture', exact=True)
        await expect(numero).to_be_visible()
        await expect(mentions).to_be_visible()
        bn, bm = await numero.bounding_box(), await mentions.bounding_box()
        assert bn and bm and abs(bn['y'] - bm['y']) < 2, f'champs désalignés : {bn} / {bm}'
        adresse = carte.get_by_role('checkbox', name=re.compile('^Adresse : '))
        await expect(adresse).not_to_be_checked()
        await expect(carte.get_by_role('checkbox', name=re.compile('^Code postal'))).to_have_count(0)
        await adresse.check()
        await sans_debordement(bureau, 'bureau-commande-1366')
        await bureau.set_viewport_size({'width': 360, 'height': 800})
        await sans_debordement(bureau, 'bureau-commande-360')
        await bureau.set_viewport_size({'width': 390, 'height': 844})
        await sans_debordement(bureau, 'bureau-commande-390')
        await bureau.set_viewport_size({'width': 1366, 'height': 900})
        assert etat()['bons'] == 0 and etat()['client']['adresse'] == '1 rue Inventée'
        await carte.get_by_role('button', name='Enregistrer le bon de commande').click()
        await expect(carte).to_contain_text('Enregistré le')
        e = etat()
        assert e['bons'] == 1 and e['client'] == {'adresse': '2 rue Neuve', 'code_postal': '75001'}, e
        assert any('/bons/' in f for f in e['fichiers'])
        print('ok 3 : rien avant le clic ; bon enregistré, fichier rangé, seule la ligne cochée a changé la fiche')

        # --- Accord : document sans catégorie, coupure du réseau.
        async def accord(b):
            await b.get_by_role('radio', name='Teinte').check()
            await b.get_by_label('La question, en une phrase').fill('Validez-vous la teinte du comptoir ?')
            await b.get_by_role('checkbox', name=re.compile('^Plan du stand')).check()
            await b.get_by_role('checkbox', name=re.compile('^photo.jpg')).check()
            await expect(b.get_by_role('button', name='Relire la page')).to_be_disabled()
            await b.get_by_role('checkbox', name='J’ai regardé : il n’y a aucun prix dedans').check()
        # La photo du banc est un PNG sous un nom de JPEG : le serveur la refuse à la création.
        await bureau.get_by_role('button', name='Nouvelle demande').click()
        boite = bureau.get_by_role('dialog', name='Nouvelle demande')
        await boite.get_by_role('radio', name='Accord client').check()
        await accord(boite)
        await boite.get_by_role('button', name='Relire la page').click()
        await boite.get_by_role('button', name='Créer le lien').click()
        await expect(boite.get_by_role('alert')).to_contain_text('photo.jpg')
        await boite.get_by_role('button', name='Close').click()

        async def accord_bon(b):
            await b.get_by_role('radio', name='Teinte').check()
            await b.get_by_label('La question, en une phrase').fill('Validez-vous la teinte du comptoir ?')
            await b.get_by_role('checkbox', name=re.compile('^Plan du stand')).check()
        url_accord = await creer(bureau, 'Accord client', accord_bon)
        await tel.goto(url_accord)
        await expect(tel.get_by_role('heading', name='Votre accord')).to_be_visible()
        async with tel.expect_popup() as piece:
            await tel.get_by_role('link', name='Ouvrir : Plan du stand').click()
        await (await piece.value).close()
        await tel.get_by_role('radio', name='Je demande un changement').check()
        await tel.get_by_label('Votre mot (obligatoire pour un changement)').fill('Un ton plus clair')
        await tel.get_by_label('Votre nom').fill('Camille Client')
        await tel.get_by_label('Votre fonction').fill('Directrice')
        await sans_debordement(tel, 'page-accord-390')

        # Le serveur reçoit la réponse, mais l'accusé se perd : le renvoi ne compte pas deux fois.
        async def perdre(r):
            await r.fetch(); await r.abort()
        await tel.route('**/api/public/liens/repondre', perdre, times=1)
        await tel.get_by_role('button', name='Envoyer ma réponse').click()
        await expect(tel.get_by_role('status')).to_have_text(re.compile('^Pas de réseau'))
        assert etat()['reponses'] == 2
        await tel.get_by_role('button', name='Envoyer ma réponse').click()
        await expect(tel.get_by_text('Merci, votre réponse est bien arrivée.')).to_be_visible()
        assert etat()['reponses'] == 2
        print('ok 4 : faux JPEG refusé ; réseau coupé puis renvoyé : une seule réponse')

        await bureau.reload()
        carte = bureau.get_by_role('article').filter(has_text='Teinte · Pavillon fictif')
        await carte.get_by_role('button', name='Voir la réponse').click()
        await expect(carte.get_by_text('Demande un changement')).to_be_visible()
        await expect(carte.get_by_text('Un ton plus clair')).to_be_visible()
        await expect(carte.get_by_text('Le fichier a changé depuis cet accord')).to_have_count(0)
        await carte.get_by_role('button', name='C’est traité').click()
        await expect(carte).to_contain_text('Enregistré')

        # --- Livraison en anglais, depuis la commande de comptabilité.
        async def livraison(b):
            await b.get_by_role('combobox', name='Partir d’une commande de la comptabilité').click()
            await bureau.get_by_role('option', name='Bois Fictifs · CF-12').click()
            await expect(b.get_by_role('textbox', name='Désignation, ligne 1')).to_have_value('Panneaux de peuplier')
            await b.get_by_role('textbox', name='Quantité, ligne 1').fill('40')
            await b.get_by_label('Date voulue').fill('2027-02-01')
        url_livraison = await creer(bureau, 'Livraison fournisseur', livraison, 'Anglais')
        await tel.goto(url_livraison)
        await expect(tel.get_by_role('heading', name='Your delivery')).to_be_visible()
        await tel.get_by_role('radio', name='I confirm for…').check()
        await sans_debordement(tel, 'page-livraison-390')
        await tel.get_by_role('button', name='Send my answer').click()
        await expect(tel.get_by_text('Thank you, we have received your answer.')).to_be_visible()
        await tel.get_by_role('link', name='Back to the page').click()
        await tel.get_by_role('radio', name='I will be late').check()
        await tel.get_by_label('Date', exact=True).fill('2027-02-04')
        await tel.get_by_label('Reason for the delay').fill('Truck broken down')
        await tel.get_by_role('button', name='Send my answer').click()
        await expect(tel.get_by_text('Thank you, we have received your answer.')).to_be_visible()
        await bureau.reload()
        carte = bureau.get_by_role('article').filter(has_text='Livraison · CF-12')
        await carte.get_by_role('button', name='Voir la réponse').click()
        await expect(carte).to_contain_text('3 jours après la date voulue')
        await expect(carte.get_by_role('list', name='Réponses du fournisseur').get_by_role('listitem')).to_have_count(2)
        assert etat()['promis']['v'] is None
        await bureau.set_viewport_size({'width': 360, 'height': 800})
        await sans_debordement(bureau, 'bureau-livraison-360')
        await bureau.set_viewport_size({'width': 1366, 'height': 900})
        await carte.get_by_role('button', name='Noter la date promise').click()
        await expect(carte).to_contain_text('Date promise notée le')
        assert etat()['promis']['v'] == '2027-02-04'
        print('ok 5 : livraison en anglais, retard ajouté, date promise notée au clic seulement')

        # --- Fermer d'un clic.
        url_ferme = await creer(bureau, 'Commande client', rien)
        carte = bureau.get_by_role('article').filter(has_text='Commande · Pavillon fictif').first
        await carte.get_by_role('button', name='Fermer le lien').click()
        await bureau.get_by_role('alertdialog').get_by_role('button', name='Fermer le lien').click()
        await expect(carte).to_contain_text('Fermé')
        await tel.goto(url_ferme)
        await expect(tel.get_by_role('heading', name='Ce lien n’est plus valable.')).to_be_visible()

        # --- Sans JavaScript, et avec un script ajouté par un hébergeur.
        url_js = await creer(bureau, 'Commande client', rien)
        sans = await contexte(viewport=TEL, java_script_enabled=False)
        page = await sans.new_page(); surveiller(page)
        await page.goto(url_js)
        await expect(page.get_by_text('Cette page a besoin de JavaScript')).to_be_visible()
        await expect(page.get_by_role('button', name='Envoyer ma réponse')).to_be_hidden()
        await sans_debordement(page, 'page-sans-js-390')
        assert not csp, csp

        async def ajouter_mesure(r):
            rep = await r.fetch()
            corps = (await rep.text()).replace('</body>', '<script src="/__mesure.js"></script></body>')
            await r.fulfill(response=rep, body=corps)
        await tel.route(url_js, ajouter_mesure)
        charges = []
        tel.on('requestfinished', lambda q: charges.append(q.url) if '__mesure' in q.url else None)
        await tel.goto(url_js)
        await expect(tel.get_by_role('button', name='Envoyer ma réponse')).to_be_visible()
        assert any('__mesure' in m and 'blocked' in m for m in csp) and not charges, (csp, charges)
        print('ok 6 : fermé d’un clic ; message sans JavaScript ; un script ajouté à la page est refusé')

        assert not erreurs, erreurs
        assert not exterieur, exterieur
        print('TOUT OK')
        await nav.close()


asyncio.run(main())
