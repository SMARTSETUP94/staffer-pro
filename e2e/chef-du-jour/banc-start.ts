// Banc fictif : remplace @tanstack/react-start et le contexte d'authentification, uniquement dans ce serveur local.
const chaine: any = new Proxy(function () {}, { get: (_t, k) => (k === 'then' ? undefined : () => chaine), apply: () => chaine });
export const createMiddleware = (..._a: unknown[]) => chaine;
export const createServerFn = (..._a: unknown[]) => chaine;
export const createStart = (..._a: unknown[]) => chaine;
export const useServerFn = <T,>(fn: T): T => fn;
export const AppRole = (..._a: unknown[]) => chaine;
export const AuthProvider = ({ children }: { children: unknown }) => children;
export const useAuth = () => ({ user: { id: '00000000-0000-0000-0000-000000000001' }, roles: ['admin'], loading: false, isAdmin: true });
export const getCookie = (..._a: unknown[]) => chaine;
export const getRequest = (..._a: unknown[]) => chaine;
export const setCookie = (..._a: unknown[]) => chaine;
export const setResponseHeader = (..._a: unknown[]) => chaine;
export const attachSupabaseAuth = (..._a: unknown[]) => chaine;
export const requireSupabaseAuth = (..._a: unknown[]) => chaine;
export const supabaseAdmin = (..._a: unknown[]) => chaine;
