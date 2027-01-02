/** « Reçu du chantier », dans la fiche de l'affaire : lire, répondre, marquer traité, ranger une photo. Rien ne se range seul. */
import { useEffect, useState } from "react";
import { HardHat, ImageIcon, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { photoRecue, useRecuChantier, type Recu } from "@/lib/chantier/bureau";
import { jourMois } from "@/lib/chantier/regles";
import { nomMoment, nomMotif } from "@/lib/chantier/types";
import { ETAPE_LABELS } from "@/lib/logistique/etapes";

const heure = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Paris",
  }).format(new Date(iso));

export function RecuChantier({ affaireId }: { affaireId: string }) {
  const r = useRecuChantier(affaireId);
  if (!r.recus?.length) return null;
  const aTraiter = r.recus.filter((x) => !x.traite_le).length;
  return (
    <section
      aria-label="Reçu du chantier"
      className="space-y-3 rounded-2xl border border-border bg-card p-4"
    >
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <HardHat className="h-4 w-4" /> Reçu du chantier
        {aTraiter > 0 && (
          <span className="rounded-full bg-amber-100 px-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            {aTraiter} à traiter
          </span>
        )}
      </h2>
      <ul className="divide-y divide-border">
        {r.recus.map((x) => (
          <Envoi key={x.id} x={x} r={r} />
        ))}
      </ul>
    </section>
  );
}

function Envoi({ x, r }: { x: Recu; r: ReturnType<typeof useRecuChantier> }) {
  const [url, setUrl] = useState<string | null>(null);
  const [repondre, setRepondre] = useState(false);
  const [texte, setTexte] = useState(x.reponse ?? "");
  const [attente, setAttente] = useState(false);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const faire = async (f: () => Promise<void>) => {
    setAttente(true);
    try {
      await f();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAttente(false);
    }
  };
  const quoi =
    x.genre === "photo"
      ? ["Photo", nomMoment(x.moment)].filter(Boolean).join(", ")
      : `Problème : ${nomMotif(x.motif)}`;
  return (
    <li className={`space-y-2 py-3 text-sm ${x.traite_le ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <strong className={x.motif === "danger" ? "text-destructive" : ""}>{quoi}</strong>
        <span className="text-xs text-muted-foreground">
          {x.auteur} · {jourMois(x.pris_le)} à {heure(x.pris_le)}
          {x.etape
            ? ` · ${(ETAPE_LABELS as Record<string, string>)[x.etape.type] ?? x.etape.type} du ${jourMois(x.etape.du)}`
            : ""}
        </span>
      </div>
      {x.texte && <p className="whitespace-pre-line break-words">{x.texte}</p>}
      {x.photo &&
        (url ? (
          <a href={url} target="_blank" rel="noreferrer">
            <img
              src={url}
              alt={`Photo de ${x.auteur}`}
              className="max-h-64 rounded-md object-contain"
            />
          </a>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              void faire(async () => setUrl(URL.createObjectURL(await photoRecue(x.id))))
            }
          >
            <ImageIcon className="h-4 w-4" /> Voir la photo
          </Button>
        ))}
      {x.reponse && !repondre && (
        <p className="rounded-md bg-muted px-3 py-2">
          {x.repondu_par} : {x.reponse}
        </p>
      )}
      {repondre && (
        <div className="space-y-2">
          <Textarea
            aria-label="Réponse"
            value={texte}
            maxLength={1000}
            onChange={(e) => setTexte(e.target.value)}
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={!texte.trim() || attente}
              onClick={() =>
                void faire(() => r.repondre(x.id, texte)).then(() => setRepondre(false))
              }
            >
              Envoyer la réponse
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setRepondre(false)}>
              Annuler
            </Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {attente && <Loader2 className="h-4 w-4 animate-spin" />}
        {!repondre && (
          <Button size="sm" variant="outline" onClick={() => setRepondre(true)}>
            Répondre
          </Button>
        )}
        <Button
          size="sm"
          variant={x.traite_le ? "ghost" : "secondary"}
          disabled={attente}
          onClick={() => void faire(() => r.traiter(x.id, !x.traite_le))}
        >
          {x.traite_le ? "À traiter à nouveau" : "Traité"}
        </Button>
        {x.photo &&
          (x.range ? (
            <span className="text-xs text-muted-foreground">Rangée dans les documents</span>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled={attente}
              onClick={() => void faire(() => r.ranger(x.id))}
            >
              Ranger dans les documents
            </Button>
          ))}
        {x.traite_le && (
          <span className="text-xs text-muted-foreground">Traité par {x.traite_par}</span>
        )}
      </div>
    </li>
  );
}
