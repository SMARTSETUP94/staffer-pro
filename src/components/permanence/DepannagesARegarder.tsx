/** « Dépannages à regarder » : chez le chargé d'affaires (et les administrateurs). Rien ne s'affiche s'il n'y en a pas. */
import { Link } from "@tanstack/react-router";
import { Wrench } from "lucide-react";
import { jourCourt } from "@/lib/heures-equipe";
import { nomPourquoi } from "@/lib/permanence/regles";
import { useDepannagesARegarder } from "@/lib/permanence/bureau";
import { ReponsesDepannage } from "./PermanenceChantier";

export function DepannagesARegarder({ className = "" }: { className?: string }) {
  const d = useDepannagesARegarder();
  if (!d.lignes.length) return null;
  return (
    <section aria-label="Dépannages à regarder" className={`space-y-2 rounded-2xl border border-border bg-card p-4 ${className}`}>
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Wrench className="h-4 w-4" aria-hidden /> Dépannages à regarder ({d.lignes.length})
      </h2>
      <ul className="divide-y divide-border">
        {d.lignes.map((x) => (
          <li key={x.id} className="space-y-1.5 py-2.5 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Link to="/affaires/$affaireId" params={{ affaireId: x.affaire.id }} className="font-medium underline">
                {x.affaire.numero} {x.affaire.nom}
              </Link>
              <span className="text-xs text-muted-foreground">{jourCourt(x.jour)} · {x.prenom}</span>
            </div>
            <p className="break-words">{x.quoi} <span className="text-muted-foreground">({nomPourquoi(x.pourquoi)})</span></p>
            <ReponsesDepannage quoi={x.quoi} repondre={(r) => d.repondre(x, r)} />
          </li>
        ))}
      </ul>
    </section>
  );
}
