/**
 * La liste « À emporter » d'une étape, en fenêtre (planning, départs, « Mon planning »). La base dit qui peut cocher ;
 * « modifie » (compte qui modifie l'étape) ajoute la création, la mise à jour et le matériel.
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { rpcEtape } from "@/lib/etape/client";
import { appliquer, type Ligne, type Liste, type Quoi } from "@/lib/etape/regles";
import { ListeEmporter } from "./ListeEmporter";
import { CLE_DEPART } from "./Manque";

export type CibleListe = { etape_id: string; titre: string; sousTitre: string; numero: string; date: string };
type Lu = { acces: "non" } | { acces: "ouvert"; coche: boolean; liste: Liste | null };

export function ContenuListe({ cible, jeton, modifie }: { cible: CibleListe; jeton: string | null; modifie: boolean }) {
  const [lu, setLu] = useState<Lu | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [nom, setNom] = useState("");
  const [quantite, setQuantite] = useState("1");
  const qc = useQueryClient();
  // « Il manque » se relit après chaque geste sur la liste.
  const changee = () => void qc.invalidateQueries({ queryKey: [CLE_DEPART] });
  const lire = useCallback(async () => {
    try {
      setLu(await rpcEtape<Lu>("etape_emporter_lire", { _jeton: jeton, _etape: cible.etape_id }));
    } catch (e) {
      setErreur((e as Error).message);
    }
  }, [jeton, cible.etape_id]);
  useEffect(() => {
    void lire();
    // Plusieurs personnes cochent : la fenêtre ouverte se relit.
    const t = setInterval(() => document.visibilityState === "visible" && void lire(), 10_000);
    return () => clearInterval(t);
  }, [lire]);

  const faire = async (n: string, a: Record<string, unknown>) => {
    setOccupe(true);
    setErreur(null);
    try {
      const liste = await rpcEtape<Liste>(n, a);
      setLu({ acces: "ouvert", coche: true, liste });
      changee();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setOccupe(false);
    }
  };
  const cocher = async (l: Ligne, quoi: Quoi, valeur: boolean, mot?: string) => {
    if (lu?.acces !== "ouvert" || !lu.liste) return;
    const avant = lu.liste;
    setErreur(null);
    setLu({ ...lu, liste: appliquer(avant, l.id, quoi, valeur, "moi", mot) });
    try {
      const r = await rpcEtape<{ ok?: boolean; refus?: string; liste?: Liste }>("etape_cocher", {
        _jeton: jeton, _cle: crypto.randomUUID(), _ligne: l.id, _quoi: quoi, _valeur: valeur, _mot: mot ?? null, _generation: avant.generation,
      });
      if (r.refus) {
        setErreur(r.refus);
        await lire();
      } else if (r.liste) {
        setLu({ ...lu, liste: r.liste });
        changee();
      }
    } catch {
      setLu({ ...lu, liste: avant });
      setErreur("Pas de réseau : la case n'est pas notée. Réessayez.");
    }
  };

  if (!lu)
    return erreur ? <p role="alert" className="text-sm">{erreur}</p> : <Loader2 className="mx-auto h-6 w-6 animate-spin" aria-label="Chargement de la liste" />;
  if (lu.acces !== "ouvert") return <p className="text-sm">Cette liste n'est pas accessible avec votre accès.</p>;
  const liste = lu.liste;
  return (
    <div className="space-y-3">
      {erreur && <p role="alert" className="rounded-lg border border-destructive px-3 py-2 text-sm">{erreur}</p>}
      {!liste ? (
        <>
          <p className="text-sm text-muted-foreground">Pas encore de liste pour cette étape.</p>
          {modifie && (
            <Button disabled={occupe} onClick={() => void faire("etape_liste_preparer", { _etape: cible.etape_id })}>
              Créer la liste à emporter
            </Button>
          )}
        </>
      ) : (
        <>
          <ListeEmporter
            liste={liste}
            tete={cible}
            {...(lu.coche ? { onCocher: (l: Ligne, q: Quoi, v: boolean, mot?: string) => void cocher(l, q, v, mot) } : {})}
            {...(modifie ? { onRetirer: (l: Ligne) => void faire("etape_liste_materiel", { _etape: cible.etape_id, _x: { retirer: l.id } }) } : {})}
          />
          {modifie && (
            <div className="space-y-2">
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!nom.trim()) return;
                  void faire("etape_liste_materiel", { _etape: cible.etape_id, _x: { nom: nom.trim(), quantite: quantite.replace(",", ".") || "1" } }).then(() => setNom(""));
                }}
              >
                <label className="min-w-0 flex-1 text-sm">Ajouter du matériel<Input value={nom} maxLength={200} onChange={(e) => setNom(e.target.value)} /></label>
                <label className="w-20 text-sm">Quantité<Input inputMode="decimal" value={quantite} onChange={(e) => setQuantite(e.target.value)} /></label>
                <Button type="submit" variant="outline" disabled={occupe || !nom.trim()}>Ajouter</Button>
              </form>
              <Button variant="outline" size="sm" disabled={occupe} onClick={() => void faire("etape_liste_preparer", { _etape: cible.etape_id })}>
                Mettre la liste à jour avec les pièces du chantier
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function DialogueListe({ cible, jeton, modifie, onFermer }: { cible: CibleListe; jeton: string | null; modifie: boolean; onFermer: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onFermer()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>À emporter · {cible.titre}</DialogTitle>
          <DialogDescription>{cible.sousTitre}</DialogDescription>
        </DialogHeader>
        <ContenuListe cible={cible} jeton={jeton} modifie={modifie} />
      </DialogContent>
    </Dialog>
  );
}
