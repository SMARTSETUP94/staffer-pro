/**
 * « En cas d'accident » : un bouton rouge, une feuille. Aucune consigne n'est écrite ici : les étapes, les personnes et
 * les numéros viennent de la RH ; seuls 15, 18 et 112 sont dans l'application. Tout se lit sans réseau.
 */
import { useEffect, useState } from "react";
import { Phone, Siren } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useAuth } from "@/lib/auth-context";
import { ETAPE_LABELS, type EtapeType } from "@/lib/logistique/etapes";
import { useChantierAffiche } from "@/lib/securite/affiche";
import { useFeuilleUrgence, useSecuriteEnPlace, useSignalement, type Source } from "@/lib/securite/client";
import { NUMEROS_URGENCE } from "@/lib/securite/textes";
import { heureParis, lienAppel, lieuxDuMoment, type ChantierAffiche, type Urgence } from "@/lib/securite/regles";

const BOUTON =
  "inline-flex min-h-[44px] flex-none items-center gap-1.5 rounded-lg bg-red-700 px-3 text-[14px] font-bold text-white shadow-sm hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700";

type Props = {
  source: Source | null;
  /** Déjà lue par la page (pour ne pas la lire deux fois). */
  feuille: Urgence | null;
  affiche?: ChantierAffiche | null;
  onOuvert?: (ouvert: boolean) => void;
};

export function BoutonAccident({ source, feuille, affiche, onOuvert }: Props) {
  const [ouvert, setOuvert] = useState(false);
  const signal = useSignalement(source);
  const changer = (o: boolean) => { setOuvert(o); onOuvert?.(o); };
  if (!source || !feuille?.pret) return null;
  return (
    <Dialog open={ouvert} onOpenChange={changer}>
      <DialogTrigger asChild>
        <button type="button" className={BOUTON}>
          <Siren className="h-5 w-5 flex-none" aria-hidden />
          En cas d'accident
        </button>
      </DialogTrigger>
      <DialogContent className="left-0 top-0 flex h-[100dvh] max-h-[100dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-4 overflow-y-auto p-4 text-foreground sm:left-1/2 sm:top-1/2 sm:h-auto sm:max-h-[92dvh] sm:max-w-2xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:p-6 [&>button]:right-3 [&>button]:top-3 [&>button]:flex [&>button]:h-11 [&>button]:w-11 [&>button]:items-center [&>button]:justify-center">
        <DialogHeader className="pr-12 text-left">
          <DialogTitle className="text-2xl">En cas d'accident</DialogTitle>
          <DialogDescription className="sr-only">Numéros d'urgence, adresse à lire au téléphone, étapes et personnes à prévenir.</DialogDescription>
        </DialogHeader>
        <Feuille source={source} feuille={feuille} affiche={affiche ?? null} signal={signal} />
      </DialogContent>
    </Dialog>
  );
}

function Feuille({ source, feuille, affiche, signal }: { source: Source; feuille: Urgence; affiche: ChantierAffiche | null; signal: ReturnType<typeof useSignalement> }) {
  const ecran = source.genre === "ecran";
  const calcul = lieuxDuMoment(feuille, new Date(), affiche);
  const lieux = ecran ? calcul.lieux.filter((l) => l.lieu === "atelier") : calcul.lieux;
  const [choix, setChoix] = useState<string | null>(null);
  const ou = lieux.find((l) => l.cle === choix) ?? lieux.find((l) => l.cle === calcul.choisi) ?? lieux[0]!;
  const { envoi, enCours, prevenir } = signal;
  // Un envoi d'hier n'est plus à montrer ; un envoi qui attend, si.
  const montre = envoi && (!envoi.parti || Date.now() - Date.parse(envoi.le) < 12 * 3_600_000) ? envoi : null;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
        {NUMEROS_URGENCE.map((n) => (
          <a key={n} href={lienAppel(n)} className="flex min-h-[60px] items-center justify-center gap-2 rounded-xl bg-red-700 px-3 text-xl font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700">
            <Phone className="h-5 w-5" aria-hidden />
            Appeler le {n}
          </a>
        ))}
      </div>

      <section aria-labelledby="accident-dire" className="space-y-2">
        <h3 id="accident-dire" className="text-lg font-semibold">À dire au téléphone</h3>
        {!ecran && !calcul.auPlanning && <p className="text-base">Aucun chantier à votre planning aujourd'hui.</p>}
        {lieux.length > 1 && (
          <fieldset className="space-y-1.5">
            <legend className="text-base font-medium">Où est-ce ?</legend>
            <div className="grid gap-2">
              {lieux.map((l) => (
                <label key={l.cle} className="block cursor-pointer">
                  <input type="radio" name="accident-lieu" className="peer sr-only" checked={l.cle === ou.cle} onChange={() => setChoix(l.cle)} />
                  <span className="flex min-h-[52px] flex-col justify-center rounded-lg border-2 border-border px-3 py-1.5 peer-checked:border-foreground peer-checked:bg-foreground peer-checked:text-background peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring">
                    <span className="break-words text-[15px] font-bold">{l.etape ? `${ETAPE_LABELS[l.etape as EtapeType] ?? l.etape}, ${l.titre}` : l.titre}</span>
                    <span className="break-words text-[15px]">{l.adresse ?? "Adresse non indiquée"}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="space-y-1.5 rounded-xl border-2 border-foreground p-4" aria-live="polite">
          <p className="break-words text-2xl font-bold leading-snug">{ou.adresse ?? (ou.lieu === "inconnu" ? "Adresse inconnue ici." : "Adresse non indiquée dans Staffing.")}</p>
          {ou.acces && <p className="break-words text-xl"><span className="font-semibold">Étage et accès :</span> {ou.acces}</p>}
          {ou.code && <p className="break-words text-xl"><span className="font-semibold">Code :</span> {ou.code}</p>}
          {ou.lieu === "chantier" && <p className="break-words text-base">{ou.titre}</p>}
        </div>
      </section>

      <section aria-labelledby="accident-ensuite" className="space-y-3">
        <h3 id="accident-ensuite" className="text-lg font-semibold">Ensuite</h3>
        <ol className="list-decimal space-y-1.5 pl-6 text-lg">
          {(feuille.etapes ?? []).map((e) => <li key={e} className="break-words">{e}</li>)}
        </ol>
        <h4 className="text-base font-semibold">Personnes à prévenir</h4>
        <ul className="space-y-2">
          {(feuille.personnes ?? []).map((p) => (
            <li key={`${p.nom}-${p.numero}`}>
              <a href={lienAppel(p.numero)} className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-3 rounded-xl border border-border bg-card px-4 py-2 text-lg focus-visible:outline-2 focus-visible:outline-ring">
                <span className="break-words font-semibold">{p.nom}</span>
                <span className="tabular-nums underline">{p.numero}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <div className="space-y-2 pb-2">
        <button type="button" disabled={enCours} onClick={() => void prevenir(ou)}
          className="min-h-[60px] w-full rounded-xl bg-foreground px-4 text-lg font-bold text-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60">
          Prévenir la direction et la RH
        </button>
        <p role="status" className="text-base font-semibold">
          {montre?.refus ? montre.refus
            : montre?.parti ? `Envoyé à ${heureParis(montre.le)}.`
            : montre ? "Pas encore parti : il attend le réseau sur cet appareil."
            : ""}
        </p>
      </div>
    </div>
  );
}

/** Le bouton d'un compte, dans l'en-tête de « Mon planning » et « Mon chantier ». */
export function BoutonAccidentCompte() {
  const { user } = useAuth();
  const source: Source | null = user ? { genre: "compte", qui: `c:${user.id}` } : null;
  const { feuille } = useFeuilleUrgence(source, useSecuriteEnPlace());
  const affiche = useChantierAffiche();
  return <BoutonAccident source={source} feuille={feuille} affiche={affiche} />;
}

/** Sur un écran d'atelier : l'adresse de l'atelier, rien d'autre sur les personnes. */
export function BoutonAccidentEcran({ poste, onOuvert }: { poste: string; onOuvert?: (o: boolean) => void }) {
  const source: Source = { genre: "ecran", qui: `e:${poste}` };
  const { feuille } = useFeuilleUrgence(source);
  useEffect(() => () => onOuvert?.(false), []);
  return <BoutonAccident source={source} feuille={feuille} {...(onOuvert ? { onOuvert } : {})} />;
}
