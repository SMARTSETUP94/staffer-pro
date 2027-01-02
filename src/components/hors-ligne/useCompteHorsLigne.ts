/** L'interrupteur pour le compte connecté, sa file d'envoi, et ce qu'il faut garder pour rouvrir sans réseau. */
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { adaptateurCompte } from "@/components/heures/adaptateurs-heures";
import { adaptateurHorsLigne } from "@/lib/hors-ligne/adaptateur";
import { compteGarde, lireOuverture, majCompte } from "@/lib/hors-ligne/etat";
import type { Proprio } from "@/lib/hors-ligne/envois";
import { accesCompte } from "@/lib/chantier/acces";
import { preparerProches } from "@/lib/chantier/proches";

const lus = new Map<string, Promise<boolean>>();
/** Une seule lecture par compte et par ouverture de page ; relue au retour du réseau. */
export function ouverturePour(uid: string): Promise<boolean> {
  let p = lus.get(uid);
  if (!p) lus.set(uid, (p = lireOuverture(uid)));
  return p;
}
export const oublierOuvertures = () => lus.clear();

/** La personne du compte : son prénom tel que Staffing l'a rendu, jamais un morceau d'adresse ("" : inconnu). */
export function proprioCompte(uid: string): Proprio {
  return {
    qui: `c:${uid}`,
    get nom() {
      return compteGarde(uid)?.nom ?? "";
    },
    set nom(prenom: string) {
      if (prenom && prenom !== compteGarde(uid)?.nom) majCompte(uid, { nom: prenom });
    },
  };
}

export function useCompteHorsLigne(): { ouvert: boolean | null; proprio: Proprio | null } {
  const { user, roles, passwordSetDone, passwordSetAt, profileCompleted, rolesLoaded } = useAuth();
  const uid = user?.id;
  const [ouvert, setOuvert] = useState<boolean | null>(null);

  useEffect(() => {
    if (!uid) return;
    let annule = false;
    const lire = () => void ouverturePour(uid).then((o) => !annule && setOuvert(o));
    const reseau = () => {
      lus.delete(uid);
      lire();
    };
    lire();
    window.addEventListener("online", reseau);
    return () => {
      annule = true;
      window.removeEventListener("online", reseau);
    };
  }, [uid]);

  // Ouvert : le dernier état lu de ce compte se garde, pour ces pages sans réseau.
  useEffect(() => {
    if (!uid || ouvert !== true || !rolesLoaded || !roles.length) return;
    majCompte(uid, {
      ouvert: true,
      roles: roles.map((role) => ({ role, status: null })),
      profil: { passwordSetDone: passwordSetDone === true, passwordSetAt, profileCompleted },
    });
  }, [uid, ouvert, rolesLoaded, roles, passwordSetDone, passwordSetAt, profileCompleted]);

  const proprio = useMemo(() => (uid ? proprioCompte(uid) : null), [uid]);
  return { ouvert, proprio };
}

/** L'adaptateur « compte » avec sa copie sur le téléphone ; interrupteur fermé, les appels passent tels quels. */
export function useAdaptateurCompte() {
  const { user } = useAuth();
  const { ouvert, proprio } = useCompteHorsLigne();
  const uid = user?.id ?? "";
  // « Mon chantier » : seulement quand la base l'annonce avec l'interrupteur ouvert.
  const chantier = ouvert === true && compteGarde(uid)?.chantier === true;
  const acces = useMemo(() => (chantier ? accesCompte(uid) : null), [chantier, uid]);
  const adaptateur = useMemo(() => {
    const base = adaptateurCompte(uid);
    return proprio
      ? adaptateurHorsLigne(base, proprio, () => ouverturePour(uid), acces ? () => preparerProches(acces) : undefined)
      : base;
  }, [uid, proprio, acces]);
  return { adaptateur, ouvert, proprio, acces };
}
