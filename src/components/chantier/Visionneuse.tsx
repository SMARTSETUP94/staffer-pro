/** Un plan ouvert en grand : image, PDF (le lecteur de la tablette, chargé au besoin), ou fichier à ouvrir à part. */
import { lazy, Suspense, useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { phraseVersion } from "@/lib/chantier/regles";
import type { DocumentChantier } from "@/lib/chantier/types";
import "./chantier.css";

const PlanPdf = lazy(() =>
  import("@/components/atelier-ecran/PlanPdf").then((m) => ({ default: m.PlanPdf })),
);

export function Visionneuse({
  document: d,
  contenu,
  horsLigne,
  onFermer,
  onProbleme,
}: {
  document: DocumentChantier;
  contenu: Blob;
  horsLigne: boolean;
  onFermer: () => void;
  onProbleme: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const u = URL.createObjectURL(contenu.type ? contenu : new Blob([contenu], { type: d.mime }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [contenu, d.mime]);
  useEffect(() => {
    const avant = window.document.body.style.overflow;
    window.document.body.style.overflow = "hidden";
    return () => {
      window.document.body.style.overflow = avant;
    };
  }, []);
  const image = d.mime.startsWith("image/");
  const pdf = d.mime === "application/pdf";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={d.nom}
      className="fixed inset-0 z-[60] flex flex-col bg-su-fond text-su-texte"
    >
      <div className="flex items-center gap-2 border-b border-su-filet bg-su-carte px-3 py-2">
        <div className="min-w-0 flex-1">
          <strong className="block truncate text-base font-semibold">{d.nom}</strong>
          {horsLigne && <span className="block text-sm text-su-orange">{phraseVersion(d)}</span>}
        </div>
        {(image || pdf) && (
          <>
            <button
              type="button"
              aria-label="Rétrécir"
              className="h-12 w-12 rounded-[10px] border border-su-filet text-xl font-semibold"
              onClick={() => setZoom((z) => Math.max(1, z / 1.4))}
            >
              −
            </button>
            <button
              type="button"
              aria-label="Agrandir"
              className="h-12 w-12 rounded-[10px] border border-su-filet text-xl font-semibold"
              onClick={() => setZoom((z) => Math.min(5, z * 1.4))}
            >
              +
            </button>
          </>
        )}
        <button
          type="button"
          aria-label="Fermer"
          className="flex h-12 w-12 items-center justify-center rounded-[10px] border border-su-filet"
          onClick={onFermer}
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      {url && image && (
        <div className="min-h-0 flex-1 overflow-auto">
          <img
            src={url}
            alt={d.nom}
            className="mx-auto block max-w-none"
            style={{ width: `${zoom * 100}%` }}
          />
        </div>
      )}
      {url && pdf && (
        <div className="mc-lecteur">
          <Suspense
            fallback={<Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-su-second" />}
          >
            <PlanPdf
              key={url}
              url={url}
              filename={d.nom}
              zoom={zoom}
              onZoom={setZoom}
              onProbleme={onProbleme}
              problemeInactif={false}
            />
          </Suspense>
        </div>
      )}
      {url && !image && !pdf && (
        <div className="space-y-3 p-4 text-center">
          <p>Ce fichier s'ouvre dans une autre application.</p>
          <a
            href={url}
            download={d.nom}
            className="inline-flex min-h-[52px] items-center rounded-xl bg-su-bleu px-5 font-semibold text-su-carte"
          >
            Ouvrir le fichier
          </a>
        </div>
      )}
    </div>
  );
}
