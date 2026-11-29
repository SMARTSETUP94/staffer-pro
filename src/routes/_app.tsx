import { createFileRoute, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { AppLayout } from "@/components/AppLayout";
import {
  shouldForceSetPassword,
  isAuthHashPresent,
} from "@/lib/auth-redirect-helpers";
import { consumeCapDenied } from "@/lib/capability-guard";
import { toast } from "sonner";
import { useFeatureFlag } from "@/hooks/use-feature-flag";
import { estPageAncienneMasquee } from "@/lib/pages-anciennes-masquees";

// v0.51 (L6-A) — Garde-fou hash auth Supabase (invite/recovery/magiclink) :
// si l'utilisateur atterrit sur n'importe quelle route `_app` avec un hash
// `#access_token=...&type=invite`, on le bascule immédiatement sur
// /auth/set-password AVANT que `detectSessionInUrl` n'ouvre la session sur
// la mauvaise route. Exécuté en synchrone au top du module (browser-only).
if (typeof window !== "undefined" && isAuthHashPresent(window.location.hash)) {
  window.location.replace(`/auth/set-password${window.location.hash}`);
}

export const Route = createFileRoute("/_app")({
  component: AppGuard,
});

// L4c (27 mai 2026) — La whitelist EMPLOYE_DESKTOP_ALLOWED a été supprimée.
// L'accès aux routes est désormais gouverné UNIQUEMENT par la matrice de
// capabilities via requireCapability() dans le beforeLoad de chaque route
// sensible. Voir mem://debts/audit-requirecapability-toutes-routes.

// v0.53 — Onboarding profil NON bloquant : la redirection forcée vers
// /onboarding a été désactivée (elle bloquait parfois la connexion, notamment
// sur l'écran atelier). /onboarding reste accessible manuellement et le
// bandeau ProfileIncompleteBanner invite à compléter le profil.

function AppGuard() {
  const navigate = useNavigate();
  const router = useRouterState();
  const currentPath = router.location.pathname;
  const {
    user, loading, rolesLoaded,
    passwordSetDone, passwordSetAt, isInviteStatus, profileCompleted, roles,
  } = useAuth();

  const isChefOrAdmin = roles.includes("admin") || roles.includes("chef_chantier");
  const mustSetPassword = shouldForceSetPassword({
    isChefOrAdmin,
    passwordSetDone,
    passwordSetAt,
    isInviteStatus,
    profileCompleted,
  });

  const modeSuivi = useFeatureFlag("deploiement_suivi_affaires");
  const ancienneFabrication = currentPath === "/fabrication" || currentPath === "/fabrication/";
  const bloquee = modeSuivi && estPageAncienneMasquee(currentPath) && !ancienneFabrication;
  useEffect(() => {
    if (ancienneFabrication && user && rolesLoaded) navigate({ to: "/ecrans-atelier", replace: true });
  }, [ancienneFabrication, user, rolesLoaded, navigate]);
  useEffect(() => {
    if (bloquee) {
      toast.info("Cette ancienne page n'est plus disponible.");
      navigate({ to: "/", replace: true });
    }
  }, [bloquee, navigate]);

  useEffect(() => {
    if (loading || !rolesLoaded) return;
    if (!user) {
      navigate({ to: "/login" });
      return;
    }
    // Set-password obligatoire (chef/admin OU tout invité fraîchement créé)
    if (mustSetPassword) {
      navigate({ to: "/auth/set-password" });
      return;
    }
    // L6-A — `/` est désormais la page d'accueil unique capability-driven.
    // requireCapability() côté route protège l'accès aux pages sensibles.
  }, [
    loading, rolesLoaded, user,
    mustSetPassword, profileCompleted, currentPath, navigate, roles,
  ]);

  // Lot 7.0b — toast "Accès refusé" après redirect depuis requireCapability().
  useEffect(() => {
    const denied = consumeCapDenied();
    if (denied) {
      toast.error("Accès refusé", {
        description: `Vous n'avez pas la permission requise (${denied}).`,
      });
    }
  }, [currentPath]);

  if (loading || !rolesLoaded || !user || bloquee || ancienneFabrication) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }


  // Écran atelier : plein écran, sans menu.
  if (currentPath.startsWith("/ecran-atelier")) return <Outlet />;

  return (
    <AppLayout>
      <Outlet />
    </AppLayout>
  );
}
