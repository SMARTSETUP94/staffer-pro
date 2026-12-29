/** Une question de la comptable sur une de mes notes de frais : elle s'affiche au-dessus de la liste, et la réponse part d'ici. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CHAMP } from "@/components/rh/commun";
import { euros, jourFr } from "@/lib/compta";
import { Bouton, rpcCompta } from "./commun";

type Question = { note_id: string; question: string; reponse: string | null; le: string };
type MaNote = { id: string; fournisseur: string; date_depense: string; montant_ttc: number | string };
export function MesQuestions({ notes }: { notes: readonly MaNote[] }) {
  const q = useQuery({ queryKey: ["compta-mes-questions"], queryFn: () => rpcCompta<Question[]>("compta_mes_questions"), staleTime: 60_000, retry: false, refetchOnWindowFocus: false });
  const l = (q.data ?? []).flatMap((x) => { const n = notes.find((y) => y.id === x.note_id); return n ? [{ x, n }] : []; });
  // Rien à demander : la page reste telle quelle.
  if (!l.length) return null;
  return <section aria-label="Questions de la comptabilité" className="space-y-3">{l.map(({ x, n }) => <UneQuestion key={x.note_id} x={x} n={n} />)}</section>;
}
function UneQuestion({ x, n }: { x: Question; n: MaNote }) {
  const qc = useQueryClient(), [t, setT] = useState(""), [corriger, setCorriger] = useState(false);
  const m = useMutation({ mutationFn: () => rpcCompta<null>("compta_repondre", { _note: x.note_id, _texte: t.trim() }), onSuccess: async () => { toast.success("Réponse envoyée à la comptabilité."); setT(""); setCorriger(false); await qc.invalidateQueries({ queryKey: ["compta-mes-questions"] }); }, onError: (e: Error) => toast.error(e.message) });
  return <div className="space-y-2 rounded-xl border border-l-4 border-border border-l-amber-500 bg-card p-4">
    <p className="text-[15px]"><strong>{n.fournisseur}, {euros(Number(n.montant_ttc))}</strong> <span className="text-muted-foreground">du {jourFr(n.date_depense)}</span></p>
    <p className="text-[15px]">La comptabilité demande : {x.question}</p>
    {x.reponse && !corriger ? <p className="text-sm text-muted-foreground">Vous avez répondu : {x.reponse} <button type="button" className="min-h-9 pl-1 underline" onClick={() => { setT(x.reponse ?? ""); setCorriger(true); }}>Corriger</button></p>
      : <div className="flex flex-wrap gap-2"><input aria-label={`Votre réponse sur ${n.fournisseur}`} className={`${CHAMP} min-w-[220px] flex-1`} maxLength={500} value={t} onChange={(e) => setT(e.target.value)} /><Bouton enCours={m.isPending} disabled={!t.trim()} onClick={() => m.mutate()}>Répondre</Bouton></div>}
  </div>;
}
