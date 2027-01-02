/**
 * Le carnet sur la tablette Peinture. Une seule question au chargement ; si la base ne le connaît pas, rien de plus n'est
 * demandé et l'écran ne change pas. Ce qui n'a pas pu partir (réseau coupé) est gardé ici et renvoyé.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { caSecheEcran, chercherCarnetEcran, couleursCarnetEcran, echantillonFaitEcran, enregistrerFicheEcran, envoyerPhotoEcran, lireTeintesEcran, servirFicheEcran } from "@/lib/carnet/ecran.functions";
import { formulairePhoto, reserveNavigateur, viderAttente, type Envoi, type Reserve } from "@/lib/carnet/attente";
import type { EcranTeintes, Saisie } from "@/lib/carnet/regles";
import type { SourceCarnet } from "@/components/carnet/source";

const RELECTURE_MS = 10_000;
/** La réponse du serveur à une photo : un refus ou « partie ». */
const nette = (r: { refus?: string; ok?: boolean }): { refus: string } | { ok: true } => (r.refus ? { refus: r.refus } : { ok: true });
let reservePartagee: Reserve | null = null;
const reserve = () => (reservePartagee ??= reserveNavigateur());

export type CarnetTablette = {
  source: SourceCarnet;
  etat: EcranTeintes | null;
  enAttente: number;
  fait: (echantillonId: string) => Promise<void>;
  photoEchantillon: (echantillonId: string, photo: Blob) => Promise<void>;
  servir: (teinte: string, cle: string) => Promise<void>;
  /** Une fiche est en cours de saisie : l'écran ne se referme pas tout seul. */
  saisie: (ouverte: boolean) => void;
  dire: (message: string, erreur: boolean) => void;
  seche: () => ReturnType<typeof caSecheEcran>;
  cleSeche: readonly unknown[];
};

export function useCarnetEcran({ poste, piece, actif, coches, prenom, dire, onSaisie }: {
  poste: string | undefined; piece: string | null; actif: boolean;
  /** Les étapes cochées lues en base : quand elles changent, le séchage est relu. */
  coches: string; prenom: string | null; dire: (message: string, erreur: boolean) => void; onSaisie: (ouverte: boolean) => void;
}): CarnetTablette | null {
  const qc = useQueryClient();
  const lire = useServerFn(lireTeintesEcran), chercher = useServerFn(chercherCarnetEcran), couleurs = useServerFn(couleursCarnetEcran);
  const ecrire = useServerFn(enregistrerFicheEcran), photo = useServerFn(envoyerPhotoEcran), fait = useServerFn(echantillonFaitEcran);
  const servir = useServerFn(servirFicheEcran), seche = useServerFn(caSecheEcran);
  const base = useMemo(() => ["atelier-carnet", poste] as const, [poste]);
  const sonde = useQuery({ queryKey: [...base, "sonde"], enabled: actif && Boolean(poste), retry: false, staleTime: Infinity, queryFn: () => lire({ data: { piece: null } }) });
  const pret = actif && Boolean(sonde.data);
  const cle = [...base, "piece", piece] as const;
  const etat = useQuery({ queryKey: cle, enabled: pret && Boolean(piece), retry: false, refetchInterval: RELECTURE_MS, queryFn: () => lire({ data: { piece } }) });
  useEffect(() => { if (pret && piece) void qc.invalidateQueries({ queryKey: cle }); }, [coches]);

  const qui = useRef(prenom); qui.current = prenom;
  const [enAttente, setEnAttente] = useState(0);
  const direRef = useRef(dire); direRef.current = dire;
  const vidage = useRef(false);
  const poster = {
    enregistrer: async (a: NonNullable<Envoi["fiche"]> & { prenom: string }) => {
      const r = await ecrire({ data: a });
      if ("refus" in r) return r;
      if (r.conflit) return { refus: "Une fiche a été corrigée entre-temps : la correction gardée sur la tablette n’est pas appliquée." };
      return r;
    },
    photo: async (f: FormData) => nette(await photo({ data: f })),
  };
  const vider = useRef(async () => {});
  vider.current = async () => {
    if (vidage.current) return;
    vidage.current = true;
    try {
      const r = await viderAttente(reserve(), poster);
      setEnAttente(r.restants);
      if (r.refus.length) direRef.current(r.refus[0]!, true);
      if (r.partis) { direRef.current(r.partis > 1 ? `${r.partis} envois gardés sont partis.` : "L’envoi gardé est parti.", false); void qc.invalidateQueries({ queryKey: base }); }
    } finally { vidage.current = false; }
  };
  useEffect(() => {
    if (!pret) return;
    void vider.current();
    const t = setInterval(() => { void vider.current(); }, 20_000);
    const retour = () => { void vider.current(); };
    window.addEventListener("online", retour);
    return () => { clearInterval(t); window.removeEventListener("online", retour); };
  }, [pret]);

  async function garder(e: Envoi) { await reserve().garder(e); setEnAttente((await reserve().lister()).length); }

  if (!pret) return null;
  /** Une photo : envoyée tout de suite, gardée si le réseau manque. */
  async function envoyerPhoto(cible: { teinte: string | null; echantillon: string | null }, blob: Blob) {
    const e = { id: crypto.randomUUID(), ...cible, prenom: qui.current ?? "" };
    try { return nette(await photo({ data: formulairePhoto(e, blob) })); }
    catch { await garder({ ...e, cree: Date.now(), photo: blob }); return { attente: true as const }; }
  }
  const source: SourceCarnet = {
    cle: base,
    grand: true,
    chercher: (q, debut) => chercher({ data: { q, debut } }),
    couleurs: () => couleurs(),
    photo: async (id) => `/api/public/atelier/carnet-photo?photo=${id}`,
    enregistrer: async ({ teinte, version, fiche, photo: blob, cle: teinteCle }) => {
      const envoi = { piece, operation: crypto.randomUUID(), teinte, version, fiche: fiche as Saisie, cle: teinteCle };
      const prenomEnvoi = qui.current ?? "";
      let r;
      try { r = await ecrire({ data: { ...envoi, prenom: prenomEnvoi } }); }
      catch { await garder({ id: crypto.randomUUID(), cree: Date.now(), prenom: prenomEnvoi, teinte: null, echantillon: null, fiche: envoi, photo: blob }); return { attente: true }; }
      if ("refus" in r) return r;
      if (r.conflit || !blob) return r;
      const p = await envoyerPhoto({ teinte: r.ligne.id, echantillon: null }, blob);
      return { ...r, photo: "ok" in p ? "partie" : "attente" in p ? "en_attente" : "refusee", ...("refus" in p ? { refusPhoto: p.refus } : {}) };
    },
    ajouterPhoto: async (f, blob) => envoyerPhoto({ teinte: f.id, echantillon: null }, blob),
  };
  return {
    source,
    etat: piece ? (etat.data ?? null) : null,
    enAttente,
    dire,
    saisie: onSaisie,
    seche: () => seche(),
    cleSeche: [...base, "seche"],
    fait: async (id) => {
      try {
        const r = await fait({ data: { id, prenom: qui.current ?? "" } });
        if ("refus" in r) dire(r.refus, true); else dire("Échantillon noté « Fait ».", false);
      } catch { dire("Non enregistré. Touchez « Fait » à nouveau.", true); }
      await qc.invalidateQueries({ queryKey: base });
    },
    photoEchantillon: async (id, blob) => {
      const r = await envoyerPhoto({ teinte: null, echantillon: id }, blob);
      if ("refus" in r) dire(r.refus, true); else if ("attente" in r) dire("Pas de réseau : la photo partira toute seule.", false); else dire("Photo de l’échantillon enregistrée.", false);
      await qc.invalidateQueries({ queryKey: base });
    },
    servir: async (teinte, teinteCle) => {
      if (!piece) return;
      try {
        const r = await servir({ data: { piece, teinte, cle: teinteCle, prenom: qui.current ?? "" } });
        if ("refus" in r) dire(r.refus, true); else dire("Noté : cette teinte sert sur ce chantier.", false);
      } catch { dire("Non enregistré. Réessayez.", true); }
      await qc.invalidateQueries({ queryKey: base });
    },
  };
}
