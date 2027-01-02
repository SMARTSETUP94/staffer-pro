/** Le visuel découpé en lés, dessiné : le même au bureau, sur la tablette et sur la page A4. */
import type { Decoupage } from "@/lib/visuels/les";
import { mm } from "@/lib/visuels/regles";

const W = 1000;
export function DessinLes({ d, largeur, hauteur, titre }: { d: Decoupage; largeur: number; hauteur: number; titre: string }) {
  const k = W / largeur;
  const H = Math.max(120, Math.min(900, hauteur * k));
  const ky = H / hauteur;
  const vertical = d.sens === "vertical";
  return (
    <svg viewBox={`-10 -10 ${W + 20} ${H + 70}`} role="img" aria-label={`${titre} : ${phraseLes(d)}`} style={{ width: "100%", height: "auto", maxHeight: "60vh" }}>
      {d.les.map((l, i) => {
        const x = vertical ? l.debut * k : 0, y = vertical ? 0 : l.debut * ky;
        const w = vertical ? l.largeur * k : W, h = vertical ? H : l.largeur * ky;
        return (
          <g key={l.numero}>
            <rect x={x} y={y} width={w} height={h} fill="currentColor" fillOpacity={i % 2 ? 0.14 : 0.06} stroke="currentColor" strokeWidth={2} />
            <text x={x + w / 2} y={y + h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={28} fill="currentColor">
              {vertical && w < 150 ? l.numero : `Lé ${l.numero} · ${mm(l.largeur)}`}
            </text>
          </g>
        );
      })}
      <text x={0} y={H + 36} fontSize={26} fill="currentColor">{mm(largeur)} × {mm(hauteur)} mm</text>
      <text x={W} y={H + 36} textAnchor="end" fontSize={26} fill="currentColor">{d.les.length} lé{d.les.length > 1 ? "s" : ""}{d.recouvrement ? ` · recouvrement ${mm(d.recouvrement)} mm` : ""}</text>
    </svg>
  );
}

export function phraseLes(d: Decoupage) {
  if (d.les.length === 1) return "tient dans la bobine, un seul lé";
  const bord = d.sens === "vertical" ? "depuis la gauche" : "depuis le haut";
  return `${d.les.length} lés ${d.sens === "vertical" ? "verticaux" : "horizontaux"}, raccords à ${d.raccords.map(mm).join(", ")} mm ${bord}`;
}

export function ListeLes({ d }: { d: Decoupage }) {
  const bord = d.sens === "vertical" ? "depuis la gauche" : "depuis le haut";
  return (
    <ol className="space-y-1 text-sm">
      {d.les.map((l) => (
        <li key={l.numero}>Lé {l.numero} : <b>{mm(l.largeur)} mm</b>{l.numero > 1 ? `, raccord à ${mm(l.debut)} mm ${bord}` : ""}</li>
      ))}
      {d.dernierEtroit && <li className="font-semibold text-warning">Dernier lé étroit : à revoir (sens, bobine ou recouvrement).</li>}
    </ol>
  );
}
