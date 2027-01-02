/**
 * La permanence sur la fiche du chantier (lot 2.37) : les rondes des derniers jours et ce qui n'allait pas, les
 * dépannages à regarder, les relais, et la liste de la ronde. Jamais un montant, jamais une durée.
 */
import { useEffect, useState } from "react";
import { ClipboardList, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { jourCourt } from "@/lib/heures-equipe";
import { nomPourquoi, nomReponse, REPONSES, type ReponseDepannage } from "@/lib/permanence/regles";
import {
  photoBureau,
  signatureDepannage,
  usePermanenceBureau,
  type AutreListe,
  type BureauPermanence,
  type DepannageBureau,
} from "@/lib/permanence/bureau";

export function PermanenceChantier({ affaireId }: { affaireId: string }) {
  const p = usePermanenceBureau(affaireId);
  const d = p.donnees;
  const [liste, setListe] = useState(false);
  if (!d) return null;
  const vide = !d.rondes.length && !d.depannages.length && !d.relais.length && !d.points.length;
  if (vide && !d.peut_liste) return null;
  const aRegarder = d.depannages.filter((x) => !x.reponse).length;
  return (
    <section aria-label="Permanence" className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <ClipboardList className="h-4 w-4" aria-hidden /> Permanence
          {aRegarder > 0 && (
            <span className="rounded-full bg-amber-100 px-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">
              {aRegarder} dépannage{aRegarder > 1 ? "s" : ""} à regarder
            </span>
          )}
        </h2>
        {d.peut_liste && (
          <Button size="sm" variant="outline" onClick={() => setListe(true)}>
            {d.points.length ? `Liste de la ronde (${d.points.length})` : "Écrire la liste de la ronde"}
          </Button>
        )}
      </div>
      {d.rondes.length > 0 && <Rondes rondes={d.rondes} />}
      {d.depannages.length > 0 && (
        <div className="space-y-1">
          <h3 className="text-sm font-medium">Dépannages</h3>
          <ul className="divide-y divide-border">
            {d.depannages.map((x) => (
              <Depannage key={x.id} x={x} repondre={(r) => p.repondre(x.id, r)} />
            ))}
          </ul>
        </div>
      )}
      {d.relais.length > 0 && (
        <div className="space-y-1">
          <h3 className="text-sm font-medium">Relais des sept derniers jours</h3>
          <ul className="space-y-1.5 text-sm">
            {d.relais.map((r) => (
              <li key={r.id} className="break-words">
                <span className="text-muted-foreground">{jourCourt(r.jour)} · {r.prenom}{r.lu ? "" : " · pas encore lu"} : </span>
                <span className="whitespace-pre-line">{r.texte}</span>
                {r.photo && <VoirPhoto genre="relais" id={r.id} />}
              </li>
            ))}
          </ul>
        </div>
      )}
      {liste && <ListeRonde donnees={d} autres={p.autres} ecrire={p.ecrireListe} onFermer={() => setListe(false)} />}
    </section>
  );
}

function Rondes({ rondes }: { rondes: BureauPermanence["rondes"] }) {
  return (
    <div className="space-y-1">
      <h3 className="text-sm font-medium">Rondes des derniers jours</h3>
      <ul className="space-y-1.5 text-sm">
        {rondes.map((r) => {
          const problemes = r.points.filter((x) => x.etat === "probleme");
          return (
            <li key={r.id}>
              <span className="font-medium">{jourCourt(r.jour)} · {r.prenom}</span>
              <span className="text-muted-foreground"> · {r.finie ? "ronde finie" : "ronde pas finie"} · </span>
              <span className={problemes.length ? "text-destructive" : "text-muted-foreground"}>
                {problemes.length ? `${problemes.length} problème${problemes.length > 1 ? "s" : ""}` : "rien à signaler"}
              </span>
              {problemes.length > 0 && (
                <ul className="ml-4 list-disc">
                  {problemes.map((x) => <li key={x.id} className="break-words">{x.texte} : {x.mot}</li>)}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ReponsesDepannage({ reponse, note, repondre, quoi }: {
  reponse?: ReponseDepannage | undefined; note?: boolean | undefined; repondre: (r: ReponseDepannage) => Promise<void>; quoi: string;
}) {
  const [attente, setAttente] = useState(false);
  return (
    <div role="group" aria-label={`Réponse : ${quoi}`} className="flex flex-wrap gap-1.5">
      {REPONSES.map((r) => (
        <Button
          key={r.id}
          size="sm"
          variant={reponse === r.id ? "default" : "outline"}
          aria-pressed={reponse === r.id}
          disabled={attente || (!!note && reponse !== r.id)}
          onClick={async () => {
            setAttente(true);
            try {
              await repondre(r.id);
              toast.success(`Noté : ${r.nom}`);
            } catch (e) {
              toast.error((e as Error).message);
            } finally {
              setAttente(false);
            }
          }}
        >
          {r.nom}
        </Button>
      ))}
    </div>
  );
}

function Depannage({ x, repondre }: { x: DepannageBureau; repondre: (r: ReponseDepannage) => Promise<void> }) {
  const [signature, setSignature] = useState<string | null>(null);
  return (
    <li className="space-y-1.5 py-2.5 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <strong className="break-words">{x.quoi}</strong>
        <span className="text-xs text-muted-foreground">{jourCourt(x.jour)} · {x.prenom}</span>
      </div>
      <p className="break-words text-muted-foreground">
        {[nomPourquoi(x.pourquoi), x.servi && `Servi : ${x.servi}`, x.demande_par && `Demandé par ${x.demande_par}`].filter(Boolean).join(" · ")}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {Array.from({ length: x.photos ?? 0 }, (_, i) => <VoirPhoto key={i} genre="depannage" id={x.id} n={i + 1} />)}
        {x.signe &&
          (signature ? (
            <img src={signature} alt={`Signature pour ${x.quoi}`} className="h-16 rounded border border-border bg-white" />
          ) : (
            <Button size="sm" variant="ghost" onClick={() => void signatureDepannage(x.id).then(setSignature, (e) => toast.error((e as Error).message))}>
              Voir la signature
            </Button>
          ))}
      </div>
      <ReponsesDepannage quoi={x.quoi} reponse={x.reponse} note={x.note} repondre={repondre} />
      {x.reponse && (
        <p className="text-xs text-muted-foreground">
          {nomReponse(x.reponse)}{x.repondu_par ? ` · ${x.repondu_par}` : ""}
          {x.reponse === "a_facturer" ? (x.note ? " · dans la demande de facture" : " · s'ajoutera à la prochaine demande de facture") : ""}
        </p>
      )}
    </li>
  );
}

function VoirPhoto({ genre, id, n = 1 }: { genre: "depannage" | "relais"; id: string; n?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const [attente, setAttente] = useState(false);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  if (url)
    return (
      <a href={url} target="_blank" rel="noreferrer" className="inline-block">
        <img src={url} alt={`Photo ${n}`} className="max-h-40 rounded border border-border" />
      </a>
    );
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={attente}
      onClick={async () => {
        setAttente(true);
        try {
          setUrl(URL.createObjectURL(await photoBureau(genre, id, n)));
        } catch (e) {
          toast.error((e as Error).message);
        } finally {
          setAttente(false);
        }
      }}
    >
      {attente && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden />}
      Voir la photo{n > 1 ? ` ${n}` : ""}
    </Button>
  );
}

function ListeRonde({ donnees, autres, ecrire, onFermer }: {
  donnees: BureauPermanence;
  autres: () => Promise<AutreListe[]>;
  ecrire: (points: { id?: string; texte: string }[], revision: number) => Promise<void>;
  onFermer: () => void;
}) {
  const [points, setPoints] = useState<{ id?: string; texte: string; cle: string }[]>(() => donnees.points.map((p) => ({ ...p, cle: p.id })));
  const [revision] = useState(donnees.revision);
  const [listes, setListes] = useState<AutreListe[] | null>(null);
  const [attente, setAttente] = useState(false);
  useEffect(() => {
    if (!donnees.points.length) void autres().then(setListes, () => setListes([]));
  }, []);
  const enregistrer = async () => {
    setAttente(true);
    try {
      await ecrire(points.filter((p) => p.texte.trim()).map(({ id, texte }) => ({ ...(id ? { id } : {}), texte })), revision);
      toast.success("Liste enregistrée");
      onFermer();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAttente(false);
    }
  };
  const ajouter = (textes: string[]) => setPoints((l) => [...l, ...textes.map((texte) => ({ texte, cle: crypto.randomUUID() }))]);
  return (
    <Dialog open onOpenChange={(o) => !o && onFermer()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>La liste de la ronde</DialogTitle>
          <DialogDescription>Ce qu'on vérifie avant le tournage, un point par ligne.</DialogDescription>
        </DialogHeader>
        {!!listes?.length && !points.length && (
          <div className="space-y-1">
            <Label htmlFor="ronde-depuis">Partir de la liste d'un autre chantier</Label>
            <select
              id="ronde-depuis"
              className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
              value=""
              onChange={(e) => {
                const l = listes.find((x) => x.affaire_id === e.target.value);
                if (l) ajouter(l.points);
              }}
            >
              <option value="">Choisir un chantier</option>
              {listes.map((l) => <option key={l.affaire_id} value={l.affaire_id}>{l.numero} {l.nom} ({l.points.length} points)</option>)}
            </select>
          </div>
        )}
        <ol className="space-y-2">
          {points.map((p, i) => (
            <li key={p.cle} className="flex gap-2">
              <Input
                aria-label={`Point ${i + 1}`}
                value={p.texte}
                maxLength={200}
                onChange={(e) => setPoints((l) => l.map((x) => (x.cle === p.cle ? { ...x, texte: e.target.value } : x)))}
              />
              <Button type="button" size="icon" variant="ghost" aria-label={`Retirer le point ${i + 1}`} onClick={() => setPoints((l) => l.filter((x) => x.cle !== p.cle))}>
                <Trash2 className="h-4 w-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ol>
        <Button type="button" variant="outline" disabled={points.length >= 60} onClick={() => ajouter([""])}>
          <Plus className="mr-1 h-4 w-4" aria-hidden /> Ajouter un point
        </Button>
        <DialogFooter>
          <Button variant="outline" onClick={onFermer}>Annuler</Button>
          <Button disabled={attente} onClick={() => void enregistrer()}>Enregistrer la liste</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
