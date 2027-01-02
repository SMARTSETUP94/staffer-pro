"""Recette du lot 2.37 « La permanence » sur le banc local (e2e/permanence/banc.ts) : personnes et chantiers inventés,
aucune requête vers l'extérieur. Le banc est neuf à chaque passage.
  bun e2e/permanence/banc.ts            (SANS_SQL=1 pour vérifier que rien ne change)
  VITE_SUPABASE_URL=http://127.0.0.1:8099 VITE_SUPABASE_PUBLISHABLE_KEY=essai-anon SUPABASE_URL=http://127.0.0.1:8099 \\
    SUPABASE_PUBLISHABLE_KEY=essai-anon SUPABASE_SERVICE_ROLE_KEY=essai-service VITE_SUPABASE_PROJECT_ID=essai \\
    bunx vite --port 8101 --strictPort --host 127.0.0.1
  python3 e2e/permanence/parcours-isole.py   (SANS_SQL=1 de même)
"""
import asyncio, base64, io, json, os, re, urllib.request
from pathlib import Path
from playwright.async_api import async_playwright, expect

APP = os.environ.get("APP", "http://127.0.0.1:8101")
BANC = "http://127.0.0.1:8099"
SORTIE = Path("/tmp/browser/permanence/captures")
SORTIE.mkdir(parents=True, exist_ok=True)
SANS = bool(os.environ.get("SANS_SQL"))
expect.set_options(timeout=30_000)
u = lambda n: f"00000000-0000-4000-8000-{n:012d}"
ADMIN, PLATEAU = u(1), u(100)
NINA, YANN = "a" * 64, "b" * 64
# Une vraie petite image, pour que le téléphone la transforme en JPEG.
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxAADjGgAABIfAQMqfTqVAAAAAElFTkSuQmCC")
erreurs, pages = [], []


def banc(chemin, corps=None):
    req = urllib.request.Request(BANC + chemin, data=json.dumps(corps).encode() if corps is not None else None,
                                 headers={"content-type": "application/json"})
    return json.loads(urllib.request.urlopen(req).read())


def sql(q):
    return banc("/__banc/sql", {"sql": q})


def nb(table, ou="true"):
    return sql(f"SELECT count(*)::int n FROM {table} WHERE {ou}")[0]["n"]


async def attendre(vrai):
    # La base reçoit un instant après l'écran : on relit jusqu'à ce qu'elle l'ait.
    for _ in range(200):
        if vrai():
            return
        await asyncio.sleep(0.2)
    raise AssertionError("la base n'a pas reçu")


async def contexte(nav, largeur, hauteur, **options):
    c = await nav.new_context(viewport={"width": largeur, "height": hauteur}, **options)
    await c.route(lambda url: not url.startswith((APP, BANC, "data:", "blob:")), lambda r: r.abort())
    c.on("page", lambda p: (pages.append(p), p.on("pageerror", lambda e: erreurs.append(str(e)))))
    return c


async def compte(nav, sub, largeur=1366, hauteur=900):
    c = await contexte(nav, largeur, hauteur)
    p = await c.new_page()
    await p.goto(f"{APP}/favicon.svg")
    await p.evaluate("s => localStorage.setItem('sb-127-auth-token', JSON.stringify(s))", banc(f"/__banc/session?compte={sub}"))
    return c, p


async def telephone(nav, jeton, largeur=390, hauteur=800):
    c = await contexte(nav, largeur, hauteur, is_mobile=True, has_touch=True)
    p = await c.new_page()
    await p.goto(f"{APP}/favicon.svg")
    await p.evaluate(f"localStorage.setItem('setup_dispos_jeton', '{jeton}')")
    return c, p


async def chantier(p):
    await p.goto(f"{APP}/dispos?vue=chantier&affaire={PLATEAU}")
    await expect(p.get_by_role("heading", name="7014 Plateau fictif")).to_be_visible(timeout=90_000)


async def pas_de_debordement(p):
    large = await p.evaluate("document.documentElement.scrollWidth")
    assert large <= p.viewport_size["width"], f"la page fait {large} points pour {p.viewport_size['width']}"


async def photo(feuille, bouton):
    async with feuille.page.expect_file_chooser() as choix:
        await feuille.get_by_role("button", name=bouton).click()
    await (await choix.value).set_files({"name": "photo.png", "mimeType": "image/png", "buffer": PNG})
    await expect(feuille.get_by_role("img", name="La photo prise").first).to_be_visible()


async def signer(p, libelle):
    toile = p.get_by_role("img", name=libelle)
    await toile.scroll_into_view_if_needed()
    b = await toile.bounding_box()
    await p.mouse.move(b["x"] + 10, b["y"] + 10)
    await p.mouse.down()
    for i in range(1, 10):
        await p.mouse.move(b["x"] + 10 + i * 20, b["y"] + 10 + (i % 3) * 12)
    await p.mouse.up()


async def sans_sql(nav):
    c, p = await telephone(nav, NINA)
    banc("/__banc/appels")
    await chantier(p)
    await expect(p.get_by_role("heading", name="Mes étapes")).to_be_visible()
    for nom in ("Dépannages", "Pour le suivant", "Le mot du précédent"):
        await expect(p.get_by_role("region", name=nom)).to_have_count(0)
    await expect(p.get_by_role("heading", name=re.compile("La ronde"))).to_have_count(0)
    appels = [a for a in banc("/__banc/appels") if a.startswith("permanence")]
    assert appels == [], f"le téléphone a appelé : {appels}"
    await c.close()
    c, p = await compte(nav, ADMIN)
    for chemin, titre in ((f"/affaires/{PLATEAU}", "Plateau fictif"), ("/affaires", "Chantiers"), ("/", "Aujourd'hui")):
        await p.goto(f"{APP}{chemin}")
        await expect(p.get_by_role("heading", name=re.compile(titre)).first).to_be_visible(timeout=90_000)
        await expect(p.get_by_role("region", name="Permanence")).to_have_count(0)
        await expect(p.get_by_role("region", name="Dépannages à regarder")).to_have_count(0)
    appels = [a for a in banc("/__banc/appels") if a.startswith("permanence")]
    assert appels == [], f"un compte a appelé : {appels}"
    await c.close()
    print("TOUT OK (sans SQL : aucun bloc, aucun appel)")


async def bureau_liste(nav):
    c, p = await compte(nav, ADMIN)
    await p.goto(f"{APP}/affaires/{PLATEAU}")
    bloc = p.get_by_role("region", name="Permanence")
    await bloc.get_by_role("button", name="Écrire la liste de la ronde").click(timeout=90_000)
    d = p.get_by_role("dialog", name="La liste de la ronde")
    for i, texte in enumerate(("Décor fixé", "Câbles rangés"), 1):
        await d.get_by_role("button", name="Ajouter un point").click()
        await d.get_by_label(f"Point {i}", exact=True).fill(texte)
    await d.get_by_role("button", name="Enregistrer la liste").click()
    await expect(bloc.get_by_role("button", name="Liste de la ronde (2)")).to_be_visible()
    await c.close()
    print("1 ok : la liste écrite au bureau")


async def nina(nav):
    c, p = await telephone(nav, NINA, 360)
    await chantier(p)
    ronde = p.get_by_role("region", name=re.compile("La ronde"))
    bon = ronde.get_by_role("group", name="Décor fixé").get_by_role("button", name="C'est bon")
    await bon.focus()
    await p.keyboard.press("Enter")
    await expect(bon).to_have_attribute("aria-pressed", "true")
    fini = ronde.get_by_role("button", name="Ronde finie")
    await expect(fini).to_be_disabled()
    await ronde.get_by_role("group", name="Câbles rangés").get_by_role("button", name="Problème").click()
    f = p.get_by_role("dialog", name="Problème : Câbles rangés")
    await f.get_by_role("button", name="Un danger").click()
    danger = p.get_by_role("dialog", name="Un danger")
    await expect(danger.get_by_role("alert")).to_contain_text("Appelle ton chef")
    await danger.get_by_role("button", name="Continuer le message").click()
    await expect(f.get_by_role("button", name="Envoyer le problème")).to_be_disabled()
    await f.get_by_label("Un mot", exact=True).fill("Un câble traverse le passage")
    await f.get_by_role("button", name="Envoyer le problème").click()
    await f.get_by_role("button", name="Revenir à la ronde").click()
    await expect(ronde.get_by_text("Un câble traverse le passage")).to_be_visible()
    await fini.click()
    await expect(ronde.get_by_role("status")).to_contain_text("Ronde finie par Nina")
    await attendre(lambda: nb("permanence_rondes", "finie") == 1)
    await expect(ronde.get_by_text("Gardé sur ce téléphone")).to_have_count(0)
    assert sql("SELECT finie, jsonb_array_length(points) n FROM permanence_rondes") == [{"finie": True, "n": 2}]
    assert nb("chantier_envois", "motif='danger' AND texte='Ronde, Câbles rangés : Un câble traverse le passage'") == 1
    await pas_de_debordement(p)
    await p.screenshot(path=str(SORTIE / "ronde-360.png"), full_page=True)
    print("2 ok : ronde au clavier, danger : appeler d'abord, signalement, « Ronde finie »")

    # Sans réseau : un dépannage avec photo et signature, un relais avec photo.
    await c.set_offline(True)
    await p.get_by_role("button", name="J'ai dépanné").click()
    d = p.get_by_role("dialog", name="J'ai dépanné")
    await expect(d.get_by_role("button", name="Envoyer le dépannage")).to_be_disabled()
    await d.get_by_label("Quoi", exact=True).fill("Porte du décor recollée")
    casse = d.get_by_role("radio", name="Casse pendant le tournage")
    await casse.focus()
    await p.keyboard.press("Space")
    await d.get_by_label("Ce qui a servi (facultatif, sans prix)").fill("Colle, deux vis")
    await d.get_by_label("Qui l'a demandé sur place (facultatif)").fill("Rose Imaginée")
    await photo(d, "Ajouter une photo (facultatif)")
    await signer(p, "Signature de la personne qui l'a demandé")
    await pas_de_debordement(p)
    await d.screenshot(path=str(SORTIE / "depannage-360.png"))
    await d.get_by_role("button", name="Envoyer le dépannage").click()
    await expect(d.get_by_role("status")).to_contain_text("pas encore envoyé")
    await d.get_by_role("button", name="Revenir au chantier").click()
    await expect(p.get_by_role("region", name="Dépannages")).to_contain_text("pas encore envoyé")
    await p.get_by_role("button", name="Écrire au suivant").click()
    r = p.get_by_role("dialog", name="Pour le suivant")
    await expect(r.get_by_text("Ni raison d'absence")).to_be_visible()
    await r.get_by_label("Le mot pour le suivant").fill("La trappe côté jardin grince")
    await photo(r, "Ajouter une photo (facultatif)")
    await r.get_by_role("button", name="Laisser ce mot").click()
    await expect(r.get_by_role("status")).to_contain_text("pas encore envoyé")
    await r.get_by_role("button", name="Revenir au chantier").click()
    # Un second, retiré avant même de partir.
    await p.get_by_role("button", name="Écrire au suivant").click()
    r = p.get_by_role("dialog", name="Pour le suivant")
    await r.get_by_label("Le mot pour le suivant").fill("Mot écrit par erreur")
    await r.get_by_role("button", name="Laisser ce mot").click()
    await r.get_by_role("button", name="Revenir au chantier").click()
    suivant = p.get_by_role("region", name="Pour le suivant")
    await suivant.locator("div").filter(has_text="Mot écrit par erreur").last.get_by_role("button", name="Retirer").click()
    await expect(suivant.get_by_text("Mot écrit par erreur")).to_have_count(0)
    assert nb("permanence_depannages") == 0 and nb("permanence_relais") == 0
    await p.screenshot(path=str(SORTIE / "sans-reseau-360.png"), full_page=True)
    await c.set_offline(False)
    await attendre(lambda: nb("permanence_depannages") == 1 and nb("permanence_relais") == 1)
    assert sql("SELECT cardinality(photos) n, signature IS NOT NULL s FROM permanence_depannages") == [{"n": 1, "s": True}]
    assert sql("SELECT texte, cardinality(photos) n FROM permanence_relais") == [{"texte": "La trappe côté jardin grince", "n": 1}]
    await expect(p.get_by_role("region", name="Dépannages")).to_contain_text("Reçu par Staffing")
    await expect(suivant.get_by_role("article")).to_contain_text("La trappe côté jardin grince")
    # Un troisième, parti puis retiré avant d'être lu.
    await p.get_by_role("button", name="Écrire au suivant").click()
    r = p.get_by_role("dialog", name="Pour le suivant")
    await r.get_by_label("Le mot pour le suivant").fill("Parti puis retiré")
    await r.get_by_role("button", name="Laisser ce mot").click()
    await expect(r.get_by_role("status")).to_contain_text("Envoyé.")
    await r.get_by_role("button", name="Revenir au chantier").click()
    await suivant.get_by_role("article").filter(has_text="Parti puis retiré").get_by_role("button", name="Retirer").click()
    await expect(suivant.get_by_text("Parti puis retiré")).to_have_count(0)
    await attendre(lambda: nb("permanence_relais", "retire_le IS NOT NULL") == 1)
    assert nb("permanence_relais", "retire_le IS NOT NULL") == 1
    await c.close()
    print("3 ok : sans réseau, dépannage et relais gardés puis envoyés une fois ; retirés avant et après l'envoi")


async def yann(nav):
    c, p = await telephone(nav, YANN, 390)
    await chantier(p)
    mot = p.get_by_role("article", name="Pour toi, de Nina")
    await expect(mot).to_contain_text("La trappe côté jardin grince")
    await mot.get_by_role("button", name="Voir la photo").click()
    await expect(mot.get_by_role("img", name="La photo jointe au relais")).to_be_visible()
    await expect(p.get_by_text("Parti puis retiré")).to_have_count(0)
    await pas_de_debordement(p)
    await p.screenshot(path=str(SORTIE / "relais-390.png"), full_page=True)
    await mot.get_by_role("button", name="J'ai lu").click()
    await expect(p.get_by_role("region", name="Le mot du précédent")).to_have_count(0)
    await attendre(lambda: nb("permanence_lus") == 1)
    assert nb("permanence_lus") == 1
    await p.reload()
    await expect(p.get_by_role("region", name="Pour le suivant").get_by_role("article")).to_contain_text("La trappe")
    await expect(p.get_by_role("region", name="Le mot du précédent")).to_have_count(0)
    # La ronde de Yann est à lui : vierge.
    await expect(p.get_by_role("region", name=re.compile("La ronde")).get_by_role("button", name="Ronde finie")).to_be_disabled()
    await c.close()
    c, p = await telephone(nav, NINA, 390)
    await chantier(p)
    article = p.get_by_role("region", name="Pour le suivant").get_by_role("article")
    await expect(article).to_be_visible()
    await expect(article.get_by_role("button", name="Retirer")).to_have_count(0)
    await c.close()
    print("4 ok : Yann lit le mot et sa photo, « J'ai lu » ; lu, il ne se retire plus")


async def bureau(nav):
    c, p = await compte(nav, ADMIN)
    await p.goto(f"{APP}/affaires")
    liste = p.get_by_role("region", name="Dépannages à regarder")
    await expect(liste).to_contain_text("Porte du décor recollée", timeout=90_000)
    await p.goto(f"{APP}/")
    await expect(liste).to_contain_text("Porte du décor recollée", timeout=90_000)
    await p.screenshot(path=str(SORTIE / "accueil-1366.png"))
    await liste.get_by_role("button", name="À facturer").click()
    await expect(liste).to_have_count(0)
    sql(f"INSERT INTO facturation_demandes(affaire_id,nature,demandee_par) VALUES ('{PLATEAU}','situation','{ADMIN}')")
    note = sql("SELECT note FROM facturation_demandes")[0]["note"]
    assert note.count("Porte du décor recollée") == 1 and "€" not in note, note
    await p.goto(f"{APP}/affaires/{PLATEAU}")
    bloc = p.get_by_role("region", name="Permanence")
    await expect(bloc).to_contain_text("dans la demande de facture", timeout=90_000)
    await expect(bloc).to_contain_text("1 problème")
    await expect(bloc).to_contain_text("Câbles rangés : Un câble traverse le passage")
    await expect(bloc.get_by_role("button", name="Compris")).to_be_disabled()
    await bloc.get_by_role("button", name="Voir la signature").click()
    await expect(bloc.get_by_role("img", name="Signature pour Porte du décor recollée")).to_be_visible()
    await bloc.get_by_role("listitem").filter(has_text="Porte du décor recollée").get_by_role("button", name="Voir la photo").click()
    await expect(bloc.get_by_role("img", name="Photo 1")).to_be_visible()
    await bloc.scroll_into_view_if_needed()
    await bloc.screenshot(path=str(SORTIE / "bureau-1366.png"))
    await p.set_viewport_size({"width": 390, "height": 844})
    await bloc.scroll_into_view_if_needed()
    assert await bloc.evaluate("e => e.scrollWidth <= e.clientWidth + 1"), "le bloc déborde à 390"
    await bloc.screenshot(path=str(SORTIE / "bureau-390.png"))
    await c.close()
    print("5 ok : à regarder, « À facturer » noté une seule fois, ronde et signature sur la fiche")


async def main():
    async with async_playwright() as pw:
        nav = await pw.chromium.launch(headless=True)
        try:
            if SANS:
                await sans_sql(nav)
            else:
                await bureau_liste(nav)
                await nina(nav)
                await yann(nav)
                await bureau(nav)
        except Exception:
            for i, p in enumerate(pages[-2:]):
                if not p.is_closed():
                    print((await p.locator("body").aria_snapshot())[:6000])
                    await p.screenshot(path=str(SORTIE / f"echec-{i}.png"))
            print("erreurs de page", erreurs[-5:])
            raise
        await nav.close()
        if erreurs:
            raise AssertionError(f"erreurs de page : {erreurs[:5]}")
        if not SANS:
            print("TOUT OK")


asyncio.run(main())
