/**
 * L'onglet « Demandes et accords » d'une affaire. On y crée un lien, on relit la réponse, puis on l'enregistre d'un
 * clic. Rien ne s'applique tout seul, rien ne se supprime : on ferme.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Link2, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { ClientAffaire } from "@/lib/liens/bureau.server";
import {
  enregistrerCommandeLien,
  fermerLien,
  listeLiens,
  noterDateLien,
  traiterLien,
  verifierFichiersLien,
} from "@/lib/liens/liens.functions";
import {
  derniere,
  differences,
  ecartDates,
  etatDemande,
  lienOuvert,
  NOM_ETAT,
  NOM_GENRE,
  type Demande,
  type Etat,
  type Fichier,
} from "@/lib/liens/regles";
import { dateLongue, type Genre } from "@/lib/liens/textes";
import { NouvelleDemande, PageRelue } from "./NouvelleDemande";

type Liste = { genres: Genre[]; demandes: Demande[]; client: ClientAffaire | null };

const jour = (d: string) => dateLongue(d, "fr");
const STYLE_ETAT: Record<Etat, "default" | "secondary" | "outline" | "destructive"> = {
  attente: "outline",
  repondu: "secondary",
  a_enregistrer: "default",
  enregistre: "secondary",
  expire: "outline",
  ferme: "outline",
};

export function DemandesAccords({ affaireId }: { affaireId: string }) {
  const lire = useServerFn(listeLiens);
  const qc = useQueryClient();
  const cle = ["liens", affaireId];
  const q = useQuery({
    queryKey: cle,
    queryFn: async () => JSON.parse(await lire({ data: { affaireId } })) as Liste | null,
  });
  const [nouvelle, setNouvelle] = useState(false);
  const [ouvertes, setOuvertes] = useState<Record<string, boolean>>({});
  const recharger = () => void qc.invalidateQueries({ queryKey: cle });

  if (q.isPending) return <p className="pt-4 text-sm text-muted-foreground">Chargement…</p>;
  if (q.isError)
    return (
      <p role="alert" className="pt-4 text-sm text-destructive">
        Les demandes ne se chargent pas. Réessayez dans un instant.
      </p>
    );
  if (!q.data)
    return <p className="pt-4 text-sm text-muted-foreground">Cette page n’est pas disponible.</p>;
  const { demandes, client } = q.data;
  const aFaire = demandes.filter((d) => etatDemande(d) === "a_enregistrer");

  function aller(id: string) {
    setOuvertes((o) => ({ ...o, [id]: true }));
    requestAnimationFrame(() => {
      const e = document.getElementById(`demande-${id}`);
      e?.scrollIntoView({ block: "start" });
      e?.focus();
    });
  }

  return (
    <section aria-labelledby="liens-titre" className="min-w-0 space-y-4 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="liens-titre" className="text-xl font-semibold">
            Demandes et accords
          </h2>
          <p className="text-sm text-muted-foreground">
            Un lien à envoyer vous-même. Rien n’est enregistré sans vous.
          </p>
        </div>
        <Button onClick={() => setNouvelle(true)}>
          <Plus className="mr-1 h-4 w-4" />
          Nouvelle demande
        </Button>
      </div>

      {aFaire.length > 0 && (
        <div
          role="region"
          aria-label="À faire"
          className="rounded-md border-l-4 border-primary bg-card p-3"
        >
          <h3 className="text-sm font-semibold">À faire ({aFaire.length})</h3>
          <ul className="mt-1">
            {aFaire.map((d) => (
              <li key={d.id}>
                <Button
                  variant="link"
                  className="h-auto min-h-8 whitespace-normal p-0 text-left"
                  onClick={() => aller(d.id)}
                >
                  {d.titre}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {demandes.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Aucune demande sur cette affaire.
        </p>
      ) : (
        <ul className="space-y-3">
          {demandes.map((d) => (
            <li key={d.id}>
              <Carte
                d={d}
                client={client}
                ouverte={!!ouvertes[d.id]}
                basculer={() => setOuvertes((o) => ({ ...o, [d.id]: !o[d.id] }))}
                recharger={recharger}
              />
            </li>
          ))}
        </ul>
      )}
      {nouvelle && (
        <NouvelleDemande
          affaireId={affaireId}
          onFermer={() => setNouvelle(false)}
          onCree={recharger}
        />
      )}
    </section>
  );
}

function Carte({
  d,
  client,
  ouverte,
  basculer,
  recharger,
}: {
  d: Demande;
  client: ClientAffaire | null;
  ouverte: boolean;
  basculer: () => void;
  recharger: () => void;
}) {
  const fermer = useServerFn(fermerLien);
  const [page, setPage] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const etat = etatDemande(d);
  const titreId = `titre-${d.id}`;

  async function clore() {
    const r = JSON.parse(await fermer({ data: { id: d.id } }));
    if (r?.refus) toast.error(r.refus);
    else toast.success("Lien fermé");
    recharger();
  }

  return (
    <article
      id={`demande-${d.id}`}
      tabIndex={-1}
      aria-labelledby={titreId}
      className="min-w-0 rounded-md border border-border bg-card p-3 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">
            {NOM_GENRE[d.genre]}
          </p>
          <h3 id={titreId} className="break-words font-semibold">
            {d.titre}
          </h3>
        </div>
        <Badge variant={STYLE_ETAT[etat]}>{NOM_ETAT[etat]}</Badge>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Créé le {jour(d.cree_le)}
        {d.cree_par ? ` par ${d.cree_par}` : ""}
        {lienOuvert(d)
          ? ` · ouvert jusqu’au ${jour(d.expire_le)}`
          : d.ferme_le
            ? ` · fermé le ${jour(d.ferme_le)}`
            : " · lien clos"}
        {d.ouvert_le ? ` · Ouvert le ${jour(d.ouvert_le)}` : ""}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={etat === "a_enregistrer" ? "default" : "outline"}
          aria-expanded={ouverte}
          aria-controls={`detail-${d.id}`}
          aria-describedby={titreId}
          onClick={basculer}
        >
          {ouverte ? "Refermer" : d.reponses.length ? "Voir la réponse" : "Voir le détail"}
        </Button>
        <Button size="sm" variant="ghost" aria-describedby={titreId} onClick={() => setPage(true)}>
          Voir la page
        </Button>
        {lienOuvert(d) && (
          <Button
            size="sm"
            variant="ghost"
            aria-describedby={titreId}
            onClick={() => setConfirmer(true)}
          >
            Fermer le lien
          </Button>
        )}
      </div>
      {ouverte && (
        <div id={`detail-${d.id}`} className="mt-3 border-t border-border pt-3">
          {!d.reponses.length ? (
            <p className="text-sm text-muted-foreground">Pas encore de réponse.</p>
          ) : d.genre === "commande" ? (
            <Commande d={d} client={client} recharger={recharger} />
          ) : d.genre === "accord" ? (
            <Accord d={d} recharger={recharger} />
          ) : (
            <Livraison d={d} recharger={recharger} />
          )}
        </div>
      )}
      {page && (
        <Dialog open onOpenChange={setPage}>
          <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>La page envoyée</DialogTitle>
              <DialogDescription>La copie figée que montre ce lien.</DialogDescription>
            </DialogHeader>
            <PageRelue
              page={{
                genre: d.genre,
                langue: d.langue,
                copie: d.copie,
                expire_le: d.expire_le,
                fichiers: [],
                derniere: null,
              }}
            />
          </DialogContent>
        </Dialog>
      )}
      <AlertDialog open={confirmer} onOpenChange={setConfirmer}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Fermer ce lien ?</AlertDialogTitle>
            <AlertDialogDescription>
              Il ne s’ouvrira plus. Les réponses déjà reçues restent.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={() => void clore()}>Fermer le lien</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}

const Paire = ({ titre, valeur }: { titre: string; valeur: unknown }) =>
  valeur ? (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{titre}</dt>
      <dd className="whitespace-pre-wrap break-words text-sm">{String(valeur)}</dd>
    </div>
  ) : null;

async function telecharger(f: Fichier) {
  const { data } = await supabase.auth.getSession();
  const r = await fetch(`/api/liens/fichier?f=${f.id}`, {
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` },
  });
  if (!r.ok) return toast.error("Téléchargement impossible");
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = f.nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function Commande({
  d,
  client,
  recharger,
}: {
  d: Demande;
  client: ClientAffaire | null;
  recharger: () => void;
}) {
  const enregistrer = useServerFn(enregistrerCommandeLien);
  const c = derniere(d)!.contenu;
  const recus = d.fichiers.filter((f) => f.sens === "recu");
  const diffs = client?.etat === "ok" ? differences(client.fiche, c) : [];
  // Rien de coché.
  const [coches, setCoches] = useState<string[]>([]);
  const [numero, setNumero] = useState(String(c["numero"] ?? ""));
  const [mentions, setMentions] = useState(String(c["mentions"] ?? ""));
  const [ranger, setRanger] = useState(true);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const emails = Array.isArray(c["emails"]) ? (c["emails"] as string[]).join(", ") : "";
  const texte = (v: unknown) => (Array.isArray(v) ? v.join(", ") : String(v ?? "")) || "vide";

  async function valider() {
    setOccupe(true);
    setErreur("");
    try {
      const r = await enregistrer({
        data: {
          id: d.id,
          numero,
          mentions,
          ranger: ranger ? recus.map((f) => f.id) : [],
          client: diffs
            .filter((x) => coches.includes(x.champ))
            .map((x) => ({ champ: x.champ, avant: x.avant })),
        },
      });
      if ("refus" in r) {
        setErreur(r.refus);
      } else {
        if (r.alerte) toast.warning(r.alerte);
        else toast.success(numero.trim() ? "Bon de commande enregistré" : "Réponse enregistrée");
      }
      recharger();
    } catch (x) {
      setErreur((x as Error).message);
    } finally {
      setOccupe(false);
    }
  }

  return (
    <div className="min-w-0 space-y-3">
      <dl className="grid gap-2 sm:grid-cols-2">
        <Paire titre="Répondu le" valeur={jour(derniere(d)!.cree_le)} />
        <Paire titre="Par" valeur={[c["nom"], c["fonction"]].filter(Boolean).join(", ")} />
        <Paire titre="Bon de commande" valeur={c["sans_bon"] ? "Le client n’en a pas" : "Joint"} />
        <Paire titre="Numéro de commande" valeur={c["numero"]} />
        <Paire titre="À rappeler sur la facture" valeur={c["mentions"]} />
        <Paire titre="Société à facturer" valeur={c["societe"]} />
        <Paire
          titre="Adresse"
          valeur={[c["adresse"], c["code_postal"], c["ville"]].filter(Boolean).join(" ")}
        />
        <Paire titre="SIREN" valeur={c["siren"]} />
        <Paire titre="Numéro de TVA" valeur={c["tva"]} />
        <Paire titre="Mails de facturation" valeur={emails} />
      </dl>
      {recus.length > 0 && (
        <ul className="space-y-1">
          {recus.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2 text-sm">
              <Button size="sm" variant="outline" onClick={() => void telecharger(f)}>
                <Download className="mr-1 h-4 w-4" />
                Télécharger {f.nom}
              </Button>
              <span className="text-xs font-semibold text-muted-foreground">
                Fichier reçu de l’extérieur
              </span>
            </li>
          ))}
        </ul>
      )}
      {d.enregistre_le ? (
        <p className="text-sm font-medium">
          Enregistré le {jour(d.enregistre_le)}
          {d.enregistre?.["numero"] ? ` · bon ${String(d.enregistre["numero"])}` : ""}
        </p>
      ) : (
        <>
          <fieldset className="min-w-0">
            <legend className="text-sm font-semibold">Différences avec la fiche client</legend>
            {client?.etat !== "ok" ? (
              <p className="text-sm text-muted-foreground">
                {client?.etat === "aucune"
                  ? "Cette affaire n’a pas de fiche client."
                  : "La fiche client ne vous est pas accessible."}
              </p>
            ) : diffs.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune différence.</p>
            ) : (
              <ul>
                {diffs.map((x) => (
                  <li key={x.champ}>
                    <label className="flex cursor-pointer items-start gap-2 py-1.5 text-sm">
                      <Checkbox
                        checked={coches.includes(x.champ)}
                        onCheckedChange={(v) =>
                          setCoches((y) => (v ? [...y, x.champ] : y.filter((k) => k !== x.champ)))
                        }
                      />
                      <span className="min-w-0 break-words">
                        <strong>{x.libelle}</strong> : {texte(x.avant)} → {texte(x.apres)}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {diffs.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Seules les lignes cochées changent la fiche.
              </p>
            )}
          </fieldset>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`num-${d.id}`}>Numéro du bon de commande</Label>
              <Input
                id={`num-${d.id}`}
                value={numero}
                maxLength={80}
                onChange={(e) => setNumero(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`men-${d.id}`}>Mentions à reporter sur la facture</Label>
              <Textarea
                id={`men-${d.id}`}
                rows={2}
                value={mentions}
                maxLength={500}
                onChange={(e) => setMentions(e.target.value)}
              />
            </div>
          </div>
          {recus.length > 0 && (
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <Checkbox checked={ranger} onCheckedChange={(v) => setRanger(v === true)} />
              Ranger le fichier reçu dans les documents de l’affaire
            </label>
          )}
          {erreur && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {erreur}
            </p>
          )}
          <Button onClick={() => void valider()} disabled={occupe}>
            {numero.trim() ? "Enregistrer le bon de commande" : "Enregistrer sans bon de commande"}
          </Button>
        </>
      )}
    </div>
  );
}

function Accord({ d, recharger }: { d: Demande; recharger: () => void }) {
  const verifier = useServerFn(verifierFichiersLien);
  const traiter = useServerFn(traiterLien);
  const r = derniere(d)!;
  const c = r.contenu;
  const q = useQuery({
    queryKey: ["liens-fichiers", d.id],
    queryFn: async () =>
      JSON.parse(await verifier({ data: { id: d.id } })) as { changes?: string[] },
  });
  const change = c["decision"] === "changement";

  async function noter() {
    const x = JSON.parse(await traiter({ data: { id: d.id } }));
    if (x?.refus) toast.error(x.refus);
    recharger();
  }

  return (
    <div className="min-w-0 space-y-2">
      <p className={`font-semibold ${change ? "text-destructive" : ""}`}>
        {change ? "Demande un changement" : "Validé"}
      </p>
      <dl className="grid gap-2 sm:grid-cols-2">
        <Paire titre="La question" valeur={c["question"]} />
        <Paire titre="Son mot" valeur={c["mot"]} />
        <Paire titre="Par" valeur={[c["nom"], c["fonction"]].filter(Boolean).join(", ")} />
        <Paire titre="Le" valeur={jour(r.cree_le)} />
      </dl>
      <div>
        <p className="text-xs text-muted-foreground">Ce qui a été montré</p>
        <ul className="text-sm">
          {d.fichiers
            .filter((f) => f.sens === "montre")
            .map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-2 py-1">
                <Button
                  size="sm"
                  variant="link"
                  className="h-auto min-h-8 whitespace-normal p-0 text-left"
                  onClick={() => void telecharger(f)}
                >
                  {f.nom}
                </Button>
                {q.data?.changes?.includes(f.id) && (
                  <strong className="text-destructive">
                    Le fichier a changé depuis cet accord
                  </strong>
                )}
              </li>
            ))}
        </ul>
        {q.isError && (
          <p className="text-xs text-muted-foreground">Vérification des fichiers impossible.</p>
        )}
      </div>
      {change && !d.enregistre_le && <Button onClick={() => void noter()}>C’est traité</Button>}
    </div>
  );
}

const NOM_REPONSE: Record<string, string> = {
  confirme: "Confirme",
  propose: "Propose",
  retard: "Retard annoncé",
};

function Livraison({ d, recharger }: { d: Demande; recharger: () => void }) {
  const noter = useServerFn(noterDateLien);
  const traiter = useServerFn(traiterLien);
  const r = derniere(d)!;
  const date = String(r.contenu["date"]);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const aFaire = etatDemande(d) === "a_enregistrer";

  async function agir(promesse: () => Promise<string>, bien: string) {
    setOccupe(true);
    setErreur("");
    try {
      const x = JSON.parse(await promesse());
      if (x?.refus) setErreur(x.refus);
      else toast.success(bien);
      recharger();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setOccupe(false);
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <p className="text-sm">
        <span className="font-semibold">Dernière date : {jour(date)}</span>
        {d.date_voulue && (
          <>
            {" "}
            · {ecartDates(date, d.date_voulue)} ({jour(d.date_voulue)})
          </>
        )}
      </p>
      <ol className="space-y-1 text-sm" aria-label="Réponses du fournisseur">
        {d.reponses.map((x) => (
          <li key={x.id} className="border-l-2 border-border pl-2">
            <span className="text-muted-foreground">{jour(x.cree_le)}</span> ·{" "}
            {NOM_REPONSE[String(x.contenu["type"])]} le {jour(String(x.contenu["date"]))}
            {x.contenu["raison"] ? ` · ${String(x.contenu["raison"])}` : ""}
            {x.contenu["nom"] ? ` · ${String(x.contenu["nom"])}` : ""}
          </li>
        ))}
      </ol>
      {d.enregistre?.["reponse_id"] === r.id && d.enregistre_le && (
        <p className="text-sm font-medium">
          {d.enregistre["promis_le"] ? "Date promise notée" : "Traité"} le {jour(d.enregistre_le)}
        </p>
      )}
      {erreur && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {erreur}
        </p>
      )}
      {d.piece_id && d.enregistre?.["reponse_id"] !== r.id && (
        <Button
          disabled={occupe}
          onClick={() =>
            void agir(() => noter({ data: { id: d.id, reponseId: r.id } }), "Date promise notée")
          }
        >
          <Link2 className="mr-1 h-4 w-4" />
          Noter la date promise
        </Button>
      )}
      {!d.piece_id && aFaire && (
        <Button
          disabled={occupe}
          onClick={() => void agir(() => traiter({ data: { id: d.id } }), "Noté")}
        >
          C’est traité
        </Button>
      )}
    </div>
  );
}
