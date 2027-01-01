/** Le compte de la session gardée par le navigateur (elle y reste tant que la base ne l'a pas refusée). */
import type { User } from "@supabase/supabase-js";

export function sessionGardee(stockage: Storage | undefined = globalThis.localStorage): User | null {
  try {
    if (!stockage) return null;
    for (let i = 0; i < stockage.length; i++) {
      const cle = stockage.key(i);
      if (!cle || !/^sb-.+-auth-token$/.test(cle)) continue;
      const s = JSON.parse(stockage.getItem(cle) ?? "null") as { user?: User } | null;
      if (s?.user?.id) return s.user;
    }
  } catch {
    /* stockage illisible */
  }
  return null;
}
