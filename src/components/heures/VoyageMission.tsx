/**
 * « Mon planning », la veille et le jour même (lot 2.36) : le voyage de l'équipe (train, hôtel, repas) et la liste
 * « À emporter » de l'étape. Aucun montant.
 */
import { useState } from "react";
import { fichierEtape } from "@/lib/etape/client";
import { GENRES_VOYAGE, type Document, type Voyage } from "@/lib/etape/regles";
import { lienCarte } from "@/lib/mon-planning";
import { DialogueListe, type CibleListe } from "@/components/logistique/etape/DialogueListe";

export type InfosEtape = { voyage?: Voyage[]; liste?: boolean };

const BOUTON = "min-h-[48px] w-full rounded-[10px] border border-su-bleu bg-su-carte px-4 text-[15px] font-semibold text-su-profond focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-su-bleu";

export function VoyageMission({ infos, jeton, cible }: { infos: InfosEtape; jeton: string | null; cible: CibleListe }) {
  const [liste, setListe] = useState(false);
  return (
    <>
      {infos.voyage && (
        <section aria-label="Voyage" className="space-y-2 rounded-lg bg-su-fond px-3 py-2 text-[15px]">
          <h4 className="font-semibold">Voyage</h4>
          <ul className="space-y-2">
            {infos.voyage.map((v, i) => (
              <li key={v.id ?? i} className="break-words">
                <strong className="font-semibold">{GENRES_VOYAGE[v.genre]}</strong>
                {" : "}
                {v.reserve ? `réservé${v.par ? ` par ${v.par}` : ""}` : "pas encore réservé"}
                {v.lieu && <span className="block">{v.lieu}</span>}
                {v.adresse && (
                  <a href={lienCarte(v.adresse)} target="_blank" rel="noreferrer" className="block py-1 underline">{v.adresse}</a>
                )}
                {v.numero && <span className="block">Réservation : {v.numero}</span>}
                {v.document && <Fichier document={v.document} jeton={jeton} />}
              </li>
            ))}
          </ul>
        </section>
      )}
      {infos.liste && (
        <button type="button" className={BOUTON} onClick={() => setListe(true)}>
          À emporter
        </button>
      )}
      {liste && <DialogueListe cible={cible} jeton={jeton} modifie={false} onFermer={() => setListe(false)} />}
    </>
  );
}

/** Deux temps : le fichier est lu, puis un vrai lien l'ouvre (sinon le téléphone bloque l'ouverture). */
function Fichier({ document: d, jeton }: { document: Document; jeton: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  const [etat, setEtat] = useState<string | null>(null);
  if (url)
    return (
      <a href={url} download={d.nom} target="_blank" rel="noreferrer" className="inline-block py-2 font-semibold text-su-profond underline">
        Afficher {d.nom}
      </a>
    );
  return (
    <>
      <span className="block text-sm text-su-second">Le document joint demande du réseau ; il n’est pas gardé sur cet appareil.</span>
      <button
        type="button"
        className="block min-h-[44px] font-semibold text-su-profond underline"
        onClick={() => {
          setEtat("Lecture…");
          void fichierEtape(jeton, d.id).then(
            (b) => { setUrl(URL.createObjectURL(b)); setEtat(null); },
            (e: Error) => setEtat(e.message),
          );
        }}
      >
        Ouvrir {d.nom}
      </button>
      {etat && <span role="status" className="block">{etat}</span>}
    </>
  );
}
