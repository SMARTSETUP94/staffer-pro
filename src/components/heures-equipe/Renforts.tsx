/** Roads, intérimaires, sous-traitants du jour : une société, un nombre de personnes, des horaires. Aucune fiche salarié à créer. */
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ajouterJours } from "@/lib/dispos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  calculHeures,
  cleSociete,
  duree,
  GENRES_RENFORT,
  heureTexte,
  horaires,
  nbRenforts,
  renfortLeJour,
  renfortsAReprendre,
  renfortsCroises,
  type AffaireRef,
  type GenreRenfort,
  type JourEquipe,
  type Renfort,
  type RenfortsJour,
} from "@/lib/heures-equipe";
import {
  ChoixHeure,
  ChoixPause,
  rpcHeures,
  useGestes,
  useLectureHeures,
  useRafraichirHeures,
} from "./commun";

/** Les chantiers du jour et leurs horaires : le formulaire s'ouvre déjà rempli. */
export type ModeleRenfort = {
  affaire: AffaireRef;
  lieu: "atelier" | "terrain";
  debut: string;
  fin: string;
  pause: number;
};
const CHAMP = "h-11 w-full min-w-0 rounded-lg border border-input bg-card px-2 font-normal";
const LIEUX = { terrain: "sur place", atelier: "à l'atelier" } as const;

export function Renforts({ data, modeles }: { data: JourEquipe; modeles: ModeleRenfort[] }) {
  // « neuf », ou la ligne qu'on change.
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [aRetirer, setARetirer] = useState<{ id: string; motif: string } | null>(null);
  const [hier, setHier] = useState<Renfort[] | null>(null);
  const [cherche, setCherche] = useState(false);
  const gestes = useGestes();
  const r = data.renforts;
  const ecrit = !!r?.ecrit && !data.arrete && data.jour <= data.aujourdhui;
  if (!r || (!ecrit && !r.lignes.length)) return null;
  const fermer = () => {
    setOuvert(null);
    setARetirer(null);
    setHier(null);
  };
  const changer = (id: string) => {
    fermer();
    setOuvert(id);
  };
  const comptes = GENRES_RENFORT.map((g) => ({
    ...g,
    n: r.lignes.filter((l) => l.genre === g.genre).reduce((t, l) => t + l.nombre, 0),
  })).filter((g) => g.n);

  const lireLaVeille = async () => {
    setCherche(true);
    try {
      const j = await rpcHeures<JourEquipe>("heures_equipe_jour", {
        _jour: ajouterJours(data.jour, -1),
      });
      const l = renfortsAReprendre(j.renforts?.lignes ?? [], r.lignes);
      if (l.length) setHier(l);
      else toast.success("Aucun renfort à reprendre de la veille.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCherche(false);
    }
  };

  return (
    <section
      aria-label="Renforts"
      className="overflow-hidden rounded-xl border border-border bg-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="text-base font-semibold">Renforts</h2>
          <span className="text-sm text-muted-foreground">
            {comptes.length
              ? comptes.map((g) => nbRenforts(g.genre, g.n)).join(", ")
              : "Roads, intérimaires, sous-traitants : la société et combien ils sont."}
          </span>
        </div>
        {r.lignes.length > 0 && (
          <strong className="font-semibold">
            {duree(r.lignes.reduce((t, l) => t + Number(l.total), 0))}
          </strong>
        )}
        {ecrit && (
          <div className="flex flex-wrap gap-2">
            {!r.lignes.length && (
              <Button
                variant="ghost"
                className="h-11"
                disabled={cherche}
                onClick={() => void lireLaVeille()}
              >
                Comme la veille
              </Button>
            )}
            <Button
              variant="outline"
              className="h-11"
              aria-expanded={ouvert === "neuf"}
              onClick={() => {
                fermer();
                setOuvert(ouvert === "neuf" ? null : "neuf");
              }}
            >
              Ajouter des renforts
            </Button>
          </div>
        )}
      </div>

      {hier && (
        <div className="space-y-3 border-t border-border px-4 py-3.5">
          <p className="text-[15px]">
            La veille :{" "}
            {hier
              .map(
                (h) => `${nbRenforts(h.genre, h.nombre)} de ${h.societe.nom} (${h.affaire.numero})`,
              )
              .join(", ")}
            .
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              className="h-11"
              disabled={gestes.isPending}
              onClick={() =>
                gestes.mutate(
                  hier.map((h) => renfortLeJour(h, data.jour)),
                  { onSuccess: fermer },
                )
              }
            >
              Noter les mêmes
            </Button>
            <Button variant="ghost" className="h-11" onClick={() => setHier(null)}>
              Annuler
            </Button>
          </div>
        </div>
      )}
      {ouvert === "neuf" && (
        <FormRenfort
          r={r}
          jour={data.jour}
          modeles={modeles}
          onFermer={fermer}
          onChanger={changer}
        />
      )}

      {r.lignes.length > 0 && (
        <ul className="divide-y divide-border border-t border-border">
          {r.lignes.map((l) =>
            ouvert === l.id ? (
              <li key={l.id}>
                <FormRenfort
                  r={r}
                  jour={data.jour}
                  modeles={modeles}
                  ligne={l}
                  onFermer={fermer}
                  onChanger={changer}
                />
              </li>
            ) : (
              <li key={l.id} className="space-y-2 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <strong className="block font-semibold">
                      {nbRenforts(l.genre, l.nombre)}, {l.societe.nom}
                    </strong>
                    <span className="block text-sm text-muted-foreground">
                      {l.affaire.numero} {l.affaire.nom}, {LIEUX[l.lieu]}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {horaires(l.debut, l.fin, l.pause)}
                      {l.metier ? ` · compté avec : ${l.metier.toLowerCase()}` : ""}
                      {l.en_plus ? " · d'autres personnes" : ""}
                    </span>
                    {l.noms && (
                      <span className="block text-[13px] text-muted-foreground">{l.noms}</span>
                    )}
                    {l.mot && (
                      <span className="block text-[13px] text-muted-foreground">« {l.mot} »</span>
                    )}
                  </div>
                  <div className="flex-none text-right">
                    <strong className="block whitespace-nowrap">{duree(l.total)}</strong>
                    {l.nombre > 1 && (
                      <span className="block whitespace-nowrap text-xs text-muted-foreground">
                        {duree(l.heures)} chacun
                      </span>
                    )}
                    {l.nuit > 0 && (
                      <span className="block whitespace-nowrap text-xs text-primary">
                        dont {duree(l.nuit)} de nuit
                      </span>
                    )}
                  </div>
                </div>
                {ecrit && aRetirer?.id !== l.id && (
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      className="h-11"
                      aria-label={`Changer les renforts de ${l.societe.nom}`}
                      onClick={() => changer(l.id)}
                    >
                      Changer
                    </Button>
                    <Button
                      variant="ghost"
                      className="h-11"
                      aria-label={`Retirer les renforts de ${l.societe.nom}`}
                      onClick={() => {
                        fermer();
                        setARetirer({ id: l.id, motif: "" });
                      }}
                    >
                      Retirer
                    </Button>
                  </div>
                )}
                {aRetirer?.id === l.id && (
                  <div className="flex flex-wrap gap-2">
                    <Input
                      className="h-11 min-w-0 flex-1 basis-56"
                      maxLength={300}
                      autoFocus
                      aria-label="Pourquoi retirer ces renforts"
                      placeholder="Pourquoi ? « Annulés le matin »"
                      value={aRetirer.motif}
                      onChange={(e) => setARetirer({ id: l.id, motif: e.target.value })}
                    />
                    <Button
                      variant="outline"
                      className="h-11"
                      disabled={!aRetirer.motif.trim() || gestes.isPending}
                      onClick={() =>
                        gestes.mutate(
                          [
                            {
                              type: "renfort_retirer",
                              id: l.id,
                              maj: l.maj,
                              motif: aRetirer.motif.trim(),
                            },
                          ],
                          { onSuccess: fermer },
                        )
                      }
                    >
                      Retirer
                    </Button>
                    <Button variant="ghost" className="h-11" onClick={fermer}>
                      Annuler
                    </Button>
                  </div>
                )}
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}

function Champ({ nom, large, children }: { nom: string; large?: boolean; children: ReactNode }) {
  return (
    <label
      className={`flex min-w-0 flex-col gap-1 text-sm font-medium ${large ? "col-span-2" : ""}`}
    >
      {nom}
      {children}
    </label>
  );
}

function FormRenfort({
  r,
  jour,
  modeles,
  ligne,
  onFermer,
  onChanger,
}: {
  r: RenfortsJour;
  jour: string;
  modeles: ModeleRenfort[];
  ligne?: Renfort;
  onFermer: () => void;
  onChanger: (id: string) => void;
}) {
  const gestes = useGestes();
  const rafraichir = useRafraichirHeures();
  const m0 = modeles[0];
  const [affaire, setAffaire] = useState(ligne?.affaire.id ?? m0?.affaire.id ?? "");
  const [recherche, setRecherche] = useState("");
  const [societe, setSociete] = useState(ligne?.societe.nom ?? "");
  const [genre, setGenre] = useState<GenreRenfort>(ligne?.genre ?? "road");
  const [nombre, setNombre] = useState(ligne?.nombre ?? 2);
  const [lieu, setLieu] = useState<"atelier" | "terrain">(ligne?.lieu ?? m0?.lieu ?? "terrain");
  const [h, setH] = useState({
    debut: ligne?.debut ?? m0?.debut ?? "08:00",
    fin: ligne?.fin ?? m0?.fin ?? "17:00",
    pause: ligne?.pause ?? m0?.pause ?? 60,
  });
  const machiniste = r.metiers.find((m) => m.code === "machiniste")?.id ?? null;
  // Tant que personne ne l'a choisi, le métier suit le lieu : sur place, les machinistes.
  const [choisi, setChoisi] = useState<number | null>(ligne?.metier_id ?? null);
  const metier = choisi ?? (lieu === "terrain" ? machiniste : r.mon_metier);
  const [noms, setNoms] = useState(ligne?.noms ?? "");
  const chantiers = useLectureHeures<AffaireRef[]>(
    ["chantiers", recherche],
    "heures_chantiers",
    { _recherche: recherche || undefined },
    !ligne,
  );
  const duJour = [...new Map(modeles.map((m) => [m.affaire.id, m.affaire])).values()];
  const connue = r.societes.find((s) => cleSociete(s.nom) === cleSociete(societe));
  const c = calculHeures(h.debut, h.fin, h.pause);
  // La même société au même moment : les mêmes personnes, ou d'autres ? Tant que ce n'est pas dit, rien ne part.
  const deja = renfortsCroises(
    { id: ligne?.id, affaire_id: affaire, societe, debut: h.debut, fin: h.fin },
    societe.trim().length > 1 ? r.lignes : [],
  );
  const premier = deja[0];
  const [autres, setAutres] = useState(!!ligne?.en_plus);
  // Une nuit commencée la veille ne se voit pas ici : la base la signale, et l'on peut alors répondre.
  const [refus, setRefus] = useState<{ cle: string; dit: string } | null>(null);
  const cle = [affaire, cleSociete(societe), h.debut, h.fin].join("|");
  const refuse = !deja.length && refus?.cle === cle ? refus.dit : "";
  const pret =
    !!affaire &&
    societe.trim().length > 1 &&
    nombre >= 1 &&
    nombre <= 60 &&
    c.total > 0 &&
    (!(deja.length || refuse) || autres);

  const choisirSociete = (nom: string) => {
    setSociete(nom);
    const s = r.societes.find((x) => cleSociete(x.nom) === cleSociete(nom));
    if (s?.genre) setGenre(s.genre);
  };
  const choisirChantier = (id: string) => {
    setAffaire(id);
    const m = modeles.find((x) => x.affaire.id === id);
    if (!m) return;
    setLieu(m.lieu);
    setH({ debut: m.debut, fin: m.fin, pause: m.pause });
  };
  const enregistrer = () =>
    gestes.mutate(
      [
        {
          type: "renfort",
          ...(ligne ? { id: ligne.id, maj: ligne.maj } : { jour, affaire_id: affaire }),
          ...(connue ? { societe_id: connue.id } : { societe: societe.trim() }),
          genre,
          lieu,
          ...(metier ? { metier_id: metier } : {}),
          nombre,
          ...h,
          noms: noms.trim(),
          ...(autres && (deja.length || refuse || ligne) ? { en_plus: true } : {}),
        },
      ],
      {
        onSuccess: onFermer,
        // Un autre chef a pu les noter entre-temps : on relit, et le formulaire le dit.
        onError: (e) => {
          if (e.message.includes(" est déjà noté sur le "))
            setRefus({ cle, dit: `${e.message.split(". Changez")[0]}.` });
          void rafraichir();
        },
      },
    );

  return (
    <div className="space-y-3 border-t border-border px-4 py-3.5 first:border-t-0">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {ligne ? (
          <p className="col-span-2 self-end pb-2.5 font-medium md:col-span-4">
            {ligne.affaire.numero} {ligne.affaire.nom}
          </p>
        ) : (
          <>
            <Champ nom="Sur quel chantier" large>
              <select
                value={affaire}
                onChange={(e) => choisirChantier(e.target.value)}
                className={CHAMP}
              >
                <option value="">Choisir…</option>
                {duJour.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.numero} {a.nom}
                  </option>
                ))}
                {chantiers.data
                  ?.filter((a) => !duJour.some((b) => b.id === a.id))
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.numero} {a.nom}
                    </option>
                  ))}
              </select>
            </Champ>
            <Champ nom="Chercher un autre chantier" large>
              <Input
                className="h-11"
                maxLength={60}
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
                placeholder="Numéro ou nom"
              />
            </Champ>
          </>
        )}
        <div className="col-span-2 space-y-1.5">
          <Champ nom="Quelle société">
            <Input
              className="h-11"
              maxLength={120}
              list="heures-societes"
              autoComplete="off"
              value={societe}
              onChange={(e) => choisirSociete(e.target.value)}
              placeholder="Son nom"
            />
          </Champ>
          <datalist id="heures-societes">
            {r.societes.map((s) => (
              <option key={s.id} value={s.nom} />
            ))}
          </datalist>
          {!societe && r.societes.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {r.societes.slice(0, 4).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="min-h-11 max-w-full truncate rounded-full border border-border px-3 text-sm"
                  onClick={() => choisirSociete(s.nom)}
                >
                  {s.nom}
                </button>
              ))}
            </div>
          )}
          {societe.trim().length > 1 && !connue && (
            <p className="text-[13px] text-muted-foreground">
              Nouvelle société : la compta la verra dans son annuaire et demandera ses papiers.
            </p>
          )}
        </div>
        <Champ nom="Qui sont-ils">
          <select
            value={genre}
            onChange={(e) => setGenre(e.target.value as GenreRenfort)}
            className={CHAMP}
          >
            {GENRES_RENFORT.map((g) => (
              <option key={g.genre} value={g.genre}>
                {g.nom}
              </option>
            ))}
          </select>
        </Champ>
        <div className="flex min-w-0 flex-col gap-1 text-sm font-medium">
          Combien
          <span className="flex items-center gap-1.5">
            <Button
              variant="outline"
              className="h-11 w-10 flex-none px-0 text-xl"
              aria-label="Une personne de moins"
              disabled={nombre <= 1}
              onClick={() => setNombre((n) => Math.max(1, n - 1))}
            >
              −
            </Button>
            <Input
              className="h-11 min-w-0 px-1 text-center tabular-nums"
              inputMode="numeric"
              aria-label="Combien de personnes"
              value={nombre || ""}
              onChange={(e) =>
                setNombre(Math.min(60, Number(e.target.value.replace(/\D/g, "").slice(0, 2)) || 0))
              }
            />
            <Button
              variant="outline"
              className="h-11 w-10 flex-none px-0 text-xl"
              aria-label="Une personne de plus"
              disabled={nombre >= 60}
              onClick={() => setNombre((n) => Math.min(60, n + 1))}
            >
              +
            </Button>
          </span>
        </div>
        <Champ nom="Où">
          <select
            value={lieu}
            onChange={(e) => setLieu(e.target.value as "atelier" | "terrain")}
            className={CHAMP}
          >
            <option value="terrain">Sur place</option>
            <option value="atelier">À l'atelier</option>
          </select>
        </Champ>
        <Champ nom="Compté avec le métier">
          <select
            value={metier ?? ""}
            onChange={(e) => setChoisi(Number(e.target.value) || null)}
            className={CHAMP}
          >
            {!metier && <option value="">Choisir…</option>}
            {r.metiers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.libelle}
              </option>
            ))}
          </select>
        </Champ>
        <div className="col-span-2 flex flex-wrap items-end gap-2">
          {(["debut", "fin", "pause"] as const).map((k) => (
            <span key={k} className="flex flex-col gap-1 text-sm font-medium">
              {k === "debut" ? "Début" : k === "fin" ? "Fin" : "Pause"}
              {k === "pause" ? (
                <ChoixPause
                  label="Pause des renforts"
                  valeur={h.pause}
                  onChange={(v) => setH({ ...h, pause: v })}
                />
              ) : (
                <ChoixHeure
                  label={`${k === "debut" ? "Début" : "Fin"} des renforts`}
                  valeur={h[k]}
                  onChange={(v) => setH({ ...h, [k]: v })}
                />
              )}
            </span>
          ))}
        </div>
        <Champ nom="Leurs noms, si vous les avez" large>
          <Input
            className="h-11"
            maxLength={300}
            value={noms}
            onChange={(e) => setNoms(e.target.value)}
          />
        </Champ>
      </div>
      {(deja.length > 0 || refuse) && (
        <div role="status" className="space-y-1 rounded-lg bg-secondary px-3 py-2.5">
          {refuse ? (
            <p>{refuse}</p>
          ) : (
            <p>
              <strong>Déjà noté :</strong>{" "}
              {deja
                .map(
                  (l) =>
                    `${nbRenforts(l.genre, l.nombre)} de ${l.societe.nom}, de ${heureTexte(l.debut)} à ${heureTexte(l.fin)}${l.par ? ` (${l.par})` : ""}`,
                )
                .join(" ; ")}
              .
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-4">
            <label className="flex min-h-11 items-center gap-2.5 font-medium">
              <input
                type="checkbox"
                className="h-5 w-5 flex-none accent-primary"
                checked={autres}
                onChange={(e) => setAutres(e.target.checked)}
              />
              Ce sont d'autres personnes
            </label>
            {!autres && premier && (
              <Button variant="link" className="h-11 px-0" onClick={() => onChanger(premier.id)}>
                Changer leur nombre
              </Button>
            )}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>
          <strong>
            {nbRenforts(genre, nombre)}, {duree(c.total * nombre)}
          </strong>
          {nombre > 1 ? `, ${duree(c.total)} chacun` : ""}
          {c.nuit > 0 ? `, dont ${duree(c.nuit)} de nuit` : ""}
        </p>
        <span className="flex flex-wrap gap-2">
          <Button variant="ghost" className="h-11" onClick={onFermer}>
            Annuler
          </Button>
          <Button className="h-11 px-5" disabled={!pret || gestes.isPending} onClick={enregistrer}>
            {ligne ? "Enregistrer" : `Ajouter ${nbRenforts(genre, nombre)}`}
          </Button>
        </span>
      </div>
    </div>
  );
}
