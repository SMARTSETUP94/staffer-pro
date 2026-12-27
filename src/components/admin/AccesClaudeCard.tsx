/**
 * Administration > Utilisateurs : accès au connecteur Claude personne par personne.
 * Réservé aux administrateurs ; la base refait tous les contrôles (mcp_acces_personne_definir).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { clearCapabilityCache } from "@/lib/capability-guard";
import { roleLabel } from "@/lib/labels";
import {
  CAP_CLAUDE_ECRIRE, CAP_CLAUDE_LIRE, etatAccesClaude, prochainAccesPersonne,
  type AccesPersonne, type DroitAffiche,
} from "@/lib/mcp-acces";

export type PersonneAcces = { id: string; email: string; full_name: string | null; roles: string[]; status: string };

// Table et fonctions absentes des types tant que la base n'est pas mise à jour.
type Reponse = { data: unknown; error: { message: string } | null };
const base = supabase as unknown as {
  from(table: string): { select(colonnes: string): PromiseLike<Reponse> };
  rpc(nom: string, args?: Record<string, unknown>): PromiseLike<Reponse>;
};
const AUCUN: AccesPersonne = { lecture: false, ecriture: false };
const nomRole = (role: string) => (role === "chef_metier_scoped" ? "Chef métier (provisoire)" : roleLabel(role));

async function chargerAcces() {
  const [pret, acces, droits, fiches] = await Promise.all([
    base.rpc("mcp_acces_personnes_pret"),
    base.from("mcp_acces_personnes").select("user_id,lecture,ecriture"),
    supabase.from("role_capabilities").select("role,capability").in("capability", [CAP_CLAUDE_LIRE, CAP_CLAUDE_ECRIRE]).eq("granted", true),
    supabase.from("employes").select("profile_id").eq("actif", true).not("profile_id", "is", null),
  ]);
  if (pret.error || acces.error) return null;
  if (droits.error || fiches.error) throw new Error("Droits indisponibles");
  const rolesDe = (cap: string) => (droits.data ?? []).filter((d) => d.capability === cap).map((d) => String(d.role));
  return {
    pret: pret.data === true,
    acces: new Map((acces.data as (AccesPersonne & { user_id: string })[]).map((a) => [a.user_id, { lecture: a.lecture, ecriture: a.ecriture }])),
    rolesLecture: rolesDe(CAP_CLAUDE_LIRE),
    rolesEcriture: rolesDe(CAP_CLAUDE_ECRIRE),
    fichesActives: new Set((fiches.data ?? []).map((f) => f.profile_id as string)),
  };
}

export function AccesClaudeCard({ users }: { users: PersonneAcces[] }) {
  const cache = useQueryClient();
  const requete = useQuery({ queryKey: ["mcp-acces-personnes"], queryFn: chargerAcces, retry: false });
  const definir = useMutation({
    mutationFn: async ({ personne, acces }: { personne: PersonneAcces; acces: AccesPersonne }) => {
      const { error } = await base.rpc("mcp_acces_personne_definir", { _user_id: personne.id, _lecture: acces.lecture, _ecriture: acces.ecriture });
      if (error) throw new Error(error.message);
    },
    onSuccess: (_, { personne }) => {
      clearCapabilityCache(personne.id);
      void cache.invalidateQueries({ queryKey: ["capabilities"] });
      toast.success(`Accès Claude mis à jour pour ${personne.email}`);
    },
    onError: (e: Error) => toast.error(e.message || "Accès non enregistré"),
    onSettled: () => cache.invalidateQueries({ queryKey: ["mcp-acces-personnes"] }),
  });
  const donnees = requete.data;

  return (
    <Card data-testid="acces-claude">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Accès au connecteur Claude</CardTitle>
        <CardDescription>
          Ouvrir Claude à une personne précise, en plus de ce que ses rôles donnent déjà. La recherche et le filtre ci-dessus s'appliquent aussi ici.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {requete.isPending ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
        ) : requete.error ? (
          <p role="alert" className="text-sm text-destructive">Accès Claude indisponibles. Rechargez la page.</p>
        ) : !donnees ? (
          <p className="text-sm text-muted-foreground">Cette section attend une mise à jour de la base.</p>
        ) : (
          <>
            {!donnees.pret && (
              <p className="mb-3 text-sm text-muted-foreground">
                Les interrupteurs s'activeront après la mise à jour de la base. Les accès actuels par rôle ne changent pas.
              </p>
            )}
            <ul className="divide-y divide-border">
              {users.map((u) => {
                const perso = donnees.acces.get(u.id) ?? AUCUN;
                const etat = etatAccesClaude({
                  roles: u.roles, statut: u.status, perso,
                  rolesLecture: donnees.rolesLecture, rolesEcriture: donnees.rolesEcriture,
                  ficheActive: donnees.fichesActives.has(u.id),
                });
                const bloque = !donnees.pret || definir.isPending;
                const changer = (droit: "lire" | "ecrire", actif: boolean) =>
                  definir.mutate({ personne: u, acces: prochainAccesPersonne(perso, droit, actif) });
                return (
                  <li key={u.id} data-testid={`acces-claude-${u.id}`} className="flex flex-col gap-3 py-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{u.full_name || u.email}</p>
                      {u.full_name && <p className="truncate text-xs text-muted-foreground">{u.email}</p>}
                      {etat.refus && <p className="mt-1 text-xs text-muted-foreground">{etat.refus}</p>}
                      {etat.comptePartage && (
                        <p className="mt-1 text-xs font-medium text-amber-700">Compte partagé : aucune fiche salarié active n'y est liée.</p>
                      )}
                      {etat.persoARetirer && (
                        <Button variant="link" size="sm" className="h-auto p-0 text-xs" disabled={bloque}
                          onClick={() => definir.mutate({ personne: u, acces: AUCUN })}>
                          Retirer l'accès personnel enregistré
                        </Button>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:gap-6 lg:w-[34rem]">
                      <Interrupteur libelle="Claude : lire" personne={u.email} droit={etat.lire} bloque={bloque} onChange={(v) => changer("lire", v)} />
                      <Interrupteur libelle="Claude : écrire après confirmation" personne={u.email} droit={etat.ecrire} bloque={bloque} onChange={(v) => changer("ecrire", v)} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Interrupteur({ libelle, personne, droit, bloque, onChange }: {
  libelle: string; personne: string; droit: DroitAffiche; bloque: boolean; onChange: (actif: boolean) => void;
}) {
  return (
    <div className="flex-1">
      <label className="flex items-center gap-2 text-sm">
        <Switch aria-label={`${libelle} — ${personne}`} checked={droit.coche} disabled={droit.verrouille || bloque} onCheckedChange={onChange} />
        <span>{libelle}</span>
      </label>
      {droit.parRoles.length > 0 && (
        <p className="mt-1 pl-11 text-xs text-muted-foreground">
          déjà donné par le rôle {droit.parRoles.map(nomRole).join(", ")}
        </p>
      )}
    </div>
  );
}
