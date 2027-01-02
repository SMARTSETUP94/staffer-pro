/**
 * Le bon à tirer demandé au client par un lien du lot 2.30. Sans l'interrupteur, sans son SQL ou sans droit : rien.
 * La réponse s'affiche ; elle ne change jamais l'état de la ligne.
 */
import { lazy, Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Check, MessageSquare, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFeatureFlag } from "@/hooks/use-feature-flag";
import { useAuth } from "@/lib/auth-context";
import { droitsLiens, listeLiens, verifierFichiersLien } from "@/lib/liens/liens.functions";
import type { Demande } from "@/lib/liens/regles";
import { noterDemandeBat } from "@/lib/visuels/visuels.functions";
import { jourCourt, type Visuel } from "@/lib/visuels/regles";
import { dire, useApresGeste } from "./outils";

const NouvelleDemande = lazy(() => import("@/components/liens/NouvelleDemande").then((m) => ({ default: m.NouvelleDemande })));

export function useAccords(affaireId: string, demandes: boolean) {
  const allume = useFeatureFlag("liens_externes");
  const { user } = useAuth();
  const droits = useServerFn(droitsLiens);
  const liste = useServerFn(listeLiens);
  const d = useQuery({ queryKey: ["liens-droits", affaireId, user?.id ?? null], enabled: allume && Boolean(user), staleTime: 60_000, retry: false, queryFn: () => droits({ data: { affaireId } }) });
  const permis = allume && Boolean(d.data?.genres.includes("accord"));
  const l = useQuery({
    queryKey: ["visuels-accords", affaireId, user?.id ?? null], enabled: permis && demandes, staleTime: 60_000, retry: false,
    queryFn: async () => (JSON.parse(await liste({ data: { affaireId } })) as { demandes: Demande[] } | null)?.demandes ?? [],
  });
  return { permis, demandes: l.data ?? [], recharger: () => l.refetch() };
}

/** « 12/01 », à l’heure de Paris. */
const jourMois = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit" }).format(new Date(iso));
const TYPES_MONTRABLES = ["application/pdf", "image/jpeg", "image/png"];

export function AccordVisuel({ affaireId, visuel, demande, permis, modifiable, onCree }: {
  affaireId: string; visuel: Visuel; demande: Demande | undefined; permis: boolean; modifiable: boolean; onCree: () => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const noter = useServerFn(noterDemandeBat);
  const verifier = useServerFn(verifierFichiersLien);
  const { appliquer } = useApresGeste(affaireId);
  const reponse = demande?.reponses[demande.reponses.length - 1];
  const montre = demande?.fichiers.find((f) => f.sens === "montre");
  const autreFichier = Boolean(montre && visuel.fichier?.id !== montre.source_document_id);
  const change = useQuery({
    queryKey: ["visuels-accord-fichier", demande?.id, visuel.fichier?.id, visuel.version], enabled: permis && Boolean(reponse) && !autreFichier, staleTime: 60_000, retry: false,
    queryFn: async () => (JSON.parse(await verifier({ data: { id: demande!.id } })) as { changes?: string[] } | null)?.changes?.length ?? 0,
  });
  if (!permis || !visuel.fichier) return null;
  const valide = reponse?.contenu["decision"] === "valide";
  return (
    <div className="space-y-1 text-sm">
      {demande && !reponse && <p className="text-muted-foreground">Bon à tirer demandé le {jourCourt(demande.cree_le)}, pas encore de réponse.</p>}
      {reponse && (
        <p className="flex items-start gap-1.5">
          {valide ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-warning" />}
          <span>{valide ? "Accord" : "Changement demandé"} de {String(reponse.contenu["nom"] ?? "la personne")} le {jourMois(reponse.cree_le)}
            {!valide && reponse.contenu["mot"] ? ` : « ${String(reponse.contenu["mot"])} »` : ""}</span>
        </p>
      )}
      {reponse && (autreFichier || Boolean(change.data)) && <p className="flex items-center gap-1.5 font-semibold text-warning"><AlertTriangle className="h-4 w-4" />Le fichier a changé depuis cet accord</p>}
      {modifiable && TYPES_MONTRABLES.includes(visuel.fichier.mime) && (!reponse || autreFichier || Boolean(change.data) || !valide) && (
        <Button variant="outline" size="sm" onClick={() => setOuvert(true)}><Send />Demander le bon à tirer</Button>
      )}
      {ouvert && (
        <Suspense fallback={null}>
          <NouvelleDemande affaireId={affaireId} onFermer={() => setOuvert(false)}
            prepare={{ objet: "bat", documents: [visuel.fichier.id], question: `Bon à tirer de « ${visuel.nom} » : pouvons-nous imprimer ce fichier ?` }}
            onCree={(id) => { void noter({ data: { id: visuel.id, demandeId: id } }).then((r) => { appliquer(r); onCree(); }).catch(dire); }} />
        </Suspense>
      )}
    </div>
  );
}
