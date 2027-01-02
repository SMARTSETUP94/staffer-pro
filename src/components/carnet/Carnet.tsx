/** Le carnet : chercher, ouvrir une fiche, la corriger, en écrire une. La même vue sur la tablette et au bureau. */
import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { FICHE_VIDE, plusProches, referenceLisible, type Fiche, type SaisieComplete } from "@/lib/carnet/regles";
import { FormulaireFiche } from "./FormulaireFiche";
import { Pastille, VueFiche } from "./VueFiche";
import type { Ecrit, SourceCarnet } from "./source";

export const PHRASE_ECHANTILLON = "À comparer avec un échantillon, l’écran ne suffit pas.";

export function LigneFiche({ fiche, grand, onOuvrir }: { fiche: Pick<Fiche, "id" | "nom" | "nuancier" | "code" | "couleur" | "brillance">; grand: boolean; onOuvrir: () => void }) {
  return (
    <button type="button" onClick={onOuvrir} className={cn("flex w-full items-center gap-3 rounded-md border border-border bg-card text-left hover:bg-muted", grand ? "min-h-20 p-3 text-xl" : "p-2 text-sm")}>
      <Pastille couleur={fiche.couleur} taille={grand ? 56 : 36} />
      <span className="min-w-0 flex-1"><span className="block truncate font-bold">{fiche.nom}</span><span className="block truncate text-muted-foreground">{[referenceLisible(fiche), fiche.brillance].filter(Boolean).join(" · ")}</span></span>
    </button>
  );
}

/** La fiche entière d'une teinte proche : retrouvée par son nom. */
export async function trouverFiche(source: SourceCarnet, t: { id: string; nom: string }): Promise<Fiche | null> {
  for (let debut = 0; ; debut += 30) {
    const page = await source.chercher(t.nom, debut);
    const f = page.lignes.find((x) => x.id === t.id);
    if (f || debut + 30 >= page.total) return f ?? null;
  }
}

/** Cinq teintes voisines d'une couleur du chantier. */
export function LesPlusProches({ source, couleur, onOuvrir }: { source: SourceCarnet; couleur: string; onOuvrir: (t: { id: string; nom: string }) => void }) {
  const q = useQuery({ queryKey: [...source.cle, "couleurs"], queryFn: () => source.couleurs(), staleTime: 60_000, retry: false });
  const proches = plusProches(couleur, q.data ?? []);
  return (
    <div className="space-y-2" aria-live="polite">
      <p className={cn("font-semibold", source.grand && "text-xl")}>{PHRASE_ECHANTILLON}</p>
      {q.isPending && <p>Recherche…</p>}
      {q.isError && <p role="alert" className="text-destructive">Carnet indisponible pour le moment.</p>}
      {q.data && proches.length === 0 && <p className="text-muted-foreground">Aucune teinte du carnet avec une couleur notée.</p>}
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">{proches.map((p) => <li key={p.id}><LigneFiche fiche={{ ...p, brillance: p.brillance ?? "" }} grand={source.grand} onOuvrir={() => onOuvrir(p)} /></li>)}</ul>
    </div>
  );
}

const complete = (f: Fiche): SaisieComplete => ({ nom: f.nom, nuancier: f.nuancier, code: f.code, produit: f.produit, brillance: f.brillance, support: f.support,
  application: f.application, couches: f.couches, sechage_couches_h: f.sechage_couches_h, sechage_manip_h: f.sechage_manip_h, recette: f.recette, effet: f.effet, mot: f.mot, couleur: f.couleur });

export type Ouverture =
  | { mode: "liste" }
  | { mode: "fiche"; fiche: Fiche }
  | { mode: "saisie"; fiche: Fiche | null; depart: SaisieComplete; cle: string | null };

export const ouvertureNeuve = (depart: SaisieComplete = FICHE_VIDE, cle: string | null = null): Ouverture => ({ mode: "saisie", fiche: null, depart, cle });

/** Après une écriture : ce qu'il faut dire à la personne. */
export function direEcrit(r: Ecrit): { message: string; erreur: boolean } {
  if ("refus" in r) return { message: r.refus, erreur: true };
  if ("attente" in r) return { message: "Pas de réseau : la tablette garde la fiche et l’enverra toute seule.", erreur: false };
  if (r.conflit) return { message: "Quelqu’un a corrigé cette fiche entre-temps. Voici sa version : refaites votre correction.", erreur: true };
  if (r.photo === "en_attente") return { message: "Fiche enregistrée. La photo partira dès que le réseau revient.", erreur: false };
  if (r.photo === "refusee") return { message: `Fiche enregistrée, photo refusée : ${r.refusPhoto ?? ""}`, erreur: true };
  return { message: "Fiche enregistrée.", erreur: false };
}

export function Fiches({ source, ouverture, setOuverture, dire, actionsFiche, entete, retour = "Carnet" }: {
  source: SourceCarnet; ouverture: Ouverture; setOuverture: (o: Ouverture) => void; dire: (message: string, erreur: boolean) => void;
  actionsFiche?: (f: Fiche) => ReactNode; entete?: ReactNode; retour?: string;
}) {
  const qc = useQueryClient();
  const grand = source.grand;
  const [saisie, setSaisie] = useState(""); const [q, setQ] = useState(""); const [debut, setDebut] = useState(0);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => { const t = setTimeout(() => { setQ(saisie); setDebut(0); }, 300); return () => clearTimeout(t); }, [saisie]);
  const page = useQuery({ queryKey: [...source.cle, "chercher", q, debut], queryFn: () => source.chercher(q, debut), retry: false, placeholderData: (a) => a, refetchInterval: 60_000 });
  const relire = () => qc.invalidateQueries({ queryKey: source.cle });

  async function enregistrer(fiche: SaisieComplete, photo: Blob | null) {
    if (ouverture.mode !== "saisie" || !source.enregistrer) return;
    setEnvoi(true);
    try {
      const r = await source.enregistrer({ teinte: ouverture.fiche?.id ?? null, version: ouverture.fiche?.version ?? null, fiche, photo, cle: ouverture.cle });
      const m = direEcrit(r); dire(m.message, m.erreur);
      if ("ligne" in r) setOuverture({ mode: "fiche", fiche: r.ligne });
      else if ("attente" in r) setOuverture({ mode: "liste" });
      await relire();
    } catch { dire("Fiche non enregistrée. Réessayez.", true); }
    finally { setEnvoi(false); }
  }
  async function photoSeule(f: Fiche, fichier: File) {
    if (!source.ajouterPhoto) return;
    setEnvoi(true);
    try {
      const { enJpeg } = await import("@/lib/chantier/photo");
      const r = await source.ajouterPhoto(f, await enJpeg(fichier));
      if ("refus" in r) dire(r.refus, true);
      else if ("attente" in r) dire("Pas de réseau : la photo partira toute seule.", false);
      else { dire("Photo enregistrée.", false); await relire(); const neuf = (await source.chercher(q, debut)).lignes.find((x) => x.id === f.id); if (neuf) setOuverture({ mode: "fiche", fiche: neuf }); }
    } catch { dire("Photo non enregistrée.", true); }
    finally { setEnvoi(false); }
  }

  if (ouverture.mode === "saisie") return (
    <FormulaireFiche titre={ouverture.fiche ? "Corriger la fiche" : "Garder une teinte"} initiale={ouverture.fiche ? complete(ouverture.fiche) : ouverture.depart}
      grand={grand} avecPhoto={Boolean(source.ajouterPhoto)} photos={ouverture.fiche?.photos.length ?? 0} envoi={envoi}
      onEnregistrer={(f, p) => void enregistrer(f, p)} onAnnuler={() => setOuverture(ouverture.fiche ? { mode: "fiche", fiche: ouverture.fiche } : { mode: "liste" })} />
  );
  if (ouverture.mode === "fiche") {
    const f = page.data?.lignes.find((x) => x.id === ouverture.fiche.id) ?? ouverture.fiche;
    return (
      <div className="space-y-4">
        <Button variant="ghost" className={grand ? "h-14 text-xl" : ""} onClick={() => setOuverture({ mode: "liste" })}><ArrowLeft />{retour}</Button>
        <VueFiche fiche={f} source={source} envoiPhoto={envoi}
          onCorriger={source.enregistrer && !f.retiree ? () => setOuverture({ mode: "saisie", fiche: f, depart: complete(f), cle: null }) : undefined}
          onPhoto={source.ajouterPhoto && !f.retiree ? (file) => void photoSeule(f, file) : undefined}
          actions={actionsFiche?.(f)} />
      </div>
    );
  }
  const total = page.data?.total ?? 0;
  return (
    <div className="space-y-3">
      {entete}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1">
          <Search className={cn("absolute left-3 text-muted-foreground", grand ? "top-5 h-6 w-6" : "top-2.5 h-4 w-4")} aria-hidden="true" />
          <Input type="search" aria-label="Chercher dans le carnet" placeholder="Nom, référence, chantier ou effet…" maxLength={100} className={cn(grand ? "h-16 pl-12 text-xl" : "pl-9")} value={saisie} onChange={(e) => setSaisie(e.target.value)} />
        </div>
        {source.enregistrer && <Button className={grand ? "h-16 px-6 text-xl" : ""} onClick={() => setOuverture(ouvertureNeuve())}><Plus />Nouvelle fiche</Button>}
      </div>
      {page.isError && <p role="alert" className="text-destructive">Carnet indisponible pour le moment.</p>}
      {page.isPending && <p>Chargement…</p>}
      {page.data && <p className="text-muted-foreground" role="status">{total === 0 ? (q ? "Aucune teinte trouvée." : "Le carnet est vide.") : `${total} teinte${total > 1 ? "s" : ""}, les plus récentes d’abord`}</p>}
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">{page.data?.lignes.map((f) => <li key={f.id}><LigneFiche fiche={f} grand={grand} onOuvrir={() => setOuverture({ mode: "fiche", fiche: f })} /></li>)}</ul>
      {total > 30 && (
        <div className="flex gap-3">
          <Button variant="outline" className={grand ? "h-14 text-lg" : ""} disabled={debut === 0} onClick={() => setDebut(Math.max(0, debut - 30))}>Précédentes</Button>
          <Button variant="outline" className={grand ? "h-14 text-lg" : ""} disabled={debut + 30 >= total} onClick={() => setDebut(debut + 30)}>Suivantes</Button>
        </div>
      )}
    </div>
  );
}
