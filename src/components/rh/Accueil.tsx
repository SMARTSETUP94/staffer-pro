/** L'accueil de la RH : ce qui attend aujourd'hui, avec un accès direct à chaque liste. */
import { Link } from "@tanstack/react-router";
import { Etats } from "@/components/heures-equipe/commun";
import { duree } from "@/lib/heures-equipe";
import { dateJJ, nombre, PIECES } from "@/lib/rh";
import { Carte, nomMoisAnnee, useRh } from "./commun";
import type { VueRh } from "./vues";

type A = {
  aujourdhui: string; a_preparer: number; a_ajuster: number; urgents: number; demandes: number; a_figer: number; a_envoyer: number; en_attente: number; refuses: number; en_retard: number; a_signer_employeur: number; signataire: boolean; dpae: number; dpae_retard: number;
  sur_place_sans: string[]; mois_sans_personnes: number; mois_sans_heures: number; fiches: number; a_preciser: number; pieces: { personne: string; piece: string; expire_le: string }[]; cdi: { personne: string; avant: number; an: number }[];
  paie: { mois: string; arrete: boolean; personnes: number; transmis: number; aem: number; aem_avant: string };
};
export function Accueil({ aller }: { aller: (v: VueRh) => void }) {
  const q = useRh<A>(["accueil"], "rh_accueil"), a = q.data;
  const tuiles: { n: number; mot: string; sous?: string; vue: VueRh; alerte?: boolean }[] = a ? [
    { n: a.a_preparer, mot: "contrats à préparer", sous: a.urgents ? `dont ${a.urgents} qui commencent sous deux jours ou déjà` : "d'ici 45 jours, d'après le planning", vue: "contrats", alerte: a.urgents > 0 },
    { n: a.demandes, mot: "demandes de chefs", vue: "contrats", alerte: a.demandes > 0 }, { n: a.a_ajuster, mot: "contrats à ajuster", sous: "le planning a changé", vue: "contrats" },
    { n: a.a_figer + a.refuses, mot: "textes à vérifier", sous: a.refuses ? `dont ${a.refuses} à revoir avec la personne` : undefined, vue: "contrats" }, { n: a.a_envoyer, mot: "contrats à envoyer", vue: "contrats" },
    { n: a.en_attente, mot: "contrats envoyés, pas signés", sous: a.en_retard ? `${nombre(a.en_retard, "contrat")} déjà commencé${a.en_retard > 1 ? "s" : ""} sans signature` : undefined, vue: "contrats", alerte: a.en_retard > 0 },
    { n: a.a_signer_employeur, mot: "contrats à signer pour Set Up", sous: a.signataire ? "c'est à vous" : undefined, vue: "contrats" }, { n: a.dpae, mot: "déclarations d'embauche à faire", sous: a.dpae_retard ? `dont ${a.dpae_retard} en retard` : "avant la prise de poste", vue: "contrats", alerte: a.dpae_retard > 0 },
    { n: a.fiches, mot: "fiches incomplètes", sous: "adresse, naissance, poste ou taux", vue: "personnes" }, { n: a.a_preciser, mot: "statuts à préciser", sous: "ni permanent, ni intermittent, ni agence", vue: "personnes" },
  ] : [];
  return (
    <Etats chargement={q.isLoading} erreur={q.error as Error | null}>
      {a && (
        <div className="space-y-4">
          <section aria-label="Sans contrat signé" className={`rounded-xl border p-4 ${a.sur_place_sans.length ? "border-red-500/50 bg-red-500/10" : "border-emerald-500/40 bg-emerald-500/10"}`}>
            <strong className="text-lg">{a.sur_place_sans.length ? `${nombre(a.sur_place_sans.length, "personne")} au travail aujourd'hui sans contrat signé` : "Tout le monde a un contrat signé aujourd'hui"}</strong>
            {a.sur_place_sans.length > 0 && <p className="text-sm">{a.sur_place_sans.join(", ")}</p>}
            <p className="mt-1 text-sm">Depuis le 1er du mois : {nombre(a.mois_sans_personnes, "personne")}, {duree(Number(a.mois_sans_heures))} sans contrat signé. <button type="button" className="min-h-11 font-medium underline" onClick={() => aller("sans")}>Voir le détail</button></p>
          </section>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">{tuiles.map((t) => <li key={t.mot}><button type="button" className={`h-full w-full rounded-xl border bg-card p-4 text-left hover:border-primary ${t.alerte && t.n ? "border-amber-500" : "border-border"}`} onClick={() => aller(t.vue)}><span className={`block text-3xl font-bold tabular-nums ${t.n ? "" : "text-muted-foreground"}`}>{t.n}</span><span className="block text-[15px] font-medium">{t.mot}</span>{t.sous && t.n > 0 && <span className="block text-[13px] text-muted-foreground">{t.sous}</span>}</button></li>)}</ul>
          <div className="grid gap-4 lg:grid-cols-3">
            <Carte titre={`Paie de ${nomMoisAnnee(a.paie.mois).toLowerCase()}`}><p className="text-sm">{a.paie.personnes ? `${nombre(a.paie.personnes, "personne")} avec des heures, ${a.paie.transmis} transmise${a.paie.transmis > 1 ? "s" : ""}, ${a.paie.aem} AEM faite${a.paie.aem > 1 ? "s" : ""}.` : "Aucune heure saisie dans Staffing pour ce mois."} {a.paie.arrete ? "Mois arrêté." : ""}</p><p className="text-sm">AEM à déposer avant le {dateJJ(a.paie.aem_avant)}.</p><button type="button" className="min-h-11 text-sm font-medium underline" onClick={() => aller("paie")}>Ouvrir la paie</button></Carte>
            <Carte titre="Papiers qui expirent">{a.pieces.length ? <ul className="space-y-1 text-sm">{a.pieces.map((p) => <li key={p.personne + p.piece}><strong>{p.personne}</strong>, {(PIECES.find((x) => x.cle === p.piece)?.nom ?? p.piece).toLowerCase()} : {dateJJ(p.expire_le)}</li>)}</ul> : <p className="text-sm text-muted-foreground">Aucun d'ici trente jours, parmi ceux qui sont notés.</p>}</Carte>
            <Carte titre="Vers une proposition de CDI">{a.cdi.length ? <ul className="space-y-1 text-sm">{a.cdi.map((p) => <li key={p.personne}><strong>{p.personne}</strong> : {p.an} jours de contrat cette année, {p.avant} l'an dernier</li>)}</ul> : <p className="text-sm text-muted-foreground">Personne n'approche du seuil, d'après les contrats connus ici.</p>}<p className="text-[13px] text-muted-foreground">Seuil de la convention : 152 jours par an sur deux années civiles. Exact seulement si l'historique est repris. À confirmer par un conseil.</p></Carte>
          </div>
          <nav aria-label="Autres pages RH" className="flex flex-wrap gap-x-5 text-sm">{([["/employes", "Fiches des employés"], ["/absences", "Absences"], ["/heures-equipe", "Heures de l'équipe"], ["/parametres/postes", "Postes"]] as const).map(([u, n]) => <Link key={u} to={u} className="flex min-h-11 items-center underline">{n}</Link>)}</nav>
        </div>
      )}
    </Etats>
  );
}
