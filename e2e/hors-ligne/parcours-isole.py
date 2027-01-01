"""Recette « Hors ligne 1 » sur une version construite de l'application et le banc local (e2e/hors-ligne/banc.ts).
Aucune requête vers l'extérieur ; personnes inventées. Voir e2e/hors-ligne/README.md.
  python3 e2e/hors-ligne/parcours-isole.py
"""
import asyncio, json, os, sys, urllib.request
from datetime import date, datetime, time
from pathlib import Path
from zoneinfo import ZoneInfo
from playwright.async_api import async_playwright, expect

APP = os.environ.get("APP", "http://127.0.0.1:8095")
BANC = "http://127.0.0.1:8090"
SORTIE = Path("/tmp/browser/hors-ligne/captures")
SORTIE.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=20_000)
JETON = "a" * 64
ADMIN = "00000000-0000-4000-8000-000000000001"
CHEF = "00000000-0000-4000-8000-000000000003"
NINA = "00000000-0000-4000-8000-000000000005"
NINA_FICHE = "00000000-0000-4000-8000-000000000205"
GARDE = "Gardé sur ce téléphone, pas encore envoyé"
erreurs = []
pages = []


def banc(chemin, corps=None):
    req = urllib.request.Request(BANC + chemin, data=json.dumps(corps).encode() if corps else None,
                                 headers={"content-type": "application/json"})
    return json.loads(urllib.request.urlopen(req).read())


def sql(q):
    return banc("/__banc/sql", {"sql": q})


def nb(table, ou="true"):
    return sql(f"SELECT count(*)::int n FROM {table} WHERE {ou}")[0]["n"]


def mode(v):
    sql(f"UPDATE heures_options SET valeur='{v}' WHERE cle='hors_ligne'")


def vider_heures():
    # Un seul téléphone inventé sert à toute la recette : son compteur d'appels (90 en dix minutes) repart avec elle.
    sql("DELETE FROM dispos_rate_limit")
    for t in ["heures_saisies", "heures_hors_chantier", "heures_journees", "heures_journal", "heures_envois_recus"]:
        sql(f"ALTER TABLE {t} DISABLE TRIGGER USER")
        sql(f"DELETE FROM {t}")
        sql(f"ALTER TABLE {t} ENABLE TRIGGER USER")


async def contexte(navigateur, largeur=390, hauteur=844, **options):
    c = await navigateur.new_context(viewport={"width": largeur, "height": hauteur}, **options)
    await c.route(lambda u: not (u.startswith(APP) or u.startswith(BANC) or u.startswith("data:") or u.startswith("blob:")),
                  lambda r: r.abort())
    c.on("page", lambda p: (pages.append(p), p.on("pageerror", lambda e: erreurs.append(str(e)))))
    return c


async def telephone(navigateur, **options):
    c = await contexte(navigateur, **options)
    p = await c.new_page()
    await p.goto(f"{APP}/favicon.svg")
    await p.evaluate(f"localStorage.setItem('setup_dispos_jeton', '{JETON}')")
    return c, p


async def compte(navigateur, sub, duree=86400, largeur=390, hauteur=844):
    c = await contexte(navigateur, largeur, hauteur)
    p = await c.new_page()
    await p.goto(f"{APP}/favicon.svg")
    s = banc(f"/__banc/session?compte={sub}&duree={duree}")
    await p.evaluate("s => localStorage.setItem('sb-127-auth-token', JSON.stringify(s))", s)
    return c, p


async def attendre(page, condition):
    """Attend un état qu'aucun élément n'affiche (caches, IndexedDB). wait_for_function n'attend pas les promesses."""
    await page.evaluate(
        """async (texte) => { const condition = eval(texte); const fin = Date.now() + 60000;
             while (!(await condition())) { if (Date.now() > fin) throw new Error('état jamais atteint : ' + texte);
               await new Promise(r => setTimeout(r, 100)) } }""", condition)


async def version_gardee(page):
    await attendre(page, """async () => { for (const n of await caches.keys()) if (n.startsWith('staffing-hl-')
              && await (await caches.open(n)).match('/__complet')) return true; return false }""")


async def lectures_gardees(page, motif, combien):
    await attendre(page, f"""() => new Promise(ok => {{ const r = indexedDB.open('staffing-hors-ligne'); r.onsuccess = () => {{
                 const q = r.result.transaction('lectures').objectStore('lectures').getAllKeys();
                 q.onsuccess = () => ok(q.result.filter(k => k.includes('{motif}')).length >= {combien}) }} }})""")


async def coupure(c, oui):
    await c.set_offline(oui)


async def main():
    async with async_playwright() as pw:
        navigateur = await pw.chromium.launch(headless=True)
        try:
            await parcours(navigateur)
        except Exception:
            await decrire()
            raise
        await navigateur.close()
        if erreurs:
            raise AssertionError(f"erreurs de page : {erreurs[:5]}")
        print("TOUT OK")


async def parcours(navigateur):

        # ---------------------------------------------------------------- 0. Interrupteur fermé
        mode("ferme")
        vider_heures()
        c, p = await telephone(navigateur)
        appels = []
        p.on("request", lambda r: appels.append(r.url.split("/rpc/")[1].split("?")[0]) if "/rpc/" in r.url else None)
        await p.goto(f"{APP}/dispos?vue=heures")
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await expect(p.get_by_test_id("hors-ligne")).to_have_count(0)
        await expect(p.locator('link[rel="manifest"]')).to_have_count(0)
        assert await p.evaluate("navigator.serviceWorker.getRegistrations().then(r => r.length)") == 0
        assert await p.evaluate("indexedDB.databases().then(d => d.map(x => x.name))") == []
        await p.get_by_role("button", name="C'est ça, envoyer").click()
        await expect(p.get_by_role("heading", name="C'est envoyé, merci Nina")).to_be_visible()
        assert nb("heures_envois_recus") == 0 and nb("heures_saisies") == 1
        # Rien n'est lu d'avance : ni chantiers, ni semaine suivante (les deux lectures de la page, et c'est tout).
        assert "heures_public_chantiers" not in appels and appels.count("heures_public_moi") == 2, appels
        print("0 ok : fermé, rien d'inscrit ni de gardé, envoi comme aujourd'hui")
        await c.close()

        # ---------------------------------------------------------------- 1. Ouvert : mode avion, noter, rouvrir
        mode("ouvert")
        vider_heures()
        c, p = await telephone(navigateur)
        await p.goto(f"{APP}/dispos?vue=planning")
        await expect(p.get_by_role("heading", name="Mon planning")).to_be_visible()
        await p.goto(f"{APP}/dispos?vue=heures")
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await expect(p.locator('link[rel="manifest"]')).to_have_attribute("href", "/staffing-telephone.webmanifest")
        await version_gardee(p)
        # La semaine suivante est gardée aussi.
        await lectures_gardees(p, "|semaine:", 2)
        await coupure(c, True)
        await p.reload()
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await expect(p.get_by_text("Hors ligne, heures lues à")).to_be_visible()
        await p.screenshot(path=str(SORTIE / "1_hors_ligne.png"))
        await p.get_by_role("button", name="Autre chantier").wait_for()
        await p.get_by_role("button", name="C'est ça, envoyer").click()
        await expect(p.get_by_role("heading", name=GARDE)).to_be_visible()
        await expect(p.get_by_role("button", name="1 saisie à envoyer")).to_be_visible()
        await p.screenshot(path=str(SORTIE / "1_gardee.png"))
        assert nb("heures_saisies") == 0
        await p.reload()
        await expect(p.get_by_role("button", name="1 saisie à envoyer")).to_be_visible()
        await expect(p.get_by_role("status").filter(has_text=GARDE)).to_be_visible()
        print("1 ok : mode avion, noté, relu après réouverture")
        await coupure(c, False)
        await expect(p.get_by_role("button", name="1 saisie à envoyer")).to_have_count(0)
        assert nb("heures_saisies", "statut='soumis' AND source='telephone'") == 1 and nb("heures_envois_recus") == 1
        print("2 ok : au retour du réseau, parti une seule fois avec sa clé")

        # ---------------------------------------------------------------- 3. Coupure après l'envoi, avant la réponse
        vider_heures()
        perdues = []
        async def perdre(route):
            if not perdues:
                perdues.append(1)
                await route.fetch()
                await route.abort("connectionreset")
            else:
                await route.continue_()
        await c.route("**/rpc/heures_public_envoyer", perdre)
        await p.reload()
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await p.get_by_role("button", name="C'est ça, envoyer").click()
        await expect(p.get_by_role("heading", name="Envoi non confirmé, il repartira")).to_be_visible()
        assert nb("heures_journal", "action='envoi'") == 1
        # La même clé repart à la réouverture : on attend sa réponse avant de regarder la base.
        async with p.expect_response("**/rpc/heures_public_envoyer") as renvoi:
            await p.reload()
        assert (await (await renvoi.value).json()).get("erreur") is None
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await expect(p.get_by_role("button", name="1 saisie à envoyer")).to_have_count(0)
        assert nb("heures_journal", "action='envoi'") == 1 and nb("heures_saisies") == 1
        print("3 ok : réponse perdue, la même clé repart, rien n'est écrit deux fois")

        # ---------------------------------------------------------------- 4. Téléphone éteint pendant un envoi
        vider_heures()
        await c.unroute("**/rpc/heures_public_envoyer")
        bloquees = []
        async def bloquer(route):
            bloquees.append(route)
        await c.route("**/rpc/heures_public_envoyer", bloquer)
        await p.reload()
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await p.get_by_role("button", name="C'est ça, envoyer").click()
        await expect(p.get_by_role("button", name="1 saisie à envoyer")).to_be_visible()
        await p.close()
        for r in bloquees:
            try:
                await r.abort()
            except Exception:
                pass
        await c.unroute("**/rpc/heures_public_envoyer")
        p = await c.new_page()
        async with p.expect_response("**/rpc/heures_public_envoyer"):
            await p.goto(f"{APP}/dispos?vue=heures")
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await expect(p.get_by_role("button", name="1 saisie à envoyer")).to_have_count(0)
        assert nb("heures_saisies") == 1 and nb("heures_envois_recus") == 1
        print("4 ok : éteint pendant l'envoi, repart à la réouverture avec la même clé")

        # ---------------------------------------------------------------- 5. Conflit, puis refus (mois arrêté puis rouvert)
        await coupure(c, True)
        await p.reload()
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await p.get_by_role("button", name="Changer 7014 Plateau fictif").click()
        await p.get_by_role("button", name="Fin : un quart d'heure de plus").click()
        await p.get_by_role("button", name="C'est bon").click()
        await p.get_by_role("button", name="C'est ça, envoyer").click()
        await expect(p.get_by_role("heading", name=GARDE)).to_be_visible()
        # Le chef corrige pendant ce temps.
        ligne = sql("SELECT id FROM heures_saisies WHERE retire_le IS NULL")[0]["id"]
        sql(f"SELECT set_config('request.jwt.claim.sub','{CHEF}',false), set_config('request.jwt.claims','{{\"role\":\"authenticated\"}}',false)")
        sql(f"SELECT heures_equipe_enregistrer('[{{\"type\":\"corriger\",\"id\":\"{ligne}\",\"debut\":\"09:00\",\"fin\":\"17:00\",\"pause\":60}}]'::jsonb)")
        sql("SELECT set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false)")
        await coupure(c, False)
        await expect(p.get_by_role("button", name="1 saisie à envoyer")).to_be_visible()
        await p.get_by_role("button", name="1 saisie à envoyer").click()
        liste = p.get_by_role("region", name="Saisies à envoyer")
        await expect(liste.get_by_text("La tienne", exact=False)).to_be_visible()
        # Le réseau est revenu : la page se relit, le bandeau s'en va.
        await expect(p.get_by_text("Hors ligne,", exact=False)).to_have_count(0)
        await expect(liste.get_by_text("Celle de Oscar Couleur", exact=False)).to_be_visible()
        await p.screenshot(path=str(SORTIE / "5_conflit.png"))
        assert nb("heures_saisies", "heure_debut='09:00' AND statut='valide'") == 1
        await liste.get_by_role("button", name="Garder la mienne").click()
        await expect(liste.get_by_text("déjà validée", exact=False)).to_be_visible()
        await p.screenshot(path=str(SORTIE / "5_refus.png"))
        await liste.get_by_role("button", name="Abandonner").click()
        await expect(p.get_by_role("button", name="1 saisie à envoyer")).to_have_count(0)
        print("5 ok : deux versions montrées, refus de la base mot pour mot, abandon")
        vider_heures()
        sql("INSERT INTO heures_mois(mois,arrete) VALUES (date_trunc('month', heures_int_aujourdhui())::date, true) ON CONFLICT (mois) DO UPDATE SET arrete=true")
        await p.reload()
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        sql("UPDATE heures_mois SET arrete=false")
        await p.reload()
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        sql("UPDATE heures_mois SET arrete=true")
        await p.get_by_role("button", name="C'est ça, envoyer").click()
        await expect(p.get_by_role("alert").filter(has_text="arrêté").first).to_be_visible()
        await p.screenshot(path=str(SORTIE / "6_mois_arrete.png"))
        assert nb("heures_envois_recus") == 0
        sql("UPDATE heures_mois SET arrete=false")
        await p.get_by_role("button", name="C'est ça, envoyer").click()
        await expect(p.get_by_role("heading", name="C'est envoyé, merci Nina")).to_be_visible()
        assert nb("heures_saisies") == 1
        print("6 ok : mois arrêté refusé sans clé gardée, rouvert il passe")

        # ---------------------------------------------------------------- 7. Lundi matin sans réseau, planning
        await coupure(c, True)
        lundi = date.fromisoformat(sql("SELECT (date_trunc('week', heures_int_aujourdhui()) + interval '7 days')::date::text d")[0]["d"])
        MOIS = "janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split()
        nom_lundi = f"Lundi {'1er' if lundi.day == 1 else lundi.day} {MOIS[lundi.month - 1]}"
        await p.clock.install(time=datetime.combine(lundi, time(7, 30), ZoneInfo("Europe/Paris")))
        await p.goto(f"{APP}/dispos?vue=planning")
        await expect(p.get_by_role("heading", name="Mon planning")).to_be_visible()
        await expect(p.get_by_text("Hors ligne, planning lu à")).to_be_visible()
        await expect(p.get_by_role("region", name=nom_lundi)).to_be_visible()
        await p.screenshot(path=str(SORTIE / "7_lundi_planning.png"))
        await p.goto(f"{APP}/dispos?vue=heures")
        await expect(p.get_by_role("heading", name=nom_lundi)).to_be_visible()
        await expect(p.get_by_role("button", name="C'est ça, envoyer")).to_be_enabled()
        await p.screenshot(path=str(SORTIE / "7_lundi_heures.png"))
        print("7 ok : lundi matin sans réseau, la semaine lue est là et le jour se note")
        await coupure(c, False)
        await c.close()

        # ---------------------------------------------------------------- 8. Accès fermé : lectures effacées, envois gardés
        vider_heures()
        c, p = await telephone(navigateur)
        await p.goto(f"{APP}/dispos?vue=heures")
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await coupure(c, True)
        await p.get_by_role("button", name="C'est ça, envoyer").click()
        await expect(p.get_by_role("heading", name=GARDE)).to_be_visible()
        sql("UPDATE heures_telephones SET statut='refuse'")
        await coupure(c, False)
        await expect(p.get_by_text("Cet accès a été fermé", exact=False).or_(p.get_by_role("button", name="1 saisie à envoyer")).first).to_be_visible()
        await p.reload()
        await expect(p.get_by_text("Voyez avec votre chef.", exact=True)).to_be_visible()
        await p.get_by_role("button", name="1 saisie à envoyer").click()
        await expect(p.get_by_text("Cet accès a été fermé. Montre cette saisie à ton chef.")).to_be_visible()
        restes = await p.evaluate(
            """() => new Promise(ok => { const r = indexedDB.open('staffing-hors-ligne'); r.onsuccess = () => {
                 const q = r.result.transaction('lectures').objectStore('lectures').getAllKeys();
                 q.onsuccess = () => ok(q.result.filter(k => k.startsWith('t:'))) } })""")
        assert restes == [], restes
        assert nb("heures_saisies") == 0
        await p.screenshot(path=str(SORTIE / "8_acces_ferme.png"))
        sql("UPDATE heures_telephones SET statut='confirme'")
        print("8 ok : accès fermé, lectures effacées, la saisie reste avec la raison")
        await c.close()

        # ---------------------------------------------------------------- 9. Refermé avec une saisie en attente
        vider_heures()
        c, p = await telephone(navigateur)
        await p.goto(f"{APP}/dispos?vue=heures")
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await version_gardee(p)
        await coupure(c, True)
        await p.get_by_role("button", name="C'est ça, envoyer").click()
        await expect(p.get_by_role("heading", name=GARDE)).to_be_visible()
        mode("ferme")
        await coupure(c, False)
        await p.reload()
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await expect(p.get_by_test_id("hors-ligne")).to_have_count(0)
        await attendre(p, "async () => (await navigator.serviceWorker.getRegistrations()).length === 0 && (await caches.keys()).length === 0")
        await expect(p.locator('link[rel="manifest"]')).to_have_count(0)
        assert nb("heures_saisies") == 1 and nb("heures_envois_recus") == 1
        print("9 ok : refermé, la saisie part d'abord avec sa clé, puis tout se désinscrit et se vide")
        await c.close()

        # ---------------------------------------------------------------- 10. Compte : /mes-heures, session expirée, déconnexion
        mode("ouvert")
        vider_heures()
        c, p = await compte(navigateur, NINA)
        await p.goto(f"{APP}/mes-heures")
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await p.goto(f"{APP}/mon-planning")
        await expect(p.get_by_role("heading", name="Mon planning")).to_be_visible()
        await version_gardee(p)
        # Session expirée, sans réseau : ni connexion, ni ancienne page.
        await p.evaluate("""() => { const s = JSON.parse(localStorage.getItem('sb-127-auth-token'));
            s.expires_at = Math.floor(Date.now()/1000) - 60; localStorage.setItem('sb-127-auth-token', JSON.stringify(s)) }""")
        await coupure(c, True)
        await p.goto(f"{APP}/mes-heures")
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        assert "/mes-heures" in p.url
        await p.get_by_role("button", name="C'est ça, envoyer").click()
        await expect(p.get_by_role("heading", name=GARDE)).to_be_visible()
        await p.screenshot(path=str(SORTIE / "10_compte_hors_ligne.png"))
        await p.goto(f"{APP}/mon-planning")
        await expect(p.get_by_role("heading", name="Mon planning")).to_be_visible()
        await expect(p.get_by_text("Hors ligne, planning lu à")).to_be_visible()
        print("10 ok : session expirée sans réseau, les pages restent, la saisie est gardée")
        await coupure(c, False)
        await expect(p.get_by_role("button", name="1 saisie à envoyer")).to_have_count(0)
        assert nb("heures_saisies", "source='compte'") == 1
        print("11 ok : au retour du réseau, la session se renouvelle et la saisie part")

        # Déconnexion avec des saisies en attente.
        await c.route("**/rpc/heures_moi_envoyer", lambda r: r.abort("internetdisconnected"))
        await p.goto(f"{APP}/mes-heures")
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await p.get_by_role("button", name="Changer 7014 Plateau fictif").click()
        await p.get_by_role("button", name="Fin : un quart d'heure de plus").click()
        await p.get_by_role("button", name="C'est bon").click()
        await p.get_by_role("button", name="C'est ça, envoyer").click()
        await expect(p.get_by_role("heading", name="Envoi non confirmé, il repartira")).to_be_visible()
        await p.get_by_role("button", name="Toggle Sidebar").first.click()
        # La question arrive après la lecture du téléphone : on attend la boîte, puis on répond « Annuler ».
        async with p.expect_event("dialog") as boite:
            await p.get_by_role("button", name="Se déconnecter").click(no_wait_after=True)
        d = await boite.value
        assert d.message.startswith("1 saisie n'est pas partie."), d.message
        await d.dismiss()
        await expect(p.get_by_role("button", name="Se déconnecter")).to_be_visible()
        async with p.expect_event("dialog") as boite:
            await p.get_by_role("button", name="Se déconnecter").click(no_wait_after=True)
        await (await boite.value).accept()
        await expect(p.get_by_role("button", name="Se connecter", exact=False).first).to_be_visible()
        # Une autre personne se connecte : elle lit seulement que Nina attend.
        s = banc(f"/__banc/session?compte={CHEF}")
        await p.evaluate("s => localStorage.setItem('sb-127-auth-token', JSON.stringify(s))", s)
        await p.goto(f"{APP}/mes-heures")
        await expect(p.get_by_text("Des saisies de Nina attendent. Nina doit se reconnecter.")).to_be_visible()
        await p.screenshot(path=str(SORTIE / "12_autre_personne.png"))
        assert nb("heures_saisies", "heure_fin='17:15'") == 0
        print("12 ok : déconnexion avertie ; une autre personne lit seulement que Nina attend")
        await c.close()

        # ---------------------------------------------------------------- 13. Chef : la journée sans réseau, deux chefs
        vider_heures()
        c, p = await compte(navigateur, CHEF, largeur=390)
        await p.goto(f"{APP}/heures-equipe")
        await expect(p.get_by_role("button", name="Nina Peintre était là", exact=False).or_(p.get_by_role("button", name="étaient là", exact=False)).first).to_be_visible()
        await version_gardee(p)
        await lectures_gardees(p, "|equipe", 4)
        await coupure(c, True)
        await p.reload()
        await expect(p.get_by_text("Hors ligne, journée lue à")).to_be_visible()
        await expect(p.get_by_role("button", name="Valider la semaine")).to_be_disabled()
        await expect(p.get_by_role("region", name="Renforts")).to_contain_text("Demande du réseau.")
        await p.get_by_role("checkbox", name="Nina Peintre était là").check()
        await p.get_by_role("checkbox", name="Yann Fictif était là").check()
        await p.get_by_role("button", name="Valider 2 personnes").click()
        await expect(p.get_by_role("button", name="2 saisies à envoyer")).to_be_visible()
        await expect(p.get_by_text(GARDE).first).to_be_visible()
        await p.screenshot(path=str(SORTIE / "13_chef_hors_ligne.png"))
        await p.reload()
        await expect(p.get_by_role("checkbox", name="Nina Peintre était là")).to_be_checked()
        await expect(p.get_by_role("button", name="2 saisies à envoyer")).to_be_visible()
        # Un autre chef note Nina pendant ce temps, avec d'autres heures.
        aujourdhui = sql("SELECT heures_int_aujourdhui()::text d")[0]["d"]
        sql(f"SELECT set_config('request.jwt.claim.sub','{ADMIN}',false), set_config('request.jwt.claims','{{\"role\":\"authenticated\"}}',false)")
        sql(f"SELECT heures_equipe_enregistrer('[{{\"type\":\"saisir\",\"employe_id\":\"{NINA_FICHE}\",\"jour\":\"{aujourdhui}\",\"affaire_id\":\"00000000-0000-4000-8000-000000000100\",\"debut\":\"10:00\",\"fin\":\"18:00\",\"pause\":60,\"lieu\":\"atelier\"}}]'::jsonb)")
        sql("SELECT set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false)")
        await coupure(c, False)
        await expect(p.get_by_role("button", name="1 saisie à envoyer")).to_be_visible()
        assert nb("heures_saisies", "statut='valide'") == 2
        await p.get_by_role("button", name="1 saisie à envoyer").click()
        liste = p.get_by_role("region", name="Saisies à envoyer")
        await expect(liste.get_by_text("Celle de Ada Admin", exact=False)).to_be_visible()
        await expect(liste.get_by_text("7014 Plateau fictif, 8 h à 17 h", exact=False)).to_be_visible()
        await p.screenshot(path=str(SORTIE / "14_deux_chefs.png"))
        await liste.get_by_role("button", name="Garder la sienne").click()
        await expect(p.get_by_role("button", name="1 saisie à envoyer")).to_have_count(0)
        assert nb("heures_saisies", "heure_debut='10:00'") == 1 and nb("heures_saisies") == 2
        print("13-14 ok : chef sans réseau, un envoi par personne ; un refus ne retient que Nina")

        # ---------------------------------------------------------------- 15. Les autres pages et la mise à jour
        servies = []
        p.on("response", lambda r: servies.append((r.url, r.from_service_worker)))
        await p.goto(f"{APP}/atelier-ecran")
        await expect(p.locator("body")).to_be_visible()
        assert not any(sw for u, sw in servies if u.startswith(f"{APP}/atelier-ecran")), servies
        print("15 ok : les autres pages ne passent pas par le service worker")
        await c.close()

        # ---------------------------------------------------------------- 16. Réglages, à côté des téléphones
        c, p = await compte(navigateur, ADMIN, largeur=1280, hauteur=1800)
        mode("essai")
        await p.goto(f"{APP}/heures-equipe?vue=reglages")
        bloc = p.get_by_role("region", name="Hors ligne")
        await expect(bloc.get_by_role("button", name="À l'essai", exact=True)).to_have_attribute("aria-pressed", "true")
        await bloc.get_by_role("button", name="Ajouter une personne à l'essai").click()
        await p.get_by_placeholder("Rechercher une personne…").fill("nina")
        await p.get_by_role("dialog").get_by_role("option", name="Nina Peintre").click()
        await expect(bloc.get_by_text("Nina Peintre")).to_be_visible()
        await bloc.screenshot(path=str(SORTIE / "16_reglages.png"))
        await bloc.get_by_role("button", name="Fermé", exact=True).click()
        await expect(bloc.get_by_role("button", name="Fermé", exact=True)).to_have_attribute("aria-pressed", "true")
        assert nb("heures_hors_ligne_essai") == 1
        print("16 ok : réglages, admins et RH")
        await c.close()

        # ---------------------------------------------------------------- 17. iPhone, WhatsApp/Messenger, Android
        mode("ouvert")
        vider_heures()
        SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"
        MESSENGER = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/480.0]"
        CHROME = "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"
        for nom, ua in [("iphone", SAFARI), ("messenger", MESSENGER), ("android", CHROME)]:
            c, p = await telephone(navigateur, user_agent=ua, has_touch=True, is_mobile=True)
            await p.goto(f"{APP}/dispos?vue=heures")
            await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
            icone = p.get_by_role("region", name="Ajouter Staffing à l'écran d'accueil")
            ailleurs = p.get_by_role("region", name="Ouvrir ailleurs")
            if nom == "iphone":
                await expect(icone).to_contain_text("remplace votre accès actuel")
                await p.screenshot(path=str(SORTIE / "17_iphone.png"))
                await icone.get_by_role("button", name="Continuer sans icône").click()
                await expect(icone).to_have_count(0)
            elif nom == "messenger":
                await expect(ailleurs).to_contain_text("Ouvre dans Safari")
                await expect(ailleurs).to_contain_text(f"{APP}/dispos?vue=heures")
                await p.screenshot(path=str(SORTIE / "17_messenger.png"))
            else:
                await expect(p.locator('link[rel="manifest"]')).to_have_count(1)
                await expect(icone).to_have_count(0)
                await expect(ailleurs).to_have_count(0)
            await c.close()
        # Pas encore identifié, sur un iPhone : l'icône d'abord, le formulaire ensuite.
        c = await contexte(navigateur, user_agent=SAFARI)
        p = await c.new_page()
        await p.goto(f"{APP}/dispos?vue=heures")
        icone = p.get_by_role("region", name="Ajouter Staffing à l'écran d'accueil")
        await expect(icone).to_be_visible()
        await expect(p.get_by_label("Prénom")).to_have_count(0)
        await icone.get_by_role("button", name="Continuer sans icône").click()
        await expect(p.get_by_label("Prénom")).to_be_visible()
        await c.close()
        print("17 ok : iPhone, Messenger et Android")

        # ---------------------------------------------------------------- 18. Seul « Mes heures » est ouvert, puis plus de réseau
        vider_heures()
        c, p = await telephone(navigateur)
        await p.goto(f"{APP}/dispos?vue=heures")
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await version_gardee(p)
        for motif, combien in [("|semaine:", 2), ("|planning", 1), ("|chantiers", 1), ("|contexte", 1)]:
            await lectures_gardees(p, motif, combien)
        await coupure(c, True)
        await p.get_by_role("button", name="Mon planning", exact=True).click()
        await expect(p.get_by_role("heading", name="Mon planning")).to_be_visible()
        await expect(p.get_by_text("Hors ligne, planning lu à")).to_be_visible()
        await p.screenshot(path=str(SORTIE / "18_planning_jamais_ouvert.png"))
        await p.get_by_role("button", name="Mes heures", exact=True).click()
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        envoyer = p.get_by_role("button", name="C'est ça, envoyer")
        avant = (await envoyer.inner_text()).strip()
        await p.get_by_role("button", name="Autre chantier").click()
        await p.get_by_role("button", name="Vitrine fictive").click()
        vitrine = p.get_by_role("region", name="7015 Vitrine fictive")
        await expect(vitrine).to_be_visible()
        print("18 ok : le planning et un autre chantier, jamais ouverts, se lisent sans réseau")

        # ---------------------------------------------------------------- 19. Deux créneaux qui se chevauchent
        await vitrine.get_by_role("button", name="Début : un quart d'heure de moins").click()
        await vitrine.get_by_role("button", name="C'est bon").click()
        await envoyer.click()
        await expect(p.get_by_role("alert").filter(has_text="Deux créneaux se chevauchent")).to_be_visible()
        await expect(vitrine).to_be_visible()
        await expect(p.get_by_role("button", name="1 saisie à envoyer")).to_have_count(0)
        assert nb("heures_saisies") == 0
        await p.screenshot(path=str(SORTIE / "19_chevauchement.png"))
        await vitrine.get_by_role("button", name="Changer 7015 Vitrine fictive").click()
        await vitrine.get_by_role("button", name="Début : un quart d'heure de plus").click()
        await vitrine.get_by_role("button", name="C'est bon").click()
        await envoyer.click()
        await expect(p.get_by_role("heading", name=GARDE)).to_be_visible()
        print("19 ok : le chevauchement se dit sans réseau, et la saisie corrigée est gardée")

        # ---------------------------------------------------------------- 20. « Abandonner » : la journée revient
        async def refuser(route):
            await route.fulfill(status=400, content_type="application/json", headers={"access-control-allow-origin": "*"},
                                body=json.dumps({"code": "22023", "message": "Refus inventé pour l'essai"}))
        await c.route("**/rpc/heures_public_envoyer", refuser)
        await coupure(c, False)
        await expect(p.get_by_role("alert").filter(has_text="Refus inventé").first).to_be_visible()
        await expect(vitrine).to_be_visible()
        await p.get_by_role("button", name="1 saisie à envoyer").click()
        await p.get_by_role("region", name="Saisies à envoyer").get_by_role("button", name="Abandonner").click()
        await expect(vitrine).to_have_count(0)
        await expect(p.get_by_role("button", name=avant, exact=True)).to_be_visible()
        assert nb("heures_saisies") == 0
        await p.screenshot(path=str(SORTIE / "20_abandonnee.png"))
        print(f"20 ok : abandonnée, la journée revient à « {avant} »")
        await c.close()

        # ---------------------------------------------------------------- 21. Compte : seul /mes-heures est ouvert
        vider_heures()
        c, p = await compte(navigateur, NINA)
        await p.goto(f"{APP}/mes-heures")
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await version_gardee(p)
        for motif, combien in [("|semaine:", 2), ("|planning", 1), ("|chantiers", 1), ("|contexte", 1)]:
            await lectures_gardees(p, motif, combien)
        await coupure(c, True)
        await p.goto(f"{APP}/mon-planning")
        await expect(p.get_by_role("heading", name="Mon planning")).to_be_visible()
        await expect(p.get_by_text("Hors ligne, planning lu à")).to_be_visible()
        await p.goto(f"{APP}/mes-heures")
        await expect(p.get_by_role("heading", name="Bonjour Nina")).to_be_visible()
        await p.get_by_role("button", name="Autre chantier").click()
        await expect(p.get_by_role("button", name="Vitrine fictive")).to_be_visible()
        print("21 ok : pareil avec un compte")
        await c.close()



async def decrire():
    for p in [x for x in pages if not x.is_closed()]:
        print("ÉCHEC sur", p.url)
        print(await p.locator("body").aria_snapshot())
        await p.screenshot(path=str(SORTIE / "echec.png"))


asyncio.run(main())
