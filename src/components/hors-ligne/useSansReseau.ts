import { useEffect, useState } from "react";

/** Faux au premier rendu (comme le serveur), puis l'état du téléphone. */
export function useSansReseau(): boolean {
  const [sans, setSans] = useState(false);
  useEffect(() => {
    const lire = () => setSans(navigator.onLine === false);
    lire();
    window.addEventListener("online", lire);
    window.addEventListener("offline", lire);
    return () => {
      window.removeEventListener("online", lire);
      window.removeEventListener("offline", lire);
    };
  }, []);
  return sans;
}
