/** Créer un lien : saisir, relire la page telle que l'autre la verra, puis copier. Rien ne part de Staffing. */
import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Formulaire } from "@/lib/liens/bureau.server";
import { apercuLien, creerLien, formulaireLien } from "@/lib/liens/liens.functions";
import { pageDemande, type Ouverture } from "@/lib/liens/page";
import { NOM_GENRE } from "@/lib/liens/regles";
import {
  messageACopier,
  NOM_OBJET,
  OBJETS_ACCORD,
  type Genre,
  type Langue,
} from "@/lib/liens/textes";

const AUCUN = "aucun";
type Ligne = { cle: number; designation: string; quantite: string; unite: string };

/** La page en relecture : le même HTML que celui de l'autre, sans rien d'actif. */
export function PageRelue({ page }: { page: Ouverture }) {
  const html = useMemo(() => pageDemande(page, null), [page]);
  return (
    <iframe
      title="La page telle que l’autre la verra"
      sandbox=""
      srcDoc={html}
      className="h-[55dvh] w-full rounded-md border border-border bg-card"
    />
  );
}

async function copier(texte: string, quoi: string) {
  try {
    await navigator.clipboard.writeText(texte);
    toast.success(`${quoi} copié`);
  } catch {
    toast.error("Copie impossible : sélectionnez le texte et copiez-le.");
  }
}

function Choix<T extends string | number>({
  legende,
  nom,
  valeur,
  options,
  onChange,
}: {
  legende: string;
  nom: string;
  valeur: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium">{legende}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, libelle]) => (
          <label
            key={v}
            className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-muted"
          >
            <input
              type="radio"
              name={nom}
              checked={valeur === v}
              onChange={() => onChange(v)}
              className="accent-primary"
            />
            {libelle}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Un accord déjà préparé ailleurs (le bon à tirer d'un visuel). La personne relit tout avant de créer. */
export type AccordPrepare = { objet: (typeof OBJETS_ACCORD)[number]; question: string; documents: string[] };

export function NouvelleDemande({
  affaireId,
  onFermer,
  onCree,
  prepare,
}: {
  affaireId: string;
  onFermer: () => void;
  onCree: (demandeId: string) => void;
  prepare?: AccordPrepare;
}) {
  const lire = useServerFn(formulaireLien);
  const q = useQuery({
    queryKey: ["liens-formulaire", affaireId],
    gcTime: 0,
    queryFn: () => lire({ data: { affaireId } }),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onFermer()}>
      <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nouvelle demande</DialogTitle>
          <DialogDescription>
            Un lien à envoyer vous-même. La personne répond sans compte.
          </DialogDescription>
        </DialogHeader>
        {q.isPending && <p className="text-sm text-muted-foreground">Chargement…</p>}
        {(q.isError || q.data === null) && (
          <p role="alert" className="text-sm text-destructive">
            Les liens ne sont pas disponibles pour le moment.
          </p>
        )}
        {q.data && (
          <Saisie affaireId={affaireId} f={q.data} prepare={prepare} onCree={onCree} onFermer={onFermer} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Saisie({
  affaireId,
  f,
  onCree,
  prepare,
  onFermer,
}: {
  affaireId: string;
  f: Formulaire;
  onCree: (demandeId: string) => void;
  prepare?: AccordPrepare;
  onFermer: () => void;
}) {
  const voir = useServerFn(apercuLien);
  const creer = useServerFn(creerLien);
  const [genre, setGenre] = useState<Genre>(prepare && f.genres.includes("accord") ? "accord" : f.genres[0]!);
  const [langue, setLangue] = useState<Langue>("fr");
  const [jours, setJours] = useState(21);
  const [projet, setProjet] = useState(f.affaire.nom);
  const [devisId, setDevisId] = useState(f.devis[0]?.id ?? AUCUN);
  const [devisNumero, setDevisNumero] = useState("");
  const [devisDate, setDevisDate] = useState("");
  const [objet, setObjet] = useState<(typeof OBJETS_ACCORD)[number]>(prepare?.objet ?? "esquisse");
  const [question, setQuestion] = useState(prepare?.question ?? "");
  const [docs, setDocs] = useState<string[]>(() =>
    (prepare?.documents ?? []).filter((id) => f.documents.some((d) => d.id === id)),
  );
  const [sansPrix, setSansPrix] = useState(false);
  const [pieceId, setPieceId] = useState(AUCUN);
  const [reference, setReference] = useState("");
  const compteur = useRef(1);
  const [lignes, setLignes] = useState<Ligne[]>([
    { cle: 0, designation: "", quantite: "", unite: "" },
  ]);
  const [voulue, setVoulue] = useState("");
  const [adresse, setAdresse] = useState(f.emetteur?.adresse ?? "");
  const [societe, setSociete] = useState(f.emetteur?.societe ?? "");
  const [societeAdresse, setSocieteAdresse] = useState(f.emetteur?.adresse ?? "");
  const [siret, setSiret] = useState(f.emetteur?.siret ?? "");
  const [tva, setTva] = useState(f.emetteur?.tva ?? "");
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [relue, setRelue] = useState<{
    donnees: Record<string, unknown>;
    copie: Record<string, unknown>;
    page: Ouverture;
  } | null>(null);
  const [lien, setLien] = useState<{ url: string; expire: string } | null>(null);

  const sansCategorie = f.documents.some((d) => docs.includes(d.id) && !d.categorie);

  function donnees(): Record<string, unknown> {
    if (genre === "commande")
      return devisId === AUCUN
        ? { projet, devis_numero: devisNumero, devis_date: devisDate }
        : { projet, devis_id: devisId };
    if (genre === "accord")
      return { objet, projet, question, documents: docs, sans_prix: sansCategorie && sansPrix };
    return {
      reference,
      piece_id: pieceId === AUCUN ? null : pieceId,
      lignes: lignes.map(({ designation, quantite, unite }) => ({ designation, quantite, unite })),
      date_voulue: voulue,
      adresse,
      societe,
      societe_adresse: societeAdresse,
      societe_siret: siret,
      societe_tva: tva,
    };
  }

  function partirDe(id: string) {
    setPieceId(id);
    const c = f.commandes.find((x) => x.id === id);
    if (!c) return;
    // On part de la commande, sans ses montants.
    setReference(c.numero ?? "");
    setLignes([{ cle: compteur.current++, designation: c.objet ?? "", quantite: "", unite: "" }]);
  }

  async function relire(e: React.FormEvent) {
    e.preventDefault();
    setErreur("");
    setOccupe(true);
    try {
      const d = donnees();
      const r = JSON.parse(await voir({ data: { affaireId, genre, donnees: d } }));
      if (r.refus) return setErreur(r.refus);
      setRelue({
        donnees: d,
        copie: r.copie,
        page: {
          genre,
          langue,
          copie: r.copie,
          expire_le: new Date(Date.now() + jours * 86_400_000).toISOString(),
          fichiers: [],
          derniere: null,
        },
      });
    } catch (x) {
      setErreur((x as Error).message);
    } finally {
      setOccupe(false);
    }
  }

  async function valider() {
    if (!relue) return;
    setErreur("");
    setOccupe(true);
    try {
      const r = await creer({
        data: {
          affaireId,
          genre,
          langue,
          jours: jours as 7 | 21 | 60,
          donnees: relue.donnees,
          vu: relue.copie,
        },
      });
      if ("refus" in r) return setErreur(r.refus);
      setLien({ url: `${window.location.origin}/demande/${r.jeton}`, expire: r.expire_le });
      onCree(r.id);
    } catch (x) {
      setErreur(
        `Le lien n’a pas été créé : ${(x as Error).message}. Réessayez, ou vérifiez les documents.`,
      );
    } finally {
      setOccupe(false);
    }
  }

  const alerte = erreur && (
    <p role="alert" className="text-sm font-medium text-destructive">
      {erreur}
    </p>
  );

  if (lien)
    return (
      <div className="grid min-w-0 gap-3" role="status">
        <p className="text-sm font-medium">
          Le lien est prêt. Il ne s’affiche qu’une fois : copiez-le maintenant.
        </p>
        <Label htmlFor="lien-url">Lien</Label>
        <Input id="lien-url" readOnly value={lien.url} onFocus={(e) => e.currentTarget.select()} />
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void copier(lien.url, "Lien")}>
            <Copy className="mr-1 h-4 w-4" />
            Copier le lien
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              void copier(messageACopier(genre, langue, lien.url, lien.expire), "Message")
            }
          >
            <Copy className="mr-1 h-4 w-4" />
            Copier le message
          </Button>
          <Button variant="ghost" onClick={onFermer}>
            Terminer
          </Button>
        </div>
      </div>
    );

  if (relue)
    return (
      <div className="grid min-w-0 gap-3">
        <p className="text-sm">
          Voici la page que l’autre verra. Relisez-la avant de créer le lien.
        </p>
        <PageRelue page={relue.page} />
        {genre === "accord" && (
          <p className="text-sm text-muted-foreground">
            Sur son téléphone, chaque document s’ouvre sous la question.
          </p>
        )}
        {alerte}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => (setRelue(null), setErreur(""))}>
            Corriger
          </Button>
          <Button onClick={() => void valider()} disabled={occupe}>
            {occupe ? "Création…" : "Créer le lien"}
          </Button>
        </div>
      </div>
    );

  return (
    <form onSubmit={relire} className="grid min-w-0 gap-4">
      <Choix
        legende="Demande"
        nom="genre"
        valeur={genre}
        options={f.genres.map((g) => [g, NOM_GENRE[g]])}
        onChange={setGenre}
      />
      <div className="flex flex-wrap gap-4">
        <Choix
          legende="Langue de la page"
          nom="langue"
          valeur={langue}
          options={[
            ["fr", "Français"],
            ["en", "Anglais"],
          ]}
          onChange={setLangue}
        />
        <Choix
          legende="Ouvert pendant"
          nom="jours"
          valeur={jours}
          options={[
            [7, "7 jours"],
            [21, "21 jours"],
            [60, "60 jours"],
          ]}
          onChange={setJours}
        />
      </div>

      {genre !== "livraison" && (
        <Champ id="l-projet" libelle="Nom du projet, tel qu’il sera écrit">
          <Input
            id="l-projet"
            value={projet}
            maxLength={160}
            required
            onChange={(e) => setProjet(e.target.value)}
          />
        </Champ>
      )}

      {genre === "commande" && (
        <>
          <Champ id="l-devis" libelle="Devis">
            <Select value={devisId} onValueChange={setDevisId}>
              <SelectTrigger id="l-devis">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {f.devis.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.numero} (R{d.version})
                  </SelectItem>
                ))}
                <SelectItem value={AUCUN}>Autre : saisir le numéro et la date</SelectItem>
              </SelectContent>
            </Select>
          </Champ>
          {devisId === AUCUN && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Champ id="l-dn" libelle="Numéro du devis">
                <Input
                  id="l-dn"
                  value={devisNumero}
                  maxLength={40}
                  required
                  onChange={(e) => setDevisNumero(e.target.value)}
                />
              </Champ>
              <Champ id="l-dd" libelle="Date du devis">
                <Input
                  id="l-dd"
                  type="date"
                  value={devisDate}
                  required
                  onChange={(e) => setDevisDate(e.target.value)}
                />
              </Champ>
            </div>
          )}
        </>
      )}

      {genre === "accord" && (
        <>
          <Choix
            legende="De quoi s’agit-il ?"
            nom="objet"
            valeur={objet}
            options={OBJETS_ACCORD.map((o) => [o, NOM_OBJET.fr[o]])}
            onChange={setObjet}
          />
          <Champ id="l-question" libelle="La question, en une phrase">
            <Textarea
              id="l-question"
              rows={2}
              value={question}
              maxLength={200}
              required
              onChange={(e) => setQuestion(e.target.value)}
            />
          </Champ>
          <fieldset className="min-w-0">
            <legend className="mb-1.5 text-sm font-medium">
              Documents à montrer (un à six) : {docs.length} choisi{docs.length > 1 ? "s" : ""}
            </legend>
            {f.documents.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Aucun PDF, JPEG ou PNG montrable : ajoutez-le dans l’onglet Documents.
              </p>
            )}
            <ul className="max-h-48 overflow-y-auto rounded-md border border-border">
              {f.documents.map((d) => (
                <li key={d.id} className="border-b border-border last:border-0">
                  <label className="flex cursor-pointer items-start gap-2 p-2 text-sm">
                    <Checkbox
                      checked={docs.includes(d.id)}
                      disabled={!docs.includes(d.id) && docs.length >= 6}
                      onCheckedChange={(v) =>
                        setDocs((x) => (v ? [...x, d.id] : x.filter((i) => i !== d.id)))
                      }
                    />
                    <span className="min-w-0 break-words">
                      {d.nom}
                      {!d.categorie && (
                        <span className="text-muted-foreground"> · sans catégorie</span>
                      )}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {sansCategorie && (
              <label className="mt-2 flex cursor-pointer items-start gap-2 text-sm font-medium">
                <Checkbox checked={sansPrix} onCheckedChange={(v) => setSansPrix(v === true)} />
                J’ai regardé : il n’y a aucun prix dedans
              </label>
            )}
          </fieldset>
        </>
      )}

      {genre === "livraison" && (
        <>
          {f.commandes.length > 0 && (
            <Champ id="l-piece" libelle="Partir d’une commande de la comptabilité">
              <Select value={pieceId} onValueChange={partirDe}>
                <SelectTrigger id="l-piece" className="min-w-0 [&>span]:truncate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-w-[calc(100vw-3rem)]">
                  <SelectItem value={AUCUN}>Aucune</SelectItem>
                  {f.commandes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.fournisseur} · {c.numero ?? c.objet ?? "sans numéro"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Champ>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Champ id="l-ref" libelle="Notre référence">
              <Input
                id="l-ref"
                value={reference}
                maxLength={80}
                required
                onChange={(e) => setReference(e.target.value)}
              />
            </Champ>
            <Champ id="l-voulue" libelle="Date voulue">
              <Input
                id="l-voulue"
                type="date"
                value={voulue}
                required
                onChange={(e) => setVoulue(e.target.value)}
              />
            </Champ>
          </div>
          <fieldset className="grid min-w-0 gap-2">
            <legend className="mb-1.5 text-sm font-medium">Ce qui est commandé</legend>
            {lignes.map((l, i) => (
              <div
                key={l.cle}
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_7rem_auto]"
              >
                {(["designation", "quantite", "unite"] as const).map((k) => (
                  <Input
                    key={k}
                    aria-label={`${k === "designation" ? "Désignation" : k === "quantite" ? "Quantité" : "Unité"}, ligne ${i + 1}`}
                    placeholder={
                      k === "designation" ? "Désignation" : k === "quantite" ? "Quantité" : "Unité"
                    }
                    className={k === "designation" ? "col-span-3 sm:col-span-1" : ""}
                    value={l[k]}
                    maxLength={k === "designation" ? 200 : 20}
                    required={k === "designation"}
                    onChange={(e) =>
                      setLignes((x) =>
                        x.map((y) => (y.cle === l.cle ? { ...y, [k]: e.target.value } : y)),
                      )
                    }
                  />
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Retirer la ligne ${i + 1}`}
                  disabled={lignes.length === 1}
                  onClick={() => setLignes((x) => x.filter((y) => y.cle !== l.cle))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-self-start"
              disabled={lignes.length >= 30}
              onClick={() =>
                setLignes((x) => [
                  ...x,
                  { cle: compteur.current++, designation: "", quantite: "", unite: "" },
                ])
              }
            >
              <Plus className="mr-1 h-4 w-4" />
              Ajouter une ligne
            </Button>
          </fieldset>
          <Champ id="l-adresse" libelle="Adresse de livraison">
            <Textarea
              id="l-adresse"
              rows={2}
              value={adresse}
              maxLength={400}
              required
              onChange={(e) => setAdresse(e.target.value)}
            />
          </Champ>
          <div className="grid gap-3 sm:grid-cols-2">
            <Champ id="l-soc" libelle="Société à facturer">
              <Input
                id="l-soc"
                value={societe}
                maxLength={160}
                required
                onChange={(e) => setSociete(e.target.value)}
              />
            </Champ>
            <Champ id="l-soca" libelle="Son adresse">
              <Input
                id="l-soca"
                value={societeAdresse}
                maxLength={400}
                onChange={(e) => setSocieteAdresse(e.target.value)}
              />
            </Champ>
            <Champ id="l-siret" libelle="SIRET">
              <Input
                id="l-siret"
                value={siret}
                maxLength={20}
                onChange={(e) => setSiret(e.target.value)}
              />
            </Champ>
            <Champ id="l-tva" libelle="Numéro de TVA">
              <Input
                id="l-tva"
                value={tva}
                maxLength={20}
                onChange={(e) => setTva(e.target.value)}
              />
            </Champ>
          </div>
          <p className="text-sm text-muted-foreground">
            Le numéro de chantier {f.affaire.numero} est ajouté, à rappeler sur la facture.
          </p>
        </>
      )}

      {alerte}
      <div className="flex justify-end">
        <Button
          type="submit"
          disabled={
            occupe || (genre === "accord" && (!docs.length || (sansCategorie && !sansPrix)))
          }
        >
          Relire la page
        </Button>
      </div>
    </form>
  );
}

const Champ = ({
  id,
  libelle,
  children,
}: {
  id: string;
  libelle: string;
  children: React.ReactNode;
}) => (
  <div className="grid min-w-0 gap-1.5">
    <Label htmlFor={id}>{libelle}</Label>
    {children}
  </div>
);
