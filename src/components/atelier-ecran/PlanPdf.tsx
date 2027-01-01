import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ExternalLink, Loader2 } from 'lucide-react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { Button } from '@/components/ui/button';
import { borneZoom, finesse, pagesGardees, pagesVisibles, ESPACE_PAGES } from '@/lib/fabrication/ecran-plan';

/**
 * Plan PDF dessiné page par page (les tablettes Android n'affichent pas un PDF dans un cadre).
 * La version « legacy » de pdf.js couvre les navigateurs Android anciens ; son fichier de travail est servi par l'application.
 */
// Plans scannés (JPEG 2000, JBIG2) : sans ces décodeurs l'image reste blanche. Servis par l'application, lus au besoin.
const DECODEURS: Record<string, () => Promise<{ default: string }>> = {
  'openjpeg.wasm': () => import('pdfjs-dist/wasm/openjpeg.wasm?url'),
  'jbig2.wasm': () => import('pdfjs-dist/wasm/jbig2.wasm?url'),
  'qcms_bg.wasm': () => import('pdfjs-dist/wasm/qcms_bg.wasm?url'),
};
class Decodeurs {
  async fetch({ filename }: { filename: string }) {
    const adresse = DECODEURS[filename];
    const reponse = adresse ? await fetch((await adresse()).default) : null;
    if (!reponse?.ok) throw new Error('Décodeur indisponible');
    return new Uint8Array(await reponse.arrayBuffer());
  }
}

async function ouvrirPdf(url: string, signal: AbortSignal) {
  // Navigateur seulement : le serveur n'a pas à embarquer le lecteur.
  if (import.meta.env.SSR) throw new Error('Plan lu dans le navigateur');
  const [pdfjs, travail] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = travail.default;
  const reponse = await fetch(url, { signal, credentials: 'same-origin' });
  if (!reponse.ok) throw new Error('Plan indisponible');
  const data = new Uint8Array(await reponse.arrayBuffer());
  // Un PDF protégé par mot de passe est refusé ici (aucune saisie n'est proposée).
  return pdfjs.getDocument({ data, BinaryDataFactory: Decodeurs, useWorkerFetch: false });
}

type Taille = { l: number; h: number };
type Zone = { x: number; y: number; l: number; h: number };

export function PlanPdf({ url, filename, zoom, onZoom, onProbleme, problemeInactif }: {
  url: string; filename: string; zoom: number; onZoom: (zoom: number) => void; onProbleme: () => void; problemeInactif: boolean;
}) {
  const boite = useRef<HTMLDivElement>(null);
  const adresse = useRef(url); adresse.current = url;
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [erreur, setErreur] = useState(false);
  const [tailles, setTailles] = useState<Taille[]>([]);
  const [vue, setVue] = useState({ largeur: 0, hauteur: 0 });
  const [gardees, setGardees] = useState<number[]>([1]);
  const [courante, setCourante] = useState(1);
  const [arret, setArret] = useState({ x: 0, y: 0, tic: 0 });

  // Le fichier n'est relu que si l'on change de document (le parent le remonte avec `key`).
  useEffect(() => {
    let vivant = true; const abandon = new AbortController();
    let tache: Awaited<ReturnType<typeof ouvrirPdf>> | undefined;
    void (async () => {
      try {
        tache = await ouvrirPdf(adresse.current, abandon.signal);
        if (!vivant) { void tache.destroy(); return; }
        const pdf = await tache.promise;
        const premiere = (await pdf.getPage(1)).getViewport({ scale: 1 });
        if (!vivant) return;
        setTailles(Array.from({ length: pdf.numPages }, () => ({ l: premiere.width, h: premiere.height })));
        setDoc(pdf);
      } catch (e) { if (vivant) { console.warn('Plan non ouvert', e); setErreur(true); } }
    })();
    return () => { vivant = false; abandon.abort(); void tache?.destroy(); };
  }, []);

  useEffect(() => {
    const el = boite.current; if (!el) return;
    const observer = new ResizeObserver(() => setVue({ largeur: el.clientWidth, hauteur: el.clientHeight }));
    observer.observe(el); return () => observer.disconnect();
  }, [erreur]);

  const largeur = Math.max(0, Math.round((vue.largeur - 16) * zoom));
  const hauteurs = useMemo(() => tailles.map(t => Math.round(largeur * t.h / t.l)), [tailles, largeur]);

  function regarder() {
    const el = boite.current; if (!el || hauteurs.length === 0) return;
    const visibles = pagesVisibles(hauteurs, el.scrollTop, el.clientHeight);
    const premiere = visibles[0]; if (premiere === undefined) return;
    setCourante(premiere);
    setGardees(avant => { const suite = pagesGardees(visibles, avant); return suite.join() === avant.join() ? avant : suite; });
  }
  useEffect(regarder, [hauteurs, vue.hauteur]);

  const attente = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function defiler() {
    regarder();
    clearTimeout(attente.current);
    // Arrêt du défilement : la partie visible peut être redessinée finement.
    attente.current = setTimeout(() => { const el = boite.current; if (el) setArret(a => ({ x: el.scrollLeft, y: el.scrollTop, tic: a.tic + 1 })); }, 200);
  }
  useEffect(() => () => clearTimeout(attente.current), []);

  // Zoom : le point visé (centre, ou milieu des deux doigts) reste en place.
  const visee = useRef<{ x: number; y: number } | null>(null);
  const zoomAvant = useRef(zoom);
  useLayoutEffect(() => {
    const el = boite.current; const rapport = zoom / zoomAvant.current; zoomAvant.current = zoom;
    if (!el || rapport === 1) return;
    const { x, y } = visee.current ?? { x: el.clientWidth / 2, y: el.clientHeight / 2 };
    el.scrollLeft = (el.scrollLeft + x) * rapport - x;
    el.scrollTop = (el.scrollTop + y) * rapport - y;
    visee.current = null;
    defiler();
  }, [zoom]);

  // Zoom à deux doigts (le pincement du navigateur est coupé sur cette zone, le défilement à un doigt reste).
  const etatZoom = useRef({ zoom, onZoom }); etatZoom.current = { zoom, onZoom };
  useEffect(() => {
    const el = boite.current; if (!el) return;
    let depart: { ecart: number; zoom: number } | null = null;
    const ecart = (a: Touch, b: Touch) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const debut = (e: TouchEvent) => { const [a, b] = [e.touches[0], e.touches[1]]; if (a && b) depart = { ecart: ecart(a, b) || 1, zoom: etatZoom.current.zoom }; };
    const bouge = (e: TouchEvent) => {
      const [a, b] = [e.touches[0], e.touches[1]]; if (!depart || !a || !b) return;
      e.preventDefault();
      const cadre = el.getBoundingClientRect();
      visee.current = { x: (a.clientX + b.clientX) / 2 - cadre.left, y: (a.clientY + b.clientY) / 2 - cadre.top };
      etatZoom.current.onZoom(borneZoom(depart.zoom * ecart(a, b) / depart.ecart));
    };
    const fin = (e: TouchEvent) => { if (e.touches.length < 2) depart = null; };
    el.addEventListener('touchstart', debut, { passive: true }); el.addEventListener('touchmove', bouge, { passive: false });
    el.addEventListener('touchend', fin); el.addEventListener('touchcancel', fin);
    return () => { el.removeEventListener('touchstart', debut); el.removeEventListener('touchmove', bouge); el.removeEventListener('touchend', fin); el.removeEventListener('touchcancel', fin); };
  }, [erreur]);

  if (erreur) return (
    <div className="ae-pdf-erreur" role="alert">
      <p>Ce plan ne s’ouvre pas ici</p>
      <div>
        <Button asChild variant="outline"><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink />Ouvrir à part</a></Button>
        <Button variant="outline" disabled={problemeInactif} onClick={onProbleme}><AlertTriangle />Problème → BE</Button>
      </div>
    </div>
  );

  // 8 px : la marge de la zone de défilement, au-dessus de la première page et de chaque côté.
  let sommet = 8;
  return (
    <div className="ae-pdf">
      <div className="ae-pdf-boite" ref={boite} onScroll={defiler} role="document" aria-label={filename}>
        {!doc && <p className="ae-empty"><Loader2 className="mx-auto animate-spin" aria-label="Ouverture du plan" /></p>}
        {doc && largeur > 0 && hauteurs.map((h, i) => {
          const numero = i + 1; const haut = sommet; sommet += h + ESPACE_PAGES;
          const marge = Math.max(8, (vue.largeur - largeur) / 2);
          // Partie de la page réellement à l'écran, en pixels de la page affichée.
          const x = Math.max(0, arret.x - marge); const y = Math.max(0, arret.y - haut);
          const zone: Zone = { x, y, l: Math.min(largeur, arret.x - marge + vue.largeur) - x, h: Math.min(h, arret.y - haut + vue.hauteur) - y };
          return (
            <div key={numero} className="ae-pdf-page" data-page={numero} style={{ width: largeur, height: h }}>
              {gardees.includes(numero) && <PageDessinee doc={doc} numero={numero} largeur={largeur} zone={zone.l > 0 && zone.h > 0 ? zone : null}
                onTaille={t => setTailles(avant => avant[i] && (avant[i].l !== t.l || avant[i].h !== t.h) ? avant.map((a, j) => j === i ? t : a) : avant)}
                onEchec={() => { if (numero === 1) setErreur(true); }} />}
            </div>
          );
        })}
      </div>
      {doc && <span className="ae-pdf-numero" aria-live="polite">Page {courante} / {tailles.length}</span>}
    </div>
  );
}

/** Une page : un dessin entier, et au besoin un dessin fin de la seule partie visible (gros zoom, grand format). */
function PageDessinee({ doc, numero, largeur, zone, onTaille, onEchec }: {
  doc: PDFDocumentProxy; numero: number; largeur: number; zone: Zone | null; onTaille: (t: Taille) => void; onEchec: () => void;
}) {
  const fond = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const [illisible, setIllisible] = useState(false);
  const [dessine, setDessine] = useState(0);
  const manque = useRef(false);
  const rappels = useRef({ onTaille, onEchec }); rappels.current = { onTaille, onEchec };

  async function dessiner(cible: HTMLDivElement, region: Zone | null, suivre: (t: RenderTask) => void, vivant: () => boolean) {
    const page = await doc.getPage(numero); const un = page.getViewport({ scale: 1 });
    const echelle = largeur / un.width; const ecran = Math.min(2, window.devicePixelRatio || 1);
    const r = region ?? { x: 0, y: 0, l: largeur, h: un.height * echelle };
    const net = finesse(r.l, r.h, ecran);
    const toile = document.createElement('canvas');
    toile.width = Math.max(1, Math.round(r.l * net)); toile.height = Math.max(1, Math.round(r.h * net));
    const tache = page.render({ canvas: toile, viewport: page.getViewport({ scale: echelle * net }), transform: [1, 0, 0, 1, -r.x * net, -r.y * net] });
    suivre(tache); await tache.promise;
    if (!vivant()) return;
    if (region) Object.assign(toile.style, { left: `${region.x}px`, top: `${region.y}px`, width: `${region.l}px`, height: `${region.h}px` });
    else { manque.current = net < ecran * 0.9; rappels.current.onTaille({ l: un.width, h: un.height }); }
    vider(cible); cible.appendChild(toile);
  }

  useEffect(() => {
    let vivant = true; let tache: RenderTask | undefined;
    const attente = setTimeout(() => {
      const cible = fond.current; if (!cible) return;
      dessiner(cible, null, t => { tache = t; }, () => vivant)
        .then(() => { if (vivant) { setIllisible(false); setDessine(d => d + 1); } })
        .catch((e: unknown) => { if (vivant && (e as Error)?.name !== 'RenderingCancelledException') { setIllisible(true); rappels.current.onEchec(); } });
    }, dessine ? 250 : 0);
    return () => { vivant = false; clearTimeout(attente); tache?.cancel(); };
  }, [doc, numero, largeur]);

  const cle = zone ? `${zone.x}|${zone.y}|${zone.l}|${zone.h}` : '';
  useEffect(() => {
    const cible = detail.current; if (!cible) return;
    vider(cible);
    if (!zone || !manque.current) return;
    let vivant = true; let tache: RenderTask | undefined;
    const attente = setTimeout(() => { dessiner(cible, zone, t => { tache = t; }, () => vivant).catch(() => { /* le dessin entier reste affiché */ }); }, 150);
    return () => { vivant = false; clearTimeout(attente); tache?.cancel(); };
  }, [cle, dessine]);

  // Page sortie de la mémoire : les images sont rendues à la tablette.
  useEffect(() => {
    const a = fond.current; const b = detail.current;
    return () => { if (a) vider(a); if (b) vider(b); };
  }, []);

  return (
    <>
      <div ref={fond} className="ae-pdf-fond" role="img" aria-label={`Page ${numero}`} />
      <div ref={detail} className="ae-pdf-detail" aria-hidden="true" />
      {illisible && <p className="ae-empty">Page illisible</p>}
    </>
  );
}

function vider(cible: HTMLElement) {
  for (const toile of Array.from(cible.querySelectorAll('canvas'))) { toile.width = 0; toile.height = 0; toile.remove(); }
}
