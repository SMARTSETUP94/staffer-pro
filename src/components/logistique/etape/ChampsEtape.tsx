/**
 * Dans la fiche d'une étape : chauffeur, sur place, se garer, à rendre, voyage de l'équipe et « À emporter ».
 * Tous facultatifs. contact_id, acces, vehicule_id, responsable et commentaire_equipe restent ceux de la fiche.
 * Seuls les champs changés sont envoyés (etape_complet_enregistrer), avec le bouton « Enregistrer » de la fiche.
 */
import { useEffect, useId, useImperativeHandle, useState, type Ref } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { rpcEtape } from "@/lib/etape/client";
import { GENRES_VOYAGE, STATIONNEMENT, jourBref, phraseManque, type Depart, type Voyage } from "@/lib/etape/regles";
import { Choisir } from "./Choisir";
import { ContenuListe, type CibleListe } from "./DialogueListe";

type Choix = {
  personnes: { id: string; nom: string }[];
  contacts: { id: string; nom: string; role?: string; societe?: string; portable?: string }[];
  documents: { id: string; nom: string }[];
};
type Rendre = { quoi: string; a_qui: string; avant: string };
type Billet = { id?: string; genre: Voyage["genre"]; reserve: boolean; par: string; lieu: string; adresse: string; numero: string; document_id: string };

export type Saisie = {
  mode: "" | "personne" | "transporteur";
  chauffeur_employe_id: string;
  transporteur: string;
  chauffeur_nom: string;
  chauffeur_portable: string;
  contact_id: string;
  nouveau: null | { nom: string; portable: string; role: string };
  ouvre_a: string;
  stationnement: string;
  demande_le: string;
  accorde_du: string;
  accorde_au: string;
  stationnement_numero: string;
  stationnement_document_id: string;
  contraintes: string;
};

export function saisieDe(d: Depart | undefined): Saisie {
  const c = d?.complet;
  const s = c?.stationnement;
  return {
    mode: c?.chauffeur?.employe_id ? "personne" : c?.chauffeur ? "transporteur" : "",
    chauffeur_employe_id: c?.chauffeur?.employe_id ?? "",
    transporteur: c?.chauffeur?.transporteur ?? "",
    chauffeur_nom: c?.chauffeur?.employe_id ? "" : (c?.chauffeur?.nom ?? ""),
    chauffeur_portable: c?.chauffeur?.portable ?? "",
    contact_id: c?.sur_place?.contact_id ?? "",
    nouveau: null,
    ouvre_a: c?.sur_place?.ouvre_a ?? "",
    stationnement: s?.etat ?? "",
    demande_le: s?.demande_le ?? "",
    accorde_du: s?.du ?? "",
    accorde_au: s?.au ?? "",
    stationnement_numero: s?.numero ?? "",
    stationnement_document_id: s?.document?.id ?? "",
    contraintes: s?.contraintes ?? "",
  };
}
const billetDe = (v: Voyage): Billet => ({ id: v.id, genre: v.genre, reserve: v.reserve, par: v.par ?? "", lieu: v.lieu ?? "", adresse: v.adresse ?? "", numero: v.numero ?? "", document_id: v.document?.id ?? "" });

/** Ce qui a changé, et rien d'autre : un champ non touché n'est pas réécrit. */
export function changementsDe(avant: Saisie, s: Saisie): Record<string, unknown> {
  const x: Record<string, unknown> = {};
  if (s.mode === "personne") {
    if (s.chauffeur_employe_id !== avant.chauffeur_employe_id) x["chauffeur_employe_id"] = s.chauffeur_employe_id;
  } else if (s.mode === "transporteur") {
    if (avant.mode === "personne") x["chauffeur_employe_id"] = "";
    for (const k of ["transporteur", "chauffeur_nom", "chauffeur_portable"] as const) if (s[k] !== avant[k] || avant.mode !== "transporteur") x[k] = s[k];
  } else if (avant.mode !== "") Object.assign(x, { chauffeur_employe_id: "", transporteur: "", chauffeur_nom: "", chauffeur_portable: "" });
  if (s.nouveau?.nom.trim()) x["contact_nouveau"] = s.nouveau;
  else if (s.contact_id !== avant.contact_id) x["contact_id"] = s.contact_id;
  for (const k of ["ouvre_a", "stationnement", "demande_le", "accorde_du", "accorde_au", "stationnement_numero", "stationnement_document_id", "contraintes"] as const)
    if (s[k] !== avant[k]) x[k] = s[k];
  return x;
}

export type PoigneeChamps = { enregistrer: () => Promise<string | null> };

export function ChampsEtape({ etapeId, cible, ref }: { etapeId: string; cible: CibleListe; ref: Ref<PoigneeChamps> }) {
  const lu = useQuery({
    queryKey: ["etape-fiche", etapeId],
    gcTime: 0,
    queryFn: async () => {
      const [d, choix] = await Promise.all([
        rpcEtape<Record<string, Depart>>("etape_depart_lire", { _etapes: [etapeId] }),
        rpcEtape<Choix>("etape_choix", { _etape: etapeId }),
      ]);
      return { depart: d[etapeId], choix };
    },
  });
  const [s, setS] = useState<Saisie>(() => saisieDe(undefined));
  const [rendre, setRendre] = useState<Rendre[]>([]);
  const [rendus, setRendus] = useState<Record<string, string>>({});
  const [retires, setRetires] = useState<string[]>([]);
  const [billets, setBillets] = useState<Billet[]>([]);
  const [billetsRetires, setBilletsRetires] = useState<string[]>([]);
  const [liste, setListe] = useState(false);
  const [pret, setPret] = useState(false);
  const ids = useId();
  useEffect(() => {
    if (!lu.data || pret) return;
    setS(saisieDe(lu.data.depart));
    setBillets((lu.data.depart?.complet?.voyage ?? []).map(billetDe));
    setPret(true);
  }, [lu.data, pret]);
  const set = <K extends keyof Saisie>(k: K, v: Saisie[K]) => setS((p) => ({ ...p, [k]: v }));

  useImperativeHandle(ref, () => ({
    async enregistrer() {
      if (!pret || !lu.data) return null;
      const x = changementsDe(saisieDe(lu.data.depart), s);
      const ajouts = rendre.filter((r) => r.quoi.trim());
      if (ajouts.some((r) => !r.avant)) return "À rendre : indiquez avant quand.";
      if (ajouts.length) x["a_rendre_ajouter"] = ajouts;
      const rendu = Object.entries(rendus).map(([id, rendu_le]) => ({ id, rendu_le }));
      if (rendu.length) x["a_rendre_rendu"] = rendu;
      if (retires.length) x["a_rendre_retirer"] = retires;
      const avant = new Map((lu.data.depart?.complet?.voyage ?? []).map((v) => [v.id, JSON.stringify(billetDe(v))]));
      const nouveaux = billets.filter((b) => !b.id);
      const changes = billets.filter((b) => b.id && avant.get(b.id) !== JSON.stringify(b));
      if (nouveaux.length) x["voyage_ajouter"] = nouveaux;
      if (changes.length) x["voyage_modifier"] = changes;
      if (billetsRetires.length) x["voyage_retirer"] = billetsRetires;
      if (!Object.keys(x).length) return null;
      try {
        await rpcEtape("etape_complet_enregistrer", { _etape: etapeId, _x: x });
        return null;
      } catch (e) {
        return (e as Error).message;
      }
    },
  }));

  if (lu.error) return <p role="alert" className="text-sm text-destructive">Lecture impossible : {(lu.error as Error).message}</p>;
  if (!pret || !lu.data) return <p className="text-sm text-muted-foreground">Chargement…</p>;
  const { choix, depart } = lu.data;
  const docs = choix.documents;
  const phrase = phraseManque(depart);
  const existants = (depart?.complet?.a_rendre ?? []).filter((r) => !retires.includes(r.id));
  const champ = "text-sm [&>input]:mt-1";

  return (
    <div className="space-y-2">
      {phrase && <p className={`text-sm font-medium ${depart?.manque?.length ? "text-destructive" : "text-success"}`}>{phrase}</p>}

      <Bloc titre="Chauffeur" resume={depart?.complet?.chauffeur?.nom ?? depart?.complet?.chauffeur?.transporteur}>
        <label className="block text-sm" htmlFor={`${ids}-qui`}>Qui conduit</label>
        <select id={`${ids}-qui`} className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm" value={s.mode} onChange={(e) => set("mode", e.target.value as Saisie["mode"])}>
          <option value="">Non renseigné</option>
          <option value="personne">Une personne du planning</option>
          <option value="transporteur">Un transporteur</option>
        </select>
        {s.mode === "personne" && <Choisir libelle="Personne qui conduit" vide="Choisir une personne" valeur={s.chauffeur_employe_id} options={choix.personnes} onChange={(v) => set("chauffeur_employe_id", v)} />}
        {s.mode === "transporteur" && (
          <div className="grid gap-2 sm:grid-cols-3">
            <label className={champ}>Transporteur<Input value={s.transporteur} maxLength={120} onChange={(e) => set("transporteur", e.target.value)} /></label>
            <label className={champ}>Nom du chauffeur<Input value={s.chauffeur_nom} maxLength={120} onChange={(e) => set("chauffeur_nom", e.target.value)} /></label>
            <label className={champ}>Portable<Input type="tel" value={s.chauffeur_portable} maxLength={30} onChange={(e) => set("chauffeur_portable", e.target.value)} /></label>
          </div>
        )}
      </Bloc>

      <Bloc titre="Sur place" resume={depart?.complet?.sur_place?.nom}>
        {!s.nouveau ? (
          <>
            <Choisir libelle="Contact sur place" vide="Aucun contact choisi" valeur={s.contact_id}
              options={choix.contacts.map((c) => ({ id: c.id, nom: c.nom, detail: [c.role, c.societe, c.portable].filter(Boolean).join(", ") }))}
              onChange={(v) => set("contact_id", v)} />
            <Button type="button" size="sm" variant="outline" onClick={() => set("nouveau", { nom: "", portable: "", role: "" })}>Nouveau contact</Button>
          </>
        ) : (
          <div className="grid gap-2 sm:grid-cols-3">
            {(["nom", "portable", "role"] as const).map((k) => (
              <label key={k} className={champ}>{k === "nom" ? "Nom du contact" : k === "portable" ? "Portable du contact" : "Rôle"}
                <Input type={k === "portable" ? "tel" : "text"} value={s.nouveau![k]} onChange={(e) => set("nouveau", { ...s.nouveau!, [k]: e.target.value })} />
              </label>
            ))}
            <Button type="button" size="sm" variant="ghost" onClick={() => set("nouveau", null)}>Choisir dans le carnet</Button>
          </div>
        )}
        <label className="block text-sm">Nous ouvre à<Input className="mt-1 w-40" type="time" value={s.ouvre_a} onChange={(e) => set("ouvre_a", e.target.value)} /></label>
      </Bloc>

      <Bloc titre="Se garer" resume={depart?.complet?.stationnement?.etat ? STATIONNEMENT[depart.complet.stationnement.etat] : undefined}>
        <label className="block text-sm" htmlFor={`${ids}-garer`}>Stationnement</label>
        <select id={`${ids}-garer`} className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm" value={s.stationnement} onChange={(e) => set("stationnement", e.target.value)}>
          <option value="">Non renseigné</option>
          {Object.entries(STATIONNEMENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {s.stationnement && s.stationnement !== "rien" && (
          <div className="grid gap-2 sm:grid-cols-3">
            <label className={champ}>Demandé le<Input type="date" value={s.demande_le} onChange={(e) => set("demande_le", e.target.value)} /></label>
            <label className={champ}>Accordé du<Input type="date" value={s.accorde_du} onChange={(e) => set("accorde_du", e.target.value)} /></label>
            <label className={champ}>au<Input type="date" value={s.accorde_au} onChange={(e) => set("accorde_au", e.target.value)} /></label>
            <label className={champ}>Numéro<Input value={s.stationnement_numero} maxLength={80} onChange={(e) => set("stationnement_numero", e.target.value)} /></label>
            <div className="text-sm sm:col-span-2">Document du chantier
              <div className="mt-1"><Choisir libelle="Document du stationnement" valeur={s.stationnement_document_id} options={docs} onChange={(v) => set("stationnement_document_id", v)} /></div>
            </div>
          </div>
        )}
        <label className="block text-sm">Contraintes (hauteur, quai, horaires)<Input className="mt-1" value={s.contraintes} maxLength={300} onChange={(e) => set("contraintes", e.target.value)} /></label>
      </Bloc>

      <Bloc titre="À rendre" resume={existants.filter((r) => !r.rendu_le).length ? `${existants.filter((r) => !r.rendu_le).length} à rendre` : undefined}>
        <ul className="space-y-1">
          {existants.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 break-words">{r.quoi}{r.a_qui ? `, à ${r.a_qui}` : ""} · avant le {jourBref(r.avant)}</span>
              <label className="flex items-center gap-1">Rendu le
                <Input type="date" className="w-40" aria-label={`Rendu le : ${r.quoi}`} value={rendus[r.id] ?? r.rendu_le ?? ""} onChange={(e) => setRendus((p) => ({ ...p, [r.id]: e.target.value }))} />
              </label>
              <Button type="button" size="sm" variant="ghost" aria-label={`Retirer : ${r.quoi}`} onClick={() => setRetires((p) => [...p, r.id])}>Retirer</Button>
            </li>
          ))}
        </ul>
        {rendre.map((r, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-3">
            {(["quoi", "a_qui", "avant"] as const).map((k) => (
              <label key={k} className={champ}>{k === "quoi" ? "Matériel loué ou emprunté" : k === "a_qui" ? "À qui" : "Avant le"}
                <Input type={k === "avant" ? "date" : "text"} value={r[k]} onChange={(e) => setRendre((p) => p.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} />
              </label>
            ))}
          </div>
        ))}
        <Button type="button" size="sm" variant="outline" onClick={() => setRendre((p) => [...p, { quoi: "", a_qui: "", avant: "" }])}>Ajouter une chose à rendre</Button>
      </Bloc>

      <Bloc titre="Voyage de l'équipe" resume={billets.length ? `${billets.filter((b) => b.reserve).length} réservé sur ${billets.length}` : undefined}>
        {billets.map((b, i) => {
          const maj = (v: Partial<Billet>) => setBillets((p) => p.map((x, j) => (j === i ? { ...x, ...v } : x)));
          const nom = GENRES_VOYAGE[b.genre];
          return (
            <fieldset key={b.id ?? `n${i}`} className="space-y-2 rounded-lg border border-border p-2">
              <legend className="px-1 text-sm font-medium">{nom}</legend>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={b.reserve} onChange={(e) => maj({ reserve: e.target.checked })} />Réservé</label>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className={champ}>Par qui<Input value={b.par} maxLength={80} onChange={(e) => maj({ par: e.target.value })} /></label>
                <label className={champ}>Nom du lieu<Input value={b.lieu} maxLength={160} onChange={(e) => maj({ lieu: e.target.value })} /></label>
                <label className={champ}>Adresse<Input value={b.adresse} maxLength={240} onChange={(e) => maj({ adresse: e.target.value })} /></label>
                <label className={champ}>Numéro de réservation<Input value={b.numero} maxLength={80} onChange={(e) => maj({ numero: e.target.value })} /></label>
              </div>
              <Choisir libelle={`Document : ${nom}`} vide="Aucun document" valeur={b.document_id} options={docs} onChange={(v) => maj({ document_id: v })} />
              <Button type="button" size="sm" variant="ghost" onClick={() => { if (b.id) setBilletsRetires((p) => [...p, b.id!]); setBillets((p) => p.filter((_, j) => j !== i)); }}>Retirer</Button>
            </fieldset>
          );
        })}
        <div className="flex flex-wrap gap-2">
          {(Object.keys(GENRES_VOYAGE) as Voyage["genre"][]).map((g) => (
            <Button key={g} type="button" size="sm" variant="outline" onClick={() => setBillets((p) => [...p, { genre: g, reserve: false, par: "", lieu: "", adresse: "", numero: "", document_id: "" }])}>
              Ajouter : {GENRES_VOYAGE[g].toLowerCase()}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Aucun montant ici : la dépense passe par la comptabilité ou une note de frais, avec le chantier.</p>
      </Bloc>

      <details className="rounded-lg border border-border" onToggle={(e) => setListe((e.target as HTMLDetailsElement).open)}>
        <summary className="cursor-pointer px-3 py-2.5 text-sm font-semibold">
          À emporter{depart?.liste ? ` · ${depart.liste.charges} sur ${depart.liste.total} chargées` : ""}
        </summary>
        <div className="border-t border-border p-3">{liste && <ContenuListe cible={cible} jeton={null} modifie />}</div>
      </details>
    </div>
  );
}

function Bloc({ titre, resume, children }: { titre: string; resume?: string; children: React.ReactNode }) {
  return (
    <details className="rounded-lg border border-border">
      <summary className="cursor-pointer px-3 py-2.5 text-sm font-semibold">
        {titre}
        {resume && <span className="ml-1 font-normal text-muted-foreground">· {resume}</span>}
      </summary>
      <div className="space-y-2 border-t border-border p-3">{children}</div>
    </details>
  );
}
