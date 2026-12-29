/** Appels et petites pièces de la comptabilité. Tous les droits et toutes les règles sont en base (fonctions compta_*). */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Ban, Check, Search, X } from "lucide-react";
import { toast } from "sonner";
import { rpcHeures } from "@/components/heures-equipe/commun";
import { CHAMP } from "@/components/rh/commun";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { lienFichierCompta } from "@/lib/server-fns/compta.functions";
import { insec, lireMontant, NOM_ETAT, NOM_STATUT_PIECE, point, saisie, titre, TON_ETAT, TON_PIECE, type EtatFacture, type Geste, type Listes, type Piece, type Ref, type Retour, type Verif } from "@/lib/compta";

/** Un compte sans accès reçoit une phrase, pas le message brut de la base. */
export const rpcCompta = async <T,>(nom: string, args?: Record<string, unknown>): Promise<T> => { try { return await rpcHeures<T>(nom, args); } catch (e) { const m = (e as Error).message; throw new Error(/permission denied/i.test(m) ? "La comptabilité n'est pas ouverte à ce compte." : m); } };
export const useCompta = <T,>(cle: readonly unknown[], nom: string, args?: Record<string, unknown>, actif = true) =>
  useQuery({ queryKey: ["compta", ...cle], queryFn: () => rpcCompta<T>(nom, args), enabled: actif, staleTime: 15_000, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false });
export const useListes = (actif = true) => useQuery({ queryKey: ["compta", "listes"], queryFn: () => rpcCompta<Listes>("compta_listes"), enabled: actif, staleTime: 120_000, retry: false, refetchOnWindowFocus: false });
/** Tout ou rien : un refus n'enregistre rien, et la phrase de la base s'affiche telle quelle. */
export function useGestes(apres?: (r: Retour, faits: Geste[]) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (gestes: Geste[]) => { if (!gestes.length) throw new Error("Rien à enregistrer."); return rpcCompta<Retour>("compta_enregistrer", { _actions: gestes }); },
    onSuccess: async (r, faits) => { if (r.phrases.length) toast.success(insec(r.phrases.slice(0, 3).map(point).join(" ") + (r.phrases.length > 3 ? ` Et ${r.phrases.length - 3} de plus.` : "")), { duration: 6000 }); for (const a of r.alertes.slice(0, 3)) toast.warning(insec(point(a)), { duration: 10_000 }); apres?.(r, faits); await Promise.all([qc.invalidateQueries({ queryKey: ["compta"] }), qc.invalidateQueries({ queryKey: ["compta-compte"] })]); },
    onError: (e: Error) => toast.error(insec(e.message), { duration: 10_000 }),
  });
}
/** Une grande fenêtre sur un écran large, une page entière sur un téléphone. */
export function Fenetre({ titre: t, aide, large, onFermer, actions, children }: { titre: string; aide?: string; large?: boolean; onFermer: () => void; actions?: ReactNode; children: ReactNode }) {
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className={`left-0 top-0 flex h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none p-0 sm:left-[50%] sm:top-[50%] sm:h-auto sm:max-h-[94dvh] sm:translate-x-[-50%] sm:translate-y-[-50%] sm:rounded-xl ${large ? "sm:max-w-[1180px]" : "sm:max-w-2xl"}`}>
        <DialogHeader className="flex-none border-b border-border px-4 py-3 pr-12 text-left sm:px-6"><DialogTitle className="text-xl leading-snug">{t}</DialogTitle><DialogDescription className={aide ? "text-sm" : "sr-only"}>{aide ?? t}</DialogDescription></DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">{children}</div>
        {actions && <div className="flex flex-none flex-wrap items-center gap-2 border-t border-border bg-card px-4 py-3 sm:justify-end sm:px-6 [&>button]:flex-auto sm:[&>button]:flex-none">{actions}</div>}
      </DialogContent>
    </Dialog>
  );
}
export const Bouton = ({ enCours, children, ...p }: { enCours?: boolean } & React.ComponentProps<typeof Button>) => <Button {...p} disabled={enCours || p.disabled} className={`h-11 px-4 ${p.className ?? ""}`}>{enCours ? "Un instant…" : children}</Button>;
export function Onglets<V extends string>({ valeur, choix, onChange, label }: { valeur: V; choix: readonly (readonly [V, string, number?])[]; onChange: (v: V) => void; label: string }) {
  // Sur un téléphone, la rangée défile : l'onglet ouvert reste sous les yeux.
  const nav = useRef<HTMLElement>(null); useEffect(() => { const b = nav.current, o = b?.querySelector('[aria-pressed="true"]'); if (!b || !o) return; const x = b.getBoundingClientRect(), y = o.getBoundingClientRect(); b.scrollLeft += y.left - x.left - (x.width - y.width) / 2; }, [valeur, choix.map((c) => c[2] ?? 0).join()]);
  return <nav ref={nav} aria-label={label} className="-mx-4 flex gap-1 overflow-x-auto border-b border-border px-4 sm:mx-0 sm:flex-wrap sm:px-0">{choix.map(([v, nom, k]) => <button key={v} type="button" aria-pressed={valeur === v} onClick={() => onChange(v)} className={`flex min-h-11 flex-none items-center gap-2 border-b-[3px] px-3 text-[15px] ${valeur === v ? "border-primary font-semibold" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{nom}{!!k && <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${valeur === v ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`}>{k}</span>}</button>)}</nav>;
}
export const Vide = ({ children }: { children: ReactNode }) => <p className="rounded-xl border border-dashed border-border p-6 text-center text-[15px] text-muted-foreground">{children}</p>;
const TONS = { ok: "bg-emerald-500/15 text-emerald-800", attente: "bg-sky-500/15 text-sky-900", alerte: "bg-red-500/15 text-red-800", neutre: "bg-muted text-muted-foreground", orange: "bg-amber-500/20 text-amber-900" } as const;
export const Mot = ({ ton, children }: { ton: keyof typeof TONS; children: ReactNode }) => <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${TONS[ton]}`}>{children}</span>;
export const EtatF = ({ etat, plus }: { etat: EtatFacture; plus?: string }) => <Mot ton={TON_ETAT[etat]}>{NOM_ETAT[etat]}{plus ? ` ${plus}` : ""}</Mot>;
export const EtatP = ({ p }: { p: Pick<Piece, "statut"> }) => <Mot ton={TON_PIECE[p.statut]}>{NOM_STATUT_PIECE[p.statut]}</Mot>;
/** Une vérification : bonne, à regarder, ou qui bloque. Le mot porte le sens, pas seulement la couleur. */
export function LigneVerif({ v, children }: { v: Verif; children?: ReactNode }) {
  const [I, c, m] = v.etat === "ok" ? [Check, "text-emerald-700", "Bon"] as const : v.etat === "attention" ? [AlertTriangle, "text-amber-700", "À regarder"] as const : [Ban, "text-red-700", "Bloque"] as const;
  return <li className="flex gap-2.5 py-1.5 text-[15px] leading-snug"><I aria-hidden="true" className={`mt-0.5 h-[18px] w-[18px] flex-none ${c}`} /><div className="min-w-0 flex-1"><span className="sr-only">{m} : </span>{insec(v.texte)}{children}</div></li>;
}
export const Champ = ({ label, children, large, aide }: { label: string; children: ReactNode; large?: boolean; aide?: string }) => <label className={`block min-w-0 space-y-1 text-sm ${large ? "sm:col-span-2" : ""}`}><span className="block font-medium">{label}</span>{children}{aide && <span className="block text-[13px] text-muted-foreground">{aide}</span>}</label>;
export const Texte = ({ valeur, onChange, ...p }: { valeur: string; onChange: (v: string) => void } & Omit<React.ComponentProps<"input">, "value" | "onChange">) => <input {...p} className={`${CHAMP} ${p.className ?? ""}`} value={valeur} onChange={(e) => onChange(e.target.value)} />;
/** Un montant se tape comme on veut (« 1 200,50 », « 1200.5 ») ; il se remet en ordre quand on quitte le champ. */
export function Montant({ valeur, onChange, ...p }: { valeur: string; onChange: (v: string) => void } & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  const faux = valeur.trim() !== "" && lireMontant(valeur) === null;
  return <input {...p} inputMode="decimal" aria-invalid={faux || undefined} className={`${CHAMP} text-right tabular-nums ${faux ? "border-red-600" : ""} ${p.className ?? ""}`} value={valeur} onChange={(e) => onChange(e.target.value)} onBlur={() => { const v = lireMontant(valeur); if (v !== null) onChange(saisie(v)); }} />;
}
/** Un choix dans une longue liste : on tape deux lettres ou un numéro. */
export function Recherche({ valeur, options, onChange, placeholder, label, libre }: { valeur: string | null; options: { id: string; texte: string; sous?: string | null }[]; onChange: (id: string | null, texte: string) => void; placeholder: string; label: string; libre?: string | null }) {
  const id = useId(), [q, setQ] = useState<string | null>(null), [i, setI] = useState(0), boite = useRef<HTMLDivElement>(null), choisi = options.find((o) => o.id === valeur), nus = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const vus = useMemo(() => { if (q === null) return []; const m = nus(q).split(/\s+/).filter(Boolean); return options.filter((o) => { const t = nus(`${o.texte} ${o.sous ?? ""}`); return m.every((x) => t.includes(x)); }).slice(0, 40); }, [q, options]);
  useEffect(() => { const f = (e: PointerEvent) => { if (!boite.current?.contains(e.target as Node)) setQ(null); }; document.addEventListener("pointerdown", f); return () => document.removeEventListener("pointerdown", f); }, []);
  const prendre = (o: { id: string; texte: string } | undefined) => { if (!o) return; onChange(o.id, o.texte); setQ(null); };
  return (
    <div ref={boite} className="relative">
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-muted-foreground" />
      <input role="combobox" aria-label={label} aria-expanded={q !== null} aria-controls={id} aria-autocomplete="list" autoComplete="off" className={`${CHAMP} pl-10 ${choisi ? "pr-10" : ""}`} placeholder={placeholder} value={q ?? choisi?.texte ?? libre ?? ""} onFocus={(e) => { setQ(""); setI(0); e.target.select(); }} onChange={(e) => { setQ(e.target.value); setI(0); if (libre !== undefined) onChange(null, e.target.value); }}
        onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(vus.length - 1, x + 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(0, x - 1)); } else if (e.key === "Enter" && q !== null) { e.preventDefault(); prendre(vus[i]); } else if (e.key === "Escape" && q !== null) { e.stopPropagation(); setQ(null); } else if (e.key === "Tab") setQ(null); }} />
      {choisi && q === null && <button type="button" aria-label={`Effacer ${label.toLowerCase()}`} className="absolute right-0 top-0 grid h-11 w-10 place-items-center" onClick={() => onChange(null, "")}><X className="h-4 w-4" /></button>}
      {q !== null && <ul id={id} role="listbox" aria-label={label} className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg">{vus.map((o, k) => <li key={o.id} role="option" aria-selected={k === i} className={`cursor-pointer rounded-md px-3 py-2 text-[15px] ${k === i ? "bg-accent" : ""}`} onPointerDown={(e) => { e.preventDefault(); prendre(o); }} onPointerMove={() => setI(k)}>{o.texte}{o.sous && <span className="block text-[13px] text-muted-foreground">{o.sous}</span>}</li>)}{!vus.length && <li className="px-3 py-2 text-sm text-muted-foreground">{libre !== undefined && q ? `Nouveau : ${q}` : "Rien à ce nom"}</li>}</ul>}
    </div>
  );
}
export const ChoixChantier = ({ valeur, listes, onChange, label = "Chantier" }: { valeur: string | null; listes: Listes | undefined; onChange: (id: string | null) => void; label?: string }) => <Recherche label={label} valeur={valeur} placeholder="Numéro ou nom du chantier" options={(listes?.chantiers ?? []).map((c) => ({ id: c.id, texte: titre(c), sous: c.client }))} onChange={(id) => onChange(id)} />;
export const ChampRecherche = ({ valeur, onChange, placeholder }: { valeur: string; onChange: (v: string) => void; placeholder: string }) => { const [t, setT] = useState(valeur); useEffect(() => { const d = setTimeout(() => { if (t !== valeur) onChange(t); }, 300); return () => clearTimeout(d); }, [t, valeur, onChange]); return <div className="relative w-full sm:w-[300px]"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-muted-foreground" /><input type="search" aria-label={placeholder} className={`${CHAMP} pl-10`} placeholder={placeholder} value={t} onChange={(e) => setT(e.target.value)} /></div>; };
export const LienChantier = ({ a, ouvrir }: { a: Ref | null; ouvrir?: (id: string) => void }) => (!a ? <span className="text-muted-foreground">Sans chantier</span> : ouvrir ? <button type="button" className="text-left font-medium hover:underline" onClick={(e) => { e.stopPropagation(); ouvrir(a.id); }}>{titre(a)}</button> : <span className="font-medium">{titre(a)}</span>);

// ——— Voir un fichier : le PDF est dessiné page par page, la photo s'affiche. Le lien ne dure que cinq minutes. ———
export function Visionneuse({ genre, id, fichier, haut = "min-h-[320px]" }: { genre?: "piece" | "papier" | "frais" | "devis" | "document"; id?: string; fichier?: Blob | null; haut?: string }) {
  const lien = useServerFn(lienFichierCompta), q = useQuery({ queryKey: ["compta-fichier", genre, id], enabled: !!id && !!genre && !fichier, staleTime: 240_000, retry: false, refetchOnWindowFocus: false, queryFn: async () => { const l = await lien({ data: { genre: genre!, id: id! } }), r = await fetch(l.url); if (!r.ok) throw new Error("Le fichier ne se charge pas. Réessayez."); return { blob: await r.blob(), url: l.url, nom: l.nom }; } });
  const b = fichier ?? q.data?.blob ?? null, image = b?.type.startsWith("image/"), [url, setUrl] = useState<string | null>(null);
  useEffect(() => { if (!b || !image) { setUrl(null); return; } const u = URL.createObjectURL(b); setUrl(u); return () => URL.revokeObjectURL(u); }, [b, image]);
  return (
    <div className={`overflow-auto rounded-xl border border-border bg-muted ${haut}`}>
      {q.isLoading && <p className="p-6 text-center text-sm text-muted-foreground">Ouverture du fichier…</p>}{q.error && <p role="alert" className="p-6 text-center text-sm">{(q.error as Error).message}</p>}
      {b && image && url && <img src={url} alt="Le document" className={`mx-auto block w-full ${genre === "frais" ? "max-w-[420px]" : "max-w-[900px]"}`} />}{b && !image && <Pdf b={b} />}
      {q.data && <p className="p-2 text-center text-sm"><a className="inline-flex min-h-11 items-center underline" href={q.data.url} target="_blank" rel="noreferrer">Ouvrir dans un onglet</a></p>}
    </div>
  );
}
function Pdf({ b }: { b: Blob }) {
  const boite = useRef<HTMLDivElement>(null), [e, setE] = useState<string | null>(null);
  useEffect(() => { let vivant = true; const d = boite.current!; d.replaceChildren(); setE(null); void (async () => { try { const { dessinerPdf } = await import("@/lib/compta-pdf"); await dessinerPdf(b, d, () => vivant); } catch (x) { if (vivant) setE(/password/i.test(String(x)) ? "Ce PDF est protégé par un mot de passe." : "Ce PDF ne s'affiche pas ici : ouvrez-le dans un onglet."); } })(); return () => { vivant = false; }; }, [b]);
  return <>{e && <p role="alert" className="p-6 text-center text-sm">{e}</p>}<div ref={boite} className="space-y-2 p-2" /></>;
}
