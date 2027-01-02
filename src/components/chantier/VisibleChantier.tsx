/** « Visible sur le chantier », document par document, dans l'onglet Documents de l'affaire. */
import { lazy, Suspense, useEffect, useState } from "react";
import { HardHat, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { enJpeg } from "@/lib/chantier/photo";
import { jourMois } from "@/lib/chantier/regles";
import type { useDocumentsChantier } from "@/lib/chantier/bureau";
import type { AffaireDocument } from "@/hooks/use-affaire-documents";
import "./chantier.css";

const PlanPdf = lazy(() =>
  import("@/components/atelier-ecran/PlanPdf").then((m) => ({ default: m.PlanPdf })),
);
const JAMAIS = new Set(["devis_setup", "offre_fournisseur"]);
const estHeic = (d: AffaireDocument) =>
  /^image\/hei[cf]$/i.test(d.mime_type) || /\.(heic|heif)$/i.test(d.filename);
export const HEIC_ILLISIBLE =
  "Ce navigateur ne sait pas lire les photos HEIC : rien n'est montré sur le chantier. Ouvrez Staffing sur un iPhone, un iPad ou un Mac (Safari).";

export function VisibleChantier({
  doc,
  chantier,
  getSignedUrl,
}: {
  doc: AffaireDocument;
  chantier: ReturnType<typeof useDocumentsChantier>;
  getSignedUrl: (chemin: string) => Promise<string | null>;
}) {
  const [question, setQuestion] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const etat = chantier.etat;
  if (!etat) return null;
  const info = etat.visibles[doc.id];
  const faire = async (f: () => Promise<void>) => {
    setEnvoi(true);
    try {
      await f();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  };
  if (info)
    return (
      <span className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          <HardHat className="h-3 w-3" /> Visible sur le chantier
        </span>
        <span className="text-muted-foreground">
          allumé par {info.par ?? "?"} le {jourMois(info.le)}
        </span>
        {etat.peut && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={envoi}
            onClick={() => void faire(() => chantier.eteindre(doc.id))}
          >
            Retirer du chantier
          </Button>
        )}
      </span>
    );
  if (!etat.peut || JAMAIS.has(doc.categorie ?? "")) return null;
  const demande = !doc.categorie || estHeic(doc);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="h-7 gap-1 px-2 text-xs"
        disabled={envoi}
        onClick={() =>
          demande ? setQuestion(true) : void faire(() => chantier.allumer(doc.id, false))
        }
      >
        {envoi ? <Loader2 className="h-3 w-3 animate-spin" /> : <HardHat className="h-3 w-3" />}
        Montrer sur le chantier
      </Button>
      {question && (
        <Question
          doc={doc}
          getSignedUrl={getSignedUrl}
          onFermer={() => setQuestion(false)}
          onAllumer={(sansPrix, jpeg) =>
            faire(() =>
              jpeg
                ? chantier.allumerHeic(doc.id, sansPrix, jpeg)
                : chantier.allumer(doc.id, sansPrix),
            ).then(() => setQuestion(false))
          }
        />
      )}
    </>
  );
}

/** La page montre le document, et demande avant d'allumer. */
function Question({
  doc,
  getSignedUrl,
  onFermer,
  onAllumer,
}: {
  doc: AffaireDocument;
  getSignedUrl: (chemin: string) => Promise<string | null>;
  onFermer: () => void;
  onAllumer: (sansPrix: boolean, jpeg: Blob | null) => Promise<void>;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [jpeg, setJpeg] = useState<Blob | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [vu, setVu] = useState(false);
  const [coche, setCoche] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [zoom, setZoom] = useState(1);
  const heic = estHeic(doc);
  const image = doc.mime_type.startsWith("image/");
  const pdf = doc.mime_type === "application/pdf";
  const sansCategorie = !doc.categorie;

  useEffect(() => {
    let fini = false;
    let local: string | null = null;
    void (async () => {
      const u = await getSignedUrl(doc.storage_path);
      if (!u) return setErreur("Document introuvable.");
      if (!heic) return void (!fini && setUrl(u));
      try {
        const original = await (await fetch(u)).blob();
        const j = await enJpeg(original);
        if (fini) return;
        local = URL.createObjectURL(j);
        setJpeg(j);
        setUrl(local);
      } catch {
        if (!fini) setErreur(HEIC_ILLISIBLE);
      }
    })();
    return () => {
      fini = true;
      if (local) URL.revokeObjectURL(local);
    };
  }, [doc.id]);

  // Un fichier qui ne s'affiche pas ici doit être ouvert avant de répondre.
  const montre = heic ? !!jpeg : image || pdf ? !!url : vu;
  const pret = montre && (!sansCategorie || coche) && !erreur;

  return (
    <Dialog open onOpenChange={(o) => !o && onFermer()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Montrer sur le chantier</DialogTitle>
          <DialogDescription className="break-words">
            {doc.nom_lisible ?? doc.filename}
          </DialogDescription>
        </DialogHeader>
        {erreur ? (
          <p
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm"
          >
            {erreur}
          </p>
        ) : !url ? (
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
        ) : heic || image ? (
          <img src={url} alt={doc.filename} className="max-h-[55vh] w-full object-contain" />
        ) : pdf ? (
          <div className="mc-lecteur h-[55vh] flex-none">
            <Suspense fallback={<Loader2 className="mx-auto h-6 w-6 animate-spin" />}>
              <PlanPdf
                url={url}
                filename={doc.filename}
                zoom={zoom}
                onZoom={setZoom}
                onProbleme={onFermer}
                problemeInactif
              />
            </Suspense>
          </div>
        ) : (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="text-sm underline"
            onClick={() => setVu(true)}
          >
            Ouvrir le document pour le regarder
          </a>
        )}
        {sansCategorie && !erreur && (
          <label className="flex items-start gap-2 text-sm font-medium">
            <Checkbox
              checked={coche}
              disabled={!montre}
              onCheckedChange={(v) => setCoche(v === true)}
            />
            J'ai regardé : il n'y a aucun prix dedans
          </label>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onFermer}>
            Annuler
          </Button>
          <Button
            disabled={!pret || envoi}
            onClick={() => {
              setEnvoi(true);
              void onAllumer(sansCategorie && coche, jpeg).finally(() => setEnvoi(false));
            }}
          >
            {envoi && <Loader2 className="h-4 w-4 animate-spin" />}
            Montrer sur le chantier
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
