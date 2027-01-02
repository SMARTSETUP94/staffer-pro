"""Recette « L'étape complète » (lot 2.36) sur une copie de l'application qui vise le banc local (e2e/etape/banc.ts).
Aucune requête vers l'extérieur ; personnes inventées. Le banc est neuf à chaque passage. Voir e2e/etape/README.md.
  bun e2e/etape/banc.ts            (SANS_SQL=1 pour vérifier que rien ne change)
  VITE_SUPABASE_URL=http://127.0.0.1:8096 ... bunx vite --port 8098 --host 127.0.0.1
  python3 e2e/etape/parcours-isole.py            (SANS_SQL=1 de même)
"""
import asyncio, json, os, re, urllib.request
from pathlib import Path
from playwright.async_api import async_playwright, expect

APP = os.environ.get("APP", "http://127.0.0.1:8098")
BANC = "http://127.0.0.1:8096"
SORTIE = Path("/tmp/browser/etape/captures")
SORTIE.mkdir(parents=True, exist_ok=True)
SANS = bool(os.environ.get("SANS_SQL"))
expect.set_options(timeout=30_000)
u = lambda n: f"00000000-0000-4000-8000-{n:012d}"
LOGIS, NINA = u(4), u(5)
MONTAGE = u(400)
JETON = "a" * 64
erreurs, pages = [], []


def banc(chemin, corps=None):
    req = urllib.request.Request(BANC + chemin, data=json.dumps(corps).encode() if corps is not None else None,
                                 headers={"content-type": "application/json"})
    return json.loads(urllib.request.urlopen(req).read())


def sql(q):
    return banc("/__banc/sql", {"sql": q})


async def contexte(nav, largeur, hauteur, **options):
    c = await nav.new_context(viewport={"width": largeur, "height": hauteur}, accept_downloads=True, **options)
    await c.route(lambda url: not url.startswith((APP, BANC, "data:", "blob:")), lambda r: r.abort())
    c.on("page", lambda p: (pages.append(p), p.on("pageerror", lambda e: erreurs.append(str(e)))))
    return c


async def compte(nav, sub, largeur=1366, hauteur=850):
    c = await contexte(nav, largeur, hauteur)
    p = await c.new_page()
    await p.goto(f"{APP}/favicon.svg")
    await p.evaluate("s => localStorage.setItem('sb-127-auth-token', JSON.stringify(s))", banc(f"/__banc/session?compte={sub}"))
    return c, p


async def telephone(nav, largeur=390):
    c = await contexte(nav, largeur, 800, is_mobile=True, has_touch=True)
    p = await c.new_page()
    await p.goto(f"{APP}/favicon.svg")
    await p.evaluate(f"localStorage.setItem('setup_dispos_jeton', '{JETON}')")
    return c, p


async def pas_de_debordement(p):
    assert await p.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), "la page déborde en largeur"


async def bureau(nav):
    c, p = await compte(nav, LOGIS)
    await p.goto(f"{APP}/logistique")
    await expect(p.get_by_role("heading", name=re.compile("Planning logistique"))).to_be_visible()
    await expect(p.get_by_text("7014 · Plateau fictif").filter(visible=True).first).to_be_visible()
    if SANS:
        banc("/__banc/appels")
        await expect(p.get_by_role("tab", name="Étapes")).to_be_visible()
        await expect(p.get_by_role("tab", name="Départs des 7 jours")).to_have_count(0)
        await p.get_by_role("button", name=re.compile("Montage.*7014")).filter(visible=True).first.click()
        d = p.get_by_role("dialog", name="Modifier l'étape")
        await expect(d.get_by_role("button", name="Enregistrer")).to_be_visible()
        await expect(d.get_by_text("Se garer")).to_have_count(0)
        await expect(d.get_by_text("Enregistrez l'étape pour ajouter")).to_have_count(0)
        assert not [a for a in banc("/__banc/appels") if a.startswith("etape_")], "appel inattendu sans SQL"
        await c.close()
        return

    # 1. Rien de réglé : aucune ligne « Il manque ». La logistique règle le montage.
    await expect(p.get_by_text("Il manque")).to_have_count(0)
    await p.get_by_role("tab", name="Départs des 7 jours").click()
    departs = p.get_by_role("region", name="Les départs des sept jours")
    await departs.get_by_role("button", name="Régler matériel et manques").click()
    r = p.get_by_role("dialog", name="Matériel et manques")
    await r.get_by_label("Type d'étape").select_option("montage")
    for nom in ["Le camion", "Le contact sur place", "Le stationnement"]:
        await r.get_by_label(nom).check()
    await r.get_by_role("button", name="Ajouter du matériel").click()
    await r.get_by_label("Matériel", exact=True).fill("Visseuse")
    await r.get_by_label("Quantité").fill("2")
    await r.get_by_role("button", name="Enregistrer ce type").click()
    await expect(p.get_by_text("Réglage enregistré : Montage")).to_be_visible()
    await r.get_by_role("button", name="Fermer").click()
    await expect(departs.get_by_text("Il manque : le camion, le stationnement")).to_be_visible()
    await expect(departs.get_by_text("Il manque : le camion, le contact sur place, le stationnement")).to_be_visible()
    await p.screenshot(path=str(SORTIE / "departs-1366.png"), full_page=True)
    print("1 ok : rien avant le réglage ; les départs disent ce qui manque")

    # 2. La fiche : les quatre blocs, le voyage, « Enregistrer » une fois.
    await departs.get_by_role("button", name="Ouvrir l'étape : Montage 7014").click()
    d = p.get_by_role("dialog", name="Modifier l'étape")
    await expect(d.get_by_text("Il manque : le camion, le stationnement")).to_be_visible()
    await d.locator("summary", has_text="Chauffeur").click()
    await d.get_by_label("Qui conduit").select_option("transporteur")
    await d.get_by_label("Transporteur", exact=True).fill("Transports Imaginaires")
    await d.get_by_label("Nom du chauffeur").fill("Ali Inventé")
    await d.get_by_label("Portable", exact=True).fill("06 99 88 77 66")
    await d.locator("summary", has_text="Sur place").click()
    await d.get_by_role("button", name="Nouveau contact").click()
    await d.get_by_label("Nom du contact").fill("Rosa Gardienne")
    await d.get_by_label("Portable du contact").fill("0611223344")
    await d.get_by_label("Rôle").fill("Gardienne")
    await d.get_by_label("Nous ouvre à").fill("07:30")
    await d.locator("summary", has_text="Se garer").click()
    await d.get_by_role("combobox", name="Stationnement", exact=True).select_option("accorde")
    aujourdhui = sql("SELECT heures_int_aujourdhui()::text d")[0]["d"]
    demain = sql("SELECT (heures_int_aujourdhui()+1)::text d")[0]["d"]
    await d.get_by_label("Accordé du").fill(aujourdhui)
    await d.get_by_label("au", exact=True).fill(demain)
    await d.get_by_label("Numéro", exact=True).fill("AR-2027-12")
    await d.get_by_role("combobox", name="Document du stationnement").click()
    await p.get_by_role("option", name="arrete.pdf").click()
    await d.locator("summary", has_text="À rendre").click()
    await d.get_by_role("button", name="Ajouter une chose à rendre").click()
    await d.get_by_label("Matériel loué ou emprunté").fill("Groupe électrogène")
    await d.get_by_label("À qui").fill("Loueur Démo")
    await d.get_by_label("Avant le").fill(demain)
    await d.locator("summary", has_text="Voyage de l'équipe").click()
    await d.get_by_role("button", name="Ajouter : train").click()
    await d.get_by_label("Réservé").check()
    await d.get_by_label("Par qui").fill("Lou")
    await d.get_by_label("Numéro de réservation").fill("TGV-4521")
    await d.get_by_role("combobox", name="Document : Train").click()
    await p.get_by_role("option", name="billet.pdf").click()
    await d.get_by_role("button", name="Enregistrer", exact=True).click()
    await expect(p.get_by_text("Étape mise à jour")).to_be_visible()
    l = sql("SELECT c.transporteur, c.stationnement, o.nom, v.numero FROM etape_complements c JOIN affaire_etapes_logistiques e ON e.id=c.etape_id "
            "JOIN contacts_logistiques o ON o.id=e.contact_id JOIN etape_voyages v ON v.etape_id=c.etape_id")
    assert l == [{"transporteur": "Transports Imaginaires", "stationnement": "accorde", "nom": "Rosa Gardienne", "numero": "TGV-4521"}], l
    assert sql("SELECT count(*)::int n FROM notifications WHERE titre='À rendre'")[0]["n"] == 2  # le chef de projet et la logistique
    await expect(departs.get_by_text("Il manque : le camion", exact=True)).to_be_visible()
    await expect(departs.get_by_role("region", name="À rendre bientôt")).to_contain_text("Groupe électrogène")
    print("2 ok : chauffeur, contact, stationnement, à rendre et train enregistrés ; il ne manque que le camion")

    # 3. La liste : créée, cochée, imprimée sur une page.
    await departs.get_by_role("button", name="À emporter : Montage 7014").click()
    f = p.get_by_role("dialog", name=re.compile("À emporter"))
    await f.get_by_role("button", name="Créer la liste à emporter").click()
    case = f.get_by_role("checkbox", name="Chargé : 4 × A1 · Plateau de scène", exact=True)
    await case.focus()
    await p.keyboard.press("Space")
    await expect(case).to_be_checked()
    await expect(f.get_by_text("par Lou").first).to_be_visible()
    await f.get_by_role("button", name="Il manque : 2 × Visseuse").click()
    await f.get_by_label("Ce qui manque : 2 × Visseuse").fill("Une seule à l'atelier")
    await f.get_by_role("button", name="Signaler").click()
    await expect(f.get_by_text("Manque : Une seule à l'atelier")).to_be_visible()
    async with p.expect_download() as tele:
        await f.get_by_role("button", name="Imprimer la liste (A4)").click()
    chemin = await (await tele.value).path()
    octets = Path(chemin).read_bytes()
    assert octets.startswith(b"%PDF") and len(re.findall(rb"/Type /Page[^s]", octets)) == 1
    await p.screenshot(path=str(SORTIE / "liste-1366.png"))
    await f.get_by_role("button", name="Close").click()
    await p.get_by_role("tab", name="Étapes").click()
    await expect(p.get_by_text("Il manque : le camion, 1 chose signalée manquante").filter(visible=True).first).to_be_visible()
    await p.screenshot(path=str(SORTIE / "planning-1366.png"), full_page=True)
    # La fiche au téléphone, aux deux largeurs : les blocs s'ouvrent sans déborder.
    for largeur in (390, 360):
        await p.set_viewport_size({"width": largeur, "height": 800})
        await p.goto(f"{APP}/logistique")
        await p.get_by_role("tab", name="Départs des 7 jours").click()
        await p.get_by_role("button", name="Ouvrir l'étape : Montage 7014").click()
        d = p.get_by_role("dialog", name="Modifier l'étape")
        for bloc in ("Chauffeur", "Sur place", "Se garer", "À rendre", "Voyage de l'équipe"):
            await d.locator("summary", has_text=bloc).click()
        await expect(d.get_by_role("combobox", name="Stationnement", exact=True)).to_be_visible()
        assert await d.evaluate("e => e.scrollWidth <= e.clientWidth + 1"), f"la fiche déborde à {largeur}"
        await pas_de_debordement(p)
        await d.get_by_role("combobox", name="Stationnement", exact=True).scroll_into_view_if_needed()
        await p.screenshot(path=str(SORTIE / f"fiche-{largeur}.png"))
    await c.close()
    print("3 ok : liste créée, cochée au clavier, manque signalé, une page A4 ; « Il manque » au planning")


async def terrain(nav):
    c, p = await telephone(nav, 390)
    banc("/__banc/appels")
    await p.goto(f"{APP}/dispos?vue=planning")
    await expect(p.get_by_role("heading", name="Mon planning")).to_be_visible()
    if SANS:
        await expect(p.get_by_role("article").first).to_be_visible()
        await expect(p.get_by_role("region", name="Voyage")).to_have_count(0)
        await expect(p.get_by_role("button", name="À emporter")).to_have_count(0)
        await p.get_by_role("button", name=re.compile("À jour à")).click()
        await expect(p.get_by_role("button", name=re.compile("À jour à"))).to_be_enabled()
        assert [a for a in banc("/__banc/appels") if a.startswith("etape_")] == ["etape_moi"], "une seule sonde"
        await c.close()
        return

    # 4. La veille et le jour même : le train, le billet, la liste.
    voyage = p.get_by_role("region", name="Voyage").first
    await expect(voyage).to_contain_text("Réservation : TGV-4521")
    await voyage.get_by_role("button", name="Ouvrir billet.pdf").click()
    await expect(voyage.get_by_role("link", name="Afficher billet.pdf")).to_be_visible()
    await p.get_by_role("button", name="À emporter").first.click()
    f = p.get_by_role("dialog", name=re.compile("À emporter"))
    await expect(f.get_by_role("button", name="Créer la liste à emporter")).to_have_count(0)
    await f.get_by_role("checkbox", name="Chargé : 2 × B2 · Cloison peinte", exact=True).check()
    await expect(f.get_by_text("par Nina")).to_be_visible()
    await pas_de_debordement(p)
    await p.screenshot(path=str(SORTIE / "mon-planning-390.png"))
    await c.close()
    print("4 ok : « Mon planning » montre le train, ouvre le billet et laisse cocher")

    # 5. « Mon chantier », sans réseau : la case attend puis part une fois ; l'étape déplacée repart de zéro.
    c, p = await telephone(nav, 360)
    await p.goto(f"{APP}/dispos?vue=chantier&affaire={u(100)}")
    bouton = p.get_by_role("button", name=re.compile("^À emporter ·"))
    await bouton.click()
    case = p.get_by_role("checkbox", name="Déchargé : 4 × A1 · Plateau de scène", exact=True)
    await expect(case).not_to_be_checked()
    await c.set_offline(True)
    await case.check()
    await expect(case).to_be_checked()
    await expect(p.get_by_text("Gardé sur ce téléphone, pas encore envoyé")).to_be_visible()
    await pas_de_debordement(p)
    await p.screenshot(path=str(SORTIE / "mon-chantier-360-sans-reseau.png"), full_page=True)
    await c.set_offline(False)
    await expect(p.get_by_text("Gardé sur ce téléphone, pas encore envoyé")).to_have_count(0)
    await expect(p.get_by_text("par Nina").first).to_be_visible()
    assert sql("SELECT decharge_par FROM etape_lignes WHERE repere='A1'") == [{"decharge_par": "Nina"}]
    assert sql("SELECT count(*)::int n FROM etape_gestes g JOIN etape_lignes l ON l.id=g.ligne_id WHERE l.repere='A1'")[0]["n"] == 2
    print("5 ok : cochée sans réseau, envoyée une seule fois au retour")

    await c.set_offline(True)
    await p.get_by_role("checkbox", name="Déchargé : 2 × B2 · Cloison peinte", exact=True).check()
    sql(f"UPDATE affaire_etapes_logistiques SET date_debut = date_debut + 1, date_fin = date_fin + 1 WHERE id='{MONTAGE}'")
    await c.set_offline(False)
    await p.get_by_role("button", name=re.compile("à envoyer")).click()
    await expect(p.get_by_role("region", name="Saisies à envoyer").get_by_role("alert").filter(has_text="L'étape a été déplacée")).to_be_visible()
    assert sql("SELECT count(*)::int n FROM etape_lignes WHERE charge_par IS NOT NULL OR decharge_par IS NOT NULL")[0]["n"] == 0
    await p.screenshot(path=str(SORTIE / "mon-chantier-360-deplacee.png"))
    await c.close()
    print("6 ok : étape déplacée, tout repart de zéro ; le geste resté en route est refusé et le dit")


async def main():
    async with async_playwright() as pw:
        nav = await pw.chromium.launch(headless=True)
        try:
            await bureau(nav)
            await terrain(nav)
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
        print("TOUT OK (sans SQL : aucun champ, aucun onglet, une seule sonde d'un téléphone)" if SANS else "TOUT OK")


asyncio.run(main())
