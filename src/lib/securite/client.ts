/**
 * Les appels de l'écran. Pour un compte, rien n'est appelé tant que le droit « securite.urgence » n'existe pas (SQL non
 * appliqué). Un téléphone et un écran d'atelier, qui n'ont pas de droits à lire, posent la question une fois à
 * l'ouverture : la fonction absente, ils ne la reposent pas.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useCapabilitiesSet } from "@/hooks/use-capability";
import { lireEcranUrgence, signalerDepuisEcran } from "./securite.functions";
import { faireSuivre, garderFeuille, lireEnvoi, lireFeuille, preparerEnvoi, type Envoi, type Reponse } from "./garde";
import type { Lieu, Urgence } from "./regles";

type Rpc = (n: string, a?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
const appeler: Rpc = (n, a) => (supabase.rpc as unknown as Rpc).call(supabase, n, a);
export const ABSENT = "PGRST202";

export async function rpcSecurite<T>(nom: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await appeler(nom, args);
  if (error) {
    if (/fetch|network|load failed/i.test(error.message)) throw Object.assign(new Error("Pas de réseau : rien n'est parti. Réessayez."), { reseau: true });
    throw Object.assign(new Error(error.message), { code: error.code });
  }
  const r = data as { refus?: string } | null;
  if (r && typeof r === "object" && typeof r.refus === "string") throw new Error(r.refus);
  return data as T;
}

export function useSecuriteEnPlace() {
  return useCapabilitiesSet().data.has("securite.urgence");
}
/** Ce que ce compte peut faire : un appel par session, aucun si rien n'est en place. */
export function useSecuriteMoi() {
  const actif = useSecuriteEnPlace();
  return useQuery({ queryKey: ["securite", "moi"], queryFn: () => rpcSecurite<{ regler: boolean; controles: boolean }>("securite_moi"), enabled: actif, staleTime: Infinity, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false });
}
export const useSecurite = <T,>(cle: readonly unknown[], nom: string, args?: Record<string, unknown>, actif = true) =>
  useQuery({ queryKey: ["securite", ...cle], queryFn: () => rpcSecurite<T>(nom, args), enabled: actif, staleTime: 15_000, retry: false, refetchOnWindowFocus: false });
export const useRafraichirSecurite = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["securite"], predicate: (q) => q.queryKey[1] !== "moi" });
};

export type Source =
  | { genre: "compte"; qui: string }
  | { genre: "telephone"; qui: string; jeton: string }
  | { genre: "ecran"; qui: string };

/**
 * La feuille « En cas d'accident » : d'abord ce que l'appareil garde, puis la base quand il y a du réseau.
 * « enPlace » : la base a répondu, la sécurité existe (même si la RH n'a encore rien écrit).
 */
export function useFeuilleUrgence(source: Source | null, enPlace = false): { feuille: Urgence | null; enPlace: boolean } {
  // « enPlace » vient du compte (ses droits) ; un téléphone et un écran, sans compte, n'en lisent aucun.
  const lireEcran = useServerFn(lireEcranUrgence);
  const [u, setU] = useState<Urgence | null>(null);
  const [repondu, setRepondu] = useState(false);
  const qui = source?.qui ?? null, genre = source?.genre, jeton = source?.genre === "telephone" ? source.jeton : null;
  useEffect(() => {
    if (!qui || !genre) return setU(null);
    const garde = lireFeuille(qui);
    setU(garde);
    // Un compte sans le droit et sans rien de gardé : la base ne connaît pas encore la sécurité, on ne lui demande rien.
    if (genre === "compte" && !enPlace && !garde) return;
    let vivant = true, absent = false;
    const lire = async () => {
      if (absent || document.visibilityState === "hidden") return;
      try {
        const lu = genre === "ecran" ? await lireEcran()
          : genre === "telephone" ? await rpcSecurite<Urgence>("securite_public_urgence", { _jeton: jeton })
          : await rpcSecurite<Urgence>("securite_urgence");
        if (!vivant) return;
        if (!lu) absent = true;
        else setRepondu(true);
        const feuille = lu ?? { pret: false };
        garderFeuille(qui, feuille);
        setU(feuille.pret && !feuille.refuse ? feuille : null);
      } catch (e) {
        // La fonction n'existe pas : rien à garder, plus rien à demander. Sinon (pas de réseau) la copie reste.
        if ((e as { code?: string }).code === ABSENT) {
          absent = true;
          garderFeuille(qui, { pret: false });
          if (vivant) setU(null);
        }
      }
    };
    void lire();
    const relire = () => void lire();
    const t = setInterval(relire, 10 * 60_000);
    window.addEventListener("online", relire);
    document.addEventListener("visibilitychange", relire);
    return () => {
      vivant = false;
      clearInterval(t);
      window.removeEventListener("online", relire);
      document.removeEventListener("visibilitychange", relire);
    };
  }, [qui, genre, jeton, enPlace]);
  return { feuille: u, enPlace: repondu };
}

/** « Prévenir la direction et la RH » : un envoi, qui attend le réseau s'il le faut. */
export function useSignalement(source: Source | null) {
  const depuisEcran = useServerFn(signalerDepuisEcran);
  const [envoi, setEnvoi] = useState<Envoi | null>(null);
  const [enCours, setEnCours] = useState(false);
  const src = useRef(source);
  src.current = source;
  const suivre = useCallback(async () => {
    const s = src.current;
    if (!s) return;
    const envoyer = async (e: Envoi): Promise<Reponse> => {
      if (navigator.onLine === false) throw new Error("hors ligne");
      const args = { _cle: e.cle, _affaire: e.affaire_id, _lieu: e.lieu, _le: e.le };
      if (s.genre === "ecran") return (await depuisEcran({ data: { cle: e.cle, le: e.le } })) ?? {};
      const { data, error } = await appeler(s.genre === "telephone" ? "securite_public_signaler" : "securite_signaler", s.genre === "telephone" ? { _jeton: s.jeton, ...args } : args);
      if (error) throw new Error(error.message);
      return (data ?? {}) as Reponse;
    };
    setEnCours(true);
    setEnvoi(await faireSuivre(s.qui, envoyer));
    setEnCours(false);
  }, [depuisEcran]);
  const qui = source?.qui ?? null;
  useEffect(() => {
    if (!qui) return;
    setEnvoi(lireEnvoi(qui));
    void suivre();
    const relance = () => void suivre();
    // Tant qu'un signalement attend : au retour du réseau, au réveil de l'appareil, et toutes les vingt secondes.
    const t = setInterval(relance, 20_000);
    window.addEventListener("online", relance);
    document.addEventListener("visibilitychange", relance);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", relance);
      document.removeEventListener("visibilitychange", relance);
    };
  }, [qui, suivre]);
  const prevenir = useCallback(async (ou: Lieu) => {
    const s = src.current;
    if (!s) return;
    setEnvoi(preparerEnvoi(s.qui, { lieu: ou.lieu, affaire_id: ou.affaire_id }));
    await suivre();
  }, [suivre]);
  return { envoi, enCours, prevenir };
}
