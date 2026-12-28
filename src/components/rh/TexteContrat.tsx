/** Le texte d'un contrat, tel qu'il sera signé. */
import { blocs } from "@/lib/rh-pdf";
export const TexteContrat = ({ texte }: { texte: string }) => (
  <div className="space-y-2 text-[15px] leading-relaxed">
    {blocs(texte).map((b, i) => b.genre === "page" ? <hr key={i} className="my-6 border-border" /> : b.genre === "titre" ? <h3 key={i} className="pb-2 pt-1 text-center text-base font-bold">{b.t}</h3> : b.genre === "rubrique" ? <h4 key={i} className="pt-2 font-semibold">{b.t}</h4> : b.genre === "puce" ? <p key={i} className="flex gap-2 pl-2"><span aria-hidden>-</span><span>{b.t}</span></p> : <p key={i}>{b.t}</p>)}
  </div>
);
