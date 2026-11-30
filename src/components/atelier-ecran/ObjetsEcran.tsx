import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Check, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ATELIER_METIERS } from '@/lib/fabrication/contracts';
import type { ScreenPiece } from '@/lib/fabrication/ecran-contracts';
import { dimensionsCompletes, nomRepere } from '@/lib/fabrication/helpers';
import {
  densiteCartes, echelleEcran, geometrieCartes, lignesObjets, objetsEclates, ordonnerPieces, paginerObjets,
  OBJETS_PAGE_MS, OBJETS_PAUSE_MS, type Densite, type Geometrie, type LigneObjets, type TailleCartes,
} from '@/lib/fabrication/ecran-objets-grille';

type Props = {
  pieces: ScreenPiece[] | undefined; loading: boolean; affaire: string | null; titre: string; compteur: string;
  tout: boolean; metier: number; reglage: TailleCartes; disabled: boolean;
  /** Page affichée sur CETTE tablette (mémorisée par l'écran, jamais envoyée au serveur). */
  page: number; onPageChange: (page: number) => void; onOuvrir: (piece: string) => void; onTerminer: (piece: string) => void;
};
type Plan = { cle: string; zone: string; densite: Densite; g: Geometrie; pages: LigneObjets[][] };
const signature = (plan: Plan) => `${plan.cle}#${plan.densite}#${JSON.stringify(plan.pages)}`;

/** Vue « Objets » : cartes calibrées sur le nombre de pièces et la zone mesurée, sans défilement ; le surplus tourne en pages. */
export function ObjetsEcran({ pieces, loading, affaire, titre, compteur, tout, metier, reglage, disabled, page, onPageChange, onOuvrir, onTerminer }: Props) {
  const zone = useRef<HTMLDivElement>(null);
  const [taille, setTaille] = useState({ largeur: 0, hauteur: 0 });
  const [echelle, setEchelle] = useState(1);
  const [mobile, setMobile] = useState(false);
  const [manuel, setManuel] = useState(false);
  const [touche, setTouche] = useState(false);
  const [cycle, setCycle] = useState(0);
  const [plan, setPlan] = useState<Plan | null>(null);
  const reprise = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pause = manuel || touche;

  useEffect(() => {
    const el = zone.current; if (!el) return;
    const observer = new ResizeObserver(entries => { const r = entries[0]?.contentRect; if (r) setTaille({ largeur: Math.floor(r.width), hauteur: Math.floor(r.height) }); });
    observer.observe(el); return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const narrow = window.matchMedia('(max-width:700px)');
    const change = () => { setMobile(narrow.matches); setEchelle(echelleEcran(window.innerWidth)); };
    change(); narrow.addEventListener('change', change); window.addEventListener('resize', change);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setManuel(true);
    return () => { narrow.removeEventListener('change', change); window.removeEventListener('resize', change); if (reprise.current) clearTimeout(reprise.current); };
  }, []);

  const parId = useMemo(() => new Map((pieces ?? []).map(p => [p.id, p])), [pieces]);
  const objets = useMemo(() => objetsEclates(pieces ?? []), [pieces]);
  const pret = Boolean(pieces) && taille.largeur > 0 && (mobile || taille.hauteur > 0);
  // Tout ce qui impose de recalculer tout de suite : chantier, filtre, réglage du poste, taille de la zone.
  const cle = `${affaire}|${tout}|${reglage}|${mobile}|${taille.largeur}|${taille.hauteur}|${echelle}`;
  const source = useRef({ pieces, tout, reglage, taille, echelle, mobile, cle });
  source.current = { pieces, tout, reglage, taille, echelle, mobile, cle };
  /** Recalcule densité et pages à partir des pièces du moment. Entre deux recalculs, la page en cours ne bouge pas. */
  function recalculer() {
    const s = source.current; if (!s.pieces) return;
    const densite = densiteCartes(ordonnerPieces(s.pieces, s.tout).length, s.reglage);
    const g = geometrieCartes(densite, s.taille.largeur, s.echelle);
    const lignes = lignesObjets(s.pieces, s.tout, densite, g);
    const suivant: Plan = { cle: s.cle, zone: `${s.taille.largeur}x${s.taille.hauteur}`, densite, g, pages: s.mobile ? [lignes] : paginerObjets(lignes, s.taille.hauteur, g) };
    setPlan(actuel => (actuel && signature(actuel) === signature(suivant) ? actuel : suivant));
  }
  useEffect(() => { if (pret) recalculer(); else setPlan(null); }, [cle, pret]);

  const pages = plan?.pages ?? [[]];
  const current = Math.min(page, pages.length - 1);
  // Page suivante toutes les 15 s ; c'est aussi le moment où les pièces validées entre-temps libèrent leur place.
  useEffect(() => {
    if (pause || !pret) return;
    const timer = setInterval(() => { recalculer(); if (pages.length > 1) onPageChange((current + 1) % pages.length); setCycle(c => c + 1); }, OBJETS_PAGE_MS);
    return () => clearInterval(timer);
  }, [pause, pret, pages.length, current]);
  useEffect(() => { if (plan && page > pages.length - 1) onPageChange(pages.length - 1); }, [plan, page, pages.length]);

  function toucher(target: EventTarget | null) {
    if (target instanceof Element && target.closest('[data-ob-pause]')) return;
    setTouche(true);
    if (reprise.current) clearTimeout(reprise.current);
    reprise.current = setTimeout(() => { setTouche(false); setCycle(c => c + 1); }, OBJETS_PAUSE_MS);
  }
  function basculer() { if (reprise.current) clearTimeout(reprise.current); setTouche(false); setManuel(!pause); setCycle(c => c + 1); }
  function aller(delta: number) { recalculer(); onPageChange((current + delta + pages.length) % pages.length); setCycle(c => c + 1); }

  const densite = plan?.densite ?? 'grande';
  const lignes = pages[current] ?? [];
  const affichees = lignes.flatMap(l => (l.kind === 'rangee' ? l.ids : [])).filter(id => { const p = parId.get(id); return p && (tout || p.statut === 'a_faire'); }).length;
  const restantes = pieces ? ordonnerPieces(pieces, tout).length : 0;
  const style = { '--ae-ob-e': echelle, '--ae-ob-gap': `${plan?.g.gap ?? 16}px`, '--ae-ob-rangee': `${plan?.g.rangee ?? 0}px`, '--ae-ob-max': `${plan?.g.rangeeMax ?? 0}px`, '--ae-ob-titre': `${plan?.g.titre ?? 0}px` } as CSSProperties;

  return (
    <section className="ae-work ae-ob" style={style} data-densite={densite} data-mobile={mobile} aria-label="Pièces du chantier"
      onPointerDownCapture={e => toucher(e.target)} onKeyDownCapture={e => toucher(e.target)}>
      <div className="ae-work-title">
        <h2>{titre}</h2>
        <span className="ae-ob-compteur">{compteur}</span>
        {pages.length > 1 && (
          <div className="ae-pl-pages">
            <Button variant="ghost" size="icon" aria-label="Page précédente" onClick={() => aller(-1)}><ChevronLeft /></Button>
            <span aria-label="Page des pièces">Page {current + 1}/{pages.length}</span>
            <Button variant="ghost" size="icon" aria-label="Page suivante" onClick={() => aller(1)}><ChevronRight /></Button>
            <Button data-ob-pause variant="outline" size="icon" title={pause ? 'Reprendre le défilement automatique' : 'Suspendre le défilement automatique'}
              aria-label={pause ? 'Reprendre les pages automatiques' : 'Suspendre les pages automatiques'} onClick={basculer}>{pause ? <Play /> : <Pause />}</Button>
          </div>
        )}
      </div>
      {pages.length > 1 && <div className="ae-pl-progress" aria-hidden="true"><span key={`${current}-${cycle}`} data-pause={pause} /></div>}
      <div className="ae-ob-zone" ref={zone} data-calcul={plan?.zone ?? ''}>
        {loading && affaire ? <p className="ae-empty">Chargement…</p>
          : pieces && affaire && restantes === 0 ? <p className="ae-empty">{tout ? 'Aucune pièce pour ce métier.' : 'Tout est terminé pour ce métier.'}</p>
          : pieces && affaire && affichees === 0 && plan ? <p className="ae-empty">Page terminée ✓</p>
          : (
            <div className="ae-ob-page">
              {lignes.map(l => {
                if (l.kind === 'titre') { const o = objets.get(l.cle); return <h3 key={`t-${l.cle}`} className="ae-ob-titre"><span>{l.titre}</span>{l.suite && <small>(suite)</small>}{o && <b>{o.faites}/{o.total}</b>}</h3>; }
                return (
                  <div key={l.cle} className="ae-ob-rangee" data-repere={l.repere} style={{ gridTemplateColumns: `repeat(${l.colonnes},minmax(0,1fr))` }}>
                    {l.ids.map(id => {
                      const p = parId.get(id);
                      // Pièce validée depuis le dernier calcul : sa place reste vide jusqu'à la page suivante, rien ne saute sous le doigt.
                      if (!p || (!tout && p.statut !== 'a_faire')) return <div key={id} className="ae-ob-vide" aria-hidden="true" />;
                      return <Carte key={id} piece={p} densite={densite} repere={l.repere} metier={metier} disabled={disabled} onOuvrir={onOuvrir} onTerminer={onTerminer} />;
                    })}
                  </div>
                );
              })}
            </div>
          )}
      </div>
    </section>
  );
}

function etat(p: ScreenPiece) {
  if (p.statut === 'termine') return { texte: `Terminé ✓ · ${p.par ?? ''}`, attend: false };
  if (p.prete) return { texte: p.precedent ? 'Métier précédent ✓' : 'Prête', attend: false };
  return { texte: `Attend ${p.attend_metier_ids.map(m => ATELIER_METIERS.find(x => x.id === m)?.nom).join(', ')}`, attend: true };
}

function Carte({ piece: p, densite, repere, metier: _metier, disabled, onOuvrir, onTerminer }: { piece: ScreenPiece; densite: Densite; repere: boolean; metier: number; disabled: boolean; onOuvrir: (id: string) => void; onTerminer: (id: string) => void }) {
  const nom = nomRepere(p.nom, p.code); const e = etat(p); const cotes = dimensionsCompletes(p.dimensions);
  const valider = p.statut === 'a_faire'
    ? <Button className="ae-done bg-success text-success-foreground hover:bg-success/90" disabled={disabled} title="Terminer" aria-label={`Terminer ${p.code ?? p.nom}`} onClick={() => onTerminer(p.id)}><Check size={28} /></Button>
    : <Check className="ae-ob-fait text-success" size={28} aria-label="Terminé" />;
  if (densite === 'grande') {
    return (
      <article className="ae-piece">
        <div className="ae-piece-top">
          {p.code && <span className="ae-code">{p.code}</span>}
          <h3>{nom}</h3>
          {p.emplacement?.trim() && <p>{p.emplacement}</p>}
          <p>Qté {p.quantite} · {cotes || 'Cotes à préciser'}</p>
          <p>{p.finition || 'Finition à préciser'}</p>
          <p className={`ae-ready ${e.attend ? 'ae-wait' : ''}`}>{e.texte}</p>
        </div>
        <div className="ae-piece-actions">
          <Button variant="outline" onClick={() => onOuvrir(p.id)} aria-label={`Ouvrir ${p.code ?? p.nom}`}>Fiche</Button>
          {valider}
        </div>
      </article>
    );
  }
  // Cartes moyennes et tuiles : toucher le texte ouvre la fiche, le bouton ✓ valide.
  return (
    <article className={`ae-ob-carte ${densite === 'moyenne' ? 'ae-ob-moyenne' : repere ? 'ae-ob-repere' : 'ae-ob-tuile'}`} data-attend={e.attend} data-fait={p.statut === 'termine'}>
      <button type="button" className="ae-ob-fiche" onClick={() => onOuvrir(p.id)} aria-label={`Ouvrir ${p.code ?? p.nom}`} title={`${p.code ? `${p.code} · ` : ''}${nom} — ${e.texte}`}>
        {densite === 'moyenne' ? <>
          <span className="ae-ob-ligne">{p.code && <span className="ae-code">{p.code}</span>}<span className="ae-ob-qte">Qté {p.quantite}</span></span>
          <strong>{nom}</strong>
          {e.attend ? <span className="ae-ob-attente">{e.texte}</span> : <span className="ae-ob-detail">{[cotes, p.finition].filter(Boolean).join(' · ') || 'Cotes et finition à préciser'}</span>}
        </> : repere ? <>
          <span className="ae-ob-code">{p.code}</span>
          {p.quantite !== 1 && <span className="ae-ob-qte">Qté {p.quantite}</span>}
        </> : <>
          <span className="ae-ob-code">{p.code ?? nom}</span>
          <span className="ae-ob-nom">{p.code ? nom : `Qté ${p.quantite}`}</span>
        </>}
      </button>
      {valider}
    </article>
  );
}
