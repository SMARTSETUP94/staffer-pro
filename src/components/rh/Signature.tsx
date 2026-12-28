/** Cadre de signature au doigt, au stylet ou à la souris. Rend une image PNG sur fond blanc. */
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export function Signature({ onChange, libelle }: { onChange: (png: string | null) => void; libelle: string }) {
  const toile = useRef<HTMLCanvasElement>(null), trait = useRef<{ x: number; y: number } | null>(null), longueur = useRef(0);
  const [signe, setSigne] = useState(false);
  const vider = () => { const c = toile.current!, g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.lineWidth = 4; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = "#14106b"; longueur.current = 0; };
  useEffect(vider, []);
  const point = (e: React.PointerEvent) => { const r = toile.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 750, y: ((e.clientY - r.top) / r.height) * 300 }; };
  const fin = () => { if (!trait.current) return; trait.current = null; if (longueur.current > 60) { setSigne(true); onChange(toile.current!.toDataURL("image/png")); } };
  return (
    <div className="space-y-2">
      <canvas ref={toile} width={750} height={300} role="img" aria-label={libelle} className="aspect-[5/2] w-full max-w-lg touch-none rounded-lg border-2 border-dashed border-input bg-white"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); trait.current = point(e); }}
        onPointerMove={(e) => { if (!trait.current) return; const p = point(e), g = toile.current!.getContext("2d")!; g.beginPath(); g.moveTo(trait.current.x, trait.current.y); g.lineTo(p.x, p.y); g.stroke(); longueur.current += Math.hypot(p.x - trait.current.x, p.y - trait.current.y); trait.current = p; }}
        onPointerUp={fin} onPointerCancel={fin} />
      <Button type="button" variant="outline" className="h-11" disabled={!signe} onClick={() => { vider(); setSigne(false); onChange(null); }}>Effacer</Button>
    </div>
  );
}
