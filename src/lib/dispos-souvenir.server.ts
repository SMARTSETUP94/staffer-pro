import { getRequest, setCookie } from "@tanstack/react-start/server";

/** Le même nom que celui que lit la page /dispos. */
const CLE = "setup_dispos_jeton";

/**
 * Posé par le serveur et non par la page : sur iPhone, Safari efface au bout de sept jours sans visite
 * ce qu'une page a écrit elle-même (localStorage et document.cookie), pas ce que le serveur a posé.
 */
export function poserSouvenir(jeton: string) {
  const requete = getRequest();
  const origine = requete.headers.get("origin");
  if (!origine || origine !== new URL(requete.url).origin) throw new Error("Origine refusée");
  // Lisible par la page, comme le souvenir qu'elle écrit déjà : même jeton, même portée.
  setCookie(CLE, jeton, {
    httpOnly: false,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 400 * 24 * 60 * 60,
  });
}
