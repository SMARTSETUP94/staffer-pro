/**
 * L'encadré « Sécurité » de la fiche d'un chantier : les documents trouvés par leur nom, avec leur date, et les permis
 * de feu. Ce qui manque ne se dit que si quelqu'un l'a marqué « nécessaire sur ce chantier ».
 */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Flame } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { rpcSecurite, useRafraichirSecurite, useSecurite, useSecuriteEnPlace } from "@/lib/securite/client";
import { GENRES_DOCUMENT, genreDocument, type GenreDocument, type PermisLus } from "@/lib/securite/regles";
import { jourCourt } from "@/lib/heures-equipe";
import { PermisFeuDialogue } from "./PermisFeu";

type Doc = { id: string; filename: string; nom_lisible: string | null; uploaded_at: string | null };
const date = (iso: string | null) => (iso ? new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso)) : "");

export function SecuriteChantier({ affaireId }: { affaireId: string }) {
  const enPlace = useSecuriteEnPlace();
  if (!enPlace) return null;
  return <Encadre affaireId={affaireId} />;
}

function Encadre({ affaireId }: { affaireId: string }) {
  const q = useSecurite<{ peut_marquer: boolean; attendus: GenreDocument[] } | null>(["chantier", affaireId], "securite_chantier", { _affaire: affaireId });
  const permis = useSecurite<PermisLus | null>(["permis", affaireId, "c"], "securite_permis_lire", { _jeton: null, _affaire: affaireId });
  const docs = useQuery({
    queryKey: ["securite", "documents", affaireId],
    queryFn: async () => {
      // Les règles des documents décident de ce qui se lit ici.
      const { data, error } = await supabase.from("affaire_documents").select("id, filename, nom_lisible, uploaded_at" as "id, filename, uploaded_at")
        .eq("affaire_id", affaireId).is("deleted_at", null).order("uploaded_at", { ascending: false }).order("id").limit(1000);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as Doc[];
    },
  });
  const rafraichir = useRafraichirSecurite();
  const marquer = useMutation({
    mutationFn: (x: { genre: GenreDocument; oui: boolean }) => rpcSecurite("securite_attendu", { _affaire: affaireId, _genre: x.genre, _oui: x.oui }),
    onSettled: () => rafraichir(),
  });
  const [ouvrir, setOuvrir] = useState(false);
  const [choisir, setChoisir] = useState(false);
  const d = q.data;
  if (!d) return null;
  const parGenre = new Map<GenreDocument, Doc[]>();
  for (const doc of docs.data ?? []) {
    const g = genreDocument(doc.nom_lisible, doc.filename);
    if (g) parGenre.set(g, [...(parGenre.get(g) ?? []), doc]);
  }
  const genres = (Object.keys(GENRES_DOCUMENT) as GenreDocument[]).filter((g) => parGenre.has(g) || d.attendus.includes(g));
  const aSigner = permis.data?.lignes.filter((l) => !l.signe_le) ?? [];
  return (
    <section aria-labelledby="securite-chantier" className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="securite-chantier" className="text-lg font-semibold">Sécurité</h2>
        <Button variant="outline" className="h-11" onClick={() => setOuvrir(true)}><Flame className="mr-1 h-4 w-4" aria-hidden />Permis de feu</Button>
      </div>
      {aSigner.map((l) => <p key={l.id} className="text-sm font-semibold text-amber-900">Permis de feu du {jourCourt(l.jour)} : à signer.</p>)}
      {docs.isError && <p role="alert" className="text-sm">Les documents ne se lisent pas. Rechargez la page.</p>}
      {!genres.length && !aSigner.length && <p className="text-sm text-muted-foreground">Aucun document de sécurité dans ce chantier.</p>}
      <ul className="space-y-2">
        {genres.map((g) => {
          const liste = parGenre.get(g);
          return (
            <li key={g} className="rounded-lg border border-border p-3">
              <p className="text-[15px] font-semibold">{GENRES_DOCUMENT[g]}</p>
              {liste ? (
                <ul className="text-sm">{liste.map((x) => (
                  <li key={x.id} className="break-words">
                    <Link to="/affaires/$affaireId/documents" params={{ affaireId }} className="underline">{x.nom_lisible ?? x.filename}</Link>
                    <span className="text-muted-foreground">, {date(x.uploaded_at)}</span>
                  </li>
                ))}</ul>
              ) : docs.data ? (
                <p className="text-sm font-semibold text-red-800">Manque.</p>
              ) : null}
            </li>
          );
        })}
      </ul>
      {d.peut_marquer && (
        <div className="space-y-2">
          <Button variant="ghost" className="h-11 px-2" aria-expanded={choisir} onClick={() => setChoisir(!choisir)}>Choisir ce qui est nécessaire sur ce chantier</Button>
          {choisir && (
            <fieldset className="space-y-1">
              <legend className="sr-only">Documents nécessaires sur ce chantier</legend>
              {(Object.keys(GENRES_DOCUMENT) as GenreDocument[]).map((g) => (
                <label key={g} className="flex min-h-11 items-center gap-3 text-[15px]">
                  <input type="checkbox" className="h-5 w-5" checked={marquer.isPending && marquer.variables?.genre === g ? marquer.variables.oui : d.attendus.includes(g)} disabled={marquer.isPending} onChange={(e) => marquer.mutate({ genre: g, oui: e.target.checked })} />
                  {GENRES_DOCUMENT[g]}
                </label>
              ))}
              {marquer.isError && <p role="alert" className="text-sm">{(marquer.error as Error).message}</p>}
            </fieldset>
          )}
        </div>
      )}
      {ouvrir && <PermisFeuDialogue jeton={null} affaireId={affaireId} onFermer={() => { setOuvrir(false); void docs.refetch(); }} />}
    </section>
  );
}
