/** Appels et petites pièces partagées de la page « Heures de l'équipe ». Toutes les règles et tous les droits sont en base. */
import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  duree,
  heureTexte,
  lienSms,
  PAUSES,
  pluriel,
  QUARTS,
  type Geste,
} from "@/lib/heures-equipe";
import { copiePossible, lireAvecCopie, NOMS_GARDES } from "@/lib/hors-ligne/equipe";

/** Une erreur de la base porte déjà une phrase lisible. */
export async function rpcHeures<T>(nom: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await (
    supabase.rpc as unknown as (
      n: string,
      a?: Record<string, unknown>,
    ) => PromiseLike<{ data: unknown; error: { message: string } | null }>
  ).call(supabase, nom, args);
  if (error) {
    const reseau = /fetch|network|load failed/i.test(error.message);
    throw Object.assign(new Error(reseau ? "Pas de réseau : rien n'est parti. Réessayez." : error.message), reseau ? { reseau } : {});
  }
  return data as T;
}
export const useLectureHeures = <T,>(
  cle: readonly unknown[],
  nom: string,
  args?: Record<string, unknown>,
  actif = true,
) =>
  useQuery({
    queryKey: ["heures-equipe", ...cle],
    queryFn: () => lireAvecCopie(nom, args, () => rpcHeures<T>(nom, args)),
    // Avec une copie sur le téléphone, la lecture rend la main sans réseau.
    ...(copiePossible() && NOMS_GARDES.has(nom) ? { networkMode: "always" as const } : {}),
    enabled: actif,
    staleTime: 15_000,
    retry: false,
    // Une relecture au retour du réseau ou de l'onglet ne doit pas effacer une saisie en cours.
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });

export function useRafraichirHeures() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["heures-equipe"] }),
      qc.invalidateQueries({ queryKey: ["heures-compte"] }),
    ]);
}

type Resultat = {
  validees: number;
  corrigees: number;
  demandees: number;
  saisies: number;
  retirees?: number;
  repas: number;
  equipe: number;
  renforts?: number;
};
const lignes = (n: number, mot: string) => `${pluriel(n, "ligne")} ${mot}${n > 1 ? "s" : ""}`;
/** Tout ou rien : un refus n'enregistre rien et son message est affiché tel quel. */
export function useGestes(apres?: () => void) {
  const rafraichir = useRafraichirHeures();
  return useMutation({
    mutationFn: async (gestes: Geste[]) => {
      if (!gestes.length) throw new Error("Rien à enregistrer.");
      return rpcHeures<Resultat>("heures_equipe_enregistrer", { _actions: gestes });
    },
    onSuccess: async (r) => {
      const bilan = [
        r.validees && lignes(r.validees, "validée"),
        r.corrigees && pluriel(r.corrigees, "correction"),
        r.saisies && lignes(r.saisies, "saisie"),
        r.retirees && lignes(r.retirees, "retirée"),
        r.demandees && "correction demandée",
        r.equipe && "demandé à la logistique",
        r.renforts && "renforts à jour",
        !r.validees && !r.corrigees && !r.saisies && !r.retirees && r.repas && "repas noté",
      ]
        .filter(Boolean)
        .join(", ");
      toast.success(bilan ? `Enregistré : ${bilan}.` : "Rien à changer.");
      apres?.();
      await rafraichir();
    },
    onError: (e: Error) => toast.error(e.message, { duration: 8000 }),
  });
}

/** Un export part du navigateur, sans passer par le serveur. */
export function telecharger(nom: string, contenu: string) {
  const url = URL.createObjectURL(new Blob([contenu], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const CHAMP =
  "h-11 rounded-lg border border-input bg-card px-2 text-sm tabular-nums focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60";
export function ChoixHeure({
  valeur,
  onChange,
  label,
  disabled,
}: {
  valeur: string;
  onChange: (v: string) => void;
  label: string;
  disabled?: boolean;
}) {
  const options = QUARTS.includes(valeur) ? QUARTS : [valeur, ...QUARTS];
  return (
    <select
      aria-label={label}
      value={valeur}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className={CHAMP}
    >
      {options.map((q) => (
        <option key={q} value={q}>
          {heureTexte(q)}
        </option>
      ))}
    </select>
  );
}
export function ChoixPause({
  valeur,
  onChange,
  label,
  disabled,
}: {
  valeur: number;
  onChange: (v: number) => void;
  label: string;
  disabled?: boolean;
}) {
  const options = PAUSES.includes(valeur) ? PAUSES : [valeur, ...PAUSES];
  return (
    <select
      aria-label={label}
      value={valeur}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      className={CHAMP}
    >
      {options.map((p) => (
        <option key={p} value={p}>
          {p ? duree(p / 60) : "0 min"}
        </option>
      ))}
    </select>
  );
}

export function NavigationJour({
  libelle,
  onAvant,
  onApres,
  precedent,
  suivant,
}: {
  libelle: string;
  onAvant: () => void;
  onApres: () => void;
  precedent: string;
  suivant: string;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <Button
        variant="outline"
        size="icon"
        className="h-11 w-11"
        aria-label={precedent}
        onClick={onAvant}
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <strong className="px-2 text-center text-base font-semibold">{libelle}</strong>
      <Button
        variant="outline"
        size="icon"
        className="h-11 w-11"
        aria-label={suivant}
        onClick={onApres}
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );
}

export function Etats({
  chargement,
  erreur,
  vide,
  children,
}: {
  chargement: boolean;
  erreur: Error | null;
  vide?: string | null;
  children: ReactNode;
}) {
  if (chargement)
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Chargement" />
      </div>
    );
  if (erreur)
    return (
      <p
        role="alert"
        className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm"
      >
        {erreur.message}
      </p>
    );
  if (vide)
    return (
      <p className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
        {vide}
      </p>
    );
  return <>{children}</>;
}

/** Messages prêts à copier : rien ne part tout seul. */
export function MessagesACopier({
  titre,
  messages,
  destinataires,
  onFermer,
}: {
  titre: string;
  messages: string[];
  /** Même ordre que les messages : prénom et portable, pour ouvrir le SMS déjà écrit. */
  destinataires?: { prenom: string; telephone: string | null }[];
  onFermer: () => void;
}) {
  const [copie, setCopie] = useState(false);
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(messages.join("\n\n"));
      toast.success("Copié.");
      onFermer();
    } catch {
      setCopie(true);
    }
  };
  return (
    <section aria-label={titre} className="space-y-2.5 rounded-xl border border-border bg-card p-4">
      <h2 className="text-base font-semibold">{titre}</h2>
      {messages.map((m, i) => {
        const d = destinataires?.[i];
        return (
          <div key={`${i}-${m}`} className="space-y-1">
            <p className="select-all break-words text-[15px]">{m}</p>
            {d?.telephone && (
              <a
                className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline md:hidden"
                href={lienSms(d.telephone, m)}
              >
                Ouvrir le SMS pour {d.prenom}
              </a>
            )}
          </div>
        );
      })}
      {copie && (
        <p role="alert" className="text-sm text-destructive">
          La copie automatique est bloquée : sélectionnez le texte.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" className="h-11" onClick={() => void copier()}>
          Copier et fermer
        </Button>
        <Button variant="ghost" className="h-11" onClick={onFermer}>
          Fermer
        </Button>
        <span className="text-sm text-muted-foreground">Rien ne part tout seul.</span>
      </div>
    </section>
  );
}
