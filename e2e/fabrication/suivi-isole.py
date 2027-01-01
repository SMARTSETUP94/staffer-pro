# Lot 2.25 : qui travaille, « Je commence », « 2 sur 4 », plans PDF. Écran réel, banc fictif local (base en mémoire),
# à redémarrer avant chaque exécution : bun e2e/fabrication/isolated-server.ts
import asyncio, base64, io, json, re
from datetime import datetime, timedelta
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.async_api import async_playwright, expect

OUT = Path('/tmp/browser/suivi'); OUT.mkdir(parents=True, exist_ok=True)
BASE = 'http://127.0.0.1:8081'; H = {'Origin': BASE, 'Content-Type': 'application/json'}


def plan_scanne():
    """PDF d'une page dont le dessin est une image JPEG 2000, comme certains scanners en produisent."""
    image = Image.new('L', (600, 400), 255); d = ImageDraw.Draw(image)
    d.rectangle([60, 60, 540, 340], fill=0)
    flux = io.BytesIO(); image.save(flux, format='JPEG2000'); jp2 = flux.getvalue()
    dessin = b'q 600 0 0 400 0 0 cm /I Do Q'
    objets = [b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
              b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 400] /Resources << /XObject << /I 5 0 R >> >> /Contents 4 0 R >>',
              b'<< /Length %d >>\nstream\n' % len(dessin) + dessin + b'\nendstream',
              b'<< /Type /XObject /Subtype /Image /Width 600 /Height 400 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /JPXDecode /Length %d >>\nstream\n' % len(jp2) + jp2 + b'\nendstream']
    pdf = bytearray(b'%PDF-1.7\n'); positions = []
    for n, o in enumerate(objets, 1):
        positions.append(len(pdf)); pdf += b'%d 0 obj\n' % n + o + b'\nendobj\n'
    xref = len(pdf); pdf += b'xref\n0 %d\n0000000000 65535 f \n' % (len(objets) + 1)
    for pos in positions:
        pdf += b'%010d 00000 n \n' % pos
    pdf += b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(objets) + 1, xref)
    return base64.b64encode(bytes(pdf)).decode()


async def post(ctx, nom, corps=None):
    r = await ctx.request.post(f'{BASE}/__recette/{nom}', headers=H, data=json.dumps(corps or {}))
    assert r.ok, await r.text()
    return await r.json()


def zone(page): return page.get_by_role('region', name='Pièces du chantier')
def carte(page, texte): return zone(page).locator('article').filter(has_text=texte)
def badge(page): return page.locator('.ae-details .ae-badge')
def qui(page): return page.locator('.ae-qui')


async def ouvrir(page, cible):
    await carte(page, cible).get_by_role('button', name=f'Ouvrir {cible}').click()
    await expect(page.get_by_role('heading', level=2).filter(has_text=cible)).to_be_visible()


async def trouver(page, texte):
    # Les cartes sont réparties en pages : on avance jusqu'à celle demandée.
    await expect(zone(page).locator('article').first).to_be_visible()
    for _ in range(6):
        if await carte(page, texte).count():
            return
        await page.get_by_role('button', name='Page suivante').click()


async def retour(page): await page.get_by_role('button', name='Pièces', exact=True).click()


async def choisir(page, prenom):
    await qui(page).click()
    d = page.get_by_role('dialog', name='Qui travaille ?')
    await d.get_by_label('Autre prénom').fill(prenom)
    await d.get_by_role('button', name='Valider').click()
    await expect(d).to_have_count(0)


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        erreurs = []
        admin = await browser.new_context()
        fixture = await post(admin, 'fixture')
        postes = {x['libelle']: x for x in (await post(admin, 'listScreenAccounts'))['postes']}
        poste = postes['Peinture 1']
        await post(admin, 'editScreenAccount', {'action': 'reglages', 'poste': poste['id'], 'taille': 'automatique', 'theme': 'clair', 'metierDefaut': 3})
        lien = f"{BASE}/atelier-ecran/l/{(await post(admin, 'editScreenAccount', {'action': 'lien', 'poste': poste['id']}))['jeton']}"
        caissons = (await post(admin, 'ajouter-piece', {'nom': 'Caissons fictifs', 'quantite': 4, 'metiers': [3]}))['id']
        await post(admin, 'ajouter-piece', {'nom': 'Rouleau fictif', 'quantite': 2.5, 'metiers': [3]})
        fronton = (await post(admin, 'ajouter-piece', {'nom': 'Fronton fictif', 'quantite': 1, 'metiers': [1, 3]}))['id']

        async def tablette(largeur, hauteur, **extra):
            ctx = await browser.new_context(viewport={'width': largeur, 'height': hauteur}, reduced_motion='reduce', **extra)
            page = await ctx.new_page()
            page.on('pageerror', lambda e: erreurs.append(str(e)))
            page.on('console', lambda m: erreurs.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
            await page.goto(lien)
            await expect(page.get_by_role('heading', name='Peinture', exact=True)).to_be_visible()
            return ctx, page

        ctxA, a = await tablette(1920, 1080)

        # 1. Sans le SQL : l'écran d'avant, sans message.
        await expect(carte(a, 'Caissons fictifs').locator('.ae-badge')).to_contain_text('À FAIRE')
        await expect(qui(a)).to_have_count(0)
        await ouvrir(a, 'Caissons fictifs')
        await expect(a.get_by_role('button', name='Terminer – Peinture')).to_be_visible()
        await expect(a.get_by_role('button', name='Je commence')).to_have_count(0)
        await expect(a.get_by_role('group', name='Pièces faites')).to_have_count(0)
        await expect(a.get_by_role('alert')).to_have_count(0)
        await a.screenshot(path=str(OUT / '1-sans-sql.png'))
        print('ok 1 : sans le SQL, ni prénom, ni bouton, ni compte, ni erreur')

        # 2. Avec le SQL.
        await post(admin, 'activer-suivi')
        await a.reload()
        await expect(qui(a)).to_have_text('Qui travaille ?')
        await qui(a).click()
        d = a.get_by_role('dialog', name='Qui travaille ?')
        await expect(d.get_by_label('Autre prénom')).to_be_visible()
        await a.screenshot(path=str(OUT / '2-qui-travaille.png'))
        await d.get_by_role('button', name='Close').click()
        await choisir(a, '<b>Inès</b> 7')
        await expect(qui(a)).to_have_text('bInèsb')
        await choisir(a, 'Inès')
        await expect(qui(a)).to_have_text('Inès')
        print('ok 2 : prénom choisi d’un doigt ; balise et chiffre deviennent du texte')

        # 3. Je commence, compte, carte.
        await ouvrir(a, 'Caissons fictifs')
        await a.get_by_role('button', name='Je commence').click()
        await expect(badge(a)).to_contain_text(re.compile(r'EN COURS\s*Inès · \d\d:\d\d'))
        faits = a.get_by_role('group', name='Pièces faites')
        await expect(faits).to_contain_text('0 sur 4')
        # Deux appuis de suite : le nombre change tout de suite, un seul envoi part.
        envois = []
        a.on('request', lambda r: envois.append(json.loads(r.post_data)) if r.url.endswith('/mutateScreen') and '"compter"' in (r.post_data or '') else None)
        await a.evaluate("() => { const b = document.querySelector('[aria-label=\"Une de plus\"]'); b.click(); b.click(); }")
        await expect(faits).to_contain_text('2 sur 4')
        await a.wait_for_timeout(1500)
        assert [e['ecart'] for e in envois] == [2], envois
        await a.screenshot(path=str(OUT / '3-fiche-en-cours.png'))
        await retour(a)
        await expect(carte(a, 'Caissons fictifs').locator('.ae-badge')).to_have_text(re.compile(r'EN COURS\s*2 sur 4'))
        await a.screenshot(path=str(OUT / '3-cartes.png'))
        print('ok 3 : EN COURS · Inès · heure sur la fiche, EN COURS · 2 sur 4 sur la carte')

        # 4. Seconde tablette restée en retard : la première a gagné.
        ctxB, b = await tablette(1280, 800)
        await choisir(b, 'Alberto')
        async def ancien(route): await route.fulfill(json={'disponible': True, 'lignes': []})
        await b.route('**/__recette/readScreenSuivi', ancien)
        await b.reload()
        await expect(qui(b)).to_have_text('Alberto')
        await expect(zone(b).locator('article').first).to_be_visible()
        await trouver(b, 'Caissons fictifs')
        await ouvrir(b, 'Caissons fictifs')
        await b.get_by_role('button', name='Je commence').click()
        await expect(b.get_by_role('status').filter(has_text='Déjà commencé')).to_contain_text(re.compile(r'Déjà commencé par Inès à \d\d:\d\d'))
        await b.unroute('**/__recette/readScreenSuivi')
        await b.reload()
        print('ok 4 : la seconde tablette lit « Déjà commencé par Inès à … » et continue')

        # 5. Réponses perdues au moment du clic, puis réseau rétabli : rien en double.
        await ouvrir(a, 'Caissons fictifs')
        async def perdre(route):
            await route.fetch()
            await route.abort()
        await a.route('**/__recette/mutateScreen', perdre)
        await faits.get_by_role('button', name='Une de plus').click()
        await expect(a.get_by_role('alert')).to_contain_text('Compte non enregistré')
        await a.unroute('**/__recette/mutateScreen')
        await expect(faits).to_contain_text('3 sur 4')
        await a.get_by_role('button', name='Recharger').click()
        await faits.get_by_role('button', name='Une de plus').click()
        await expect(faits).to_contain_text('4 sur 4')
        await expect(a.get_by_role('status').filter(has_text='terminez la pièce')).to_be_visible()
        assert (await post(admin, 'base', {'sql': f"SELECT faits FROM fabrication_ecran_suivi WHERE piece_id='{caissons}'"}))[0]['faits'] == 4
        terminer = a.get_by_role('button', name='Terminer – Peinture')
        await expect(terminer).to_have_attribute('data-complet', 'true')
        await expect(badge(a)).to_contain_text('EN COURS')
        await a.screenshot(path=str(OUT / '5-quatre-sur-quatre.png'))
        print('ok 5 : 3 puis 4, jamais en double ; à 4 sur 4 la pièce reste ouverte, « Terminer » mis en avant')

        # 6. Terminer, annuler, terminer ; puis rouverte au bureau.
        await terminer.click()
        await expect(a.get_by_role('status').filter(has_text='Terminé ✓')).to_contain_text('Terminé ✓ · Peinture · Inès · Peinture 1')
        await a.get_by_role('button', name=re.compile(r'^Annuler \d')).click()
        await expect(a.get_by_role('status').filter(has_text='Validation annulée')).to_be_visible()
        # La page de cartes reste figée jusqu'au prochain recalcul (comportement déjà en place) : on la redessine.
        await a.reload()
        await expect(carte(a, 'Caissons fictifs').locator('.ae-badge')).to_have_text(re.compile(r'EN COURS\s*4 sur 4'))
        await carte(a, 'Caissons fictifs').get_by_role('button', name='Terminer – Peinture · Caissons fictifs').click()
        await a.get_by_role('button', name='Tout', exact=True).click()
        await expect(carte(a, 'Caissons fictifs').locator('.ae-badge, .ae-ob-par')).to_contain_text([re.compile('TERMINÉ'), re.compile(r'par Inès · Peinture 1, \d\d:\d\d')])
        await a.screenshot(path=str(OUT / '6-terminee.png'))
        await post(admin, 'rouvrir', {'piece': caissons, 'metier': 3})
        await a.reload()
        await expect(carte(a, 'Caissons fictifs').locator('.ae-badge')).to_contain_text('À FAIRE')
        await a.get_by_role('button', name='À faire', exact=True).click()
        print('ok 6 : « par Inès · Peinture 1, heure » ; annulation inchangée ; réouverture = suivi à zéro')

        # 7. En attente : confirmation, sans blocage ; « Pas commencé » avec confirmation ; 2,5 sans compte.
        await ouvrir(a, 'Fronton fictif')
        await expect(badge(a)).to_contain_text('EN ATTENTE')
        await a.get_by_role('button', name='Je commence').click()
        d = a.get_by_role('dialog', name='Commencer quand même ?')
        await expect(d).to_contain_text('Menuiserie')
        await d.get_by_role('button', name='Commencer').click()
        await expect(badge(a)).to_contain_text('EN COURS')
        await a.get_by_role('button', name='Pas commencé').click()
        d = a.get_by_role('dialog', name='Remettre à « pas commencé » ?')
        await d.get_by_role('button', name='Pas commencé').click()
        await expect(badge(a)).to_contain_text('EN ATTENTE')
        await retour(a)
        await ouvrir(a, 'Rouleau fictif')
        await expect(a.get_by_role('button', name='Je commence')).to_be_visible()
        await expect(a.get_by_role('group', name='Pièces faites')).to_have_count(0)
        # Signalement : la note commence par le prénom.
        await a.get_by_role('button', name='Problème → BE').click()
        d = a.get_by_role('dialog', name='Problème → bureau d’études')
        await d.get_by_label('Précision du problème').fill('Cote à revoir')
        await d.get_by_role('button', name='Transmettre au BE').click()
        await expect(a.get_by_role('status').filter(has_text='Signalement')).to_be_visible()
        assert (await post(admin, 'evidence'))['signals'][0]['note'] == 'Inès : Cote à revoir'
        await retour(a)
        print('ok 7 : attente confirmée, remise à zéro confirmée, 2,5 sans compte, note « Inès : … »')

        # 8. Onglet « Tous » : la confirmation propose Commencer et Terminer.
        await a.get_by_role('navigation', name='Métier affiché').get_by_role('button', name=re.compile('^Tous')).click()
        await expect(a.get_by_role('heading', name='Tous les métiers', exact=True)).to_be_visible()
        await trouver(a, 'Rouleau fictif')
        await carte(a, 'Rouleau fictif').get_by_role('button', name='Peinture : à faire — valider').click()
        d = a.get_by_role('dialog', name='Peinture : commencer ou terminer ?')
        await expect(d.get_by_role('button', name='Terminer – Peinture')).to_be_visible()
        await a.screenshot(path=str(OUT / '8-tous-confirmation.png'))
        await d.get_by_role('button', name='Commencer').click()
        await expect(carte(a, 'Rouleau fictif').locator('.ae-badge')).to_contain_text(re.compile(r'EN COURS\s*Peint · Inès'))
        await a.get_by_role('navigation', name='Métier affiché').get_by_role('button', name=re.compile('^Peinture')).click()
        print('ok 8 : dans « Tous », Commencer ou Terminer pour le métier touché')

        # 9. Aperçu du bureau : pareil, sans pouvoir agir.
        o = await (await browser.new_context(viewport={'width': 1920, 'height': 1080}, reduced_motion='reduce')).new_page()
        o.on('pageerror', lambda e: erreurs.append(str(e)))
        await o.goto(f'{BASE}/apercu-ecran-cadre?metier=3')
        await expect(qui(o)).to_have_text('Qui travaille ?')
        await expect(qui(o)).to_be_disabled()
        await expect(carte(o, 'Rouleau fictif').locator('.ae-badge')).to_contain_text(re.compile(r'EN COURS\s*Inès'))
        await ouvrir(o, 'Caissons fictifs')
        await expect(o.get_by_role('button', name='Je commence')).to_be_disabled()
        await expect(o.get_by_role('group', name='Pièces faites').get_by_role('button', name='Une de plus')).to_be_disabled()
        await o.screenshot(path=str(OUT / '9-apercu.png'))
        print('ok 9 : l’aperçu montre la même chose et ne peut rien faire')

        # 10. « Ce n'est pas moi », puis minuit.
        await qui(a).click()
        await a.get_by_role('button', name='Ce n’est pas moi').click()
        await expect(qui(a)).to_have_text('Qui travaille ?')
        await choisir(a, 'Inès')
        await a.reload()
        await expect(qui(a)).to_have_text('Inès')
        demain = (datetime.now().astimezone() + timedelta(days=1)).replace(hour=23, minute=30)
        await a.clock.set_system_time(demain)
        await expect(qui(a)).to_have_text('Qui travaille ?')
        print('ok 10 : gardé après rechargement, oublié par « Ce n’est pas moi » et au changement de jour')

        # 11. Téléphone 390 px : le prénom reste accessible, rien ne déborde.
        _, m = await tablette(390, 844, has_touch=True, is_mobile=True)
        await expect(qui(m)).to_be_visible()
        await choisir(m, 'Marie-Antoinette')
        await m.screenshot(path=str(OUT / '11-telephone.png'))
        await ouvrir(m, 'Caissons fictifs')
        await m.get_by_role('button', name='Je commence').click()
        await expect(badge(m)).to_contain_text('EN COURS')
        await m.screenshot(path=str(OUT / '11-telephone-fiche.png'))
        assert await m.evaluate('document.documentElement.scrollWidth') <= 390
        print('ok 11 : téléphone')

        # 12. Plans PDF : 1 page, 30 pages, A0, abîmé, mot de passe.
        _, t = await tablette(1280, 800, has_touch=True)
        plan = fixture['piece']
        async def voir(type_, **corps):
            await post(admin, 'plan', {'type': type_, **corps})
            await t.reload()
            await trouver(t, '02A')
            await ouvrir(t, '02A')
        pages = t.locator('.ae-pdf-boite')
        numero = t.locator('.ae-pdf-numero')
        async def encre():
            return await t.evaluate("""() => { const c = document.querySelector('.ae-pdf-fond canvas'); if (!c) return 0;
              const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0;
              for (let i = 0; i < d.length; i += 4 * 97) if (d[i] < 128 && d[i+3] > 0) n++; return n; }""")
        await voir('a4')
        await expect(numero).to_have_text('Page 1 / 1')
        await expect(pages.locator('.ae-pdf-fond canvas')).to_have_count(1)
        assert await encre() > 0
        await t.screenshot(path=str(OUT / '12-une-page.png'))
        await voir('trente')
        await expect(numero).to_have_text('Page 1 / 30')
        await expect(pages.locator('.ae-pdf-fond canvas').first).to_be_visible()
        maximum = 0
        for i in range(1, 31):
            await pages.evaluate("(el, n) => { const p = el.querySelector(`[data-page='${n}']`); el.scrollTop = p.offsetTop - el.offsetTop - 8; }", i)
            await expect(pages.locator(f"[data-page='{i}'] .ae-pdf-fond canvas")).to_have_count(1)
            maximum = max(maximum, await pages.evaluate("el => el.querySelectorAll('[data-page]:has(.ae-pdf-fond canvas)').length"))
        assert maximum <= 3, maximum
        await expect(numero).to_have_text('Page 30 / 30')
        await t.screenshot(path=str(OUT / '12-trente-pages.png'))
        print(f'ok 12a : 1 page et 30 pages, {maximum} pages en mémoire au plus')
        await voir('a0')
        await expect(pages.locator('.ae-pdf-fond canvas')).to_have_count(1)
        assert await encre() > 0
        page1 = pages.locator("[data-page='1']")
        avant = (await page1.bounding_box())['width']
        for _i in range(4):
            await t.get_by_role('button', name='Agrandir le plan').click()
        apres = (await page1.bounding_box())['width']
        assert apres > avant * 4.5, (avant, apres)
        await expect(pages.locator('.ae-pdf-detail canvas')).to_have_count(1)
        taille = await pages.evaluate("el => Math.max(...[...el.querySelectorAll('canvas')].map(c => c.width * c.height))")
        assert taille <= 5_100_000, taille
        await t.screenshot(path=str(OUT / '12-a0-agrandi.png'))
        print(f'ok 12b : A0 agrandi {apres/avant:.1f} fois, dessin fin de la partie visible, image la plus grande {taille} pixels')
        for _i in range(4):
            await t.get_by_role('button', name='Réduire le plan').click()
        boite = await pages.bounding_box()
        cx, cy = boite['x'] + boite['width'] / 2, boite['y'] + boite['height'] / 2
        cdp = await t.context.new_cdp_session(t)
        async def doigts(type_, e):
            await cdp.send('Input.dispatchTouchEvent', {'type': type_, 'touchPoints': [] if type_ == 'touchEnd' else [{'x': cx - e, 'y': cy, 'id': 1}, {'x': cx + e, 'y': cy, 'id': 2}]})
        await doigts('touchStart', 50)
        for e in (70, 90, 120, 150):
            await doigts('touchMove', e)
        await doigts('touchEnd', 0)
        await t.wait_for_function('([n, min]) => document.querySelector(".ae-pdf-page[data-page=\'1\']").offsetWidth > min', arg=[1, avant * 2])
        print('ok 12c : zoom à deux doigts')
        await voir('scan', base64=plan_scanne())
        await expect(numero).to_have_text('Page 1 / 1')
        await expect(pages.locator('.ae-pdf-fond canvas')).to_have_count(1)
        await t.screenshot(path=str(OUT / '12-scanne.png'))
        assert await encre() > 100, await encre()
        print('ok 12e : plan scanné (image JPEG 2000) visible')
        for type_ in ('abime', 'protege'):
            await voir(type_)
            erreur = t.get_by_role('alert').filter(has_text='Ce plan ne s’ouvre pas ici')
            await expect(erreur).to_be_visible()
            await expect(erreur.get_by_role('link', name='Ouvrir à part')).to_be_visible()
            await expect(erreur.get_by_role('button', name='Problème → BE')).to_be_enabled()
            await t.screenshot(path=str(OUT / f'12-{type_}.png'))
        await erreur.get_by_role('button', name='Problème → BE').click()
        await expect(t.get_by_role('dialog', name='Problème → bureau d’études')).to_be_visible()
        print('ok 12d : plan abîmé ou protégé, « Ouvrir à part » et « Problème → BE »')

        # 13. Poste révoqué : retour à l'appairage, prénom effacé.
        await choisir(a, 'Inès')
        await post(admin, 'revoke', {'poste': poste['id']})
        await expect(a.get_by_role('heading', name='Écran atelier')).to_be_visible(timeout=20_000)
        assert await a.evaluate("Object.keys(localStorage).filter(k => k.startsWith('ae-prenom'))") == []
        print('ok 13 : poste révoqué, prénom effacé')
        print('erreurs de page :', erreurs)
        await browser.close()

asyncio.run(main())
