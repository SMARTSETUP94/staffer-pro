/**
 * Sur les pages gardées : où on en est. Bandeau « Hors ligne », compteur des saisies à envoyer et leur liste.
 * Interrupteur fermé et rien en attente : n'affiche rien, n'inscrit rien.
 */
import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { abonnerLecture, lectureCourante, signalerRetrait, type Lecture } from "@/lib/hors-ligne/bulletin";
import { effacerLectures, DUREE_LECTURES } from "@/lib/hors-ligne/coffre";
import {
  abonner,
  fileDe,
  peutEnvoyer,
  signaler,
  synchroniser,
  tousLesEnvois,
  TRENTE_JOURS,
  type ElementEnvoi,
  type FileDUnePersonne,
  type Proprio,
} from "@/lib/hors-ligne/envois";
import { desinscrire, installer, poserManifeste } from "@/lib/hors-ligne/installation";
import { compteGarde, jamaisOuvert } from "@/lib/hors-ligne/etat";
import { lireJeton } from "@/lib/hors-ligne/jeton";
import { cleCompte, cleTelephone } from "@/components/heures/adaptateurs-heures";
import { duree, heureTexte, horaires, jourLong, nomCode, calculHeures } from "@/lib/heures-equipe";
import { contenuPermanence } from "@/lib/permanence/envoi";
import { useSansReseau } from "./useSansReseau";
import { estChantier, ramasser, type DonneesChantier } from "@/lib/chantier/envois";
import { phraseCoche } from "@/lib/etape/envoi";
import { nomMoment, nomMotif } from "@/lib/chantier/types";

export const heureDe = (iso: string | number) =>
  heureTexte(
    new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).format(new Date(iso)),
  );

/** Le nom sous lequel « Mes heures » range les brouillons de cette personne. */
const brouillonsDe = (qui: string) =>
  qui.startsWith("c:") ? cleCompte(qui.slice(2)) : cleTelephone(lireJeton() ?? "");

const QUOI = { planning: "planning lu", heures: "heures lues", journée: "journée lue" } as const;

export function HorsLigne({
  ouvert,
  proprio,
  page,
  onCorriger,
}: {
  /** null : pas encore lu. false : fermé. */
  ouvert: boolean | null;
  proprio: Proprio | null;
  page: "telephone" | "compte";
  /** « Corriger » une saisie refusée. */
  onCorriger?: (x: ElementEnvoi) => void;
}) {
  const sansReseau = useSansReseau();
  const [lecture, setLecture] = useState<Lecture>(lectureCourante);
  const [files, setFiles] = useState<FileDUnePersonne[]>([]);
  const [bloques, setBloques] = useState<string[]>([]);
  const [liste, setListe] = useState(false);

  useEffect(() => abonnerLecture(setLecture), []);
  const relire = useCallback(async () => {
    if (jamaisOuvert()) return;
    const tout = await tousLesEnvois();
    setFiles(tout);
    const autres: string[] = [];
    for (const f of tout)
      if (f.qui !== proprio?.qui && !(await peutEnvoyer(f.qui)))
        // "" : prénom inconnu, la phrase se passe de nom.
        autres.push((f.qui.startsWith("c:") && compteGarde(f.qui.slice(2))?.nom) || f.nom);
    setBloques([...new Set(autres)]);
  }, [proprio?.qui]);

  useEffect(() => {
    void relire();
    return abonner(() => void relire());
  }, [relire]);

  // Tout part au retour du réseau, à l'ouverture et au retour sur la page.
  useEffect(() => {
    const partir = () => {
      if (!jamaisOuvert()) void synchroniser();
    };
    const reseau = () => {
      if (!jamaisOuvert()) void synchroniser({ maintenant: true });
    };
    const visible = () => {
      if (document.visibilityState === "visible") partir();
    };
    partir();
    window.addEventListener("online", reseau);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("online", reseau);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [proprio?.qui]);

  useEffect(() => {
    if (ouvert !== true) return;
    const retirer = poserManifeste(page);
    void installer().catch(() => undefined);
    // Les lectures de plus de sept jours, et celles d'un autre compte, s'effacent.
    void effacerLectures({ avant: Date.now() - DUREE_LECTURES });
    if (proprio?.qui.startsWith("c:")) void effacerLectures({ sauf: proprio.qui });
    return retirer;
  }, [ouvert, page, proprio?.qui]);

  // Refermé : les envois partent d'abord, puis le service worker et les copies s'en vont.
  useEffect(() => {
    if (ouvert !== false || sansReseau || jamaisOuvert()) return;
    let annule = false;
    void synchroniser({ maintenant: true })
      .catch(() => undefined)
      .then(async () => {
        if (annule) return;
        await desinscrire();
        await effacerLectures();
      });
    return () => {
      annule = true;
    };
  }, [ouvert, sansReseau]);

  const miennes = files.find((f) => f.qui === proprio?.qui)?.elements ?? [];
  const n = miennes.length;
  const enLecture = lecture && (ouvert === true || n > 0) ? lecture : null;
  const horsLigne = ouvert === true && (sansReseau || !!enLecture);
  if (!horsLigne && !n && !bloques.length) return null;

  return (
    <div className="mb-4 space-y-2 text-su-texte" data-testid="hors-ligne">
      {horsLigne && (
        <p role="status" className="rounded-xl bg-su-texte px-4 py-2.5 text-[15px] font-semibold text-su-carte">
          Hors ligne{enLecture ? `, ${QUOI[enLecture.quoi]} à ${heureDe(enLecture.le)}` : ""}
        </p>
      )}
      {bloques.map((nom) => (
        <p key={nom} className="rounded-xl border border-su-orange bg-su-carte px-4 py-3 text-[15px]">
          {nom
            ? `Des saisies de ${nom} attendent. ${nom} doit se reconnecter.`
            : "Des saisies attendent sur ce téléphone. La personne qui les a notées doit se reconnecter."}
        </p>
      ))}
      {n > 0 && (
        <button
          type="button"
          aria-expanded={liste}
          onClick={() => setListe((v) => !v)}
          className={`min-h-[48px] w-full rounded-xl border-2 bg-su-carte px-4 text-left text-[15px] font-semibold ${miennes.some((x) => x.etat !== "attente" && x.etat !== "envoi") || miennes.some((x) => Date.now() - x.le > TRENTE_JOURS) ? "border-su-orange text-su-orange" : "border-su-bleu text-su-profond"}`}
        >
          {n > 1 ? `${n} saisies à envoyer` : "1 saisie à envoyer"}
        </button>
      )}
      {n > 0 && liste && proprio && (
        <section aria-label="Saisies à envoyer" className="space-y-2.5 rounded-xl border border-su-filet bg-su-carte p-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">À envoyer</h2>
            <button type="button" aria-label="Fermer la liste" className="flex h-11 w-11 items-center justify-center" onClick={() => setListe(false)}>
              <X className="h-5 w-5" />
            </button>
          </div>
          {miennes.map((x) => (
            <Saisie
              key={x.cle}
              x={x}
              onChoisir={async (mienne) => {
                await fileDe(proprio).choisir(x.cle, mienne);
                if (!mienne && (x.donnees.genre === "moi" || x.donnees.genre === "equipe")) signalerRetrait(x.donnees.genre, x.donnees.jour, brouillonsDe(proprio.qui));
                signaler();
                void synchroniser({ maintenant: true });
              }}
              onAbandonner={async () => {
                await fileDe(proprio).abandonner(x.cle);
                if (x.donnees.genre === "moi" || x.donnees.genre === "equipe") signalerRetrait(x.donnees.genre, x.donnees.jour, brouillonsDe(proprio.qui));
                else if (estChantier(x.donnees) || x.donnees.genre === "permanence") await ramasser(proprio.qui, 0);
                signaler();
                void synchroniser({ maintenant: true });
              }}
              {...(onCorriger && !estChantier(x.donnees) && x.donnees.genre !== "vu" && x.donnees.genre !== "coche" && x.donnees.genre !== "permanence"
                ? {
                    onCorriger: () => {
                      setListe(false);
                      onCorriger(x);
                    },
                  }
                : {})}
            />
          ))}
          {miennes.some((x) => x.etat === "attente" || x.etat === "envoi") && (
            <p className="text-sm text-su-second">Rouvre Staffing quand le réseau revient.</p>
          )}
        </section>
      )}
    </div>
  );
}

const BOUTON = "min-h-[48px] flex-1 rounded-[10px] border px-3 text-[15px] font-semibold";

function contenuChantier(d: DonneesChantier): string[] {
  if (d.genre === "etape") return [`${d.libelle} : fait à ${heureDe(d.fait_le)}`];
  const tete = d.genre === "photo" ? ["Photo", nomMoment(d.moment)].filter(Boolean).join(", ") : `Problème : ${nomMotif(d.motif)}`;
  return [tete, d.libelle ?? "", d.texte, d.genre === "probleme" && d.fichier ? "Avec une photo" : ""].filter(Boolean);
}
const STATUTS: Record<string, string> = { propose: "à confirmer", valide: "à faire", fait: "faite", annule: "annulée" };
const etapeLeur = (e: { statut?: string; debut?: string; fin?: string; du?: string }) =>
  [STATUTS[e.statut ?? ""] ? `Étape ${STATUTS[e.statut ?? ""]}` : "Étape changée", e.du ? jourLong(e.du) : "", e.debut ? `${heureTexte(e.debut)}${e.fin ? ` à ${heureTexte(e.fin)}` : ""}` : ""]
    .filter(Boolean)
    .join(", ");

/** « 6101 Plateau, 8 h à 17 h » : ce que la saisie contient. */
function contenu(x: ElementEnvoi): string[] {
  const d = x.donnees;
  if (estChantier(d)) return contenuChantier(d);
  if (d.genre === "vu") return ["« J'ai vu » sur mon planning"];
  if (d.genre === "coche") return [`À emporter, ${d.libelle}`, d.nom, phraseCoche(d)];
  if (d.genre === "permanence") return contenuPermanence(d);
  if (d.genre === "moi")
    return d.brouillon.lignes
      .filter((l) => l.code !== "absent")
      .map((l) => [l.affaire ? `${l.affaire.numero} ${l.affaire.nom}` : nomCode(l.code), horaires(l.debut, l.fin, l.pause)].filter(Boolean).join(", "));
  return d.voulu
    .filter((v) => v.saisie.on)
    .map((v) => {
      const c = calculHeures(v.saisie.debut, v.saisie.fin, v.saisie.pause);
      return [v.titre, horaires(v.saisie.debut, v.saisie.fin, v.saisie.pause), c.total ? duree(c.total) : ""].filter(Boolean).join(", ");
    });
}

function Saisie({
  x,
  onChoisir,
  onAbandonner,
  onCorriger,
}: {
  x: ElementEnvoi;
  onChoisir: (mienne: boolean) => Promise<void>;
  onAbandonner: () => Promise<void>;
  onCorriger?: () => void;
}) {
  const d = x.donnees;
  const vieux = Date.now() - x.le > TRENTE_JOURS;
  const titre = estChantier(d) || d.genre === "coche" || d.genre === "permanence"
    ? `${d.affaire.numero} ${d.affaire.nom}`
    : d.genre === "equipe"
      ? `${d.personne}, ${jourLong(d.jour)}`
      : d.genre === "vu"
        ? "Mon planning"
      : jourLong(d.jour);
  const leur = x.leur;
  return (
    <article aria-label={titre} className={`space-y-1.5 rounded-lg border p-3 ${vieux ? "border-su-orange" : "border-su-filet"}`}>
      <strong className="block text-[15px]">{titre}</strong>
      {x.etat !== "conflit" &&
        contenu(x).map((t, i) => (
          <span key={i} className="block break-words text-[15px] text-su-second">
            {t}
          </span>
        ))}
      {x.etat === "attente" && !x.essais && <p className="text-[15px] font-medium">Gardé sur ce téléphone, pas encore envoyé</p>}
      {(x.etat === "envoi" || (x.etat === "attente" && x.essais > 0)) && (
        <p className="text-[15px] font-medium">Envoi non confirmé, il repartira</p>
      )}
      {vieux && <p className="text-[15px] font-semibold text-su-orange">Montre-la à ton chef</p>}
      {x.etat === "refuse" && (
        <>
          <p role="alert" className="text-[15px] font-medium text-su-orange">
            {x.raison}
          </p>
          <div className="flex gap-2">
            {onCorriger && (
              <button type="button" className={`${BOUTON} border-su-bleu text-su-profond`} onClick={onCorriger}>
                Corriger
              </button>
            )}
            <button type="button" className={`${BOUTON} border-su-filet`} onClick={() => void onAbandonner()}>
              Abandonner
            </button>
          </div>
        </>
      )}
      {x.etat === "conflit" && leur && (
        <>
          <p role="alert" className="text-[15px] font-medium text-su-orange">
            {d.genre === "etape" ? "Quelqu'un a changé cette étape." : "Quelqu'un a changé cette journée."}
          </p>
          <div className="rounded-lg bg-su-fond px-3 py-2 text-[15px]">
            <strong className="block">La tienne, notée à {heureDe(x.le)}</strong>
            {contenu(x).map((t, i) => (
              <span key={i} className="block break-words">
                {t}
              </span>
            ))}
          </div>
          <div className="rounded-lg bg-su-fond px-3 py-2 text-[15px]">
            <strong className="block">
              Celle de {leur.par ?? "Staffing"}
              {leur.le ? `, à ${heureDe(leur.le)}` : ""}
            </strong>
            {leur.etape ? (
              <span className="block">{etapeLeur(leur.etape)}</span>
            ) : leur.lignes.length ? (
              leur.lignes.map((l, i) => (
                <span key={i} className="block break-words">
                  {[l.affaire ? `${l.affaire.numero} ${l.affaire.nom}` : nomCode(l.code), horaires(l.debut, l.fin, l.pause)]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              ))
            ) : (
              <span className="block">Aucune heure</span>
            )}
          </div>
          <div className="flex gap-2">
            <button type="button" className={`${BOUTON} border-su-bleu bg-su-bleu text-su-carte`} onClick={() => void onChoisir(true)}>
              Garder la mienne
            </button>
            <button type="button" className={`${BOUTON} border-su-filet`} onClick={() => void onChoisir(false)}>
              Garder la sienne
            </button>
          </div>
        </>
      )}
    </article>
  );
}

/** Ce qui demande du réseau : grisé, avec la raison écrite dessous. */
export function DemandeReseau({ titre }: { titre: string }) {
  return (
    <section aria-label={titre} aria-disabled="true" className="rounded-xl border border-su-filet bg-su-vide px-4 py-3.5 text-su-second">
      <strong className="block font-semibold">{titre}</strong>
      <span className="block text-sm">Demande du réseau.</span>
    </section>
  );
}
