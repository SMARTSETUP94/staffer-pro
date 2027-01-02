/** « À emporter » : les pièces puis le matériel, à cocher au chargement puis au déchargement. Un prénom, jamais l'heure. */
import { useEffect, useId, useRef, useState } from "react";
import { nomFichierListe, type EnTete } from "@/lib/etape/liste-pdf";
import { nomLigne, phraseAvancement, phraseEtat, type Ligne, type Liste, type Quoi } from "@/lib/etape/regles";

const CIBLE = "min-h-[44px] rounded-lg border border-border px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2";

export function ListeEmporter({
  liste,
  tete,
  onCocher,
  onRetirer,
  enAttente,
}: {
  liste: Liste;
  /** Pour la feuille imprimée. */
  tete: EnTete & { numero: string; date: string };
  /** Absent : la liste se lit seulement. */
  onCocher?: (ligne: Ligne, quoi: Quoi, valeur: boolean, mot?: string) => void;
  /** Qui modifie l'étape retire du matériel de cette liste. */
  onRetirer?: (ligne: Ligne) => void;
  /** Lignes dont un geste attend encore le réseau. */
  enAttente?: ReadonlySet<string>;
}) {
  const pdf = useRef<typeof import("@/lib/etape/liste-pdf") | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  // Chargé d'avance : le fichier se fabrique pendant le toucher, sinon le téléphone refuse de le donner.
  useEffect(() => {
    void import("@/lib/etape/liste-pdf").then((m) => (pdf.current = m), () => undefined);
  }, []);
  const imprimer = () => {
    if (!pdf.current) return setErreur("La feuille n'est pas prête. Réessayez.");
    setErreur(null);
    pdf.current.pdfListe(liste, tete).save(nomFichierListe(tete.numero, tete.date));
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium" role="status">
          {liste.lignes.length ? phraseAvancement(liste) : "La liste est vide."}
        </p>
        {liste.lignes.length > 0 && (
          <button type="button" className={CIBLE} onClick={imprimer}>
            Imprimer la liste (A4)
          </button>
        )}
      </div>
      {liste.nouvelles > 0 && (
        <p className="text-sm font-medium">
          {liste.nouvelles} pièce{liste.nouvelles > 1 ? "s" : ""} ajoutée{liste.nouvelles > 1 ? "s" : ""} au chantier depuis la création de la liste.
        </p>
      )}
      {erreur && <p role="alert" className="text-sm">{erreur}</p>}
      <ul className="divide-y divide-border rounded-lg border border-border" aria-label="À emporter">
        {liste.lignes.map((l) => (
          <UneLigne key={l.id} l={l} {...(onCocher ? { onCocher } : {})} {...(onRetirer ? { onRetirer } : {})} attend={!!enAttente?.has(l.id)} />
        ))}
      </ul>
    </div>
  );
}

function UneLigne({ l, onCocher, onRetirer, attend }: { l: Ligne; onCocher?: (l: Ligne, q: Quoi, v: boolean, mot?: string) => void; onRetirer?: (l: Ligne) => void; attend: boolean }) {
  const [saisie, setSaisie] = useState(false);
  const [mot, setMot] = useState("");
  const champ = useId();
  const nom = `${l.quantite} × ${nomLigne(l)}`;
  const etat = phraseEtat(l);
  return (
    <li className="space-y-1.5 px-3 py-2">
      <p className="break-words text-sm font-medium">{nom}</p>
      {etat && <p className="text-sm font-medium text-destructive">{etat}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {(["charge", "decharge"] as const).map((q) => (
          <label key={q} className="flex min-h-[44px] items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-6 w-6"
              checked={!!l[q]}
              disabled={!onCocher}
              aria-label={`${q === "charge" ? "Chargé" : "Déchargé"} : ${nom}`}
              onChange={(e) => onCocher?.(l, q, e.target.checked)}
            />
            <span>
              {q === "charge" ? "Chargé" : "Déchargé"}
              {l[q] ? <span className="text-muted-foreground"> par {l[q]}</span> : null}
            </span>
          </label>
        ))}
        {onCocher && !l.manque && !saisie && (
          <button type="button" className={CIBLE} aria-label={`Il manque : ${nom}`} onClick={() => setSaisie(true)}>
            Il manque…
          </button>
        )}
        {onRetirer && (l.genre === "materiel" || l.etat === "supprimee") && (
          <button type="button" className={CIBLE} aria-label={`Retirer de la liste : ${nom}`} onClick={() => onRetirer(l)}>
            Retirer
          </button>
        )}
      </div>
      {l.manque && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 break-words text-sm font-medium text-destructive">
            Manque : {l.manque} <span className="text-muted-foreground">({l.manque_par})</span>
          </p>
          {onCocher && (
            <button type="button" className={CIBLE} aria-label={`Retrouvé : ${nom}`} onClick={() => onCocher(l, "manque", false)}>
              Retrouvé
            </button>
          )}
        </div>
      )}
      {saisie && !l.manque && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!mot.trim()) return;
            onCocher?.(l, "manque", true, mot.trim());
            setSaisie(false);
            setMot("");
          }}
        >
          <label className="sr-only" htmlFor={champ}>Ce qui manque : {nom}</label>
          <input id={champ} autoFocus maxLength={200} value={mot} onChange={(e) => setMot(e.target.value)} placeholder="Ce qui manque" className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-border bg-transparent px-3 text-base" />
          <button type="submit" className={CIBLE} disabled={!mot.trim()}>Signaler</button>
          <button type="button" className={CIBLE} onClick={() => setSaisie(false)}>Annuler</button>
        </form>
      )}
      {attend && <p className="text-sm">Gardé sur ce téléphone, pas encore envoyé</p>}
    </li>
  );
}
