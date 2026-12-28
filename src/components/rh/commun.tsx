// PROVISOIRE (lot 2.19) : bouche-trou pour que l'application se construise. À écraser par le vrai fichier de l'envoi attendu.
import type { ReactNode } from "react";
import { toast } from "sonner";
import type { EtatJour } from "@/lib/rh";

const ATTENTE = "Les écrans RH sont en cours d'installation.";
export const CHAMP = "";
export function Carte({ titre, actions, children }: { titre?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return <section>{titre}{actions}{children}</section>;
}
export function Champ({ label, children }: { label: ReactNode; large?: boolean; children?: ReactNode }) {
  return <label>{label}{children}</label>;
}
export function Pastille({ children }: { ton?: string; children?: ReactNode }) {
  return <span>{children}</span>;
}
export function PastilleStatut({ statut }: { statut: EtatJour }) {
  return <span>{statut}</span>;
}
export function rpcRh<T = never>(_fn: string, _args?: Record<string, unknown>): Promise<T> {
  return Promise.reject(new Error(ATTENTE));
}
export function useRh<T>(_cle: unknown[], _fn: string, _args?: Record<string, unknown>, _actif?: boolean) {
  return { data: undefined as T | undefined, isLoading: false, error: new Error(ATTENTE) as Error | null };
}
export function useActionRh() {
  return { isPending: false, mutate: <R,>(_v: { faire: () => Promise<R>; ok?: string; apres?: (r: R) => void }) => void toast.error(ATTENTE) };
}
export const decalerMois = (iso: string, _n: number) => iso;
export const finMois = (iso: string) => iso;
export const nomMoisAnnee = (iso: string) => iso;
export const telecharger = (_nom: string, _contenu: string | Blob, _type?: string) => void toast.error(ATTENTE);
export const copier = async (_texte: string, _message?: string) => void toast.error(ATTENTE);
