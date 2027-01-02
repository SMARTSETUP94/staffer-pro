/** Une fiche du carnet, lisible à deux mètres sur la tablette : référence, recette, séchage, photos, chantiers. */
import { Camera, Pencil } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { NOM_EFFET, PHOTOS_MAX, referenceLisible, type Fiche } from "@/lib/carnet/regles";
import { usePhoto, type SourceCarnet } from "./source";

export const jour = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
export const heuresLisibles = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : `${String(h).replace(".", ",")} h`);
export const Pastille = ({ couleur, taille }: { couleur: string | null; taille: number }) => (
  <span className="inline-block shrink-0 rounded-md border border-border" aria-hidden="true"
    style={{ width: taille, height: taille, background: couleur ?? "repeating-linear-gradient(45deg, var(--muted), var(--muted) 6px, var(--card) 6px, var(--card) 12px)" }} />
);

export function PhotoCarnet({ source, id, par, le }: { source: Pick<SourceCarnet, "photo">; id: string; par: string; le: string }) {
  const url = usePhoto(source, id);
  if (!url) return <div className="h-40 w-40 animate-pulse rounded-md bg-muted" />;
  return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Photo de ${par}, ${jour(le)}`} className="h-40 w-40 rounded-md border border-border object-cover" /></a>;
}

export function VueFiche({ fiche, source, onCorriger, onPhoto, envoiPhoto, actions }: {
  fiche: Fiche; source: SourceCarnet; onCorriger?: () => void; onPhoto?: (file: File) => void; envoiPhoto?: boolean; actions?: ReactNode;
}) {
  const grand = source.grand;
  const lignes: [string, string][] = [
    ["Produit", fiche.produit], ["Brillance", fiche.brillance], ["Support", fiche.support], ["Application", fiche.application],
    ["Couches", fiche.couches === null ? "" : String(fiche.couches)],
    ["Entre deux couches", fiche.sechage_couches_h === null ? "" : heuresLisibles(fiche.sechage_couches_h)],
    ["Avant de manipuler", fiche.sechage_manip_h === null ? "" : heuresLisibles(fiche.sechage_manip_h)],
    ["Effet", fiche.effet ? NOM_EFFET[fiche.effet] : ""],
  ];
  return (
    <article className={cn("space-y-4", grand ? "text-xl" : "text-sm")}>
      <div className="flex flex-wrap items-start gap-4">
        <Pastille couleur={fiche.couleur} taille={grand ? 112 : 64} />
        <div className="min-w-0 flex-1">
          <h3 className={cn("font-bold break-words", grand ? "text-3xl" : "text-lg")}>{fiche.nom}</h3>
          <p className={cn("font-semibold", !fiche.code && "text-warning")}>{referenceLisible(fiche)}</p>
          <p className="text-muted-foreground">{fiche.maj_par}, le {jour(fiche.maj_le)}{fiche.version > 1 ? ` · version ${fiche.version}` : ""}</p>
        </div>
      </div>
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {lignes.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="font-semibold break-words">{v}</dd></div>)}
      </dl>
      <section>
        <h4 className="font-bold">Recette</h4>
        {fiche.recette.length === 0 ? <p className="text-muted-foreground">Pas encore notée.</p> : (
          <table className="mt-1 w-full max-w-xl text-left"><thead><tr className="text-muted-foreground"><th className="py-1 font-medium">Composant</th><th className="py-1 text-right font-medium">Quantité</th></tr></thead>
            <tbody>{fiche.recette.map((l, i) => <tr key={i} className="border-t border-border"><td className="py-2 font-semibold break-words">{l.nom}</td><td className="py-2 text-right whitespace-nowrap">{[l.quantite, l.unite].filter(Boolean).join(" ") || "—"}</td></tr>)}</tbody></table>
        )}
      </section>
      {fiche.mot && <p className="whitespace-pre-wrap break-words">{fiche.mot}</p>}
      <section className="space-y-2">
        <h4 className="font-bold">Photos</h4>
        {fiche.photos.length === 0 && <p className="text-muted-foreground">Sans photo.</p>}
        <div className="flex flex-wrap gap-3">{fiche.photos.map((p) => <PhotoCarnet key={p.id} source={source} id={p.id} par={p.par} le={p.le} />)}</div>
      </section>
      {fiche.chantiers.length > 0 && <p><span className="text-muted-foreground">A servi sur : </span>{fiche.chantiers.map((c) => [c.numero, c.nom].filter(Boolean).join(" · ")).join(", ")}</p>}
      <div className="flex flex-wrap gap-3">
        {onCorriger && <Button variant="outline" className={grand ? "h-16 px-6 text-xl" : ""} onClick={onCorriger}><Pencil />Corriger</Button>}
        {onPhoto && fiche.photos.length < PHOTOS_MAX && (
          <Button asChild variant="outline" className={grand ? "h-16 px-6 text-xl" : ""} disabled={envoiPhoto}>
            <label className="cursor-pointer"><Camera />{envoiPhoto ? "Envoi…" : "Ajouter une photo"}
              <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Ajouter une photo à la fiche" disabled={envoiPhoto} onChange={(e) => { const file = e.target.files?.[0]; if (file) onPhoto(file); e.target.value = ""; }} />
            </label>
          </Button>
        )}
        {actions}
      </div>
    </article>
  );
}
