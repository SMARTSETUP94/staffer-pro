/** Page publique : lire et signer son contrat, avec son lien personnel et sa date de naissance. Le jeton est après le # : le serveur ne le voit jamais dans l'adresse. */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Signature } from "@/components/rh/Signature";
import { TexteContrat } from "@/components/rh/TexteContrat";
import { periode } from "@/lib/rh";

type Lu = { etat: "inconnu" | "expire" | "bloque" | "naissance" | "erreur" | "a_signer" | "signe" | "refuse"; prenom?: string | null; erreur?: string; nom?: string; numero?: string; du?: string; au?: string; texte?: string; empreinte?: string; signature_salarie?: string | null; signe_salarie_le?: string | null; signature_employeur?: string | null; signe_employeur_le?: string | null; mention_employeur?: string | null };
export const Route = createFileRoute("/contrat")({ ssr: false, head: () => ({ meta: [{ title: "Votre contrat — Set Up" }, { name: "robots", content: "noindex, nofollow" }, { name: "referrer", content: "no-referrer" }] }), component: PageContrat });
const BOUTON = "min-h-12 w-full rounded-xl px-4 py-3 text-[17px] font-semibold disabled:opacity-50", PLEIN = `${BOUTON} bg-su-bleu text-white`, CLAIR = `${BOUTON} border border-su-filet bg-su-carte`;
const FERME: Partial<Record<Lu["etat"], string>> = { inconnu: "Ce lien n'est pas valable. Demandez-en un nouveau à la RH de Set Up.", expire: "Ce lien a expiré. Demandez-en un nouveau à la RH de Set Up.", bloque: "Trop d'essais : ce lien est fermé. Demandez-en un nouveau à la RH de Set Up." };
function PageContrat() {
  const [jeton] = useState(() => window.location.hash.slice(1)), [d, setD] = useState<Lu | null>(null), [j, setJ] = useState({ j: "", m: "", a: "" }), [occupe, setOccupe] = useState(false), [erreur, setErreur] = useState(""), [signature, setSignature] = useState<string | null>(null), [ok, setOk] = useState(false), [refus, setRefus] = useState(false), [mot, setMot] = useState("");
  const naissance = `${j.a.padStart(4, "0")}-${j.m.padStart(2, "0")}-${j.j.padStart(2, "0")}`, complet = /^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(naissance);
  const appel = async (nom: string, args: Record<string, unknown>) => {
    setOccupe(true); setErreur("");
    try { const { data, error } = await (supabase.rpc as unknown as (n: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>).call(supabase, nom, { _jeton: jeton, ...args }); if (error) setErreur(/fetch|network|load failed/i.test(error.message) ? "Pas de réseau. Réessayez dans un instant." : error.message); else { const r = data as Lu; if (r.erreur) setErreur(r.erreur); else setD(r); } }
    catch { setErreur("Pas de réseau. Réessayez dans un instant."); } finally { setOccupe(false); }
  };
  useEffect(() => { void appel("contrat_public_lire", { _naissance: null }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pdf = async () => { try { const { pdfContrat, nomFichierContrat } = await import("@/lib/rh-pdf"); pdfContrat({ numero: d!.numero!, texte: d!.texte!, empreinte: d!.empreinte!, nom: d!.nom!, brouillon: false, signature_salarie: d!.signature_salarie ?? null, signe_salarie_le: d!.signe_salarie_le ?? null, signature_employeur: d!.signature_employeur ?? null, signe_employeur_le: d!.signe_employeur_le ?? null, mention_employeur: d!.mention_employeur ?? null }).save(nomFichierContrat(d!.nom!, d!.du!, d!.numero!)); } catch { setErreur("Le PDF n'a pas pu être fait. Réessayez."); } };
  return (
    <main className="min-h-dvh bg-su-fond text-su-texte"><div className="mx-auto max-w-2xl space-y-4 p-4 pb-10 text-[16px]">
      <p className="pt-1 text-lg font-semibold tracking-wide">SET UP</p>
      {!d && !erreur && <Loader2 className="mx-auto mt-16 h-7 w-7 animate-spin text-su-bleu" aria-label="Chargement" />}
      {d && FERME[d.etat] && <p role="alert" className="rounded-xl border border-su-filet bg-su-carte p-4">{FERME[d.etat]}</p>}
      {d && (d.etat === "naissance" || d.etat === "erreur") && (
        <form className="space-y-4 rounded-xl border border-su-filet bg-su-carte p-4" onSubmit={(e) => { e.preventDefault(); if (complet) void appel("contrat_public_lire", { _naissance: naissance }); }}>
          <h1 className="text-2xl font-semibold">Bonjour {d.prenom}</h1><p>Pour ouvrir votre contrat, donnez votre date de naissance.</p>
          <fieldset className="grid grid-cols-3 gap-2"><legend className="sr-only">Date de naissance</legend>{([["j", "Jour", "17", 2], ["m", "Mois", "05", 2], ["a", "Année", "1990", 4]] as const).map(([k, n, ex, max]) => <label key={k} className="space-y-1 text-sm">{n}<input className="h-14 w-full rounded-xl border border-su-filet bg-white px-3 text-center text-xl" inputMode="numeric" maxLength={max} placeholder={ex} value={j[k]} onChange={(e) => setJ({ ...j, [k]: e.target.value.replace(/\D/g, "") })} /></label>)}</fieldset>
          {d.etat === "erreur" && <p role="alert" className="font-medium text-su-orange">Cette date ne correspond pas. Après cinq erreurs, le lien se ferme.</p>}
          <button className={PLEIN} disabled={!complet || occupe}>Ouvrir mon contrat</button>
        </form>)}
      {d?.texte && (<>
        <header><h1 className="text-2xl font-semibold">{d.etat === "signe" ? `C'est signé, merci ${d.prenom}` : d.etat === "refuse" ? "Votre demande est envoyée" : "Votre contrat"}</h1><p className="text-su-second">{d.numero}, {periode(d.du!, d.au!)}</p></header>
        {d.etat === "refuse" && <p className="rounded-xl border border-su-filet bg-su-carte p-4">La RH va corriger le contrat et vous enverra un nouveau lien.</p>}
        {d.etat === "signe" && <><p className="rounded-xl border border-su-filet bg-su-carte p-4">{d.signe_employeur_le ? "Les deux signatures sont là. Gardez votre exemplaire." : "Set Up doit encore signer. Ce lien vous donnera votre exemplaire complet."}</p><button type="button" className={PLEIN} onClick={() => void pdf()}>Télécharger mon exemplaire</button></>}
        <article className="rounded-xl border border-su-filet bg-su-carte p-4"><TexteContrat texte={d.texte} /></article>
        {d.etat === "a_signer" && (
          <section className="space-y-4 rounded-xl border border-su-filet bg-su-carte p-4" aria-label="Signer">
            <h2 className="text-xl font-semibold">Signer</h2>
            <label className="flex min-h-12 items-center gap-3 text-[17px]"><input type="checkbox" className="h-7 w-7" checked={ok} onChange={(e) => setOk(e.target.checked)} />Lu et approuvé</label>
            <p className="text-su-second">Signez avec le doigt dans le cadre.</p><Signature libelle="Votre signature" onChange={setSignature} />
            <button type="button" className={PLEIN} disabled={!ok || !signature || occupe} onClick={() => void appel("contrat_public_signer", { _naissance: naissance, _signature: signature, _empreinte: d.empreinte, _lu: ok })}>Signer mon contrat</button>
            {!refus ? <button type="button" className={CLAIR} onClick={() => setRefus(true)}>Il y a une erreur</button> : <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void appel("contrat_public_refuser", { _naissance: naissance, _mot: mot }); }}><label className="block space-y-1">Qu'est-ce qui ne va pas ?<textarea className="h-24 w-full rounded-xl border border-su-filet bg-white p-3" maxLength={500} value={mot} onChange={(e) => setMot(e.target.value)} /></label><button className={CLAIR} disabled={mot.trim().length < 3 || occupe}>Demander une correction</button></form>}
          </section>)}
      </>)}
      {erreur && <p role="alert" className="rounded-xl border border-su-orange bg-su-carte p-4 font-medium">{erreur}</p>}
    </div></main>
  );
}
