/**
 * Sur /dispos, interrupteur ouvert : ajouter l'icône sur un iPhone (elle ne partage pas la mémoire de Safari), ou
 * quitter la page ouverte à l'intérieur de WhatsApp ou Messenger. Sur Android, l'icône partage la mémoire de Chrome :
 * aucune étape.
 */
import { useEffect, useState } from "react";
import { appareil, type Appareil } from "@/lib/hors-ligne/installation";

const CLE_SANS_ICONE = "staffing-hl-sans-icone";
const BOUTON = "min-h-[48px] w-full rounded-[10px] border border-su-filet bg-su-carte px-4 text-[15px] font-semibold";

export function Installation({ connu, children }: { connu: boolean; children?: React.ReactNode }) {
  const [app, setApp] = useState<Appareil | null>(null);
  const [sansIcone, setSansIcone] = useState(false);
  const [copie, setCopie] = useState(false);
  useEffect(() => {
    setApp(appareil());
    try {
      setSansIcone(window.localStorage.getItem(CLE_SANS_ICONE) === "oui");
    } catch {
      /* ignore */
    }
  }, []);
  if (!app) return null;

  if (app.messagerie) {
    const lien = `${window.location.origin}/dispos?vue=heures`;
    return (
      <>
        <section aria-label="Ouvrir ailleurs" className="mb-4 space-y-2 rounded-xl border-2 border-su-orange bg-su-carte p-4">
          <h2 className="font-sora text-lg font-semibold">{app.ios ? "Ouvre dans Safari" : "Ouvre dans Chrome"}</h2>
          <p className="text-[15px]">Copiez ce lien, puis collez-le dans {app.ios ? "Safari" : "Chrome"}.</p>
          <p className="select-all break-all rounded-lg bg-su-fond px-3 py-2 text-[15px]">{lien}</p>
          <button
            type="button"
            className={BOUTON}
            onClick={() => void navigator.clipboard?.writeText(lien).then(() => setCopie(true), () => undefined)}
          >
            {copie ? "Lien copié" : "Copier le lien"}
          </button>
        </section>
        {children}
      </>
    );
  }
  if (!app.ios || app.installe || sansIcone) return <>{children}</>;

  return (
    <>
      <section aria-label="Ajouter Staffing à l'écran d'accueil" className="mb-4 space-y-2 rounded-xl border-2 border-su-bleu bg-su-carte p-4">
        <h2 className="font-sora text-lg font-semibold">Ajoutez Staffing à l'écran d'accueil</h2>
        <ol className="list-decimal space-y-1 pl-5 text-[15px]">
          <li>Touchez le bouton Partager de Safari.</li>
          <li>Choisissez « Sur l'écran d'accueil ».</li>
          <li>Ouvrez Staffing depuis la nouvelle icône, puis identifiez-vous.</li>
        </ol>
        {connu && (
          <p className="rounded-lg border border-su-orange px-3 py-2 text-[15px]">
            S'identifier de nouveau remplace votre accès actuel. Si vous avez déjà des heures, votre chef devra taper
            le code à quatre chiffres.
          </p>
        )}
        <button
          type="button"
          className={BOUTON}
          onClick={() => {
            try {
              window.localStorage.setItem(CLE_SANS_ICONE, "oui");
            } catch {
              /* ignore */
            }
            setSansIcone(true);
          }}
        >
          Continuer sans icône
        </button>
      </section>
      {/* Pas encore identifié : l'icône d'abord. */}
      {connu && children}
    </>
  );
}
