import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { effacerFeuilles } from "@/lib/securite/garde";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { avantDeconnexion } from "@/lib/hors-ligne/envois";
import { avecDelai, compteGarde, estPanne, sansReseau, surPageHorsLigne } from "@/lib/hors-ligne/etat";
import { sessionGardee } from "@/lib/hors-ligne/session";


export type AppRole =
  | "admin"
  | "chef_chantier"
  | "employe"
  | "rh"
  // Sprint A — rôles métier ajoutés en DB, désormais typés côté front
  | "commercial"
  | "comptable"
  | "bureau_etude"
  | "atelier_chef"
  | "atelier_metier"
  | "logistique"
  | "poseur"
  // Lot L2/L3a — Chef pose
  | "chef_pose";

export interface AuthContextValue {
  user: User | null;
  session: Session | null;
  roles: AppRole[];
  loading: boolean;
  rolesLoaded: boolean;
  passwordSetDone: boolean | null;
  passwordSetAt: string | null;
  isInviteStatus: boolean;
  profileCompleted: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signInWithMagicLink: (email: string, redirectTo?: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshRoles: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

interface RoleRow {
  role: AppRole;
  status: string | null;
}

/** Sur les pages hors ligne seulement, pour un compte où il est ouvert : le dernier état lu. */
const secours = (userId: string) => {
  if (typeof window === "undefined" || !surPageHorsLigne()) return null;
  const c = compteGarde(userId);
  return c?.ouvert && c.roles?.length ? c : null;
};
/** Une lecture qui échoue faute de réseau n'est jamais un refus. */
async function lireOuSecours<T>(userId: string, lecture: PromiseLike<T & { error: unknown; status?: number }>) {
  const garde = secours(userId);
  if (!garde) return { r: await lecture, garde: null };
  if (sansReseau()) return { r: null, garde };
  try {
    const r = await avecDelai(lecture, 6000);
    return r.error && estPanne(r.error, r.status) ? { r: null, garde } : { r, garde: null };
  } catch (e) {
    if (!estPanne(e)) throw e;
    return { r: null, garde };
  }
}

async function fetchRoles(userId: string): Promise<RoleRow[]> {
  const { r, garde } = await lireOuSecours(
    userId,
    supabase.from("user_roles").select("role, status").eq("user_id", userId),
  );
  if (!r) return (garde?.roles ?? []).map((x) => ({ role: x.role as AppRole, status: x.status }));
  const { data, error } = r;
  if (error || !data) return [];
  return data.map((x) => ({ role: x.role as AppRole, status: x.status }));
}

interface ProfileFlags {
  passwordSetDone: boolean;
  passwordSetAt: string | null;
  profileCompleted: boolean;
}

async function fetchProfileFlags(userId: string): Promise<ProfileFlags> {
  const { r, garde } = await lireOuSecours(
    userId,
    supabase
      .from("profiles")
      .select("password_set_done, password_set_at, profile_completed_at")
      .eq("id", userId)
      .maybeSingle(),
  );
  if (!r) return garde?.profil ?? { passwordSetDone: false, passwordSetAt: null, profileCompleted: false };
  const { data, error } = r;
  if (error || !data) {
    return { passwordSetDone: false, passwordSetAt: null, profileCompleted: false };
  }
  return {
    passwordSetDone: Boolean(data.password_set_done),
    passwordSetAt: data.password_set_at ?? null,
    profileCompleted: Boolean(data.profile_completed_at),
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [roleRows, setRoleRows] = useState<RoleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [rolesLoaded, setRolesLoaded] = useState(false);
  const [passwordSetDone, setPasswordSetDone] = useState<boolean | null>(null);
  const [passwordSetAt, setPasswordSetAt] = useState<string | null>(null);
  const [profileCompleted, setProfileCompleted] = useState(false);

  // Fonction stable de chargement des données utilisateur
  // Pas de setTimeout : on n'attend rien, mais on laisse onAuthStateChange retourner
  // immédiatement et on déclenche le fetch en parallèle (sans await dans le callback).
  const loadUserData = useCallback(async (uid: string) => {
    try {
      const [r, pf] = await Promise.all([fetchRoles(uid), fetchProfileFlags(uid)]);
      setRoleRows(r);
      setPasswordSetDone(pf.passwordSetDone);
      setPasswordSetAt(pf.passwordSetAt);
      setProfileCompleted(pf.profileCompleted);
    } catch (err) {
      console.error("[auth] loadUserData failed", err);
    } finally {
      setRolesLoaded(true);
    }
  }, []);

  useEffect(() => {
    // v0.39.0e — FIX boucle infinie spinner /dashboard
    // Avec @supabase/supabase-js >= 2.43, onAuthStateChange émet automatiquement
    // INITIAL_SESSION au montage. On l'utilise comme source de vérité unique pour
    // initialiser session/user ET pour passer loading=false. Plus d'appel parallèle
    // à getSession() qui créait une race condition (deux loadUserData concurrents +
    // setLoading(false) parfois jamais atteint si getSession renvoyait null pendant
    // un refresh token).
    //
    // Filet de sécurité : si INITIAL_SESSION ne tombe jamais (cas dégradé réseau),
    // on débloque loading après 8s pour ne JAMAIS laisser AppGuard sur le spinner
    // permanent. L'utilisateur sera redirigé sur /login plutôt que rester bloqué.
    let lastUserId: string | null = null;
    let initialised = false;
    /**
     * Sans réseau, une session expirée ne se renouvelle pas : sur les pages hors ligne, on garde le compte lu en
     * dernier. Au retour du réseau, si la session est refusée, la connexion est redemandée (et la file attend).
     */
    let enSecours = false;
    const ouvrirEnSecours = (): boolean => {
      const u = sessionGardee();
      if (!u || !secours(u.id)) return false;
      enSecours = true;
      initialised = true;
      setUser(u);
      if (lastUserId !== u.id) {
        lastUserId = u.id;
        void loadUserData(u.id).finally(() => setLoading(false));
      } else setLoading(false);
      return true;
    };
    const auRetour = () => {
      if (!enSecours) return;
      void supabase.auth.getSession().then(({ data }) => {
        if (data.session && lastUserId) {
          enSecours = false;
          void loadUserData(lastUserId);
        }
      });
    };
    window.addEventListener("online", auRetour);
    if (sansReseau()) ouvrirEnSecours();
    const safetyTimer = window.setTimeout(() => {
      if (!initialised && !ouvrirEnSecours()) {
        console.warn("[auth] INITIAL_SESSION timeout — débloque loading");
        initialised = true;
        setRolesLoaded(true);
        setLoading(false);
      }
    }, 8_000);

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, newSession) => {
      // Déconnexion : ce que l'appareil gardait pour « En cas d'accident » s'efface.
      if (event === "SIGNED_OUT") effacerFeuilles("c:");
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") {
        try {
          window.sessionStorage.removeItem("setup_paris_preview_role");
          window.sessionStorage.removeItem("setup_paris_preview_employe_id");
          window.sessionStorage.removeItem("onboarding_skipped_v1");
        } catch {
          // ignore (SSR / private mode)
        }
      }
      // Pas de session mais un compte gardé (refus de renouveler = SIGNED_OUT, qui l'efface).
      if (!newSession && event !== "SIGNED_OUT" && (enSecours || ouvrirEnSecours())) return;
      enSecours = false;
      const newUserId = newSession?.user?.id ?? null;
      // v0.39.0f — N'écrase user/session QUE si l'identité change ou au 1er event.
      // Sinon SIGNED_IN/INITIAL_SESSION/TOKEN_REFRESHED émis au refocus d'onglet
      // ou au refresh token recréent une nouvelle référence `user` → tous les hooks
      // dépendants (useDashboardLayout, etc.) repassent en loading=true → spinner cyclique.
      const identityChanged = newUserId !== lastUserId;
      if (!initialised || identityChanged) {
        setSession(newSession);
        setUser(newSession?.user ?? null);
      } else if (newSession) {
        // v0.39.1 — Shallow-eq guard : si le token n'a PAS changé (cas refocus
        // d'onglet → SIGNED_IN/INITIAL_SESSION ré-émis avec la même session),
        // on garde la référence existante pour éviter de re-render tous les
        // hooks dépendants (dashboard clignotant, spinner permanent, modales
        // qui se ferment au changement d'onglet — cf. mem://constraints/auth-context-tab-refocus).
        setSession((prev) => {
          if (
            prev?.access_token === newSession.access_token &&
            prev?.refresh_token === newSession.refresh_token &&
            prev?.user?.id === newSession.user?.id
          ) {
            return prev;
          }
          return newSession;
        });
      }
      if (newUserId) {
        // Anti-régression v0.27.7 : ne reload les rôles que si l'userId change.
        if (newUserId !== lastUserId) {
          lastUserId = newUserId;
          setRolesLoaded(false);
          loadUserData(newUserId).finally(() => {
            if (!initialised) {
              initialised = true;
              setLoading(false);
            }
          });
        } else if (!initialised) {
          // Même user, mais c'est le 1er event (TOKEN_REFRESHED au boot par ex.)
          initialised = true;
          setLoading(false);
        }
      } else {
        lastUserId = null;
        setRoleRows([]);
        setPasswordSetDone(null);
        setPasswordSetAt(null);
        setProfileCompleted(false);
        setRolesLoaded(true);
        if (!initialised) {
          initialised = true;
          setLoading(false);
        }
      }
    });

    return () => {
      window.removeEventListener("online", auRetour);
      window.clearTimeout(safetyTimer);
      subscription.unsubscribe();
    };
  }, [loadUserData]);

  const signIn = useCallback(async (email: string, password: string) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return { error: error?.message ?? null };
    } catch (err) {
      console.error("[auth] signIn threw", err);
      const message = err instanceof Error ? err.message : "Erreur réseau ou session corrompue. Réessaie.";
      return { error: message };
    }
  }, []);

  const signInWithMagicLink = useCallback(async (email: string, redirectTo?: string) => {
    try {
      const emailRedirectTo = redirectTo ?? `${window.location.origin}/auth/set-password`;
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo, shouldCreateUser: false },
      });
      return { error: error?.message ?? null };
    } catch (err) {
      console.error("[auth] signInWithMagicLink threw", err);
      const message = err instanceof Error ? err.message : "Erreur réseau, réessaie.";
      return { error: message };
    }
  }, []);

  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    try {
      const redirectUrl = `${window.location.origin}/`;
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: redirectUrl,
          data: { full_name: fullName },
        },
      });
      return { error: error?.message ?? null };
    } catch (err) {
      console.error("[auth] signUp threw", err);
      const message = err instanceof Error ? err.message : "Erreur réseau, réessaie.";
      return { error: message };
    }
  }, []);

  const signOut = useCallback(async () => {
    // Des saisies pas encore parties : on prévient avant de quitter le compte.
    if (!(await avantDeconnexion(user?.id))) return;
    await supabase.auth.signOut();
  }, [user?.id]);

  const refreshRoles = useCallback(async () => {
    if (user) {
      await loadUserData(user.id);
    }
  }, [loadUserData, user]);

  const roles = useMemo(() => roleRows.map((r) => r.role), [roleRows]);
  const isInviteStatus = roleRows.some((r) => r.status === "invite");
  const value = useMemo<AuthContextValue>(() => ({
    user, session, roles, loading, rolesLoaded,
    passwordSetDone, passwordSetAt, isInviteStatus, profileCompleted,
    signIn, signInWithMagicLink, signUp, signOut, refreshRoles,
  }), [
    user, session, roles, loading, rolesLoaded,
    passwordSetDone, passwordSetAt, isInviteStatus, profileCompleted,
    signIn, signInWithMagicLink, signUp, signOut, refreshRoles,
  ]);


  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth doit être utilisé dans AuthProvider");
  return ctx;
}
