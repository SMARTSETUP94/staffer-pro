"""Recette du lot 2.34 « Le dossier de la société » sur le banc local (e2e/societe/banc.ts) : personnes et papiers
inventés, aucune requête vers l'extérieur.
  bun e2e/societe/banc.ts            (autre terminal)
  VITE_SUPABASE_URL=http://127.0.0.1:8093 VITE_SUPABASE_PUBLISHABLE_KEY=essai-anon SUPABASE_URL=http://127.0.0.1:8093 \
    SUPABASE_PUBLISHABLE_KEY=essai-anon SUPABASE_SERVICE_ROLE_KEY=essai-service VITE_SUPABASE_PROJECT_ID=essai \
    bunx vite --port 8097 --strictPort --host 127.0.0.1
  python3 e2e/societe/parcours-isole.py      (banc neuf à chaque passage ; SANS_SQL=1 pour les deux)
"""
import asyncio, datetime, io, json, os, re, urllib.error, urllib.request, zipfile
from pathlib import Path
from playwright.async_api import async_playwright, expect

APP = os.environ.get("APP", "http://127.0.0.1:8097")
BANC = "http://127.0.0.1:8093"
SORTIE = Path("/tmp/browser/societe/captures")
SORTIE.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=30_000)
ADMIN, COMPTABLE, RH, CHEF, SALARIE = [f"00000000-0000-4000-8000-{n:012d}" for n in (1, 2, 3, 5, 7)]
C1 = "00000000-0000-4000-8000-000000000100"
PDF = b"%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"
PDF2 = PDF + b"% version 2\n"
erreurs = []


def banc(chemin, corps=None):
    req = urllib.request.Request(BANC + chemin, data=json.dumps(corps).encode() if corps else None,
                                 headers={"content-type": "application/json"})
    return json.loads(urllib.request.urlopen(req).read())


def jour(n):
    return (datetime.date.fromisoformat(banc("/__banc/sql", {"sql": "SELECT heures_int_aujourdhui()::text d"})[0]["d"])
            + datetime.timedelta(days=n)).isoformat()


def statut(url, jeton=None):
    req = urllib.request.Request(url, headers={"authorization": f"Bearer {jeton}"} if jeton else {})
    try:
        return urllib.request.urlopen(req).status
    except urllib.error.HTTPError as e:
        return e.code


async def compte(navigateur, sub, largeur, hauteur=1800):
    c = await navigateur.new_context(viewport={"width": largeur, "height": hauteur}, accept_downloads=True)
    await c.route(lambda u: not (u.startswith(APP) or u.startswith(BANC) or u.startswith("data:") or u.startswith("blob:")),
                  lambda r: r.abort())
    c.on("page", lambda p: p.on("pageerror", lambda e: erreurs.append(str(e))))
    p = await c.new_page()
    await p.goto(f"{APP}/favicon.svg")
    s = banc(f"/__banc/session?compte={sub}")
    await p.evaluate("s => localStorage.setItem('sb-127-auth-token', JSON.stringify(s))", s)
    return c, p


async def sans_debord(page, quoi):
    large = await page.evaluate("document.documentElement.scrollWidth")
    assert large <= page.viewport_size["width"], f"{quoi} : la page fait {large} points pour {page.viewport_size['width']}"


async def vue(page, nom):
    await page.get_by_role("navigation", name="Vue").get_by_role("button", name=nom, exact=True).click()


def fichier(nom, contenu=PDF, mime="application/pdf"):
    return {"name": nom, "mimeType": mime, "buffer": contenu}


async def ajouter(page, genre, nom, fin, contenu=PDF):
    await page.get_by_role("button", name="Ajouter un papier").click()
    d = page.get_by_role("dialog")
    await d.get_by_label("Quel papier").select_option(label=genre)
    await d.get_by_label("Valable jusqu'au").fill(fin)
    await d.get_by_label("Le fichier (PDF ou photo)").set_input_files(fichier(nom, contenu))
    await d.get_by_role("button", name="Enregistrer").click()
    return d


async def main():
    async with async_playwright() as pw:
        navigateur = await pw.chromium.launch(headless=True)

        if os.environ.get("SANS_SQL"):
            for sub, largeur in ((ADMIN, 1366), (COMPTABLE, 390)):
                c, p = await compte(navigateur, sub, largeur)
                await p.goto(f"{APP}/compta?vue=dossier")
                await expect(p.get_by_role("navigation", name="Vue")).to_be_visible(timeout=90_000)
                await expect(p.get_by_role("button", name=re.compile("Dossier|Garanties|Sinistres"))).to_have_count(0)
                await sans_debord(p, "compta sans SQL")
                await c.close()
            c, p = await compte(navigateur, RH, 1366)
            await p.goto(f"{APP}/compta")
            await expect(p.get_by_role("heading", name="Comptabilité")).to_be_visible(timeout=90_000)
            await expect(p.get_by_text("La comptabilité n'est pas ouverte à ce compte.").or_(p.get_by_text(re.compile("réservée")))).to_be_visible()
            await expect(p.get_by_role("link", name="Comptabilité")).to_have_count(0)
            await c.close()
            appels = banc("/__banc/appels")
            assert not [a for a in appels if a.startswith("societe")], appels
            print("SANS SQL : aucun onglet, aucun appel au dossier. TOUT OK")
            await navigateur.close()
            assert not erreurs, erreurs
            return

        # 1. La comptable à 1366 : deux papiers, les refus, l'alerte.
        c, p = await compte(navigateur, COMPTABLE, 1366)
        await p.goto(f"{APP}/compta")
        await expect(p.get_by_role("button", name="Dossier société")).to_be_visible(timeout=90_000)
        await vue(p, "Dossier société")
        await expect(p.get_by_role("heading", name="Dossier de la société")).to_be_visible()
        d = await ajouter(p, "Kbis", "page.pdf", jour(-1), b"<!doctype html><script>alert(1)</script>")
        await expect(d.get_by_role("alert")).to_contain_text("ce fichier n'en est pas un")
        await d.get_by_label("Le fichier (PDF ou photo)").set_input_files(fichier("RIB FR76 3000 6000 0112 3456 7890 189.pdf"))
        await d.get_by_role("button", name="Enregistrer").click()
        await expect(d.get_by_role("alert")).to_contain_text("Pas de RIB ni d'IBAN")
        assert banc("/__banc/objets") == [], "un fichier refusé est resté"
        await d.get_by_label("Le fichier (PDF ou photo)").set_input_files(fichier("kbis 2026.pdf"))
        await d.get_by_role("button", name="Enregistrer").click()
        await expect(p.get_by_role("dialog")).to_have_count(0)
        await ajouter(p, "Attestation de vigilance", "urssaf.pdf", jour(10))
        await expect(p.get_by_role("dialog")).to_have_count(0)
        alertes = p.get_by_role("region", name="À renouveler")
        await expect(alertes).to_contain_text("Périmé")
        await expect(alertes).to_contain_text("À renouveler dans un mois")
        await expect(p.get_by_role("region", name="Assurance des véhicules, d'après la flotte")).to_contain_text("Fourgon fictif")
        await sans_debord(p, "dossier 1366")
        await p.screenshot(path=SORTIE / "1-dossier-1366.png")

        # 2. Un papier périmé se télécharge, après l'avertissement. Au clavier.
        bouton = p.get_by_role("button", name="Télécharger Kbis de SOCIETE FICTIVE")
        await bouton.focus()
        await p.keyboard.press("Enter")
        alerte = p.get_by_role("dialog", name="Ce papier est périmé")
        await expect(alerte).to_be_visible()
        async with p.expect_download() as dl:
            await alerte.get_by_role("button", name="Télécharger quand même").press("Enter")
        recu = Path(await (await dl.value).path()).read_bytes()
        assert recu == PDF, recu[:40]

        # 3. Préparer un envoi : cocher au clavier, ZIP aux noms clairs, message.
        for nom in ("Joindre Kbis de SOCIETE FICTIVE à l'envoi", "Joindre Attestation de vigilance de SOCIETE FICTIVE à l'envoi"):
            case = p.get_by_role("checkbox", name=nom)
            await case.focus()
            await p.keyboard.press("Space")
            await expect(case).to_be_checked()
        await p.get_by_role("button", name="Préparer un envoi (2)").click()
        e = p.get_by_role("dialog", name="Préparer un envoi")
        await expect(e.get_by_role("alert")).to_contain_text("Attention, périmé : Kbis")
        await e.get_by_label("À qui").fill("Service achats, Maison Inventée")
        champ = e.get_by_role("combobox", name="Pour quel chantier")
        await champ.fill("7201")
        await champ.press("Enter")
        await e.get_by_role("button", name="Préparer le fichier ZIP").click()
        lien = e.get_by_role("link", name="Télécharger le ZIP")
        await expect(lien).to_be_visible()
        async with p.expect_download() as dl:
            await lien.click()
        z = zipfile.ZipFile(io.BytesIO(Path(await (await dl.value).path()).read_bytes()))
        noms = sorted(z.namelist())
        assert noms[0].startswith("Attestation de vigilance - SOCIETE FICTIVE - jusqu'au ") and noms[1].startswith("Kbis - SOCIETE FICTIVE"), noms
        assert all(z.read(n) == PDF for n in noms)
        await expect(e.get_by_role("textbox", name="Message à copier")).to_have_value(re.compile("pour le chantier 7201 Stand inventé"))
        await p.keyboard.press("Escape")
        await expect(p.get_by_role("dialog")).to_have_count(0)
        await expect(p.get_by_role("region", name="Envois préparés")).to_contain_text("Service achats")

        # 4. La RH à 390 remplace le Kbis ; l'ancien reste.
        c2, q = await compte(navigateur, RH, 390)
        await q.goto(f"{APP}/compta")
        await expect(q.get_by_role("heading", name="Dossier de la société")).to_be_visible(timeout=90_000)
        await expect(q.get_by_role("button", name="Garanties")).to_have_count(0)
        await q.get_by_role("button", name="Remplacer le fichier : Kbis de SOCIETE FICTIVE").click()
        d = q.get_by_role("dialog")
        await d.get_by_label("Valable jusqu'au").fill(jour(90))
        await d.get_by_label("Le fichier (PDF ou photo)").set_input_files(fichier("kbis 2027.pdf", PDF2))
        await d.get_by_role("button", name="Enregistrer").click()
        await expect(q.get_by_role("dialog")).to_have_count(0)
        kbis = q.get_by_role("listitem", name="Kbis, SOCIETE FICTIVE")
        await expect(kbis).to_contain_text("À jour")
        await expect(kbis.get_by_text("Anciens fichiers (1)")).to_be_visible()
        await sans_debord(q, "dossier RH 390")
        await q.screenshot(path=SORTIE / "2-dossier-390.png")
        await c2.close()

        # 5. Garanties : la comptable en ajoute une à rendre dans 5 jours, avec son document.
        await vue(p, "Garanties")
        await p.get_by_role("button", name="Ajouter une garantie").click()
        d = p.get_by_role("dialog")
        champ = d.get_by_role("combobox", name="Chantier")
        await champ.fill("7201")
        await champ.press("Enter")
        await d.get_by_label("Montant").fill("1 234,50")
        await d.get_by_label("Motif").fill("Retenue de garantie, soit 1 234,50 €")
        await d.get_by_label("À rendre le (facultatif)").fill(jour(5))
        await d.get_by_label("Le document (facultatif)").set_input_files(fichier("retenue.pdf"))
        await d.get_by_role("button", name="Enregistrer").click()
        await expect(p.get_by_role("dialog")).to_have_count(0)
        ligne = p.get_by_role("listitem", name="Retenue, 7201 Stand inventé")
        await expect(ligne).to_contain_text("Maison Inventée")
        await expect(ligne).to_contain_text(re.compile(r"1\s?234,50"))
        await expect(p.get_by_role("alert")).to_contain_text("à rendre")
        await sans_debord(p, "garanties 1366")
        await p.screenshot(path=SORTIE / "3-garanties-1366.png")
        await p.goto(f"{APP}/compta?vue=chantiers&chantier={C1}")
        await expect(p.get_by_role("region", name="Garanties à régler")).to_contain_text("Avant de clore ce chantier", timeout=90_000)

        # 6. Sinistre : refus de santé, déclaration, photo, PDF à relire.
        await p.goto(f"{APP}/compta?vue=sinistres")
        await p.get_by_role("button", name="Déclarer un sinistre").click(timeout=90_000)
        d = p.get_by_role("dialog")
        await expect(d).to_contain_text("Appelle l'assureur aujourd'hui")
        champ = d.get_by_role("combobox", name="Chantier")
        await champ.fill("7201")
        await champ.press("Enter")
        await d.get_by_label("Lieu exact").fill("Hall 3, stand B12")
        await d.get_by_label("Ce qui est abîmé").fill("Comptoir fendu, un poseur blessé")
        await d.get_by_label("Les circonstances").fill("Choc d'un chariot pendant le montage")
        await d.get_by_role("button", name="Enregistrer").click()
        await expect(d.get_by_role("alert")).to_contain_text("préviens la RH")
        await d.get_by_label("Ce qui est abîmé").fill("Comptoir fendu, vitre cassée")
        await d.get_by_role("button", name="Enregistrer").click()
        await expect(p.get_by_role("dialog")).to_have_count(0)
        jpg = await p.evaluate("() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d'); x.fillStyle = '#a33'; x.fillRect(0,0,400,300); return c.toDataURL('image/jpeg').split(',')[1]; }")
        import base64
        await p.get_by_label("Ajouter des photos").set_input_files(fichier("vitre.jpg", base64.b64decode(jpg), "image/jpeg"))
        await expect(p.get_by_role("list", name="Photos")).to_contain_text("vitre.jpg")
        await p.get_by_role("button", name="Préparer le PDF à relire").click()
        lien = p.get_by_role("link", name="Télécharger le PDF")
        await expect(lien).to_be_visible()
        async with p.expect_download() as dl:
            await lien.click()
        from pypdf import PdfReader
        texte = "\n".join(pg.extract_text() for pg in PdfReader(await (await dl.value).path()).pages)
        for attendu in ("À RELIRE AVANT ENVOI", "Comptoir fendu", "Appelle l'assureur aujourd'hui", "Ce que l'assureur demande", "vitre.jpg"):
            assert attendu in texte, (attendu, texte[:400])
        await sans_debord(p, "sinistres 1366")
        await p.screenshot(path=SORTIE / "4-sinistres-1366.png")

        # 7. Le chef de projet à 390 : consulte, sans montant, sans écrire.
        c3, q = await compte(navigateur, CHEF, 390)
        await q.goto(f"{APP}/compta?vue=garanties")
        ligne = q.get_by_role("listitem", name="Retenue, 7201 Stand inventé")
        await expect(ligne).to_be_visible(timeout=90_000)
        await expect(ligne).not_to_contain_text("234")
        await expect(q.get_by_role("button", name="Ajouter une garantie")).to_have_count(0)
        await expect(q.get_by_role("button", name="Document")).to_have_count(0)
        await sans_debord(q, "garanties chef 390")
        await q.screenshot(path=SORTIE / "5-garanties-chef-390.png")
        await vue(q, "Sinistres")
        await expect(q.get_by_role("listitem").filter(has_text="Hall 3")).to_be_visible()
        await expect(q.get_by_role("button", name="Déclarer un sinistre")).to_have_count(0)
        await sans_debord(q, "sinistres chef 390")
        await vue(q, "Dossier société")
        await expect(q.get_by_role("heading", name="Dossier de la société")).to_be_visible()
        await expect(q.get_by_role("button", name="Ajouter un papier")).to_have_count(0)
        await sans_debord(q, "dossier chef 390")
        await c3.close()

        # 8. Les fichiers : sans session ou sans droit, introuvables.
        v = banc("/__banc/sql", {"sql": "SELECT id FROM societe_versions LIMIT 1"})[0]["id"]
        url = f"{APP}/api/public/societe/fichier?genre=papier&id={v}"
        assert statut(url) == 404
        assert statut(url, banc(f"/__banc/session?compte={SALARIE}")["access_token"]) == 404
        assert statut(url, banc(f"/__banc/session?compte={CHEF}")["access_token"]) == 200

        # 9. La RH sur téléphone, dialogues compris, à 390.
        c4, q = await compte(navigateur, RH, 390, 844)
        await q.goto(f"{APP}/compta")
        await expect(q.get_by_role("link", name="Comptabilité").or_(q.get_by_role("button", name="Ajouter un papier")).first).to_be_visible(timeout=90_000)
        await q.get_by_role("button", name="Ajouter un papier").click()
        await sans_debord(q, "dialogue 390")
        await q.screenshot(path=SORTIE / "6-ajouter-390.png", animations="disabled")
        await c4.close()

        await c.close()
        await navigateur.close()
        assert not erreurs, erreurs
        print("TOUT OK")


asyncio.run(main())
