/**
 * Le permis de feu d'un chantier : le remplir, le faire signer au doigt, noter la ronde. Signé, il devient un PDF rangé
 * dans les documents du chantier. La base décide de qui le peut ; sans signature il reste « À signer ».
 */
import { useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Signature } from "@/components/rh/Signature";
import { ETAPE_LABELS } from "@/lib/logistique/etapes";
import { jourCourt } from "@/lib/heures-equipe";
import { rpcSecurite, useRafraichirSecurite, useSecurite } from "@/lib/securite/client";
import { rangerPermisPdf } from "@/lib/securite/securite.functions";
import { pdfPermis } from "@/lib/securite/permis-pdf";
import { etatPermis, type Permis, type PermisComplet, type PermisLus, type PointPermis } from "@/lib/securite/regles";

const CHAMP = "h-12 w-full rounded-lg border border-input bg-card px-3 text-base focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-70";
const ETATS = [["oui", "Oui"], ["non", "Non"], ["sans_objet", "Sans objet"]] as const;
const nomEtape = (t: string) => (ETAPE_LABELS as Record<string, string>)[t] ?? t;

export type Depart = { jour?: string; etapeId?: string | null };
type Props = { jeton: string | null; affaireId: string; depart?: Depart; onFermer: () => void };

export function PermisFeuDialogue({ jeton, affaireId, depart, onFermer }: Props) {
  const q = useSecurite<PermisLus | null>(["permis", affaireId, jeton ? "t" : "c"], "securite_permis_lire", { _jeton: jeton, _affaire: affaireId });
  const [ouvert, setOuvert] = useState<string | "neuf" | null>(null);
  const lu = q.data;
  const ligne = lu && ouvert && ouvert !== "neuf" ? lu.lignes.find((l) => l.id === ouvert) ?? null : null;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="flex max-h-[92dvh] w-[calc(100%-16px)] max-w-xl flex-col gap-3 overflow-y-auto rounded-xl p-4 text-foreground sm:p-6">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle className="text-xl">Permis de feu</DialogTitle>
          <DialogDescription>{lu ? `${lu.affaire.numero} ${lu.affaire.nom}` : "Lecture du chantier…"}</DialogDescription>
        </DialogHeader>
        {q.isError && <p role="alert">{(q.error as Error).message}</p>}
        {q.data === null && <p role="status">Ce chantier ne s'ouvre pas avec ce compte ou ce téléphone.</p>}
        {lu && ouvert === null && (
          <>
            {!lu.lignes.length && <p className="text-[15px] text-muted-foreground">Aucun permis sur ce chantier.</p>}
            <ul className="space-y-2">
              {lu.lignes.map((l) => (
                <li key={l.id}>
                  <button type="button" onClick={() => setOuvert(l.id)} className="flex min-h-14 w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-left hover:border-primary">
                    <span className="min-w-0"><strong className="block text-[15px]">{jourCourt(l.jour)}{l.debut ? `, ${l.debut}` : ""}</strong><span className="block break-words text-sm text-muted-foreground">{l.lieu ?? "Lieu à écrire"}</span></span>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${l.signe_le ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-950"}`}>{etatPermis(l)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <Button className="h-12" onClick={() => setOuvert("neuf")}>Nouveau permis de feu</Button>
          </>
        )}
        {lu && ouvert !== null && (
          <>
            <Button variant="ghost" className="h-11 self-start" onClick={() => setOuvert(null)}>← Tous les permis du chantier</Button>
            {ouvert === "neuf" || ligne ? (
              <Fiche key={ligne ? `${ligne.id}:${ligne.version}:${ligne.signe_le ?? ""}` : "neuf"} lu={lu} jeton={jeton} permis={ligne} depart={depart} onOuvrir={setOuvert} />
            ) : (
              <p>Lecture…</p>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Fiche({ lu, jeton, permis, depart, onOuvrir }: { lu: PermisLus; jeton: string | null; permis: Permis | null; depart?: Depart; onOuvrir: (id: string | null) => void }) {
  const [cle] = useState(() => crypto.randomUUID());
  const etape = lu.etapes.find((e) => e.id === (permis?.etape_id ?? depart?.etapeId));
  const [v, setV] = useState(() => ({
    jour: permis?.jour ?? depart?.jour ?? etape?.jour ?? lu.aujourdhui,
    debut: permis?.debut ?? "", fin: permis?.fin ?? "",
    lieu: permis?.lieu ?? "", travail: permis?.travail ?? "", qui_fait: permis?.qui_fait ?? "", autorise_par: permis?.autorise_par ?? "",
    etape_id: permis?.etape_id ?? depart?.etapeId ?? "",
  }));
  // La liste d'aujourd'hui de la RH ; un permis signé garde la sienne.
  const textes = permis?.signe_le ? permis.points.map((p) => p.texte) : lu.points.length ? lu.points : (permis?.points.map((p) => p.texte) ?? []);
  const [points, setPoints] = useState<Record<string, PointPermis["etat"]>>(() => Object.fromEntries((permis?.points ?? []).map((p) => [p.texte, p.etat])));
  const [signFait, setSignFait] = useState<string | null>(null);
  const [signAutorise, setSignAutorise] = useState<string | null>(null);
  const [ronde, setRonde] = useState({ heure: "", par: "" });
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const rafraichir = useRafraichirSecurite();
  const deposer = useServerFn(rangerPermisPdf);
  const signe = !!permis?.signe_le;
  const peut = permis ? permis.peut === true : true;
  const fige = signe || !peut;
  const change = (x: Partial<typeof v>) => setV((y) => ({ ...y, ...x }));

  const faire = async (f: () => Promise<void>) => {
    setEnCours(true); setErreur(null);
    try { await f(); } catch (e) { setErreur((e as Error).message); }
    finally { setEnCours(false); await rafraichir(); }
  };
  const enregistrer = () =>
    rpcSecurite<{ id: string; version: string }>("securite_permis_enregistrer", {
      _jeton: jeton, _cle: cle, _id: permis?.id ?? null, _affaire: lu.affaire.id,
      _x: { ...v, points: textes.map((texte) => ({ texte, etat: points[texte] ?? "" })) },
    });
  /** Le PDF : refait à partir de la base, puis rangé dans les documents du chantier. */
  const ranger = async (id: string, avecRonde: boolean) => {
    const p = await rpcSecurite<PermisComplet>("securite_permis_un", { _jeton: jeton, _id: id });
    const octets = new Uint8Array(await pdfPermis(p));
    let binaire = "";
    for (let i = 0; i < octets.length; i += 0x8000) binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000));
    await deposer({ data: { permis: id, ronde: avecRonde, base64: btoa(binaire), jeton } });
    toast.success("PDF rangé dans les documents du chantier.");
  };

  return (
    <div className="space-y-3">
      <p className={`rounded-lg px-3 py-2 text-[15px] font-semibold ${signe ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-950"}`} role="status">
        {permis ? etatPermis(permis) : "À signer"}
      </p>
      {!peut && <p className="text-sm text-muted-foreground">Lecture seule : réservé à qui modifie les étapes et au chef d'équipe du jour.</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Champ label="Date" large><input type="date" className={CHAMP} value={v.jour} disabled={fige} onChange={(e) => change({ jour: e.target.value })} /></Champ>
        <Champ label="De"><input type="time" className={CHAMP} value={v.debut} disabled={fige} onChange={(e) => change({ debut: e.target.value })} /></Champ>
        <Champ label="À"><input type="time" className={CHAMP} value={v.fin} disabled={fige} onChange={(e) => change({ fin: e.target.value })} /></Champ>
      </div>
      {lu.etapes.length > 0 && (
        <Champ label="Étape (facultatif)">
          <select className={CHAMP} value={v.etape_id} disabled={fige} onChange={(e) => change({ etape_id: e.target.value })}>
            <option value="">Tout le chantier</option>
            {lu.etapes.map((e) => <option key={e.id} value={e.id}>{nomEtape(e.type)}, {jourCourt(e.jour)}</option>)}
          </select>
        </Champ>
      )}
      <Champ label="Lieu exact"><input className={CHAMP} value={v.lieu} maxLength={200} disabled={fige} onChange={(e) => change({ lieu: e.target.value })} /></Champ>
      <Champ label="Travail prévu"><textarea className={`${CHAMP} h-auto py-2`} rows={3} value={v.travail} maxLength={1000} disabled={fige} onChange={(e) => change({ travail: e.target.value })} /></Champ>
      <Champ label="Qui fait (personne ou entreprise)"><input className={CHAMP} value={v.qui_fait} maxLength={120} disabled={fige} onChange={(e) => change({ qui_fait: e.target.value })} /></Champ>
      <Champ label="Qui autorise côté lieu"><input className={CHAMP} value={v.autorise_par} maxLength={120} disabled={fige} onChange={(e) => change({ autorise_par: e.target.value })} /></Champ>

      <fieldset className="space-y-2">
        <legend className="text-base font-semibold">Points à vérifier</legend>
        {!textes.length && <p className="text-[15px]">La RH n'a pas encore écrit les points à vérifier : le permis ne peut pas être signé.</p>}
        {textes.map((t) => (
          <fieldset key={t} className="rounded-lg border border-border p-3">
            <legend className="break-words px-1 text-[15px]">{t}</legend>
            <div className="flex flex-wrap gap-2">
              {ETATS.map(([e, nom]) => (
                <label key={e} className={fige ? "" : "cursor-pointer"}>
                  <input type="radio" name={`point-${t}`} className="peer sr-only" disabled={fige} checked={points[t] === e} onChange={() => setPoints((p) => ({ ...p, [t]: e }))} />
                  <span className="flex min-h-[44px] min-w-20 items-center justify-center rounded-lg border-2 border-border px-3 text-sm font-semibold peer-checked:border-foreground peer-checked:bg-foreground peer-checked:text-background peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring">{nom}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </fieldset>

      {erreur && <p role="alert" className="rounded-lg border border-red-700 px-3 py-2 text-[15px] font-medium text-red-800">{erreur}</p>}

      {!fige && (
        <>
          <Button variant="outline" className="h-12 w-full" disabled={enCours}
            onClick={() => void faire(async () => { const r = await enregistrer(); toast.success("Enregistré. Il reste à signer."); onOuvrir(r.id); })}>
            Enregistrer sans signer
          </Button>
          <div className="space-y-3 rounded-xl border border-border p-3">
            <p className="text-base font-semibold">Signatures au doigt</p>
            <div><p className="text-sm">Qui fait{v.qui_fait ? ` : ${v.qui_fait}` : ""}</p><Signature onChange={setSignFait} libelle="Signature de qui fait le travail" /></div>
            <div><p className="text-sm">Qui autorise{v.autorise_par ? ` : ${v.autorise_par}` : ""}</p><Signature onChange={setSignAutorise} libelle="Signature de qui autorise côté lieu" /></div>
            <Button className="h-12 w-full" disabled={enCours || !signFait || !signAutorise}
              onClick={() => void faire(async () => {
                const r = await enregistrer();
                await rpcSecurite("securite_permis_signer", { _jeton: jeton, _id: r.id, _version: r.version, _fait: signFait, _autorise: signAutorise });
                onOuvrir(r.id);
                await ranger(r.id, false);
              })}>
              {enCours ? "Un instant…" : "Signer le permis"}
            </Button>
          </div>
          {permis && (
            <Button variant="ghost" className="h-11" disabled={enCours}
              onClick={() => void faire(async () => { await rpcSecurite("securite_permis_retirer", { _jeton: jeton, _id: permis.id }); onOuvrir(null); })}>
              Retirer ce permis non signé
            </Button>
          )}
        </>
      )}

      {signe && permis && (
        <div className="space-y-3 rounded-xl border border-border p-3">
          <p className="text-base font-semibold">Ronde après le travail</p>
          {permis.ronde_heure ? (
            <p className="text-[15px]">Faite à {permis.ronde_heure} par {permis.ronde_par}.</p>
          ) : peut ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Champ label="Heure de la ronde"><input type="time" className={CHAMP} value={ronde.heure} onChange={(e) => setRonde({ ...ronde, heure: e.target.value })} /></Champ>
                <Champ label="Faite par"><input className={CHAMP} value={ronde.par} maxLength={120} onChange={(e) => setRonde({ ...ronde, par: e.target.value })} /></Champ>
              </div>
              <Button className="h-12 w-full" disabled={enCours || !ronde.heure || !ronde.par.trim()}
                onClick={() => void faire(async () => {
                  await rpcSecurite("securite_permis_ronde", { _jeton: jeton, _id: permis.id, _heure: ronde.heure, _par: ronde.par });
                  await ranger(permis.id, true);
                })}>
                Noter la ronde
              </Button>
            </>
          ) : (
            <p className="text-[15px]">À noter après le travail.</p>
          )}
          {peut && (!permis.pdf || (!!permis.ronde_heure && !permis.pdf_ronde)) && (
            <Button variant="outline" className="h-12 w-full" disabled={enCours} onClick={() => void faire(() => ranger(permis.id, !!permis.ronde_heure))}>
              Ranger le PDF dans les documents
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function Champ({ label, children, large }: { label: string; children: ReactNode; large?: boolean }) {
  return (
    <label className={`block space-y-1 text-sm ${large ? "col-span-2 sm:col-span-1" : ""}`}>
      <span className="block font-medium">{label}</span>
      {children}
    </label>
  );
}
