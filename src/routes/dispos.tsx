import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  basculer, basculerQualif, CACES_OPTIONS, JOURS_COURT, joursSemaine, libelleJour, libelleLimite,
  libelleSemaine, libelleEtat, normaliserTelephone, PERMIS_OPTIONS, phraseResume, recapCourt, resumeDispos,
  type JourDispo,
} from "@/lib/dispos";
import { retenirTelephone } from "@/lib/dispos-souvenir.functions";
import { useModuleHeures } from "@/hooks/use-module-heures";
import { MesHeures } from "@/components/heures/MesHeures";
import { MonPlanning } from "@/components/heures/MonPlanning";
import { adaptateurJeton } from "@/components/heures/adaptateurs-heures";
import { horaires, type PrevuPerso, type SemainePerso } from "@/lib/heures-equipe";
import { HorsLigne, DemandeReseau } from "@/components/hors-ligne/HorsLigne";
import { Installation } from "@/components/hors-ligne/Installation";
import { useSansReseau } from "@/components/hors-ligne/useSansReseau";
import { adaptateurHorsLigne } from "@/lib/hors-ligne/adaptateur";
import { MonChantier } from "@/components/chantier/MonChantier";
import { useChantier } from "@/components/chantier/useChantier";
import { accesTelephone } from "@/lib/chantier/acces";
import { preparerProches } from "@/lib/chantier/proches";
import { demanderJour } from "@/lib/hors-ligne/bulletin";
import { effacerLectures } from "@/lib/hors-ligne/coffre";
import { effacerFeuilles } from "@/lib/securite/garde";
import { fileDe, phraseRestantes } from "@/lib/hors-ligne/envois";
import { avecDelai, debutJeton, estPanne, lireOuverture, majTelephone, sansReseau, telephoneGarde, type MemoireTelephone } from "@/lib/hors-ligne/etat";
import { ecrireJeton, lireJeton } from "@/lib/hors-ligne/jeton";
import { BoutonAccident } from "@/components/securite/BoutonAccident";
import { PermisFeuDialogue, type Depart } from "@/components/securite/PermisFeu";
import { useFeuilleUrgence, type Source } from "@/lib/securite/client";
import { chantierDe } from "@/lib/securite/affiche";
import type { PageChantier } from "@/lib/chantier/types";

/** « chantier » : ouvert depuis une journée du planning, sans onglet à elle (il ne tiendrait pas à 360 points). */
type Vue = "heures" | "planning" | "dispos" | "chantier";
const VUES: readonly unknown[] = ["heures", "planning", "dispos", "chantier"];
/** Le lien envoyé par message s'annonce pour ce qu'il ouvre : les heures, le planning ou les dispos. */
const metas = (titre: string, description: string, court: string) => [
  { title: titre },
  { name: "description", content: description },
  { property: "og:title", content: titre },
  { property: "og:description", content: court },
  { property: "og:type", content: "website" },
  { name: "twitter:card", content: "summary" },
  { name: "robots", content: "noindex" },
];

export const Route = createFileRoute("/dispos")({
  head: ({ match }) => {
    const vue = (match.search as { vue?: string } | undefined)?.vue;
    return {
      meta:
        vue === "heures"
          ? metas("Mes heures — SET UP", "Envoyez vos heures de la journée à SET UP.", "Vos heures de la journée, en 20 secondes.")
          : vue === "planning" || vue === "chantier"
            ? metas(
                "Mon planning — SET UP",
                "Où aller, à quelle heure et avec qui, cette semaine et la suivante.",
                "Où aller, à quelle heure et avec qui.",
              )
            : metas(
                "Dispos — SET UP",
                "Donnez vos disponibilités de la semaine prochaine pour les montages et démontages SET UP.",
                "Vos dispos pour les montages et démontages, en 20 secondes.",
              ),
    };
  },
  validateSearch: (s: Record<string, unknown>): { vue?: Vue; affaire?: string } => {
    const affaire = typeof s["affaire"] === "string" && /^[0-9a-f-]{36}$/i.test(s["affaire"]) ? s["affaire"] : undefined;
    if (!VUES.includes(s.vue)) return {};
    return s.vue === "chantier" && affaire ? { vue: "chantier", affaire } : { vue: s.vue as Vue };
  },
  component: DisposPage,
});

type AccesHeures = "session" | "ferme" | "a_demander" | "en_attente" | "refuse" | "ouvert";
/** En attente, la base donne aussi le code de ce téléphone : le chef le demande quand la personne en a changé. */
type Porte = { acces: AccesHeures; code?: string };

type Semaine = { debut: string; fin: string; heure_limite: string; close: boolean };
type Moi = {
  prenom: string; permis: string[]; caces: string[]; caces_autre: string | null;
  semaine: Semaine; jours: JourDispo[]; precedente: JourDispo[]; note: string | null; envoye_le: string | null;
};

/** Les fonctions publiques renvoient { erreur } pour un refus (le compteur anti-abus reste compté). */
function erreurMetier(data: unknown): string | null {
  const e = (data as { erreur?: string } | null)?.erreur;
  return typeof e === "string" ? e : null;
}
function messageErreur(e: unknown): string {
  const m = (e as { message?: string })?.message ?? "";
  return m && !/fetch|network|load failed/i.test(m) ? m : "Connexion impossible, réessayez.";
}
/** Seule la base peut dire que ce téléphone n'est plus connu : une panne ne doit jamais faire refaire l'inscription. */
const sessionInconnue = (e: unknown) => (e as { code?: string })?.code === "P0002";
/** Sans réseau, de quoi ouvrir ses heures et son planning : les dispos, elles, demandent du réseau. */
const moiGarde = (prenom: string): Moi => ({
  prenom, permis: [], caces: [], caces_autre: null, jours: [], precedente: [], note: null, envoye_le: null,
  semaine: { debut: "", fin: "", heure_limite: "", close: true },
});

function DisposPage() {
  const [etat, setEtat] = useState<"chargement" | "panne" | "identite" | "dispos" | "envoye" | "qualifs">("chargement");
  const [jeton, setJeton] = useState<string | null>(null);
  const [moi, setMoi] = useState<Moi | null>(null);
  const [semaine, setSemaine] = useState<Semaine | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  // Heures : rien tant que le module n'est pas ouvert en base ; ensuite la base dit ce que ce téléphone peut voir.
  const { ouvert: moduleOuvert, chargement: moduleCharge, relire: relireModule } = useModuleHeures();
  const { vue: vueDemandee, affaire } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [acces, setAcces] = useState<AccesHeures | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const recevoir = (r: Porte) => { setAcces(r.acces); setCode(r.code ?? null); };
  const [planning, setPlanning] = useState<SemainePerso | null>(null);
  const onglets = moduleOuvert && !!moi && !!jeton && !!acces && acces !== "ferme" && acces !== "session";
  const vueSouhaitee = onglets ? (vueDemandee ?? (acces === "ouvert" ? "heures" : "dispos")) : "dispos";
  const allerVue = (v: Vue) => { setErreur(null); void navigate({ search: { vue: v }, replace: true }); };
  // Hors ligne : l'interrupteur lu pour ce téléphone (null : pas encore), et sa fiche quand il est ouvert.
  const [horsLigne, setHorsLigne] = useState<boolean | null>(null);
  const [fiche, setFiche] = useState<string | null>(null);
  /** « Mon chantier » annoncé par la base pour ce téléphone. */
  const [chantierOuvert, setChantierOuvert] = useState(false);
  const [sansLecture, setSansLecture] = useState(false);
  const sansReseauActuel = useSansReseau();
  const prenom = moi?.prenom ?? "";
  const accesChantier = useMemo(
    () => (chantierOuvert && jeton && fiche ? accesTelephone(`t:${fiche}`, jeton) : null),
    [chantierOuvert, jeton, fiche],
  );
  const adaptateur = useMemo(() => {
    if (!jeton) return null;
    const base = adaptateurJeton(jeton);
    return fiche
      ? adaptateurHorsLigne(
          base,
          { qui: `t:${fiche}`, nom: prenom },
          async () => telephoneGarde(jeton)?.ouvert === true,
          accesChantier ? () => preparerProches(accesChantier) : undefined,
        )
      : base;
  }, [jeton, fiche, prenom, accesChantier]);
  // « Mon chantier » sans droit (ou pas encore lu) : le planning.
  const vue = vueSouhaitee === "chantier" && !(accesChantier && affaire) ? "planning" : vueSouhaitee;
  // « En cas d'accident » : sur le planning et le chantier d'un téléphone accepté.
  const terrain = acces === "ouvert" && (vue === "planning" || vue === "chantier");
  const urgence: Source | null = useMemo(() => (terrain && jeton ? { genre: "telephone", qui: `t:${debutJeton(jeton)}`, jeton } : null), [terrain, jeton]);
  const { feuille, enPlace: securiteEnPlace } = useFeuilleUrgence(urgence);
  const [pageChantier, setPageChantier] = useState<PageChantier | null>(null);
  const [permis, setPermis] = useState<{ affaire: string; depart: Depart } | null>(null);
  const chantier = useChantier(accesChantier, (a) => {
    void navigate({ search: { vue: "chantier", affaire: a } });
    window.scrollTo(0, 0);
  });
  // Sur l'onglet des dispos aussi, le téléphone garde les heures et le planning (les deux autres onglets le font eux-mêmes).
  useEffect(() => {
    if (vue === "dispos" && acces === "ouvert") void adaptateur?.garderDAvance?.();
  }, [vue, acces, adaptateur]);
  const debutDispos = moi?.semaine.debut;
  const [panneHeures, setPanneHeures] = useState(false);
  const [essai, setEssai] = useState(0);

  /** Ce que la base dit de ce téléphone : gardé pour rouvrir sans réseau, effacé quand l'accès est fermé. */
  const noterInterrupteur = (j: string, r: Porte & { hors_ligne?: boolean; fiche?: string; chantier?: boolean }, qui: string) => {
    const garde = telephoneGarde(j);
    const sienne = r.fiche ?? garde?.fiche ?? null;
    const ouvert = r.acces === "ouvert" && r.hors_ligne === true;
    const avecChantier = ouvert && r.chantier === true;
    if (sienne && (ouvert || garde)) majTelephone({ jeton: debutJeton(j), fiche: sienne, prenom: qui, ouvert, chantier: avecChantier });
    // Un téléphone qui n'est plus accepté ne garde ni ses lectures ni la feuille d'accident (adresses, codes).
    if (r.acces !== "ouvert") effacerFeuilles("t:");
    if (r.acces !== "ouvert" && sienne) void effacerLectures({ qui: `t:${sienne}` });
    setChantierOuvert(avecChantier);
    setHorsLigne(ouvert);
    setFiche(sienne);
  };
  const ouvrirSansReseau = (j: string, t: MemoireTelephone) => {
    setJeton(j); setMoi(moiGarde(t.prenom)); setAcces("ouvert"); setFiche(t.fiche);
    setHorsLigne(true); setChantierOuvert(t.chantier === true); setSansLecture(true); setEtat("envoye");
  };

  useEffect(() => {
    if (sansLecture) return;
    setAcces(null); setPlanning(null); setPanneHeures(false);
    if (!moduleOuvert || !jeton || !debutDispos) return;
    let annule = false;
    void supabase.rpc("heures_public_moi", { _jeton: jeton, _jour: debutDispos }).then(({ data, error }) => {
      if (annule) return;
      if (error) {
        const t = telephoneGarde(jeton);
        if (t?.ouvert && estPanne(error)) ouvrirSansReseau(jeton, t);
        else setPanneHeures(true);
        return;
      }
      const r = data as unknown as Porte & { semaine?: SemainePerso; hors_ligne?: boolean; fiche?: string; chantier?: boolean };
      recevoir(r);
      noterInterrupteur(jeton, r, prenom);
      // La semaine des dispos : les jours déjà prévus s'affichent à la place des boutons.
      setPlanning(r.semaine && r.semaine.lundi === debutDispos ? r.semaine : null);
    });
    return () => { annule = true; };
  }, [moduleOuvert, jeton, debutDispos, essai, sansLecture]);

  const demanderAcces = async () => {
    if (!jeton) return;
    const { data, error } = await supabase.rpc("heures_public_demander", { _jeton: jeton });
    if (error) { setErreur(messageErreur(error)); return; }
    setErreur(null); recevoir(data as unknown as Porte);
  };
  // Venu pour ses heures : la demande part avec l'inscription, sans un geste de plus.
  const [demandeAuto, setDemandeAuto] = useState(false);
  useEffect(() => {
    if (demandeAuto && acces === "a_demander") { setDemandeAuto(false); void demanderAcces(); }
  });
  // En attente du chef : relire en revenant sur la page, ou d'un geste.
  const [relecture, setRelecture] = useState(false);
  const relireAcces = async () => {
    if (!jeton) return;
    setRelecture(true);
    const { data, error } = await supabase.rpc("heures_public_moi", { _jeton: jeton });
    setRelecture(false);
    if (error) { setErreur(messageErreur(error)); return; }
    setErreur(null); recevoir(data as unknown as Porte);
  };
  useEffect(() => {
    if (acces !== "en_attente") return;
    const f = () => { if (document.visibilityState === "visible") void relireAcces(); };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  });
  // Ses heures ou son planning : la même porte, un téléphone confirmé par un chef ou la RH.
  const venuPour = vueDemandee === "heures" ? "heures" : vueDemandee === "planning" || vueDemandee === "chantier" ? "planning" : null;
  const pour = moduleOuvert ? venuPour : null;

  const chargerMoi = async (j: string) => {
    const garde = telephoneGarde(j);
    if (garde?.ouvert && sansReseau()) { ouvrirSansReseau(j, garde); return; }
    const lecture = supabase.rpc("dispos_public_moi", { _jeton: j });
    const { data, error } = garde?.ouvert
      ? await avecDelai(lecture, 8000).catch((e: Error) => ({ data: null, error: e }))
      : await lecture;
    if (error) {
      if (sessionInconnue(error)) {
        effacerFeuilles("t:");
        if (garde) { majTelephone({ ...garde, ouvert: false, chantier: false }); void effacerLectures({ qui: `t:${garde.fiche}` }); setHorsLigne(false); setChantierOuvert(false); }
        ecrireJeton(null); setJeton(null); setEtat("identite");
      } else if (garde?.ouvert && estPanne(error)) ouvrirSansReseau(j, garde);
      else setEtat("panne");
      return;
    }
    setSansLecture(false);
    // Rafraîchi à chaque visite ; sans effet sur la suite si le serveur ne répond pas.
    void retenirTelephone({ data: { jeton: j } }).catch(() => undefined);
    const m = data as unknown as Moi;
    setMoi(m); setSemaine(m.semaine);
    setEtat(m.envoye_le || m.semaine.close ? "envoye" : "dispos");
  };

  useEffect(() => {
    const j = lireJeton();
    supabase.rpc("dispos_public_semaine").then(({ data }) => data && setSemaine(data as unknown as Semaine));
    if (j) { setJeton(j); void chargerMoi(j); }
    else {
      setEtat("identite");
      // Pas encore identifié : seul « ouvert à tous » montre l'ajout de l'icône.
      void lireOuverture().then(setHorsLigne);
    }
  }, []);
  // Le réseau revient sur une page ouverte sans lui : tout se relit.
  useEffect(() => {
    if (!sansLecture || sansReseauActuel || !jeton) return;
    const f = () => void chargerMoi(jeton);
    window.addEventListener("online", f);
    return () => window.removeEventListener("online", f);
  });

  // Venu pour ses heures ou son planning : ni la page des dispos en attendant, ni une page vide si le réseau manque.
  const panne = etat === "panne" || (!!venuPour && ((!moduleOuvert && !moduleCharge) || (panneHeures && etat !== "identite")));
  const attente = !panne && (etat === "chargement" || (!!venuPour && (moduleCharge || (!!moi && acces === null && etat !== "identite"))));
  const reessayer = () => {
    setErreur(null); setPanneHeures(false); setEssai((n) => n + 1);
    if (!moduleOuvert) relireModule();
    const j = jeton ?? lireJeton();
    if (j) { setEtat("chargement"); setJeton(j); void chargerMoi(j); } else setEtat("identite");
  };
  const pret = !panne && !attente;
  const rappelDispos = moi && !moi.envoye_le && !moi.semaine.close
    ? { limite: libelleLimite(moi.semaine.heure_limite), aller: () => { allerVue("dispos"); window.scrollTo(0, 0); } } : null;

  return (
    <div className="min-h-screen bg-su-fond font-sans text-su-texte">
      <div className="mx-auto max-w-[560px] px-4 pb-40 pt-5">
        <header className={`mb-5 flex items-center gap-2 ${terrain && feuille?.pret ? "sticky top-0 z-20 -mx-4 bg-su-fond px-4 py-2" : ""}`}>
          <span className="flex gap-1" aria-hidden>
            {["bg-su-orange", "bg-su-jaune", "bg-su-vert", "bg-su-ciel"].map((c) => (
              <span key={c} className={`h-2.5 w-2.5 rounded-full ${c}`} />
            ))}
          </span>
          <span className="font-sora text-base font-semibold tracking-wide">{onglets || venuPour ? "SET UP" : "SET UP · Dispos"}</span>
          <span className="ml-auto">
            <BoutonAccident source={urgence} feuille={feuille} affiche={vue === "chantier" ? chantierDe(pageChantier) : null} />
          </span>
        </header>
        {onglets && vue !== "chantier" && (
          <div role="group" aria-label="Rubriques" className="mb-4 flex gap-1.5 rounded-xl bg-su-filet/60 p-1">
            {([["heures", "Mes heures"], ["planning", "Mon planning"], ["dispos", "Mes dispos"]] as const).map(([v, libelle]) => (
              <button key={v} type="button" aria-pressed={vue === v} onClick={() => allerVue(v)}
                className={`min-h-[44px] flex-auto whitespace-nowrap rounded-lg px-1 text-[14px] font-semibold min-[380px]:text-[15px] ${vue === v ? "bg-su-carte text-su-texte shadow-sm" : "text-su-second"}`}>{libelle}</button>
            ))}
          </div>
        )}
        <HorsLigne
          ouvert={horsLigne}
          proprio={adaptateur?.proprio ?? null}
          page="telephone"
          onCorriger={(x) => { allerVue("heures"); demanderJour(x.donnees.jour); }}
        />
        {erreur && (
          <p role="alert" className="mb-4 rounded-lg border border-su-orange bg-su-carte px-4 py-3 text-sm">{erreur}</p>
        )}
        {attente && <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-su-second" /></div>}
        {panne && (
          <Carte className="space-y-3">
            <p className="font-sora text-lg font-semibold">Connexion impossible</p>
            <p>Ce téléphone vous garde en mémoire. Vérifiez le réseau, puis réessayez.</p>
            <BoutonPrincipal onClick={reessayer}>Réessayer</BoutonPrincipal>
          </Carte>
        )}
        {pret && moi && jeton && etat !== "identite" && horsLigne === true && !sansLecture && <Installation connu />}
        {pret && etat === "identite" && (() => {
          const formulaire = (
            <Identite
              semaine={semaine}
              pour={pour}
              onErreur={setErreur}
              onOk={async (j) => { setErreur(null); setDemandeAuto(!!pour); ecrireJeton(j); setJeton(j); await chargerMoi(j); }}
            />
          );
          return horsLigne === true ? <Installation connu={false}>{formulaire}</Installation> : formulaire;
        })()}
        {pret && pour && acces === "ferme" && moi && (
          <Carte className="mb-4"><p>Bonjour {moi.prenom}. {pour === "heures" ? "La saisie des heures n'est pas encore ouverte." : "Votre planning ne s'affiche pas encore ici."} Vous pouvez déjà donner vos dispos.</p></Carte>
        )}
        {vue === "heures" && acces === "ouvert" && adaptateur && moi && (
          <MesHeures
            adaptateur={adaptateur}
            rappelDispos={rappelDispos}
            allerPlanning={() => { allerVue("planning"); window.scrollTo(0, 0); }}
            {...(chantier ? { ouvrirChantier: chantier.ouvrir } : {})}
          />
        )}
        {vue === "planning" && acces === "ouvert" && adaptateur && (
          <MonPlanning adaptateur={adaptateur} rappelDispos={rappelDispos} {...(chantier ? { chantier } : {})} {...(jeton ? { depart: { jeton } } : {})}
            {...(securiteEnPlace ? { permis: (affaire: string, depart: Depart) => setPermis({ affaire, depart }) } : {})} />
        )}
        {permis && jeton && vue === "planning" && acces === "ouvert" && (
          <PermisFeuDialogue jeton={jeton} affaireId={permis.affaire} depart={permis.depart} onFermer={() => setPermis(null)} />
        )}
        {vue === "chantier" && acces === "ouvert" && accesChantier && adaptateur?.proprio && affaire && (
          <MonChantier
            key={affaire}
            acces={accesChantier}
            affaireId={affaire}
            proprio={adaptateur.proprio}
            retour={() => { allerVue("planning"); window.scrollTo(0, 0); }}
            surPage={setPageChantier}
          />
        )}
        {vue !== "dispos" && acces === "a_demander" && (
          <Carte className="space-y-3">
            <p>{vue === "heures"
              ? "Vos heures de montage et d'atelier peuvent se saisir ici, depuis ce téléphone."
              : "Où aller, à quelle heure et avec qui : votre planning peut s'afficher ici, sur ce téléphone."}</p>
            <BoutonPrincipal onClick={() => void demanderAcces()}>Demander l'accès à {vue === "heures" ? "mes heures" : "mon planning"}</BoutonPrincipal>
          </Carte>
        )}
        {vue !== "dispos" && acces === "en_attente" && (
          <Carte className="space-y-3">
            <p className="font-sora text-lg font-semibold">Demande envoyée{moi ? `, merci ${moi.prenom}` : ""}</p>
            <p>Votre chef ou la RH confirme ce téléphone, une seule fois. Vos heures et votre planning s'ouvriront ensuite ici, avec le même lien.</p>
            {code && (
              <p className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-su-filet px-3 py-2.5">
                <span className="min-w-0 flex-1 basis-44">Vous avez changé de téléphone ? Donnez ce code à votre chef.</span>
                <strong className="font-sora text-2xl font-semibold tabular-nums tracking-[0.18em]" aria-label={`Code ${code.split("").join(" ")}`}>{code}</strong>
              </p>
            )}
            <button type="button" disabled={relecture} onClick={() => void relireAcces()}
              className="min-h-[48px] w-full rounded-lg border border-su-filet bg-su-carte px-3 text-base font-medium disabled:opacity-60">
              {relecture ? "Un instant…" : "C'est confirmé ? Vérifier"}
            </button>
          </Carte>
        )}
        {vue !== "dispos" && acces === "refuse" && <Carte><p>Voyez avec votre chef.</p></Carte>}
        {pret && vue === "dispos" && etat === "dispos" && moi && jeton && (
          <MesDispos
            bloque={horsLigne === true && sansReseauActuel}
            moi={moi} jeton={jeton} onErreur={setErreur} planning={planning}
            onEnvoye={(m) => { setErreur(null); setMoi(m); setEtat("envoye"); window.scrollTo(0, 0); }}
            onQualifs={() => setEtat("qualifs")}
            onPasMoi={async () => {
              const p = adaptateur?.proprio;
              const n = p ? await fileDe(p).nombre().catch(() => 0) : 0;
              if (n && !window.confirm(`${phraseRestantes(n)} Changer de personne quand même ? Elles restent sur ce téléphone.`)) return;
              if (p) await effacerLectures({ qui: p.qui });
              effacerFeuilles("t:");
              ecrireJeton(null); setJeton(null); setMoi(null); setFiche(null); setEtat("identite");
            }}
          />
        )}
        {pret && vue === "dispos" && sansLecture && <DemandeReseau titre="Mes dispos" />}
        {pret && vue === "dispos" && etat === "envoye" && moi && !sansLecture && (
          <Envoye moi={moi} onModifier={() => setEtat("dispos")} onQualifs={() => setEtat("qualifs")} />
        )}
        {pret && vue === "dispos" && etat === "qualifs" && moi && jeton && (
          <Qualifs
            moi={moi} jeton={jeton} onErreur={setErreur}
            onRetour={(m) => { setErreur(null); if (m) setMoi(m); setEtat(moi.envoye_le || moi.semaine.close ? "envoye" : "dispos"); }}
          />
        )}
        <p className={`mt-8 text-center text-xs text-su-second ${vue === "chantier" ? "hidden" : ""}`}>Vos informations restent chez Set Up et ne servent qu'au planning{venuPour || onglets ? " et aux heures" : ""}.</p>
      </div>
    </div>
  );
}

function Carte({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-su-filet bg-su-carte p-4 ${className}`}>{children}</section>;
}
function Titre({ children }: { children: React.ReactNode }) {
  return <h1 className="font-sora text-2xl font-semibold leading-tight">{children}</h1>;
}
function BoutonPrincipal(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-su-bleu px-5 text-base font-semibold text-su-carte transition-colors hover:bg-su-profond disabled:opacity-60 ${props.className ?? ""}`}
    />
  );
}
function Pastilles({ options, valeur, onChange, label }: {
  options: readonly { value: string; label: string }[]; valeur: string[]; onChange: (v: string[]) => void; label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = valeur.includes(o.value);
        return (
          <button
            key={o.value} type="button" aria-pressed={on}
            onClick={() => onChange(basculerQualif(valeur, o.value))}
            className={`min-h-[44px] rounded-full border px-4 text-sm font-medium ${on ? "border-su-bleu bg-su-bleu text-su-carte" : "border-su-filet bg-su-carte text-su-texte"}`}
          >{o.label}</button>
        );
      })}
    </div>
  );
}
function ChampsQualifs({ permis, setPermis, caces, setCaces, autre, setAutre }: {
  permis: string[]; setPermis: (v: string[]) => void; caces: string[]; setCaces: (v: string[]) => void;
  autre: string; setAutre: (v: string) => void;
}) {
  return (
    <>
      <div className="space-y-2">
        <p className="text-sm font-semibold">Permis <span className="font-normal text-su-second">· recommandé</span></p>
        <Pastilles label="Permis" options={PERMIS_OPTIONS} valeur={permis} onChange={setPermis} />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold">CACES <span className="font-normal text-su-second">· recommandé</span></p>
        <Pastilles label="CACES" options={CACES_OPTIONS} valeur={caces} onChange={setCaces} />
        <label className="block text-sm text-su-second">
          Autre
          <input
            value={autre} maxLength={60} onChange={(e) => setAutre(e.target.value)}
            placeholder="Ex. R485 gerbeur"
            className="mt-1 block min-h-[48px] w-full rounded-lg border border-su-filet bg-su-carte px-3 text-base text-su-texte"
          />
        </label>
      </div>
    </>
  );
}

function Identite({ semaine, pour, onOk, onErreur }: { semaine: Semaine | null; pour: "heures" | "planning" | null; onOk: (j: string) => void; onErreur: (m: string | null) => void }) {
  const [prenom, setPrenom] = useState("");
  const [nom, setNom] = useState("");
  const [tel, setTel] = useState("");
  const [permis, setPermis] = useState<string[]>([]);
  const [caces, setCaces] = useState<string[]>([]);
  const [autre, setAutre] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const telOk = normaliserTelephone(tel);
  const valide = prenom.trim() && nom.trim() && telOk;
  const champ = "mt-1 block min-h-[48px] w-full rounded-lg border border-su-filet bg-su-carte px-3 text-base text-su-texte";

  const envoyer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valide) { onErreur(telOk ? "Prénom et nom obligatoires." : "Numéro de portable invalide (06 ou 07, 10 chiffres)."); return; }
    setEnvoi(true);
    const { data, error } = await supabase.rpc("dispos_public_identifier", {
      _prenom: prenom, _nom: nom, _telephone: telOk!, _permis: permis, _caces: caces, _caces_autre: autre || undefined,
    });
    setEnvoi(false);
    if (error) { onErreur(messageErreur(error)); return; }
    if (erreurMetier(data)) { onErreur(erreurMetier(data)); return; }
    onOk((data as { jeton: string }).jeton);
  };

  return (
    <form onSubmit={envoyer} className="space-y-4">
      <Titre>{pour === "heures" ? "Vos heures, depuis ce téléphone" : pour ? "Votre planning, sur ce téléphone" : "Vos dispos pour les montages et démontages"}</Titre>
      {pour ? (
        <p className="text-su-second">Une seule fois : dites-nous qui vous êtes, avec le numéro que Set Up connaît.</p>
      ) : semaine && <p className="text-su-second">{libelleSemaine(semaine.debut)}</p>}
      <Carte className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-semibold">Prénom
            <input required autoComplete="given-name" value={prenom} maxLength={50} onChange={(e) => setPrenom(e.target.value)} className={champ} />
          </label>
          <label className="text-sm font-semibold">Nom
            <input required autoComplete="family-name" value={nom} maxLength={50} onChange={(e) => setNom(e.target.value)} className={champ} />
          </label>
        </div>
        <label className="block text-sm font-semibold">Téléphone portable
          <input
            required type="tel" inputMode="tel" autoComplete="tel" placeholder="06 12 34 56 78"
            value={tel} onChange={(e) => setTel(e.target.value)} className={champ}
            aria-invalid={tel.length > 0 && !telOk}
          />
          {tel.length >= 10 && !telOk && <span className="mt-1 block text-xs font-normal text-su-orange">Portable 06 ou 07, 10 chiffres.</span>}
        </label>
        <p className="text-xs text-su-second">
          {pour
            ? `Ce téléphone gardera votre nom en mémoire : la prochaine fois, ${pour === "heures" ? "vos heures s'ouvriront" : "votre planning s'ouvrira"} directement.`
            : "Ce téléphone gardera en mémoire votre nom, vos permis et CACES : la prochaine fois, vous reprendrez directement vos dispos."}
        </p>
        {!pour && <ChampsQualifs permis={permis} setPermis={setPermis} caces={caces} setCaces={setCaces} autre={autre} setAutre={setAutre} />}
      </Carte>
      <BoutonPrincipal type="submit" disabled={envoi}>{envoi && <Loader2 className="h-4 w-4 animate-spin" />}Continuer</BoutonPrincipal>
    </form>
  );
}

function MesDispos({ moi, jeton, onEnvoye, onErreur, onQualifs, onPasMoi, planning, bloque }: {
  planning: SemainePerso | null;
  /** Hors ligne : les dispos ne partent pas. */
  bloque: boolean;
  moi: Moi; jeton: string; onEnvoye: (m: Moi) => void; onErreur: (m: string | null) => void;
  onQualifs: () => void; onPasMoi: () => void;
}) {
  const dates = useMemo(() => joursSemaine(moi.semaine.debut), [moi.semaine.debut]);
  const depuis = (src: JourDispo[]) =>
    dates.map((d) => src.find((x) => x.jour === d) ?? { jour: d, journee: false, soiree: false, pas_dispo: false });
  const [jours, setJours] = useState<JourDispo[]>(() => depuis(moi.jours));
  const [note, setNote] = useState(moi.note ?? "");
  const [envoi, setEnvoi] = useState(false);
  const prevusDu = (d: string): PrevuPerso[] => {
    const j = planning?.jours.find((x) => x.jour === d);
    if (!j) return [];
    const lignes = j.lignes.filter((l) => l.affaire).map((l) => ({ ...l, sur: true }) as PrevuPerso);
    return lignes.length ? lignes : j.prevu.filter((p) => p.affaire);
  };
  const resume = resumeDispos(jours.filter((j) => prevusDu(j.jour).length === 0));

  const envoyer = async () => {
    setEnvoi(true);
    const { data, error } = await supabase.rpc("dispos_public_enregistrer", { _jeton: jeton, _jours: jours, _note: note });
    setEnvoi(false);
    if (error) { onErreur(messageErreur(error)); return; }
    if (erreurMetier(data)) { onErreur(erreurMetier(data)); return; }
    onEnvoye(data as unknown as Moi);
  };
  const btn = (on: boolean, noir = false) =>
    `min-h-[48px] flex-1 rounded-lg border text-sm font-semibold ${on ? (noir ? "border-su-texte bg-su-texte text-su-carte" : "border-su-bleu bg-su-bleu text-su-carte") : "border-su-filet bg-su-carte text-su-texte"}`;

  return (
    <div className="space-y-4">
      <div>
        <Titre>Bonjour {moi.prenom}</Titre>
        <button type="button" onClick={onPasMoi} className="mt-1 text-sm text-su-second underline">Ce n'est pas moi</button>
      </div>
      <p className="font-semibold">{libelleSemaine(moi.semaine.debut)}</p>
      <p className="text-sm font-semibold text-su-bleu">À remplir avant {libelleLimite(moi.semaine.heure_limite)}</p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button" className="min-h-[48px] rounded-lg border border-su-filet bg-su-carte px-3 text-sm font-medium"
          onClick={() => setJours(dates.map((d, i) => ({ jour: d, journee: i < 5, soiree: false, pas_dispo: false })))}
        >Lundi → vendredi, en journée</button>
        <button
          type="button" disabled={moi.precedente.length === 0}
          className="min-h-[48px] rounded-lg border border-su-filet bg-su-carte px-3 text-sm font-medium disabled:opacity-50"
          onClick={() => setJours(depuis(moi.precedente))}
        >Comme la semaine dernière</button>
      </div>
      {jours.map((j, i) => (
        <Carte key={j.jour} className="space-y-3 p-3">
          <div className="flex items-center justify-between">
            <span className="font-sora font-semibold">{libelleJour(j.jour)}</span>
            <span className="text-sm text-su-second">{prevusDu(j.jour).length ? "Déjà prévu" : libelleEtat(j)}</span>
          </div>
          {prevusDu(j.jour).map((p, k) => (
            <p key={k} className="text-[15px] font-medium text-su-profond">{p.affaire!.numero} {p.affaire!.nom}{p.debut ? ` · ${horaires(p.debut, p.fin, p.pause)}` : ""}</p>
          ))}
          <div className={prevusDu(j.jour).length ? "hidden" : "flex gap-2"}>
            {(["journee", "soiree"] as const).map((c) => (
              <button key={c} type="button" aria-pressed={j[c]} className={btn(j[c])}
                onClick={() => setJours((js) => js.map((x, k) => (k === i ? basculer(x, c) : x)))}
              >{c === "journee" ? "Journée" : "Soirée"}</button>
            ))}
            <button type="button" aria-pressed={j.pas_dispo} className={btn(j.pas_dispo, true)}
              onClick={() => setJours((js) => js.map((x, k) => (k === i ? basculer(x, "pas_dispo") : x)))}
            >Pas dispo</button>
          </div>
        </Carte>
      ))}
      <Carte>
        <label className="block text-sm font-semibold">Un mot pour les équipes (facultatif)
          <textarea value={note} maxLength={500} rows={3} onChange={(e) => setNote(e.target.value)}
            className="mt-2 block w-full rounded-lg border border-su-filet bg-su-carte p-3 text-base font-normal text-su-texte" />
        </label>
      </Carte>
      {planning && <p className="text-[15px] text-su-second">Un jour déjà prévu se remplira tout seul dans vos heures.</p>}
      <button type="button" onClick={onQualifs} className="text-sm text-su-bleu underline">Mes permis et CACES</button>
      <div className="fixed inset-x-0 bottom-0 border-t border-su-filet bg-su-carte px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto max-w-[560px] space-y-2">
          <p className="text-center text-sm text-su-second">{phraseResume(resume)}</p>
          <BoutonPrincipal onClick={envoyer} disabled={envoi || bloque}>{envoi && <Loader2 className="h-4 w-4 animate-spin" />}Envoyer mes dispos</BoutonPrincipal>
          {bloque && <p className="text-center text-sm text-su-second">Demande du réseau.</p>}
        </div>
      </div>
    </div>
  );
}

function Envoye({ moi, onModifier, onQualifs }: { moi: Moi; onModifier: () => void; onQualifs: () => void }) {
  const dates = joursSemaine(moi.semaine.debut);
  const close = moi.semaine.close;
  return (
    <div className="space-y-4">
      <Titre>{moi.envoye_le ? `Merci ${moi.prenom}` : `Bonjour ${moi.prenom}`}</Titre>
      <p className="font-semibold">{libelleSemaine(moi.semaine.debut)}</p>
      <Carte>
        <div className="grid grid-cols-7 gap-1 text-center">
          {dates.map((d, i) => (
            <div key={d}>
              <div className="text-xs text-su-second">{JOURS_COURT[i]}</div>
              <div className="mt-1 font-sora font-semibold tabular-nums">{recapCourt(moi.jours.find((x) => x.jour === d))}</div>
            </div>
          ))}
        </div>
      </Carte>
      {close ? (
        <p className="rounded-lg border border-su-filet bg-su-carte p-4 font-semibold">Les dispos sont closes, contactez l'équipe logistique.</p>
      ) : (
        <>
          <p className="text-su-second">L'équipe logistique vous confirme vos missions par la lettre de mission.</p>
          <p className="text-su-second">Un changement ? Rouvrez le même lien jusqu'à {libelleLimite(moi.semaine.heure_limite)}.</p>
          <BoutonPrincipal onClick={onModifier}>Modifier mes dispos</BoutonPrincipal>
        </>
      )}
      <button type="button" onClick={onQualifs} className="text-sm text-su-bleu underline">Mes permis et CACES</button>
    </div>
  );
}

function Qualifs({ moi, jeton, onRetour, onErreur }: {
  moi: Moi; jeton: string; onRetour: (m?: Moi) => void; onErreur: (m: string | null) => void;
}) {
  const [permis, setPermis] = useState(moi.permis);
  const [caces, setCaces] = useState(moi.caces);
  const [autre, setAutre] = useState(moi.caces_autre ?? "");
  const [envoi, setEnvoi] = useState(false);
  const enregistrer = async () => {
    setEnvoi(true);
    const { data, error } = await supabase.rpc("dispos_public_maj_qualifs", {
      _jeton: jeton, _permis: permis, _caces: caces, _caces_autre: autre || undefined,
    });
    setEnvoi(false);
    if (error) { onErreur(messageErreur(error)); return; }
    if (erreurMetier(data)) { onErreur(erreurMetier(data)); return; }
    onRetour(data as unknown as Moi);
  };
  return (
    <div className="space-y-4">
      <Titre>Mes permis et CACES</Titre>
      <Carte className="space-y-4">
        <ChampsQualifs permis={permis} setPermis={setPermis} caces={caces} setCaces={setCaces} autre={autre} setAutre={setAutre} />
      </Carte>
      <BoutonPrincipal onClick={enregistrer} disabled={envoi}>{envoi && <Loader2 className="h-4 w-4 animate-spin" />}Enregistrer</BoutonPrincipal>
      <button type="button" onClick={() => onRetour()} className="min-h-[48px] w-full text-sm text-su-second underline">Retour</button>
    </div>
  );
}
