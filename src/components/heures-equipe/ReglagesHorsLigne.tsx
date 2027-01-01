/** Réglages › « Hors ligne » : fermé, à l'essai pour des personnes choisies, ou ouvert. Administrateurs et RH. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { matchesOpportunityKeywords } from "@/lib/opportunite-search";
import type { PersonneDuJour } from "@/lib/heures-equipe";
import { rpcHeures, useRafraichirHeures } from "./commun";

type Mode = "ferme" | "essai" | "ouvert";
type Reglage = { mode: Mode; essai: { employe_id: string; personne: string; par: string | null; le: string }[] };
const MODES: { mode: Mode; nom: string }[] = [
  { mode: "ferme", nom: "Fermé" },
  { mode: "essai", nom: "À l'essai" },
  { mode: "ouvert", nom: "Ouvert à tous" },
];

export function ReglagesHorsLigne({ personnes }: { personnes: PersonneDuJour[] }) {
  // Tant que la base ne connaît pas l'interrupteur, rien ne s'affiche.
  const q = useQuery({
    queryKey: ["heures-equipe", "hors-ligne"],
    queryFn: () => rpcHeures<Reglage>("heures_hors_ligne_reglages"),
    retry: false,
    staleTime: 15_000,
  });
  const rafraichir = useRafraichirHeures();
  const [occupe, setOccupe] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  const [recherche, setRecherche] = useState("");
  if (!q.data) return null;
  const r = q.data;
  const agir = async (f: () => Promise<unknown>, ok: string) => {
    setOccupe(true);
    try {
      await f();
      toast.success(ok);
      await rafraichir();
    } catch (e) {
      toast.error((e as Error).message, { duration: 8000 });
    } finally {
      setOccupe(false);
    }
  };
  const pris = new Set(r.essai.map((p) => p.employe_id));
  const libres = personnes.filter((p) => !pris.has(p.employe_id) && matchesOpportunityKeywords([p.personne], recherche));

  return (
    <section aria-label="Hors ligne" className="space-y-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-base font-semibold">Hors ligne</h2>
      <p className="text-sm text-muted-foreground">
        Sur un téléphone sans réseau : lire son planning et noter ses heures. Tout part au retour du réseau.
      </p>
      <div role="group" aria-label="Ouverture du hors ligne" className="flex flex-wrap gap-2">
        {MODES.map((m) => (
          <Button
            key={m.mode}
            className="h-11"
            variant={r.mode === m.mode ? "default" : "outline"}
            aria-pressed={r.mode === m.mode}
            disabled={occupe}
            onClick={() =>
              void agir(
                () => rpcHeures("heures_option_definir", { _cle: "hors_ligne", _valeur: m.mode }),
                m.mode === "ferme" ? "Hors ligne fermé." : m.mode === "essai" ? "Hors ligne à l'essai." : "Hors ligne ouvert à tous.",
              )
            }
          >
            {m.nom}
          </Button>
        ))}
      </div>
      {r.mode === "essai" && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Personnes à l'essai</h3>
          {!r.essai.length && <p className="text-sm text-muted-foreground">Personne pour l'instant.</p>}
          <ul className="divide-y divide-border">
            {r.essai.map((p) => (
              <li key={p.employe_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block font-medium">{p.personne}</span>
                  <span className="block text-[13px] text-muted-foreground">
                    Ajouté par {p.par ?? "un compte"}, le {new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris" }).format(new Date(p.le))}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  className="h-11"
                  disabled={occupe}
                  aria-label={`Retirer ${p.personne} de l'essai`}
                  onClick={() => void agir(() => rpcHeures("heures_hors_ligne_essai_retirer", { _employe: p.employe_id }), "Retiré de l'essai.")}
                >
                  Retirer
                </Button>
              </li>
            ))}
          </ul>
          <Popover open={ouvert} onOpenChange={(v) => { setOuvert(v); if (v) setRecherche(""); }}>
            <PopoverTrigger asChild>
              <Button type="button" variant="outline" className="h-11" disabled={occupe}>
                Ajouter une personne à l'essai
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 p-0">
              <Command shouldFilter={false}>
                <CommandInput placeholder="Rechercher une personne…" value={recherche} onValueChange={setRecherche} />
                <CommandList>
                  <CommandEmpty>Aucune personne trouvée.</CommandEmpty>
                  <CommandGroup>
                    {(recherche ? libres : []).slice(0, 30).map((p) => (
                      <CommandItem
                        key={p.employe_id}
                        value={p.employe_id}
                        onSelect={() => {
                          setOuvert(false);
                          void agir(() => rpcHeures("heures_hors_ligne_essai_ajouter", { _employe: p.employe_id }), `${p.personne} est à l'essai.`);
                        }}
                      >
                        {p.personne}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                  {!recherche && <p className="px-3 py-2 text-sm text-muted-foreground">Tapez un nom.</p>}
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </div>
      )}
    </section>
  );
}
