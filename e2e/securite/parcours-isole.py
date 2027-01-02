"""Recette du lot 2.35 « Sécurité » sur le banc local (e2e/securite/banc.ts) : personnes et chantiers inventés, aucune
requête vers l'extérieur.
  bun e2e/securite/banc.ts            (autre terminal)
  VITE_SUPABASE_URL=http://127.0.0.1:8094 VITE_SUPABASE_PUBLISHABLE_KEY=essai-anon SUPABASE_URL=http://127.0.0.1:8094 \
    SUPABASE_PUBLISHABLE_KEY=essai-anon SUPABASE_SERVICE_ROLE_KEY=essai-service VITE_SUPABASE_PROJECT_ID=essai \
    bunx vite --port 8097 --strictPort --host 127.0.0.1
  python3 e2e/securite/parcours-isole.py      (banc neuf à chaque passage ; SANS_SQL=1 pour les deux)
"""
import asyncio, json, os, re, urllib.request
from pathlib import Path
from playwright.async_api import async_playwright, expect

APP = os.environ.get("APP", "http://127.0.0.1:8097")
BANC = "http://127.0.0.1:8094"
SORTIE = Path("/tmp/browser/securite/captures")
SORTIE.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=30_000)
ADMIN, RH, LOGIS, ATELIER, CHEF, MILA = [f"00000000-0000-4000-8000-{n:012d}" for n in (1, 2, 3, 4, 5, 6)]
C6101 = "00000000-0000-4000-8000-000000000100"
YANN, KARIM = "a" * 64, "b" * 64
LIEN = "e" * 64
erreurs = []


def banc(chemin, corps=None):
    req = urllib.request.Request(BANC + chemin, data=json.dumps(corps).encode() if corps else None,
                                 headers={"content-type": "application/json"})
    return json.loads(urllib.request.urlopen(req).read())


def sql(q):
    return banc("/__banc/sql", {"sql": q})


def nb(table, ou="true"):
    return sql(f"SELECT count(*)::int n FROM {table} WHERE {ou}")[0]["n"]


async def contexte(navigateur, largeur, hauteur):
    c = await navigateur.new_context(viewport={"width": largeur, "height": hauteur}, accept_downloads=True)
    await c.route(lambda u: not (u.startswith(APP) or u.startswith(BANC) or u.startswith("data:") or u.startswith("blob:")),
                  lambda r: r.abort())
    c.on("page", lambda p: p.on("pageerror", lambda e: erreurs.append(str(e))))
    return c


async def compte(navigateur, sub, largeur, hauteur=844):
    c = await contexte(navigateur, largeur, hauteur)
    p = await c.new_page()
    await p.goto(f"{APP}/favicon.svg")
    await p.evaluate("s => localStorage.setItem('sb-127-auth-token', JSON.stringify(s))", banc(f"/__banc/session?compte={sub}"))
    return c, p


async def telephone(navigateur, jeton, largeur=390, hauteur=844):
    c = await contexte(navigateur, largeur, hauteur)
    p = await c.new_page()
    await p.goto(f"{APP}/favicon.svg")
    await p.evaluate(f"localStorage.setItem('setup_dispos_jeton', '{jeton}')")
    return c, p


async def sans_debord(page, quoi):
    large = await page.evaluate("document.documentElement.scrollWidth")
    assert large <= page.viewport_size["width"], f"{quoi} : la page fait {large} points pour {page.viewport_size['width']}"


def bouton(page):
    return page.get_by_role("button", name="En cas d'accident", exact=True)


async def signer(page, libelle):
    toile = page.get_by_role("img", name=libelle)
    await toile.scroll_into_view_if_needed()
    b = await toile.bounding_box()
    await page.mouse.move(b["x"] + 20, b["y"] + 20)
    await page.mouse.down()
    for i in range(1, 12):
        await page.mouse.move(b["x"] + 20 + i * 18, b["y"] + 20 + (i % 3) * 14)
    await page.mouse.up()


async def remplir_reglages(page):
    await expect(page.get_by_role("status").filter(has_text="n'apparaît pas encore")).to_be_visible(timeout=90_000)
    zone = lambda titre: page.get_by_role("region", name=titre)
    await zone("Ensuite : les étapes").get_by_role("textbox").fill("Étape un écrite par la RH\nÉtape deux écrite par la RH")
    await zone("Ensuite : les étapes").get_by_role("button", name="Enregistrer").click()
    await page.get_by_label("Nom, personne 1").fill("Personne inventée")
    await page.get_by_label("Numéro, personne 1").fill("06 00 00 00 99")
    await zone("Les personnes à prévenir").get_by_role("button", name="Enregistrer").click()
    await zone("Le rappel affiché à la RH").get_by_role("textbox").fill("Rappel écrit par la RH : délai de déclaration inventé.")
    await zone("Le rappel affiché à la RH").get_by_role("button", name="Enregistrer").click()
    await zone("Permis de feu : les points à vérifier").get_by_role("textbox").fill("Point inventé un\nPoint inventé deux")
    await zone("Permis de feu : les points à vérifier").get_by_role("button", name="Enregistrer").click()
    await expect(page.get_by_role("status").filter(has_text="est visible")).to_be_visible()


async def sans_sql(navigateur):
    banc("/__banc/appels")
    for sub, chemin, largeur in ((MILA, "/mon-planning", 390), (ATELIER, "/mon-atelier?vue=machines", 1366), (ADMIN, f"/affaires/{C6101}", 1366), (RH, "/parametres/securite", 1366)):
        c, p = await compte(navigateur, sub, largeur, 1800)
        await p.goto(f"{APP}{chemin}")
        await expect(p.get_by_role("button", name="Toggle Sidebar")).to_be_visible(timeout=90_000)
        if chemin == "/mon-planning":
            await expect(p.get_by_role("heading", name="Mon planning")).to_be_visible()
        if "machines" in chemin:
            await expect(p.get_by_role("region", name="Machines")).to_be_visible()
        await expect(bouton(p)).to_have_count(0)
        await expect(p.get_by_role("button", name="Contrôles", exact=True)).to_have_count(0)
        await expect(p.get_by_role("heading", name="Sécurité", exact=True)).to_have_count(0)
        await expect(p.get_by_role("link", name="Sécurité", exact=True)).to_have_count(0)
        await c.close()
    appels = [a for a in banc("/__banc/appels") if a.startswith("securite")]
    assert appels == [], f"des comptes ont appelé : {appels}"
    c, p = await telephone(navigateur, YANN)
    await p.goto(f"{APP}/dispos?vue=planning")
    await expect(p.get_by_role("article").first).to_be_visible(timeout=90_000)
    await expect(bouton(p)).to_have_count(0)
    await expect(p.get_by_role("button", name="Permis de feu")).to_have_count(0)
    appels = [a for a in banc("/__banc/appels") if a.startswith("securite")]
    assert appels == ["securite_public_urgence"], f"un téléphone pose la question une fois : {appels}"
    await c.close()
    print("sans SQL : aucun bouton, onglet, encadré ni réglage ; aucun appel d'un compte, un seul d'un téléphone")


async def main():
    async with async_playwright() as pw:
        navigateur = await pw.chromium.launch(headless=True)
        if os.environ.get("SANS_SQL"):
            await sans_sql(navigateur)
            await navigateur.close()
            assert not erreurs, erreurs
            print("TOUT OK (sans SQL)")
            return

        # 1. Textes vides : pas de bouton.
        c, p = await telephone(navigateur, YANN)
        await p.goto(f"{APP}/dispos?vue=planning")
        await expect(p.get_by_role("article").first).to_be_visible(timeout=90_000)
        await expect(p.get_by_role("button", name="Permis de feu").first).to_be_visible()
        await expect(bouton(p)).to_have_count(0)
        await c.close()
        print("1 ok : textes vides, pas de bouton")

        # 2. La RH écrit.
        c, p = await compte(navigateur, RH, 1366, 1800)
        await p.goto(f"{APP}/parametres/securite")
        await remplir_reglages(p)
        await p.screenshot(path=SORTIE / "reglages-1366.png")
        await c.close()
        print("2 ok : réglages écrits par la RH")

        # 3. Le téléphone : sans réseau, envoi qui attend, une seule fois.
        c, p = await telephone(navigateur, YANN, 360, 740)
        await p.goto(f"{APP}/dispos?vue=planning")
        await expect(bouton(p)).to_be_visible(timeout=90_000)
        await sans_debord(p, "planning 360")
        await p.screenshot(path=SORTIE / "planning-360.png")
        await c.set_offline(True)
        await bouton(p).click()
        d = p.get_by_role("dialog", name="En cas d'accident")
        for n in ("15", "18", "112"):
            await expect(d.get_by_role("link", name=f"Appeler le {n}", exact=True)).to_have_attribute("href", f"tel:{n}")
        await expect(d.get_by_text("12 rue Inventée, Paris")).to_be_visible()
        await expect(d.get_by_text("4521")).to_be_visible()
        await expect(d.get_by_text("Étape un écrite par la RH")).to_be_visible()
        await expect(d.get_by_role("link", name="Personne inventée")).to_have_attribute("href", "tel:0600000099")
        await d.get_by_role("button", name="Prévenir la direction et la RH").click()
        await expect(d.get_by_role("status")).to_contain_text("Pas encore parti")
        assert nb("securite_accidents") == 0
        await p.screenshot(path=SORTIE / "accident-360-sans-reseau.png")
        await c.set_offline(False)
        await expect(d.get_by_role("status")).to_contain_text("Envoyé à", timeout=45_000)
        await d.get_by_role("button", name="Prévenir la direction et la RH").click()
        await expect(d.get_by_role("status")).to_contain_text("Envoyé à")
        assert nb("securite_accidents") == 1, nb("securite_accidents")
        await sans_debord(p, "feuille 360")
        await p.keyboard.press("Escape")
        await expect(d).to_have_count(0)
        print("3 ok : sans réseau la feuille s'ouvre, l'envoi attend puis part une seule fois ; Échap ferme")

        # 4. Le permis de feu, signé au doigt par le chef d'équipe du jour.
        await p.get_by_role("button", name="Permis de feu").first.click()
        d = p.get_by_role("dialog", name="Permis de feu")
        await d.get_by_role("button", name="Nouveau permis de feu").click()
        await d.get_by_label("De", exact=True).fill("09:00")
        await d.get_by_label("À", exact=True).fill("11:00")
        await d.get_by_label("Lieu exact").fill("Hall inventé, allée 3")
        await d.get_by_label("Travail prévu").fill("Soudure d'un cadre inventé")
        await d.get_by_role("textbox", name="Qui fait (personne ou entreprise)").fill("Entreprise inventée")
        await d.get_by_role("textbox", name="Qui autorise côté lieu").fill("Responsable inventé")
        for point in ("Point inventé un", "Point inventé deux"):
            await d.get_by_role("group", name=point).get_by_text("Oui", exact=True).click()
        await expect(d.get_by_role("button", name="Signer le permis")).to_be_disabled()
        await signer(p, "Signature de qui fait le travail")
        await signer(p, "Signature de qui autorise côté lieu")
        await sans_debord(p, "permis 360")
        await d.screenshot(path=SORTIE / "permis-360.png")
        await d.get_by_role("button", name="Signer le permis").click()
        await expect(p.get_by_text("PDF rangé dans les documents du chantier.")).to_be_visible(timeout=60_000)
        await expect(d.get_by_role("status").filter(has_text="Signé")).to_be_visible()
        await d.get_by_label("Heure de la ronde").fill("12:15")
        await d.get_by_label("Faite par").fill("Yann")
        await d.get_by_role("button", name="Noter la ronde").click()
        await expect(d.get_by_text("Faite à 12:15 par Yann.")).to_be_visible(timeout=60_000)
        for _ in range(100):
            if nb("affaire_documents") == 2:
                break
            await asyncio.sleep(0.2)
        docs = sql("SELECT filename, categorie FROM affaire_documents ORDER BY filename")
        assert len(docs) == 2 and all(x["categorie"] is None for x in docs), docs
        await c.close()
        print("4 ok : permis signé sur un téléphone, PDF et PDF avec ronde rangés :", [x["filename"] for x in docs])

        # 5. Adresse absente ; chantier sans réseau déjà ouvert.
        c, p = await telephone(navigateur, KARIM)
        await p.goto(f"{APP}/dispos?vue=planning")
        await bouton(p).click(timeout=90_000)
        await expect(p.get_by_role("dialog").get_by_text("Adresse non indiquée dans Staffing.")).to_be_visible()
        await c.close()
        print("5 ok : adresse absente, il le dit")

        # 5 bis. Le chef retire l'accès : la feuille (adresses, codes) part du téléphone, le signalement en attente reste.
        c, p = await telephone(navigateur, YANN)
        await p.goto(f"{APP}/dispos?vue=planning")
        await expect(bouton(p)).to_be_visible(timeout=90_000)
        feuilles = "Object.keys(localStorage).filter(k => k.startsWith('securite:feuille:t:')).length"
        assert await p.evaluate(feuilles) == 1
        await p.evaluate("localStorage.setItem('securite:envoi:t:essai', '{}')")
        sql(f"UPDATE heures_telephones SET statut='refuse' WHERE jeton_hash=encode(sha256('{YANN}'::bytea),'hex')")
        await p.reload()
        await expect(p.get_by_text("Voyez avec votre chef.")).to_be_visible(timeout=90_000)
        assert await p.evaluate(feuilles) == 0, "la feuille est restée"
        assert await p.evaluate("localStorage.getItem('securite:envoi:t:essai')") == "{}"
        sql(f"UPDATE heures_telephones SET statut='confirme' WHERE jeton_hash=encode(sha256('{YANN}'::bytea),'hex')")
        await c.close()
        print("5 bis ok : accès retiré, feuille effacée, signalement en attente gardé")

        # 6. Un compte, deux chantiers : on choisit, au clavier.
        c, p = await compte(navigateur, MILA, 390)
        # Dix heures : le premier chantier est en cours, quelle que soit l'heure du passage.
        await p.clock.set_fixed_time(f"{sql('SELECT heures_int_aujourdhui()::text d')[0]['d']}T10:00:00+01:00")
        await p.goto(f"{APP}/mon-planning")
        await expect(bouton(p)).to_be_visible(timeout=90_000)
        await sans_debord(p, "mon planning 390")
        await p.set_viewport_size({"width": 360, "height": 740})
        await sans_debord(p, "mon planning 360")
        await p.screenshot(path=SORTIE / "compte-360.png")
        await p.set_viewport_size({"width": 1366, "height": 900})
        await expect(bouton(p)).to_be_visible()
        await p.screenshot(path=SORTIE / "compte-1366.png")
        await p.set_viewport_size({"width": 390, "height": 844})
        await bouton(p).focus()
        await p.keyboard.press("Enter")
        d = p.get_by_role("dialog", name="En cas d'accident")
        premier = d.get_by_role("radio", name="6101 Stand inventé")
        await expect(premier).to_be_checked()
        await premier.focus()
        await p.keyboard.press("ArrowRight")
        await expect(d.get_by_role("radio", name="6102 Vitrine inventée")).to_be_checked()
        # Sur son bouton (l'étape, le chantier, l'adresse) et dans l'adresse à lire.
        await expect(d.get_by_role("radio", name="Montage, 6102 Vitrine inventée 3 rue Imaginée, Paris")).to_be_checked()
        await expect(d.get_by_text("3 rue Imaginée, Paris")).to_have_count(2)
        await d.screenshot(path=SORTIE / "accident-390-deux-chantiers.png")
        await d.get_by_role("button", name="Prévenir la direction et la RH").click()
        await expect(d.get_by_role("status")).to_contain_text("Envoyé à")
        await p.set_viewport_size({"width": 360, "height": 740})
        await sans_debord(p, "feuille 360 compte")
        await c.close()
        print("6 ok : deux chantiers, choix au clavier")

        # 7. Chez la RH : en tête jusqu'à « C'est traité ».
        c, p = await compte(navigateur, RH, 1366, 900)
        await p.goto(f"{APP}/parametres/securite")
        bandeau = p.get_by_role("region", name="Accident signalé")
        await expect(bandeau.get_by_role("alert").filter(has_text="6102")).to_contain_text("par Mila. Appelle Mila.", timeout=90_000)
        await expect(bandeau.get_by_role("alert")).to_have_count(2)
        await expect(bandeau.get_by_text("Rappel écrit par la RH")).to_be_visible()
        await p.screenshot(path=SORTIE / "bandeau-1366.png")
        await bandeau.get_by_role("button", name="C'est traité").first.click()
        await expect(bandeau.get_by_role("alert")).to_have_count(1)
        await bandeau.get_by_role("button", name="C'est traité").click()
        await expect(bandeau).to_have_count(0)
        await c.close()
        print("7 ok : le signalement reste en tête jusqu'à « C'est traité »")

        # 8. L'encadré du chantier.
        c, p = await compte(navigateur, LOGIS, 1366, 1800)
        await p.goto(f"{APP}/affaires/{C6101}")
        bloc = p.get_by_role("region", name="Sécurité")
        await expect(bloc.get_by_text("Permis de feu 6101", exact=False).first).to_be_visible(timeout=90_000)
        await expect(bloc.get_by_text("Manque.")).to_have_count(0)
        await bloc.get_by_role("button", name="Choisir ce qui est nécessaire sur ce chantier").click()
        await bloc.get_by_role("checkbox", name="Plan de prévention").click()
        await expect(bloc.get_by_role("checkbox", name="Plan de prévention")).to_be_checked()
        await expect(bloc.get_by_text("Manque.")).to_have_count(1)
        await bloc.screenshot(path=SORTIE / "encadre-1366.png")
        await p.set_viewport_size({"width": 390, "height": 844})
        await bloc.scroll_into_view_if_needed()
        await bloc.screenshot(path=SORTIE / "encadre-390.png")
        await c.close()
        print("8 ok : documents avec leur date, « Manque » seulement pour ce qui est marqué nécessaire")

        # 9. Les contrôles, chez le chef d'atelier.
        c, p = await compte(navigateur, ATELIER, 1366, 1800)
        await p.goto(f"{APP}/mon-atelier?vue=machines")
        await p.get_by_role("button", name="Contrôles", exact=True).click(timeout=90_000)
        await expect(p.get_by_text("Aucun contrôle pour l'instant.")).to_be_visible()
        await p.get_by_role("button", name="Ajouter un contrôle").click()
        d = p.get_by_role("dialog")
        await d.get_by_label("Nom").fill("Contrôle inventé")
        await d.get_by_label("Famille").select_option(label="Extincteur")
        await d.get_by_label("Tous les… jours").fill("10")
        await d.get_by_role("button", name="Enregistrer").click()
        await p.get_by_role("button", name="C'est fait").click()
        d = p.get_by_role("dialog")
        await d.get_by_label("Par qui (personne ou entreprise)").fill("Entreprise inventée")
        png = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8cfc000000301010018dd8db00000000049454e44ae426082")
        await d.get_by_label("Photo du bordereau (facultatif)").set_input_files({"name": "bordereau.png", "mimeType": "image/png", "buffer": png})
        await d.get_by_role("button", name="Enregistrer").click()
        await expect(p.get_by_role("region", name="À faire dans deux semaines")).to_contain_text("Contrôle inventé")
        async with p.expect_download() as dl:
            await p.get_by_role("button", name="Voir le bordereau").click()
        assert (await dl.value).suggested_filename.startswith("Contrôle inventé")
        await p.get_by_role("button", name="C'est fait").click()
        await p.get_by_role("dialog").get_by_role("button", name="Enregistrer").click()
        await expect(p.get_by_text("Déjà noté ce jour-là")).to_be_visible()
        assert nb("securite_controle_faits") == 1
        await p.screenshot(path=SORTIE / "controles-1366.png")
        await p.set_viewport_size({"width": 390, "height": 844})
        await sans_debord(p, "contrôles 390")
        await p.screenshot(path=SORTIE / "controles-390.png")
        await c.close()
        print("9 ok : contrôle vide au départ, fait avec bordereau, deux fois le même jour compte une fois")

        # 10. La tablette d'atelier, en paysage.
        c = await contexte(navigateur, 1280, 800)
        p = await c.new_page()
        await p.goto(f"{APP}/atelier-ecran/l/{LIEN}")
        await bouton(p).click(timeout=90_000)
        d = p.get_by_role("dialog", name="En cas d'accident")
        await expect(d.get_by_text("8 avenue Fictive, 94400 Vitry")).to_be_visible()
        await expect(d.get_by_text("12 rue Inventée")).to_have_count(0)
        await p.screenshot(path=SORTIE / "tablette-1280.png")
        await d.get_by_role("button", name="Prévenir la direction et la RH").click()
        await expect(d.get_by_role("status")).to_contain_text("Envoyé à")
        await p.keyboard.press("Escape")
        await p.screenshot(path=SORTIE / "tablette-entete.png")
        await c.close()
        message = sql("SELECT message FROM notifications WHERE titre='Accident signalé' AND message LIKE '%atelier%' LIMIT 1")[0]["message"]
        print("10 ok : tablette, adresse de l'atelier seule ;", message)

        await navigateur.close()
        assert not erreurs, erreurs
        print("TOUT OK")


asyncio.run(main())
