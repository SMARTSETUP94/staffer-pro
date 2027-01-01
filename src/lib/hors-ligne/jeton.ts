/** Le jeton du téléphone (/dispos), gardé dans le navigateur et en témoin de connexion. */
export const CLE_JETON = "setup_dispos_jeton";

export function lireJeton(): string | null {
  try {
    const ls = window.localStorage.getItem(CLE_JETON);
    if (ls) return ls;
  } catch {
    /* stockage indisponible */
  }
  const m = document.cookie.match(new RegExp(`(?:^|; )${CLE_JETON}=([0-9a-f]{64})`));
  return m ? m[1]! : null;
}
export function ecrireJeton(j: string | null) {
  if (j) {
    window.localStorage.setItem(CLE_JETON, j);
    document.cookie = `${CLE_JETON}=${j}; path=/dispos; max-age=${60 * 60 * 24 * 400}; samesite=lax; secure`;
  } else {
    window.localStorage.removeItem(CLE_JETON);
    for (const chemin of ["/dispos", "/"]) document.cookie = `${CLE_JETON}=; path=${chemin}; max-age=0`;
  }
}
