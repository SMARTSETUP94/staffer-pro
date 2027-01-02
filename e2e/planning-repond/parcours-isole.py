"""Recette du lot 2.33 « Mon planning répond » sur le banc local (e2e/planning-repond/banc.ts) : personnes inventées,
aucune requête vers l'extérieur.
  bun e2e/planning-repond/banc.ts            (autre terminal)
  VITE_SUPABASE_URL=http://127.0.0.1:8091 VITE_SUPABASE_PUBLISHABLE_KEY=essai-anon SUPABASE_URL=http://127.0.0.1:8091 \
    SUPABASE_PUBLISHABLE_KEY=essai-anon VITE_SUPABASE_PROJECT_ID=essai bunx vite --port 8096 --strictPort --host 127.0.0.1
  python3 e2e/planning-repond/parcours-isole.py      (banc neuf à chaque passage)
"""
import asyncio, json, os, re, sys, urllib.request
from pathlib import Path
from playwright.async_api import async_playwright, expect

APP = os.environ.get("APP", "http://127.0.0.1:8096")
BANC = "http://127.0.0.1:8091"
SORTIE = Path("/tmp/browser/planning-repond/captures")
SORTIE.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=30_000)
JETON = "a" * 64
ADMIN, RH, MILA, THEO = [f"00000000-0000-4000-8000-{n:012d}" for n in (1, 2, 5, 6)]
MONTAGE = "00000000-0000-4000-8000-000000000402"
erreurs = []


def banc(chemin, corps=None):
    req = urllib.request.Request(BANC + chemin, data=json.dumps(corps).encode() if corps else None,
                                 headers={"content-type": "application/json"})
    return json.loads(urllib.request.urlopen(req).read())


def sql(q):
    return banc("/__banc/sql", {"sql": q})


async def contexte(navigateur, largeur, hauteur):
    c = await navigateur.new_context(viewport={"width": largeur, "height": hauteur})
    await c.route(lambda u: not (u.startswith(APP) or u.startswith(BANC) or u.startswith("data:") or u.startswith("blob:")),
                  lambda r: r.abort())
    c.on("page", lambda p: p.on("pageerror", lambda e: erreurs.append(str(e))))
    return c


async def telephone(navigateur, largeur, hauteur=1800):
    c = await contexte(navigateur, largeur, hauteur)
    p = await c.new_page()
    await p.goto(f"{APP}/favicon.svg")
    await p.evaluate(f"localStorage.setItem('setup_dispos_jeton', '{JETON}')")
    return c, p


async def compte(navigateur, sub, largeur, hauteur=1800):
    c = await contexte(navigateur, largeur, hauteur)
    p = await c.new_page()
    await p.goto(f"{APP}/favicon.svg")
    s = banc(f"/__banc/session?compte={sub}")
    await p.evaluate("s => localStorage.setItem('sb-127-auth-token', JSON.stringify(s))", s)
    return c, p


async def sans_debord(page, quoi):
    large = await page.evaluate("document.documentElement.scrollWidth")
    assert large <= page.viewport_size["width"], f"{quoi} : la page fait {large} points pour {page.viewport_size['width']}"


async def semaine_prochaine(page):
    """Les étapes inventées tombent la semaine suivante quand le parcours tourne un week-end."""
    bouton = page.get_by_role("button", name=re.compile("^Semaine prochaine"))
    await expect(bouton).to_be_visible(timeout=90_000)
    await bouton.click()


def repond(appels):
    return [a for a in appels if a.startswith("repond_")]


async def main():
    async with async_playwright() as pw:
        navigateur = await pw.chromium.launch(headless=True)
        sans_sql = bool(os.environ.get("SANS_SQL"))

        # 1. Le téléphone de Mila : la première ouverture n'annonce rien.
        c, p = await telephone(navigateur, 360, 1400)
        banc("/__banc/appels")
        await p.goto(f"{APP}/dispos?vue=planning")
        await semaine_prochaine(p)
        await expect(p.get_by_text("6101 Plateau fictif").filter(visible=True).first).to_be_visible()
        if sans_sql:
            await expect(p.get_by_role("button", name="Je viens")).to_have_count(0)
            await expect(p.get_by_role("button", name="Demander un congé")).to_have_count(0)
            assert not repond(banc("/__banc/appels")), "aucun appel sans la proposition"
            await c.close()
            c, p = await compte(navigateur, ADMIN, 1366, 1000)
            await p.goto(f"{APP}/logistique")
            await expect(p.get_by_role("heading", name=re.compile("Planning logistique"))).to_be_visible(timeout=90_000)
            await expect(p.get_by_text("6101").first).to_be_visible()
            await p.goto(f"{APP}/absences")
            await expect(p.get_by_role("button", name="Nouvelle absence")).to_be_visible()
            await expect(p.get_by_role("region", name="Demandes de congé")).to_have_count(0)
            assert not repond(banc("/__banc/appels")), "aucun appel sans la proposition, au bureau non plus"
            print("sans la proposition : aucun appel, aucun bouton")
            await navigateur.close()
            return
        await expect(p.get_by_role("button", name="Je viens").first).to_be_visible()
        await expect(p.get_by_role("region", name="Ton planning a bougé")).to_have_count(0)
        await sans_debord(p, "téléphone 360")
        await p.screenshot(path=str(SORTIE / "tel-360-premiere.png"))
        print("1 ok : première ouverture sans annonce")

        # 2. Le montage change d'heure : l'encadré, puis « J'ai vu ».
        sql(f"UPDATE affaire_etapes_logistiques SET heure_debut='10:30' WHERE id='{MONTAGE}'")
        await p.set_viewport_size({"width": 390, "height": 1400})
        await p.reload()
        await semaine_prochaine(p)
        encadre = p.get_by_role("region", name="Ton planning a bougé")
        await expect(encadre).to_contain_text(re.compile(r"Changé : montage 6101, \w+ \d+ : 8\sh → 10\sh\s30"))
        await sans_debord(p, "téléphone 390")
        await p.screenshot(path=str(SORTIE / "tel-390-bouge.png"))
        await encadre.get_by_role("button", name="J'ai vu").press("Enter")
        await expect(encadre).to_have_count(0)
        await p.reload()
        await semaine_prochaine(p)
        await expect(p.get_by_role("button", name="Je viens").first).to_be_visible()
        await expect(p.get_by_role("region", name="Ton planning a bougé")).to_have_count(0)
        print("2 ok : changement annoncé puis « J'ai vu » au clavier")

        # 3. « Je viens » au clavier, puis « Je ne peux pas » avec un mot.
        montage = p.get_by_role("group", name="Ma réponse : Montage, 6101 Plateau fictif")
        await montage.get_by_role("button", name="Je viens").press("Enter")
        await expect(montage.get_by_role("status")).to_contain_text("Tu as dit : je viens.")
        charge = p.get_by_role("group", name="Ma réponse : Chargement, 6101 Plateau fictif")
        await charge.get_by_role("button", name="Je ne peux pas").click()
        await expect(charge.get_by_text("N'écris rien sur ta santé.")).to_be_visible()
        await charge.get_by_label("Un mot court (facultatif)").fill("Déjà pris ailleurs")
        await charge.get_by_role("button", name="Dire que je ne peux pas").click()
        await expect(charge.get_by_role("status")).to_contain_text("Tu as dit : je ne peux pas.")
        await sans_debord(p, "téléphone 390 après réponses")
        await p.screenshot(path=str(SORTIE / "tel-390-reponses.png"))
        notes = sql("SELECT user_id::text, titre, message FROM notifications WHERE titre = 'Ne peut pas venir'")
        assert [n["user_id"] for n in notes] == [ADMIN] and "Déjà pris" not in notes[0]["message"], notes
        print("3 ok : réponses gardées, refus signalé sans le mot")

        # 4. Le montage change de lieu : « à redemander ».
        sql(f"UPDATE affaire_etapes_logistiques SET lieu_libre='Hall 3' WHERE id='{MONTAGE}'")
        await p.reload()
        await semaine_prochaine(p)
        await expect(p.get_by_role("group", name="Ma réponse : Montage, 6101 Plateau fictif").get_by_role("status")).to_contain_text("viens-tu toujours")
        print("4 ok : à redemander après un changement de lieu")
        await c.close()

        # 5. Théo, salarié, sur son compte : « Signaler un souci » et un congé.
        c, p = await compte(navigateur, THEO, 390, 1800)
        await p.goto(f"{APP}/mon-planning")
        await semaine_prochaine(p)
        await expect(p.get_by_role("button", name="Signaler un souci").first).to_be_visible(timeout=90_000)
        await expect(p.get_by_role("button", name="Je viens")).to_have_count(0)
        await p.get_by_role("button", name="Signaler un souci").first.click()
        await p.get_by_label("Le souci, en un mot").fill("Pas de voiture")
        await p.get_by_role("button", name="Envoyer le souci").click()
        await expect(p.get_by_text("Souci signalé.").first).to_be_visible()
        conges = p.get_by_role("region", name="Mes congés")
        await conges.get_by_role("button", name="Demander un congé").click()
        await expect(conges.get_by_text("Pour un arrêt maladie, préviens ton chef et la RH.")).to_be_visible()
        d = sql("SELECT (public.heures_int_aujourdhui() + 3)::text d")[0]["d"]
        await conges.get_by_label("Du").fill(d)
        await conges.get_by_label("Un mot (facultatif)").fill("Mariage")
        await sans_debord(p, "compte 390, formulaire")
        await p.screenshot(path=str(SORTIE / "compte-390-conge.png"))
        await conges.get_by_role("button", name="Envoyer la demande").click()
        await expect(conges.get_by_text("Demandé", exact=True)).to_be_visible()
        assert sql("SELECT count(*)::int n FROM absences")[0]["n"] == 1, "rien dans les absences avant l'accord"
        await p.set_viewport_size({"width": 1366, "height": 1400})
        await expect(conges).to_be_visible()
        await sans_debord(p, "compte 1366")
        await p.screenshot(path=str(SORTIE / "compte-1366.png"))
        print("5 ok : souci et demande de congé, rien dans les absences")
        await c.close()

        # 6. Au Planning logistique : pas encore vu, refus, et le mot dans la fiche de l'étape.
        c, p = await compte(navigateur, ADMIN, 1366, 1400)
        await p.goto(f"{APP}/logistique")
        await expect(p.get_by_text(re.compile("A dit non : Mila")).filter(visible=True).first).to_be_visible(timeout=90_000)
        await expect(p.get_by_text(re.compile("Pas encore vu : .*Théo")).filter(visible=True).first).to_be_visible()
        await expect(p.get_by_text(re.compile("Souci : Théo")).filter(visible=True).first).to_be_visible()
        await expect(p.get_by_text(re.compile("Pas de réponse : .*Yann")).filter(visible=True).first).to_be_visible()
        await sans_debord(p, "bureau 1366")
        await p.screenshot(path=str(SORTIE / "bureau-1366.png"))
        await p.get_by_role("button", name=re.compile("Chargement")).filter(visible=True).first.click()
        await expect(p.get_by_role("dialog").get_by_text(re.compile("A dit non : Mila \\(« Déjà pris ailleurs »\\)"))).to_be_visible()
        await p.screenshot(path=str(SORTIE / "bureau-fiche-etape.png"))
        print("6 ok : le bureau voit les réponses")
        await c.close()

        # 7. La RH répond au congé, sur grand écran et sur téléphone.
        c, p = await compte(navigateur, RH, 390, 1800)
        await p.goto(f"{APP}/absences")
        demandes = p.get_by_role("region", name="Demandes de congé")
        await expect(demandes).to_contain_text("Théo Fictif", timeout=90_000)
        await expect(demandes).to_contain_text("montage 6101")
        await expect(demandes).to_contain_text("Absents du même métier : personne")
        await sans_debord(p, "absences 390")
        await p.screenshot(path=str(SORTIE / "rh-390.png"))
        await p.set_viewport_size({"width": 1366, "height": 1000})
        await demandes.get_by_role("button", name="Accepter").click()
        await expect(demandes).to_have_count(0)
        a = sql(f"SELECT type::text, valide FROM absences a JOIN employes e ON e.id=a.employe_id WHERE e.profile_id='{THEO}'")
        assert a == [{"type": "conges", "valide": True}], a
        print("7 ok : accepté, l'absence est créée")
        await c.close()

        await navigateur.close()


asyncio.run(main())
assert not erreurs, erreurs
print("TOUT OK")
