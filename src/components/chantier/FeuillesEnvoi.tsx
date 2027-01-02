/** Prendre une photo, ou signaler un problème : gardé sur le téléphone d'abord, envoyé dès que possible. */
import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, X } from "lucide-react";
import { aujourdhuiParisIso, type AffaireRef } from "@/lib/heures-equipe";
import type { Note, Proprio } from "@/lib/hors-ligne/envois";
import { noterEnvoi, photosEnAttente, PHOTOS_MAX, TROP_DE_PHOTOS } from "@/lib/chantier/noter";
import { enJpeg, placePourUnePhoto, PLUS_DE_PLACE } from "@/lib/chantier/photo";
import {
  lienTel,
  MOMENTS,
  MOTIFS,
  type Contact,
  type Moment,
  type Motif,
} from "@/lib/chantier/types";
import { texteProbleme } from "@/lib/permanence/regles";

export type Etape = { id: string; libelle: string };
const FORME =
  "min-h-[48px] rounded-[10px] border px-3 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-su-bleu";
const BOUTON = `${FORME} border-su-filet bg-su-carte`;
/** Une seule couleur de fond à la fois : choisi ou non. */
const choix = (oui: boolean) => (oui ? `${FORME} border-su-bleu bg-su-bleu text-su-carte` : BOUTON);
const PRINCIPAL =
  "flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-su-bleu px-5 text-base font-semibold text-su-carte disabled:opacity-60";

export const direNote = (n: Note) =>
  n.etat === "envoye"
    ? "Envoyé."
    : n.etat === "garde"
      ? "Gardé sur ce téléphone, pas encore envoyé."
      : n.etat === "refus"
        ? n.raison
        : n.etat === "impossible"
          ? "Ce téléphone n'a pas pu le garder. Libère de la place puis réessaie."
          : "À vérifier dans la liste « à envoyer ».";

export function Feuille({
  titre,
  onFermer,
  children,
}: {
  titre: string;
  onFermer: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titre}
      className="fixed inset-0 z-50 overflow-y-auto bg-su-fond text-su-texte"
    >
      <div className="mx-auto max-w-[560px] space-y-3.5 px-4 pb-10 pt-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-sora text-xl font-semibold">{titre}</h2>
          <button
            type="button"
            aria-label="Fermer"
            className="flex h-12 w-12 items-center justify-center rounded-[10px] border border-su-filet bg-su-carte"
            onClick={onFermer}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** La place et le nombre en attente sont vérifiés avant d'ouvrir l'appareil photo. */
export function usePhoto(proprio: Proprio, tour: number) {
  const [bloque, setBloque] = useState<string | null>(null);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [travail, setTravail] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => {
    void (async () => {
      if (!(await placePourUnePhoto())) setBloque(PLUS_DE_PLACE);
      else if ((await photosEnAttente(proprio)) >= PHOTOS_MAX) setBloque(TROP_DE_PHOTOS);
      else setBloque(null);
    })();
  }, [proprio, tour]);
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.url)), [photo]);
  const prendre = async (f: File | undefined) => {
    if (!f) return;
    setTravail(true);
    setErreur(null);
    try {
      const blob = await enJpeg(f);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch {
      setErreur("Cette photo n'a pas pu être lue. Reprends-la.");
    } finally {
      setTravail(false);
    }
  };
  return { bloque, photo, setPhoto, travail, erreur, prendre };
}

export function ChoisirPhoto({ p, libelle }: { p: ReturnType<typeof usePhoto>; libelle: string }) {
  const champ = useRef<HTMLInputElement>(null);
  if (p.bloque)
    return (
      <p
        role="alert"
        className="rounded-xl border border-su-orange bg-su-carte px-4 py-3 text-[15px]"
      >
        {p.bloque}
      </p>
    );
  return (
    <div className="space-y-2">
      {p.photo && (
        <img
          src={p.photo.url}
          alt="La photo prise"
          className="max-h-[45vh] w-full rounded-xl object-contain"
        />
      )}
      <input
        ref={champ}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        aria-label="Appareil photo"
        onChange={(e) => {
          void p.prendre(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        className={`${BOUTON} flex w-full items-center justify-center gap-2`}
        disabled={p.travail}
        onClick={() => champ.current?.click()}
      >
        {p.travail ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
        {p.photo ? "Reprendre" : libelle}
      </button>
      {p.erreur && (
        <p role="alert" className="text-[15px] text-su-orange">
          {p.erreur}
        </p>
      )}
    </div>
  );
}

function ChoixEtape({
  etapes,
  valeur,
  onChange,
}: {
  etapes: Etape[];
  valeur: string;
  onChange: (v: string) => void;
}) {
  if (!etapes.length) return null;
  return (
    <label className="block text-[15px] font-semibold">
      Étape
      <select
        value={valeur}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 block min-h-[48px] w-full rounded-[10px] border border-su-filet bg-su-carte px-3 text-base font-normal"
      >
        <option value="">Tout le chantier</option>
        {etapes.map((e) => (
          <option key={e.id} value={e.id}>
            {e.libelle}
          </option>
        ))}
      </select>
    </label>
  );
}
function Mot({ valeur, onChange, obligatoire = false }: { valeur: string; onChange: (v: string) => void; obligatoire?: boolean }) {
  return (
    <label className="block text-[15px] font-semibold">
      {obligatoire ? "Un mot" : "Un mot (facultatif)"}
      <textarea
        value={valeur}
        maxLength={500}
        rows={3}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 block w-full rounded-[10px] border border-su-filet bg-su-carte p-3 text-base font-normal"
      />
    </label>
  );
}

type Commun = {
  proprio: Proprio;
  affaire: AffaireRef;
  etapes: Etape[];
  etapeDuJour: string;
  onFermer: () => void;
};

export function FeuillePhoto({ proprio, affaire, etapes, etapeDuJour, onFermer }: Commun) {
  const [tour, setTour] = useState(0);
  const p = usePhoto(proprio, tour);
  const [moment, setMoment] = useState<Moment>("pendant");
  const [etape, setEtape] = useState(etapeDuJour);
  const [mot, setMot] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [dit, setDit] = useState<string | null>(null);
  const envoyer = async () => {
    if (!p.photo) return;
    setEnvoi(true);
    const libelle = etapes.find((e) => e.id === etape)?.libelle;
    const n = await noterEnvoi(
      proprio,
      {
        genre: "photo",
        jour: aujourdhuiParisIso(),
        affaire,
        moment,
        texte: mot.trim(),
        fichier: "",
        pris_le: new Date().toISOString(),
        ...(etape ? { etape_id: etape } : {}),
        ...(libelle ? { libelle } : {}),
      },
      p.photo.blob,
    );
    setEnvoi(false);
    setDit(direNote(n));
    if (n.etat === "envoye" || n.etat === "garde") {
      p.setPhoto(null);
      setMot("");
      setTour((t) => t + 1);
    }
  };
  return (
    <Feuille titre="Prendre une photo" onFermer={onFermer}>
      {dit && (
        <p
          role="status"
          className="rounded-xl border border-su-bleu bg-su-carte px-4 py-3 text-[15px] font-medium"
        >
          {dit}
        </p>
      )}
      <ChoisirPhoto p={p} libelle={dit ? "Prendre une autre photo" : "Prendre la photo"} />
      {p.photo && (
        <>
          <div role="group" aria-label="Moment" className="grid grid-cols-3 gap-2">
            {MOMENTS.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={moment === m.id}
                className={choix(moment === m.id)}
                onClick={() => setMoment(m.id)}
              >
                {m.nom}
              </button>
            ))}
          </div>
          <ChoixEtape etapes={etapes} valeur={etape} onChange={setEtape} />
          <Mot valeur={mot} onChange={setMot} />
          <button
            type="button"
            className={PRINCIPAL}
            disabled={envoi}
            onClick={() => void envoyer()}
          >
            {envoi && <Loader2 className="h-4 w-4 animate-spin" />}
            Envoyer la photo
          </button>
        </>
      )}
    </Feuille>
  );
}

export function FeuilleProbleme({
  proprio,
  affaire,
  etapes,
  etapeDuJour,
  contact,
  motifDepart,
  ronde,
  onFermer,
}: Commun & {
  contact: Contact | null;
  motifDepart?: Motif;
  /** Un point de la ronde (lot 2.37) : le mot est demandé, et le point garde la clé du signalement. */
  ronde?: { point: string; motDepart?: string; surEnvoi: (cle: string, mot: string) => void };
}) {
  const p = usePhoto(proprio, 0);
  const [motif, setMotif] = useState<Motif | null>(motifDepart ?? null);
  const [appele, setAppele] = useState(false);
  const [etape, setEtape] = useState(etapeDuJour);
  const [mot, setMot] = useState(ronde?.motDepart ?? "");
  const [envoi, setEnvoi] = useState(false);
  const [dit, setDit] = useState<string | null>(null);
  const [fini, setFini] = useState(false);
  const envoyer = async () => {
    if (!motif) return;
    setEnvoi(true);
    const libelle = etapes.find((e) => e.id === etape)?.libelle;
    let cle = "";
    const n = await noterEnvoi(
      proprio,
      {
        genre: "probleme",
        jour: aujourdhuiParisIso(),
        affaire,
        motif,
        texte: ronde ? texteProbleme(ronde.point, mot.trim()) : mot.trim(),
        pris_le: new Date().toISOString(),
        ...(etape ? { etape_id: etape } : {}),
        ...(libelle ? { libelle } : {}),
      },
      p.photo?.blob ?? null,
      (c) => (cle = c),
    );
    setEnvoi(false);
    if (cle && (n.etat === "envoye" || n.etat === "garde")) ronde?.surEnvoi(cle, mot.trim());
    setDit(direNote(n));
    setFini(n.etat === "envoye" || n.etat === "garde");
  };
  // Un danger : appeler d'abord.
  if (motif === "danger" && !appele)
    return (
      <Feuille titre="Un danger" onFermer={onFermer}>
        <p
          role="alert"
          className="rounded-xl border-2 border-su-orange bg-su-carte px-4 py-4 text-lg font-semibold"
        >
          Appelle ton chef. Ce message ne remplace pas un appel.
        </p>
        {contact?.tel && (
          <a href={lienTel(contact.tel)} className={`${BOUTON} flex items-center justify-center`}>
            Appeler {contact.nom ?? "le contact sur place"}
          </a>
        )}
        <button type="button" className={PRINCIPAL} onClick={() => setAppele(true)}>
          Continuer le message
        </button>
      </Feuille>
    );
  return (
    <Feuille titre={ronde ? `Problème : ${ronde.point}` : "Signaler un problème"} onFermer={onFermer}>
      {dit && (
        <p
          role="status"
          className="rounded-xl border border-su-bleu bg-su-carte px-4 py-3 text-[15px] font-medium"
        >
          {dit}
        </p>
      )}
      {fini ? (
        <button type="button" className={PRINCIPAL} onClick={onFermer}>
          Revenir {ronde ? "à la ronde" : "au chantier"}
        </button>
      ) : (
        <>
          <div role="group" aria-label="Motif" className="grid grid-cols-1 gap-2">
            {MOTIFS.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={motif === m.id}
                className={`${choix(motif === m.id)} text-left`}
                onClick={() => setMotif(m.id)}
              >
                {m.nom}
              </button>
            ))}
          </div>
          <ChoixEtape etapes={etapes} valeur={etape} onChange={setEtape} />
          <Mot valeur={mot} onChange={setMot} obligatoire={!!ronde} />
          <ChoisirPhoto p={p} libelle="Ajouter une photo (facultatif)" />
          <button
            type="button"
            className={PRINCIPAL}
            disabled={!motif || envoi || (!!ronde && !mot.trim())}
            onClick={() => void envoyer()}
          >
            {envoi && <Loader2 className="h-4 w-4 animate-spin" />}
            Envoyer le problème
          </button>
        </>
      )}
    </Feuille>
  );
}
