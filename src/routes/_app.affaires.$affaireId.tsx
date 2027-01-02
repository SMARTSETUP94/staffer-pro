import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useFilAcces } from "@/lib/fil/client";
import { RecuChantier } from "@/components/chantier/RecuChantier";
import { PermanenceChantier } from "@/components/permanence/PermanenceChantier";
import { SecuriteChantier } from "@/components/securite/SecuriteChantier";
import { requireCapability } from "@/lib/capability-guard";
import { useEffect, useState } from "react";
import { ArrowLeft, Loader2, MapPin, User, Lock, Unlock, Link2Off, Plus, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

import { Button } from "@/components/ui/button";
import {
  Tooltip, TooltipTrigger, TooltipContent, TooltipProvider,
} from "@/components/ui/tooltip";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { StatutPill } from "./_app.affaires.index";
import { PageBreadcrumbs } from "@/components/PageBreadcrumbs";
import { useCapability } from "@/hooks/use-capability";
import { NouveauClientDialog } from "@/components/clients/NouveauClientDialog";
import { EditNumeroAffaireDialog } from "@/components/affaire/EditNumeroAffaireDialog";
import { hasOpportuniteTab } from "@/lib/affaire-opportunite";
import { isAffaireSyntheseHidden, isAffaireTabHidden } from "@/lib/affaire-tabs-visibility";
import { useAuth } from "@/lib/auth-context";
import { voitCompta } from "@/lib/compta-acces";
import { useFeatureFlag } from "@/hooks/use-feature-flag";
import { useOngletLiens } from "@/components/liens/useOngletLiens";
import { EquipeProjetBloc } from "@/components/affaire/EquipeProjetBloc";
import { ChangerClientDialog } from "@/components/affaire/ChangerClientDialog";
import { useSuiviChantier } from "@/components/heures/SuiviHeures";


interface AffaireDetail {
  id: string;
  numero: string;
  nom: string;
  client: string | null;
  client_id: string | null;
  lieu: string | null;
  statut: "prospect" | "en_cours" | "termine" | "annule";
  phase: "opportunite" | "signe";
  code_opportunite: string | null;
  date_debut: string | null;
  date_fin_prevue: string | null;
  notes: string | null;
  chef_projet_id: string | null;
  dessinateur_id: string | null;
}

export const Route = createFileRoute("/_app/affaires/$affaireId")({
  beforeLoad: () => requireCapability("section.affaires"),
  head: () => ({ meta: [
    { title: "Fiche chantier — Setup Paris" },
    { name: "description", content: "Informations, suivi opportunité et documents de l’affaire Setup Paris." },
    { property: "og:title", content: "Fiche chantier — Setup Paris" },
    { property: "og:description", content: "Toutes les informations et pièces jointes réunies par affaire." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: AffaireDetailLayout,
});

function AffaireDetailLayout() {
  const { affaireId } = Route.useParams();
  const fil = useFilAcces();
  const routerState = useRouterState();
  const navigate = useNavigate();
  const path = routerState.location.pathname;
  const canManageAffaires = useCapability("section.affaires");
  const canAdminReopen = useCapability("section.admin");
  const canEditRoles = useCapability("affaires.edit");
  const [affaire, setAffaire] = useState<AffaireDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmAction, setConfirmAction] = useState<"close" | "reopen" | null>(null);
  const [savingStatut, setSavingStatut] = useState(false);
  const { roles } = useAuth();
  const canSeeEquipe = useCapability("affaire.equipe.view");
  const canSeeFabrication = useCapability("section.fabrication");
  const [canReadFabrication, setCanReadFabrication] = useState(false);
  // Onglet « Heures » : seulement pour qui peut lire les heures de ce chantier (la base le dit).
  const suiviHeures = useSuiviChantier(affaire?.phase === "signe" ? affaireId : null);
  const canCreateClient = useCapability("clients.view");
  const canUpdateClient = useCapability("clients.update");
  const [createClientOpen, setCreateClientOpen] = useState(false);
  const [changeClientOpen, setChangeClientOpen] = useState(false);
  const [editNumeroOpen, setEditNumeroOpen] = useState(false);
  // Éditeur de devis ouvert : l'en-tête d'affaire (équipe, compteurs, onglets) est replié par défaut.
  const modeEditeur = /\/devis-staffing\/[^/]+\/?$/.test(path);
  const [enteteOuvert, setEnteteOuvert] = useState(false);



  const fetchAffaire = async (id: string, signal?: { cancelled: boolean }) => {
    const { data } = await supabase
      .from("affaires")
      .select("id, numero, nom, client, client_id, lieu, statut, phase, code_opportunite, date_debut, date_fin_prevue, notes, chef_projet_id, dessinateur_id")
      .eq("id", id)
      .maybeSingle();
    if (signal?.cancelled) return;
    const rights = await supabase.rpc("fabrication_droit", { _affaire_id: id, _action: "lire" });
    if (signal?.cancelled) return;
    setCanReadFabrication(!rights.error && rights.data === true);
    setAffaire(data as AffaireDetail | null);
    setLoading(false);
  };

  const reload = () => {
    setLoading(true);
    void fetchAffaire(affaireId);
  };

  useEffect(() => {
    const signal = { cancelled: false };
    setLoading(true);
    void fetchAffaire(affaireId, signal);
    return () => { signal.cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [affaireId]);

  useEffect(() => {
    const refresh = () => { void fetchAffaire(affaireId); };
    window.addEventListener("affaire-updated", refresh);
    return () => window.removeEventListener("affaire-updated", refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [affaireId]);

  const devisStaffingOn = useFeatureFlag("devis_staffing_v1");
  const ongletLiens = useOngletLiens(affaireId);

  // Les onglets non déployés ne doivent pas rester atteignables par URL directe.
  useEffect(() => {
    if (isAffaireTabHidden(path)) {
      void navigate({ to: "/affaires/$affaireId", params: { affaireId }, replace: true });
      return;
    }
    // Synthèse masquée : la route index renvoie vers le premier onglet visible.
    if (affaire && isAffaireSyntheseHidden() && path === `/affaires/${affaire.id}`) {
      if (hasOpportuniteTab(affaire)) {
        void navigate({ to: "/affaires/$affaireId/opportunite", params: { affaireId }, replace: true });
      } else if (devisStaffingOn) {
        void navigate({ to: "/affaires/$affaireId/devis-staffing", params: { affaireId }, replace: true });
      } else {
        void navigate({ to: "/affaires/$affaireId/logistique", params: { affaireId }, replace: true });
      }
    }
  }, [path, affaireId, affaire, devisStaffingOn, navigate]);

  const handleStatut = async () => {
    if (!affaire || !confirmAction) return;
    setSavingStatut(true);
    const newStatut = confirmAction === "close" ? "termine" : "en_cours";
    const { error } = await supabase
      .from("affaires").update({ statut: newStatut }).eq("id", affaire.id);
    setSavingStatut(false);
    if (error) {
      toast.error("Action impossible", { description: error.message });
    } else {
      toast.success(confirmAction === "close" ? "Affaire clôturée" : "Affaire rouverte");
      setConfirmAction(null);
      reload();
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }
  if (!affaire) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <p className="text-sm text-muted-foreground">Affaire introuvable.</p>
        <Link to="/affaires" className="mt-4 inline-flex items-center text-sm font-semibold text-primary">
          <ArrowLeft className="mr-1 h-4 w-4" /> Retour à la liste
        </Link>
      </div>
    );
  }




  // Onglet non déployé (ou synthèse masquée) : rien n'est affiché pendant la redirection.
  if (isAffaireTabHidden(path) || (isAffaireSyntheseHidden() && path === `/affaires/${affaire.id}`)) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  const allTabs = [
    ...(isAffaireSyntheseHidden()
      ? []
      : [{ to: `/affaires/${affaire.id}`, label: "Synthèse", match: path === `/affaires/${affaire.id}` }]),
    ...(hasOpportuniteTab(affaire)
      ? [{ to: `/affaires/${affaire.id}/opportunite`, label: "Opportunité", match: path.endsWith("/opportunite") }]
      : []),
    { to: `/affaires/${affaire.id}/planning-chantier`, label: "Planning chantier", match: path.endsWith("/planning-chantier") },
    { to: `/affaires/${affaire.id}/devis`, label: "Devis", match: path.endsWith("/devis") },
    ...(devisStaffingOn
      ? [{ to: `/affaires/${affaire.id}/devis-staffing`, label: "Devis", match: path.includes("/devis-staffing") }]
      : []),
    { to: `/affaires/${affaire.id}/planning`, label: "Planning", match: path.endsWith("/planning") },
    // Juste après « Planning » : au téléphone, la barre s'arrête à « Logistique ».
    ...(suiviHeures.onglet
      ? [{ to: `/affaires/${affaire.id}/heures`, label: "Heures", match: path.endsWith("/heures") }]
      : []),
    { to: `/affaires/${affaire.id}/logistique`, label: "Logistique", match: path.endsWith("/logistique") },
    ...(affaire.phase === "signe" && canReadFabrication
      ? [{ to: `/affaires/${affaire.id}/fabrication`, label: "Fabrication", match: path.endsWith("/fabrication") }]
      : []),
    ...(voitCompta(roles)
      ? [{ to: `/affaires/${affaire.id}/achats`, label: "Achats et factures", match: path.endsWith("/achats") }]
      : []),
    ...(canSeeFabrication
      ? [
          { to: `/affaires/${affaire.id}/grille`, label: "Grille", match: path.endsWith("/grille") },
          { to: `/affaires/${affaire.id}/planning-atelier`, label: "Planning", match: path.endsWith("/planning-atelier") },
        ]
      : []),
    { to: `/affaires/${affaire.id}/staffing`, label: "Planning fab", match: path.endsWith("/staffing") },
    ...(canSeeEquipe
      ? [{ to: `/affaires/${affaire.id}/equipe`, label: "Équipe", match: path.endsWith("/equipe") }]
      : []),
    ...(canSeeEquipe
      ? [{ to: `/affaires/${affaire.id}/casting`, label: "Casting", match: path.endsWith("/casting") }]
      : []),
    { to: `/affaires/${affaire.id}/documents`, label: "Documents", match: path.endsWith("/documents") },
    ...(fil.data?.voir ? [{ to: `/affaires/${affaire.id}/photos-equipe`, label: "Photos de l’équipe", match: path.endsWith("/photos-equipe") }] : []),
    ...(ongletLiens
      ? [{ to: `/affaires/${affaire.id}/demandes`, label: "Demandes et accords", match: path.endsWith("/demandes") }]
      : []),
    { to: `/affaires/${affaire.id}/journal`, label: "Discussion", match: path.endsWith("/journal") },
  ];

  // Onglets volontairement masqués à ce stade : src/lib/affaire-tabs-visibility.ts
  const tabs = allTabs.filter((t) => !isAffaireTabHidden(t.to));


  // Fil d'ariane dynamique selon l'onglet courant
  const currentTab = tabs.find((t) => t.match);
  const breadcrumbSteps: { label: string; to?: string }[] = [
    { label: "Affaires", to: "/affaires" },
    {
      label: `${affaire.numero} — ${affaire.nom}`,
      to: currentTab && currentTab.label !== "Synthèse" ? `/affaires/${affaire.id}` : undefined,
    },
  ];
  if (currentTab && currentTab.label !== "Synthèse") {
    breadcrumbSteps.push({ label: currentTab.label });
  }

  const enteteVisible = !modeEditeur || enteteOuvert;
  return (
    <div className={modeEditeur ? "mx-auto max-w-[1800px] px-4 py-3" : "mx-auto max-w-7xl p-4"}>
      {modeEditeur && (
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Link to="/affaires/$affaireId" params={{ affaireId: affaire.id }} className="font-semibold text-foreground hover:underline">{affaire.numero} — {affaire.nom}</Link>
          {affaire.client && <span>· {affaire.client}</span>}
          <button type="button" className="ml-auto font-medium text-primary hover:underline" aria-expanded={enteteOuvert} onClick={() => setEnteteOuvert((o) => !o)}>
            {enteteOuvert ? "Replier l'en-tête de l'affaire" : "Afficher l'en-tête de l'affaire (équipe, compteurs, onglets)"}
          </button>
        </div>
      )}
      {enteteVisible && <>
      <PageBreadcrumbs steps={breadcrumbSteps} className="mb-1" />
      <Link to="/affaires" className="inline-flex items-center text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground sm:hidden">
        <ArrowLeft className="mr-1 h-3 w-3" /> Affaires
      </Link>

      <div className="mt-0.5 flex flex-col gap-1 border-b border-border pb-1.5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-1">
            <p className="overline">— {affaire.numero}</p>
            {canManageAffaires && (
              <Button
                size="sm"
                variant="ghost"
                className="h-6 w-6 p-0 text-muted-foreground hover:text-primary"
                title="Modifier le numéro d'affaire"
                onClick={() => setEditNumeroOpen(true)}
              >
                <Pencil className="h-3 w-3" />
              </Button>
            )}
          </div>

          <h1 className="text-lg font-bold tracking-tight text-foreground">{affaire.nom}</h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            {affaire.client && (
              affaire.client_id ? (
                <div className="inline-flex items-center gap-1">
                  <Link to="/clients/$clientId" params={{ clientId: affaire.client_id }} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                    <User className="h-3 w-3" />{affaire.client}
                  </Link>
                  {canUpdateClient && (
                    <Link to="/clients/$clientId" params={{ clientId: affaire.client_id }} target="_blank" rel="noopener noreferrer">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 w-6 p-0 text-muted-foreground hover:text-primary"
                        title="Modifier client"
                      >
                        <Pencil className="h-3 w-3" />
                      </Button>
                    </Link>
                  )}
                </div>
              ) : (
                <div className="inline-flex items-center gap-2">
                  <TooltipProvider delayDuration={200}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex items-center gap-1 cursor-help text-muted-foreground/70">
                          <Link2Off className="h-3 w-3" />{affaire.client}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="bottom" className="max-w-xs text-xs">
                        <p>Aucune fiche client n'est liée à cette affaire.</p>
                        <p className="mt-1 text-muted-foreground">Vous pouvez lier un client existant depuis la liste des affaires ou créer une fiche.</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                  {canCreateClient && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-xs text-primary hover:text-primary"
                      onClick={() => setCreateClientOpen(true)}
                    >
                      <Plus className="h-3 w-3 mr-0.5" />
                      Créer fiche
                    </Button>
                  )}
                </div>
              )
            )}
            {canManageAffaires && (
              <Button size="sm" variant="ghost" className="h-6 px-2 text-xs text-primary hover:text-primary" onClick={() => setChangeClientOpen(true)}>
                {affaire.client ? "Changer / renommer le client" : "Ajouter un client"}
              </Button>
            )}
            {affaire.lieu && (
              <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{affaire.lieu}</span>
            )}
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <StatutPill statut={affaire.statut} />
          {canManageAffaires && affaire.statut !== "annule" && (
            affaire.statut === "termine" ? (
              canAdminReopen && (
                <Button size="sm" variant="outline" className="rounded-xl"
                  onClick={() => setConfirmAction("reopen")}>
                  <Unlock className="mr-1.5 h-3.5 w-3.5" /> Rouvrir
                </Button>
              )
            ) : (
              <Button size="sm" variant="outline" className="rounded-xl"
                onClick={() => setConfirmAction("close")}>
                <Lock className="mr-1.5 h-3.5 w-3.5" /> Clôturer
              </Button>
            )
          )}
        </div>
      </div>

      {(path.endsWith("/opportunite") || path.endsWith(affaireId) || path.endsWith(affaireId + "/")) && <div className="mt-1.5"><EquipeProjetBloc affaireId={affaire.id} canEdit={canEditRoles} /></div>}
      {(path.endsWith("/opportunite") || path.endsWith(affaireId) || path.endsWith(affaireId + "/")) && <div className="mt-1.5"><RecuChantier affaireId={affaire.id} /></div>}
      {(path.endsWith("/opportunite") || path.endsWith("/logistique") || path.endsWith(affaireId) || path.endsWith(affaireId + "/")) && <div className="mt-1.5 empty:hidden"><PermanenceChantier affaireId={affaire.id} /></div>}
      {(path.endsWith("/opportunite") || path.endsWith("/logistique") || path.endsWith(affaireId) || path.endsWith(affaireId + "/")) && <div className="mt-1.5 empty:hidden"><SecuriteChantier affaireId={affaire.id} /></div>}

      {/* Onglets */}
      <nav className="mt-1 flex gap-1 border-b border-border overflow-x-auto">

        {tabs.map((t) => (
          <Link
            key={t.to}
            to={t.to}
            className={[
              "rounded-t-lg px-2.5 py-1 text-xs font-semibold transition-colors",
              t.match
                ? "border-b-2 border-primary text-primary"
                : "text-muted-foreground hover:text-foreground",
            ].join(" ")}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      </>}

      <div className="py-2">
        <Outlet />
      </div>

      <EditNumeroAffaireDialog
        key={affaire.numero}
        affaireId={affaire.id}
        numero={affaire.numero}
        open={editNumeroOpen}
        onOpenChange={setEditNumeroOpen}
        onSaved={reload}
      />

      <ChangerClientDialog
        open={changeClientOpen}
        onOpenChange={setChangeClientOpen}
        affaireId={affaire.id}
        client={affaire.client}
        clientId={affaire.client_id}
        canRenameFiche={canUpdateClient}
        onSaved={reload}
      />

      {createClientOpen && (

        <NouveauClientDialog
          onClose={() => setCreateClientOpen(false)}
          onDone={async (clientId) => {
            setCreateClientOpen(false);
            if (clientId && affaire) {
              const { error } = await supabase
                .from("affaires")
                .update({ client_id: clientId })
                .eq("id", affaire.id);
              if (error) {
                toast.error("Erreur lors du rattachement", { description: error.message });
              } else {
                toast.success("Fiche client créée et liée à l'affaire");
                reload();
              }
            }
          }}
        />
      )}

      <AlertDialog open={!!confirmAction} onOpenChange={(o) => !o && setConfirmAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction === "close" ? `Clôturer l'affaire ${affaire.numero} ?` : `Rouvrir l'affaire ${affaire.numero} ?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction === "close"
                ? "Aucune nouvelle assignation ne pourra être créée tant que l'affaire reste clôturée. L'historique reste consultable. Un admin pourra rouvrir si besoin."
                : "L'affaire repasse en cours. Vous pourrez à nouveau créer des assignations."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleStatut} disabled={savingStatut}
              className="rounded-xl bg-primary text-primary-foreground hover:bg-primary/90">
              {savingStatut && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {confirmAction === "close" ? "Clôturer" : "Rouvrir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
