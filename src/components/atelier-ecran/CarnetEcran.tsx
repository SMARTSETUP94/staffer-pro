/** Au métier Peinture : l'onglet « Carnet », la vue « Ça sèche » et le carnet sous chaque teinte d'une pièce. */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Camera, Check, Droplets, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Fiches, LesPlusProches, LigneFiche, ouvertureNeuve, trouverFiche, type Ouverture } from "@/components/carnet/Carnet";
import { jour, Pastille, PhotoCarnet } from "@/components/carnet/VueFiche";
import { depuisTeinte, momentSec, type Fiche } from "@/lib/carnet/regles";
import type { EtatFinition, Teinte } from "@/lib/fabrication/fiche-finition";
import type { CarnetTablette } from "./useCarnet";

/** Tant qu'une fiche est en saisie, l'écran reste ouvert. */
function useSaisie(carnet: CarnetTablette, ouverture: Ouverture) {
  useEffect(() => { carnet.saisie(ouverture.mode === "saisie"); return () => carnet.saisie(false); }, [ouverture.mode]);
}

function Servir({ carnet, fiche, cle, affaireId }: { carnet: CarnetTablette; fiche: Fiche; cle: string; affaireId: string | null }) {
  if (!affaireId || fiche.chantiers.some((c) => c.id === affaireId)) return null;
  return <Button variant="outline" className="h-16 px-6 text-xl" onClick={() => void carnet.servir(fiche.id, cle)}><Check />Elle sert sur ce chantier</Button>;
}

export function OngletCarnet({ carnet }: { carnet: CarnetTablette }) {
  const [ouverture, setOuverture] = useState<Ouverture>({ mode: "liste" });
  useSaisie(carnet, ouverture);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4" aria-label="Carnet de teintes">
      <Fiches source={carnet.source} ouverture={ouverture} setOuverture={setOuverture} dire={carnet.dire} />
    </div>
  );
}

export function CaSecheEcran({ carnet, maintenant }: { carnet: CarnetTablette; maintenant: Date }) {
  const q = useQuery({ queryKey: carnet.cleSeche, queryFn: () => carnet.seche(), refetchInterval: 30_000, retry: false });
  const lignes = (q.data ?? []).filter((l) => momentSec(l.fin, maintenant) !== null);
  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" aria-label="Ça sèche">
      {q.isPending && <p className="text-xl">Chargement…</p>}
      {q.isError && <p role="alert" className="text-xl text-destructive">Liste indisponible pour le moment.</p>}
      {q.data && lignes.length === 0 && <p className="text-2xl">Rien ne sèche en ce moment.</p>}
      <ol className="space-y-3">
        {lignes.map((l) => (
          <li key={l.piece_id} className="flex flex-wrap items-center gap-4 rounded-md border border-border bg-card p-4 text-xl">
            <Droplets className="h-10 w-10 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 flex-1"><span className="block text-2xl font-bold break-words">{[l.code, l.piece].filter(Boolean).join(" · ")}</span>
              <span className="block text-muted-foreground break-words">{[l.numero, l.chantier].filter(Boolean).join(" · ")} · après « {l.etape} »</span></span>
            <span className="text-2xl font-bold">Prête {momentSec(l.fin, maintenant)!.startsWith("le ") ? momentSec(l.fin, maintenant) : `à ${momentSec(l.fin, maintenant)}`}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** En tête de l'onglet « Teintes » : les échantillons que le bureau attend. */
export function EchantillonsDemandes({ carnet }: { carnet: CarnetTablette }) {
  const [enCours, setEnCours] = useState<string | null>(null);
  const demandes = carnet.etat?.demandes ?? [];
  if (!demandes.length) return null;
  return (
    <section className="ae-fm-bloc space-y-3" aria-label="Échantillons demandés">
      <h3>Échantillons demandés</h3>
      <ul className="space-y-3">
        {demandes.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-4 rounded-md border-2 border-warning bg-card p-4 text-xl">
            <Pastille couleur={e.couleur} taille={64} />
            <span className="min-w-0 flex-1"><span className="block font-bold break-words">{e.nom}</span>
              <span className="block">{e.voulu_le ? `Pour le ${jour(`${e.voulu_le}T12:00:00Z`)}` : "Date non précisée"}{e.a_qui ? ` · pour ${e.a_qui}` : ""}</span>
              {e.mot && <span className="block text-muted-foreground break-words">{e.mot}</span>}</span>
            {e.photos.map((p) => <PhotoCarnet key={p.id} source={carnet.source} id={p.id} par={p.par} le={p.le} />)}
            {e.photos.length < 4 && (
              <Button asChild variant="outline" className="h-16 px-5 text-xl">
                <label className="cursor-pointer"><Camera />Photo
                  <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label={`Photo de l’échantillon ${e.nom}`}
                    onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ""; if (f) void import("@/lib/chantier/photo").then(({ enJpeg }) => enJpeg(f)).then((b) => carnet.photoEchantillon(e.id, b)).catch(() => carnet.dire("Cette image ne se lit pas.", true)); }} />
                </label>
              </Button>
            )}
            <Button className="h-16 px-8 text-xl" disabled={enCours === e.id} onClick={() => { setEnCours(e.id); void carnet.fait(e.id).finally(() => setEnCours(null)); }}><Check />Fait</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Sous une teinte de la pièce : « Dans le carnet », sinon « Garder cette teinte » ; et les plus proches. */
export function CarnetDeLaTeinte({ carnet, teinte, etat, onOuvrir }: { carnet: CarnetTablette; teinte: Teinte; etat: EtatFinition; onOuvrir: (o: Ouverture, cle: string) => void }) {
  const [proches, setProches] = useState(false);
  const lu = carnet.etat?.teintes.find((t) => t.cle === teinte.cle);
  if (!carnet.etat) return null;
  const choisie = etat.references.find((r) => r.cle === teinte.cle) ?? teinte.reference;
  const garder = () => onOuvrir(ouvertureNeuve(depuisTeinte({ demande: teinte.demande, ecran: teinte.ecran, finition: teinte.finition, aspect: teinte.aspect,
    nuancier: choisie?.nuancier ?? null, code: choisie?.code ?? null }), teinte.cle), teinte.cle);
  return (
    <div className="space-y-2">
      {lu?.carnet.length ? (
        <>
          <p className="flex items-center gap-2 font-bold"><BookOpen aria-hidden="true" />Dans le carnet</p>
          <ul className="grid grid-cols-1 gap-2">{lu.carnet.map((f) => <li key={f.id}><LigneFiche fiche={f} grand onOuvrir={() => onOuvrir({ mode: "fiche", fiche: f }, teinte.cle)} /></li>)}</ul>
        </>
      ) : <Button className="h-16 px-6 text-xl" onClick={garder}><Save />Garder cette teinte</Button>}
      <Button variant="outline" className="h-14 px-5 text-lg" aria-expanded={proches} onClick={() => setProches((p) => !p)}>Les plus proches</Button>
      {proches && <LesPlusProches source={carnet.source} couleur={teinte.ecran} onOuvrir={(p) => void trouverFiche(carnet.source, p)
        .then((f) => { if (f) onOuvrir({ mode: "fiche", fiche: f }, teinte.cle); else carnet.dire("Fiche introuvable.", true); })
        .catch(() => carnet.dire("Carnet indisponible pour le moment.", true))} />}
    </div>
  );
}

/** La fiche ouverte depuis une teinte : à la place des teintes, avec le retour. */
export function FicheDepuisTeinte({ carnet, ouverture, setOuverture, cle, affaireId }: { carnet: CarnetTablette; ouverture: Ouverture; setOuverture: (o: Ouverture) => void; cle: string; affaireId: string | null }) {
  useSaisie(carnet, ouverture);
  return <Fiches source={carnet.source} ouverture={ouverture} setOuverture={setOuverture} dire={carnet.dire} retour="Teintes" actionsFiche={(f) => <Servir carnet={carnet} fiche={f} cle={cle} affaireId={affaireId} />} />;
}
