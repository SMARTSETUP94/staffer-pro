"""Recette « Mon chantier » (lot 2.28) sur une version construite de l'application et le banc local (e2e/chantier/banc.ts).
Aucune requête vers l'extérieur ; personnes inventées. Voir e2e/chantier/README.md.
  python3 e2e/chantier/parcours-isole.py
"""
import asyncio, json, os, urllib.request
from pathlib import Path
from playwright.async_api import async_playwright, expect

APP = os.environ.get("APP", "http://127.0.0.1:8095")
BANC = "http://127.0.0.1:8090"
SORTIE = Path("/tmp/browser/chantier/captures")
SORTIE.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=20_000)
JETON = "a" * 64
u = lambda n: f"00000000-0000-4000-8000-{n:012d}"
ADMIN, PROJET, NINA_FICHE = u(1), u(3), u(205)
PLATEAU, ETAPE = u(100), u(400)
erreurs = []
pages = []


def banc(chemin, corps=None):
    req = urllib.request.Request(BANC + chemin, data=json.dumps(corps).encode() if corps is not None else None,
                                 headers={"content-type": "application/json"})
    return json.loads(urllib.request.urlopen(req).read())


def sql(q):
    return banc("/__banc/sql", {"sql": q})


def nb(table, ou="true"):
    return sql(f"SELECT count(*)::int n FROM {table} WHERE {ou}")[0]["n"]


def mode(v):
    sql(f"UPDATE heures_options SET valeur='{v}' WHERE cle='hors_ligne'")


def calmer():
    sql("DELETE FROM dispos_rate_limit")


async def contexte(navigateur, largeur=390, hauteur=844, **options):
    c = await navigateur.new_context(viewport={"width": largeur, "height": hauteur}, **options)
    await c.route(lambda url: not (url.startswith(APP) or url.startswith(BANC) or url.startswith("data:") or url.startswith("blob:")),
                  lambda r: r.abort())
    c.on("page", lambda p: (pages.append(p), p.on("pageerror", lambda e: erreurs.append(str(e)))))
    return c


async def telephone(navigateur, **options):
    c = await contexte(navigateur, **options)
    p = await c.new_page()
    await p.goto(f"{APP}/favicon.svg")
    await p.evaluate(f"localStorage.setItem('setup_dispos_jeton', '{JETON}')")
    return c, p


async def compte(navigateur, sub, largeur=390, hauteur=844):
    c = await contexte(navigateur, largeur, hauteur)
    p = await c.new_page()
    await p.goto(f"{APP}/favicon.svg")
    await p.evaluate("s => localStorage.setItem('sb-127-auth-token', JSON.stringify(s))", banc(f"/__banc/session?compte={sub}"))
    return c, p


async def attendre(page, condition):
    await page.evaluate(
        """async (texte) => { const condition = eval(texte); const fin = Date.now() + 60000;
             while (!(await condition())) { if (Date.now() > fin) throw new Error('état jamais atteint : ' + texte);
               await new Promise(r => setTimeout(r, 100)) } }""", condition)


async def version_gardee(page):
    await attendre(page, """async () => { for (const n of await caches.keys()) if (n.startsWith('staffing-hl-')
              && await (await caches.open(n)).match('/__complet')) return true; return false }""")


TIROIR = """() => new Promise((ok, non) => { const r = indexedDB.open('staffing-hors-ligne'); r.onerror = () => non(r.error);
  r.onsuccess = () => { const q = r.result.transaction('fichiers').objectStore('fichiers').getAll();
    q.onsuccess = () => { r.result.close(); ok(q.result.map(f => ({ genre: f.genre, doc: f.doc, taille: f.taille }))) } } })"""


async def fichiers(page):
    return await page.evaluate(TIROIR)


async def attendre_sans_plans(page):
    # L'horloge de la page est avancée à la main : on lit la base du téléphone depuis ici.
    for _ in range(100):
        if not [f for f in await fichiers(page) if f["genre"] == "document"]:
            return
        await asyncio.sleep(0.1)
    raise AssertionError("des plans restent sur le téléphone")


async def main():
    async with async_playwright() as pw:
        navigateur = await pw.chromium.launch(headless=True)
        try:
            await parcours(navigateur)
        except Exception:
            for i, p in enumerate(pages[-3:]):
                if not p.is_closed():
                    print(await p.locator("body").aria_snapshot())
                    await p.screenshot(path=str(SORTIE / f"echec-{i}.png"))
            print("erreurs de page", erreurs[-5:])
            raise
        await navigateur.close()
        if erreurs:
            raise AssertionError(f"erreurs de page : {erreurs[:5]}")
        print("TOUT OK")


async def photo_exemple(navigateur):
    p = await (await navigateur.new_context(viewport={"width": 1600, "height": 1200})).new_page()
    await p.set_content("<body style='background:linear-gradient(45deg,#e4572e,#17bebb);height:100vh'><h1>Quai</h1>")
    octets = await p.screenshot()
    await p.context.close()
    return {"name": "IMG_0001.png", "mimeType": "image/png", "buffer": octets}


async def prendre(page, image):
    await page.get_by_label("Appareil photo").set_input_files(image)
    await expect(page.get_by_role("img", name="La photo prise")).to_be_visible()


async def parcours(navigateur):
    image = await photo_exemple(navigateur)

    # ------------------------------------------------------------ 0. Interrupteur fermé : rien de neuf
    mode("ferme")
    calmer()
    c, p = await telephone(navigateur)
    appels = []
    p.on("request", lambda r: appels.append(r.url) if "chantier" in r.url and "/assets/" not in r.url else None)
    await p.goto(f"{APP}/dispos?vue=planning")
    await expect(p.get_by_role("heading", name="Mon planning")).to_be_visible()
    await expect(p.get_by_role("button", name="Plans et consignes")).to_have_count(0)
    await p.goto(f"{APP}/dispos?vue=chantier&affaire={PLATEAU}")
    await expect(p.get_by_role("heading", name="Mon planning")).to_be_visible()
    appels = [x for x in appels if "vue=chantier" not in x]
    assert appels == [], appels
    statut = await p.evaluate("fetch('/api/public/chantier/envoi', {method:'POST', headers:{'x-chantier-jeton':'" + JETON + "'}, body: (() => { const f = new FormData(); f.set('envoi', JSON.stringify({cle: crypto.randomUUID(), affaire_id: '" + PLATEAU + "', genre:'probleme', motif:'casse'})); return f })()}).then(r => r.status)")
    assert statut == 404, statut
    assert await p.evaluate("indexedDB.databases().then(d => d.map(x => x.name))") == []
    print("0 ok : fermé, aucun bouton, aucune page nouvelle, adresse d'envoi introuvable")
    await c.close()

    # ------------------------------------------------------------ 1. Ouvert : préparer tout seul
    mode("ouvert")
    calmer()
    c, p = await telephone(navigateur)
    await p.goto(f"{APP}/dispos?vue=planning")
    await expect(p.get_by_role("button", name="Plans et consignes").first).to_be_visible()
    await expect(p.get_by_text("Prêt hors ligne").first).to_be_visible()
    gardes = await fichiers(p)
    assert [f["doc"] for f in gardes] == [u(501)], gardes
    await p.screenshot(path=str(SORTIE / "1-planning.png"))
    print("1 ok : le plan visible est préparé tout seul, ni le devis ni le document non montré")

    # ------------------------------------------------------------ 2. La page « Mon chantier »
    await p.get_by_role("button", name="Plans et consignes").first.click()
    await expect(p.get_by_role("heading", name="7014 Plateau fictif")).to_be_visible()
    await expect(p.get_by_text("12 rue Inventée, Paris")).to_be_visible()
    await expect(p.get_by_role("link", name="0612345678")).to_be_visible()
    await expect(p.get_by_text("Entrer par le quai")).to_be_visible()
    await expect(p.get_by_role("button", name="Fait", exact=True)).to_have_count(0)
    texte = await p.locator("body").inner_text()
    for interdit in ["NOTE INTERNE", "Devis", "Implantation", "0600000", "€"]:
        assert interdit not in texte, interdit
    await expect(p.get_by_role("group", name="Rubriques")).to_have_count(0)
    await expect(p.get_by_role("button", name="Prendre une photo")).to_have_css("color", "rgb(255, 255, 255)")
    fond = await p.get_by_role("button", name="Prendre une photo").evaluate("e => getComputedStyle(e).backgroundColor")
    assert fond not in ("rgb(255, 255, 255)", "rgba(0, 0, 0, 0)"), fond
    await p.get_by_role("button", name="Plan coupe.pdf").click()
    lecteur = p.get_by_role("dialog", name="Plan coupe.pdf")
    await expect(lecteur.get_by_role("img", name="Page 1").locator("canvas")).to_have_count(1)
    await p.screenshot(path=str(SORTIE / "2-plan.png"))
    await lecteur.get_by_role("button", name="Fermer").click()
    await p.screenshot(path=str(SORTIE / "2-chantier.png"))
    print("2 ok : adresse, contact, étape, plan ouvert ; ni prix, ni devis, ni note interne, ni portable de collègue")

    # ------------------------------------------------------------ 3. Préparé, puis mode avion
    await version_gardee(p)
    await c.set_offline(True)
    await p.reload()
    await expect(p.get_by_role("heading", name="7014 Plateau fictif")).to_be_visible()
    await expect(p.get_by_text("Copie lue à")).to_be_visible()
    await expect(p.get_by_text("à vérifier au retour du réseau").first).to_be_visible()
    await p.get_by_role("button", name="Plan coupe.pdf").click()
    lecteur = p.get_by_role("dialog", name="Plan coupe.pdf")
    await expect(lecteur.get_by_role("img", name="Page 1").locator("canvas")).to_have_count(1)
    await p.screenshot(path=str(SORTIE / "3-plan-hors-ligne.png"))
    await lecteur.get_by_role("button", name="Fermer").click()
    print("3 ok : sans réseau, la page et le plan PDF s'ouvrent, avec leur version")

    # ------------------------------------------------------------ 4. Photo sans réseau, téléphone éteint, rallumé
    await p.get_by_role("button", name="Prendre une photo").click()
    feuille = p.get_by_role("dialog", name="Prendre une photo")
    await prendre(feuille, image)
    await feuille.get_by_role("button", name="Avant").click()
    await feuille.get_by_label("Un mot (facultatif)").fill("Le quai")
    await feuille.get_by_role("button", name="Envoyer la photo").click()
    await expect(feuille.get_by_text("Gardé sur ce téléphone, pas encore envoyé.")).to_be_visible()
    await feuille.get_by_role("button", name="Fermer").click()
    await p.close()
    p = await c.new_page()
    await p.goto(f"{APP}/dispos?vue=chantier&affaire={PLATEAU}")
    await expect(p.get_by_role("button", name="1 saisie à envoyer")).to_be_visible()
    assert nb("chantier_envois") == 0
    await c.set_offline(False)
    await expect(p.get_by_role("article", name="Photo, Avant")).to_contain_text("Reçu par Staffing")
    await expect(p.get_by_role("button", name="1 saisie à envoyer")).to_have_count(0)
    assert nb("chantier_envois") == 1
    await attendre(p, """() => new Promise(ok => { const r = indexedDB.open('staffing-hors-ligne'); r.onsuccess = () => {
        const q = r.result.transaction('fichiers').objectStore('fichiers').getAll();
        q.onsuccess = () => { r.result.close(); ok(!q.result.some(f => f.genre === 'envoi')) } } })""")
    print("4 ok : photo gardée, téléphone rallumé, partie une seule fois ; plus de copie après l'envoi")

    # ------------------------------------------------------------ 5. Dix photos à la suite
    calmer()
    await c.set_offline(True)
    await p.get_by_role("button", name="Prendre une photo").click()
    feuille = p.get_by_role("dialog", name="Prendre une photo")
    for i in range(10):
        await prendre(feuille, image)
        await feuille.get_by_role("button", name="Envoyer la photo").click()
        await expect(feuille.get_by_role("img", name="La photo prise")).to_have_count(0)
    await feuille.get_by_role("button", name="Fermer").click()
    await expect(p.get_by_role("button", name="10 saisies à envoyer")).to_be_visible()
    await c.set_offline(False)
    await expect(p.get_by_role("button", name="à envoyer")).to_have_count(0)
    assert nb("chantier_envois") == 11 and nb("chantier_envois", "fichier IS NOT NULL") == 11
    assert nb("storage.objects", "name LIKE 'chantier-envois/%'") == 11
    print("5 ok : dix photos hors réseau, dix photos reçues, une par clé")

    # ------------------------------------------------------------ 6. Un danger
    await p.get_by_role("button", name="Signaler un problème").click()
    await p.get_by_role("button", name="Un danger").click()
    await expect(p.get_by_role("alert")).to_contain_text("Appelle ton chef. Ce message ne remplace pas un appel.")
    await p.screenshot(path=str(SORTIE / "6-danger.png"))
    await p.get_by_role("button", name="Continuer le message").click()
    await p.get_by_label("Un mot (facultatif)").fill("Câble à nu près du quai")
    await p.get_by_role("button", name="Envoyer le problème").click()
    await expect(p.get_by_role("status").filter(has_text="Envoyé.")).to_be_visible()
    await p.get_by_role("button", name="Revenir au chantier").click()
    assert nb("notifications", "type='mission_probleme' AND titre LIKE 'DANGER%'") == 2
    print("6 ok : « appelle ton chef » d'abord ; chef de projet et admin prévenus")

    # ------------------------------------------------------------ 7. Plan remplacé pendant la coupure
    calmer()
    await c.set_offline(True)
    banc("/__banc/remplacer")
    await c.set_offline(False)
    await expect(p.get_by_role("region", name="Plans changés")).to_contain_text("Plan coupe.pdf : nouvelle version")
    await attendre(p, f"""() => new Promise(ok => {{ const r = indexedDB.open('staffing-hors-ligne'); r.onsuccess = () => {{
        const q = r.result.transaction('fichiers').objectStore('fichiers').getAll();
        q.onsuccess = () => {{ r.result.close(); const d = q.result.filter(f => f.genre === 'document').map(f => f.doc);
          ok(d.length === 1 && d[0] === '{u(505)}') }} }} }})""")
    await p.screenshot(path=str(SORTIE / "7-plan-change.png"))
    await p.get_by_role("button", name="C'est noté").click()
    await expect(p.get_by_role("region", name="Plans changés")).to_have_count(0)
    print("7 ok : la nouvelle version remplace l'ancienne, et l'écran le dit")

    # ------------------------------------------------------------ 8. Écran étroit et plus de place
    await p.set_viewport_size({"width": 360, "height": 740})
    assert await p.evaluate("document.documentElement.scrollWidth") <= 360
    await p.screenshot(path=str(SORTIE / "8-360.png"))
    await p.evaluate("navigator.storage.estimate = async () => ({ quota: 30000000, usage: 20000000 })")
    await p.get_by_role("button", name="Prendre une photo").click()
    feuille = p.get_by_role("dialog", name="Prendre une photo")
    await expect(feuille.get_by_role("alert")).to_contain_text("plus de place")
    await expect(feuille.get_by_role("button", name="Prendre la photo")).to_have_count(0)
    await feuille.get_by_role("button", name="Fermer").click()
    print("8 ok : à 360 points rien ne déborde ; plus de place, dit avant la photo")

    # ------------------------------------------------------------ 8 bis. Page restée ouverte après l'échéance
    calmer()
    c2, p2 = await telephone(navigateur)
    await p2.clock.install()
    await p2.goto(f"{APP}/dispos?vue=planning")
    await p2.get_by_role("button", name="Plans et consignes").first.click()
    await expect(p2.get_by_role("status").filter(has_text="Prêt hors ligne")).to_be_visible()
    await c2.set_offline(True)
    await p2.get_by_role("button", name="Plan coupe.pdf").click()
    await expect(p2.get_by_role("dialog", name="Plan coupe.pdf")).to_be_visible()
    await p2.clock.fast_forward(72 * 3600 * 1000)
    await expect(p2.get_by_text("Ce chantier n'est pas accessible")).to_be_visible()
    await expect(p2.get_by_role("dialog", name="Plan coupe.pdf")).to_have_count(0)
    await expect(p2.get_by_text("12 rue Inventée, Paris")).to_have_count(0)
    await attendre_sans_plans(p2)
    print("8 bis ok : page restée ouverte, le lendemain du dernier jour elle et ses plans s'effacent")
    await c2.close()

    # ------------------------------------------------------------ 9. Retirée du planning : plus rien, tout de suite
    calmer()
    sql(f"DELETE FROM assignations WHERE employe_id='{NINA_FICHE}'")
    await p.reload()
    await expect(p.get_by_text("Ce chantier n'est pas accessible")).to_be_visible()
    await attendre(p, """() => new Promise(ok => { const r = indexedDB.open('staffing-hors-ligne'); r.onsuccess = () => {
        const q = r.result.transaction('fichiers').objectStore('fichiers').getAll();
        q.onsuccess = () => { r.result.close(); ok(q.result.length === 0) } } })""")
    print("9 ok : retirée du planning, la page et les plans s'effacent")
    await c.close()

    # ------------------------------------------------------------ 10. Compte : « Fait », changée entre-temps
    calmer()
    c, p = await compte(navigateur, PROJET)
    await p.goto(f"{APP}/mon-chantier?affaire={PLATEAU}")
    await expect(p.get_by_role("button", name="Fait", exact=True)).to_be_visible()
    await version_gardee(p)
    await c.set_offline(True)
    await p.get_by_role("button", name="Fait", exact=True).click()
    await expect(p.get_by_text("« Fait » gardé sur ce téléphone, pas encore confirmé")).to_be_visible()
    sql(f"UPDATE affaire_etapes_logistiques SET heure_debut='10:00' WHERE id='{ETAPE}'")
    await c.set_offline(False)
    await p.get_by_role("button", name="1 saisie à envoyer").click()
    await expect(p.get_by_role("alert").filter(has_text="Quelqu'un a changé cette étape.")).to_be_visible()
    assert sql(f"SELECT statut::text s FROM affaire_etapes_logistiques WHERE id='{ETAPE}'")[0]["s"] == "valide"
    await p.screenshot(path=str(SORTIE / "10-conflit.png"))
    await p.get_by_role("button", name="Garder la mienne").click()
    await expect(p.get_by_role("region", name="Étapes")).to_contain_text("Fait à")
    await expect(p.get_by_role("region", name="Étapes")).to_contain_text("par Paul Projet")
    assert sql(f"SELECT statut::text s FROM affaire_etapes_logistiques WHERE id='{ETAPE}'")[0]["s"] == "fait"
    assert nb("chantier_etapes_faites") == 1
    print("10 ok : « Fait » hors réseau, deux versions, le choix, puis écrit une fois")
    await c.close()

    # ------------------------------------------------------------ 11. Au bureau : allumer des documents
    c, p = await compte(navigateur, ADMIN, 1280, 900)
    await p.goto(f"{APP}/affaires/{PLATEAU}/documents")
    ligne = p.get_by_role("listitem").filter(has_text="Implantation.pdf")
    await expect(ligne.get_by_role("button", name="Montrer sur le chantier")).to_be_visible()
    await expect(p.get_by_role("listitem").filter(has_text="Devis 7014.pdf").get_by_role("button", name="Montrer sur le chantier")).to_have_count(0)
    await ligne.get_by_role("button", name="Montrer sur le chantier").click()
    dialogue = p.get_by_role("dialog", name="Montrer sur le chantier")
    confirmer = dialogue.get_by_role("button", name="Montrer sur le chantier")
    await expect(dialogue.get_by_role("img", name="Page 1").locator("canvas")).to_have_count(1)
    await expect(confirmer).to_be_disabled()
    await dialogue.get_by_role("checkbox", name="J'ai regardé : il n'y a aucun prix dedans").check()
    await p.screenshot(path=str(SORTIE / "11-question.png"))
    await confirmer.click()
    await expect(ligne).to_contain_text("allumé par Ada Admin le")
    assert nb("chantier_documents_visibles", f"document_id='{u(502)}' AND sans_prix") == 1
    heic = p.get_by_role("listitem").filter(has_text="Vue salle.heic")
    await heic.get_by_role("button", name="Montrer sur le chantier").click()
    await expect(p.get_by_role("dialog", name="Montrer sur le chantier").get_by_role("alert")).to_contain_text("ne sait pas lire les photos HEIC")
    await p.get_by_role("dialog").get_by_role("button", name="Annuler").click()
    assert nb("chantier_documents_visibles", f"document_id='{u(504)}'") == 0
    await ligne.get_by_role("combobox").select_option("devis_setup")
    await expect(ligne).not_to_contain_text("allumé par")
    assert nb("chantier_documents_visibles", f"document_id='{u(502)}'") == 0
    await p.screenshot(path=str(SORTIE / "11-documents.png"))
    print("11 ok : question avant d'allumer, devis jamais, HEIC illisible dit, catégorie « devis » éteint")

    # ------------------------------------------------------------ 12. Au bureau : « Reçu du chantier »
    await p.goto(f"{APP}/affaires/{PLATEAU}")
    encart = p.get_by_role("region", name="Reçu du chantier")
    await expect(encart).to_contain_text("à traiter")
    danger = encart.get_by_role("listitem").filter(has_text="Un danger")
    await danger.get_by_role("button", name="Répondre").click()
    await danger.get_by_label("Réponse").fill("Électricien prévenu")
    await danger.get_by_role("button", name="Envoyer la réponse").click()
    await expect(danger).to_contain_text("Électricien prévenu")
    await danger.get_by_role("button", name="Traité", exact=True).click()
    await expect(danger).to_contain_text("Traité par")
    photo = encart.get_by_role("listitem").filter(has_text="Le quai").filter(has_text="Photo, Avant")
    await photo.get_by_role("button", name="Voir la photo").click()
    await expect(photo.get_by_role("img")).to_be_visible()
    avant = nb("affaire_documents")
    await photo.get_by_role("button", name="Ranger dans les documents").click()
    await expect(photo).to_contain_text("Rangée dans les documents")
    assert nb("affaire_documents") == avant + 1
    assert nb("affaire_documents", "categorie='avant_montage' AND id IN (SELECT range_document_id FROM chantier_envois)") == 1
    await p.screenshot(path=str(SORTIE / "12-recu.png"))
    print("12 ok : lire, voir la photo, répondre, traiter, ranger (rien n'est allumé)")
    await c.close()


asyncio.run(main())
