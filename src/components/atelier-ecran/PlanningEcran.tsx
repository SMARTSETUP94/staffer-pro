import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { metierPlanning, type ScreenPlanning } from '@/lib/fabrication/ecran-planning';
import {
  caseJour, hauteurLigneMetier, legendeGrille, pageSuivante, paginerColonnes, personnesGrille, policeLigne, presentsJour,
  PLANNING_BADGE_CHEF_ACTIF, PLANNING_PAGE_MS, PLANNING_PAUSE_MS, PLANNING_ROW_ATELIER_PX, type PersonneGrille,
} from '@/lib/fabrication/ecran-planning-grille';

type Props = { planning: ScreenPlanning | undefined; metier: number; today: string; loading: boolean; error: Error | null; tout: boolean; onToutChange: (tout: boolean) => void; /** Écran d'entrée : toujours « tout l'atelier », sans bascule. */ figee?: boolean; pauseManuelle?: boolean; onPauseManuelle?: (pause: boolean) => void };

// Les dates du planning sont des jours civils de Paris (calculés par le serveur) : on les formate à midi UTC, sans dépendre du fuseau du navigateur.
const jourNom = (date: string, court: boolean) => new Intl.DateTimeFormat('fr-FR', { weekday: court ? 'short' : 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
const jourDate = (date: string, court: boolean) => new Intl.DateTimeFormat('fr-FR', court ? { day: 'numeric', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
const estWeekend = (date: string) => [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay());

export function PlanningEcran({ planning, metier, today, loading, error, tout, onToutChange, figee, pauseManuelle, onPauseManuelle }: Props) {
  const [page, setPage] = useState(0);
  const [manuelLocal, setManuelLocal] = useState(false);
  // Pause choisie sur cette tablette : mémorisée par l'écran quand il la pilote, locale sinon.
  const manuel = pauseManuelle ?? manuelLocal;
  const setManuel = (valeur: boolean) => { setManuelLocal(valeur); onPauseManuelle?.(valeur); };
  const [touche, setTouche] = useState(false);
  const [cycle, setCycle] = useState(0);
  const [hauteur, setHauteur] = useState(0);
  const [mobile, setMobile] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const pied = useRef<HTMLElement>(null);
  const [legendeCourte, setLegendeCourte] = useState(false);
  const reprise = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const jours = planning?.jours ?? [];
  const personnes = useMemo(() => personnesGrille(planning?.lignes ?? [], metier, tout, jours), [planning, metier, tout]);
  const colonnes = tout && !mobile ? 2 : 1;
  const ligne = tout ? (mobile ? 40 : PLANNING_ROW_ATELIER_PX) : hauteurLigneMetier(hauteur, personnes.length ? personnes.length + 1 : 0);
  const pages = useMemo(() => paginerColonnes(personnes, hauteur > 0 ? hauteur / ligne : 1, colonnes, true), [personnes, hauteur, ligne, colonnes]);
  const current = Math.min(page, pages.length - 1);
  const cols = pages[current] ?? [];
  const visibles = cols.flatMap(col => col.flatMap(l => (l.kind === 'personne' ? [l.personne] : [])));
  const legende = tout ? legendeGrille(visibles, personnes, jours) : [];
  const pause = manuel || touche;
  // La 2e colonne n'existe que si elle contient des lignes ; sinon une seule colonne pleine largeur.
  const affichees = Math.max(1, Math.min(colonnes, cols.length));
  const cleLegende = legende.map(a => a.code).join('|');
  // Légende : noms complets ; noms courts seulement si les deux lignes débordent.
  useLayoutEffect(() => { setLegendeCourte(false); }, [cleLegende, affichees]);
  useLayoutEffect(() => { const el = pied.current; if (el && !legendeCourte && el.scrollHeight > el.clientHeight + 1) setLegendeCourte(true); });

  useEffect(() => { setPage(0); }, [metier, tout]);
  useEffect(() => {
    const el = body.current; if (!el) return;
    const observer = new ResizeObserver(entries => { const entry = entries[0]; if (entry) setHauteur(Math.floor(entry.contentRect.height)); });
    observer.observe(el); return () => observer.disconnect();
  }, [loading, Boolean(error), Boolean(planning), tout]);
  useEffect(() => {
    const narrow = window.matchMedia('(max-width:700px)'); const change = () => setMobile(narrow.matches);
    change(); narrow.addEventListener('change', change);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setManuel(true);
    return () => { narrow.removeEventListener('change', change); if (reprise.current) clearTimeout(reprise.current); };
  }, []);
  useEffect(() => {
    if (pause || pages.length < 2) return;
    const timer = setInterval(() => { setPage(p => pageSuivante(p, pages.length, false)); setCycle(c => c + 1); }, PLANNING_PAGE_MS);
    return () => clearInterval(timer);
  }, [pause, pages.length]);

  function toucher(target: EventTarget | null) {
    if (target instanceof Element && target.closest('[data-pl-pause]')) return;
    setTouche(true);
    if (reprise.current) clearTimeout(reprise.current);
    reprise.current = setTimeout(() => { setTouche(false); setCycle(c => c + 1); }, PLANNING_PAUSE_MS);
  }
  function basculer() {
    if (reprise.current) clearTimeout(reprise.current);
    setTouche(false); setManuel(!pause); setCycle(c => c + 1);
  }
  const aller = (delta: number) => { setPage((current + delta + pages.length) % pages.length); setCycle(c => c + 1); };

  const style = { '--ae-row': `${ligne}px`, '--ae-font': `${tout ? (mobile ? 16 : 24) : Math.min(policeLigne(ligne), mobile ? 18 : 99)}px` } as CSSProperties;
  const entetes = (
    <div className="ae-pl-head ae-pl-tracks">
      <div />
      {jours.map((date, i) => (
        <div key={date} className={`ae-pl-day ${i === 0 ? 'ae-pl-today' : estWeekend(date) ? 'ae-pl-weekend' : ''}`} data-jour={i}>
          <h3><span>{date === today ? 'Aujourd’hui' : jourNom(date, mobile)}</span><span>{jourDate(date, mobile)}</span></h3>
          <p>{presentsJour(personnes, date)} présents</p>
        </div>
      ))}
    </div>
  );
  return (
    <section className={`ae-planning ae-pl ${tout ? 'ae-pl-atelier' : 'ae-pl-metier'}`} style={style} aria-label="Planning des personnes atelier"
      onPointerDownCapture={e => toucher(e.target)} onKeyDownCapture={e => toucher(e.target)}>
      <div className="ae-pl-bar">
        <h2>{tout ? 'Qui est où – Atelier' : `Planning · ${metierPlanning(metier).nom}`}</h2>
        {!figee && <Button variant={tout ? 'default' : 'outline'} aria-pressed={tout} onClick={() => onToutChange(!tout)}>{tout ? 'Ce métier' : 'Tout l’atelier'}</Button>}
        {pages.length > 1 && (
          <div className="ae-pl-pages">
            <Button variant="ghost" size="icon" aria-label="Page précédente" onClick={() => aller(-1)}><ChevronLeft /></Button>
            <span aria-label="Page du planning">Page {current + 1}/{pages.length}</span>
            <Button variant="ghost" size="icon" aria-label="Page suivante" onClick={() => aller(1)}><ChevronRight /></Button>
            <Button data-pl-pause variant="outline" size="icon" title={pause ? 'Reprendre le défilement automatique' : 'Suspendre le défilement automatique'}
              aria-label={pause ? 'Reprendre les pages automatiques' : 'Suspendre les pages automatiques'} onClick={basculer}>{pause ? <Play /> : <Pause />}</Button>
          </div>
        )}
      </div>
      {pages.length > 1 && <div className="ae-pl-progress" aria-hidden="true"><span key={`${current}-${cycle}`} data-pause={pause} /></div>}
      {loading ? <p role="status" className="ae-empty">Chargement du planning…</p>
        : error ? <p role="alert" className="ae-empty">Planning indisponible. Nouvelle lecture dans 30 secondes.</p>
        : <>
          <div className="ae-pl-cols" data-colonnes={affichees}>
            {Array.from({ length: affichees }, (_, c) => (
              <div key={c} className="ae-pl-col">
                {entetes}
                <div className="ae-pl-body" ref={c === 0 ? body : undefined}>
                  {(cols[c] ?? []).map((l, i) => l.kind === 'metier'
                    ? <h3 key={`m-${l.metier}-${i}`} className="ae-pl-metier-titre"><span className={`ae-metier-dot ${metierPlanning(l.metier).fond}`} />{metierPlanning(l.metier).nom}{l.suite && <small> (suite)</small>}</h3>
                    : <Ligne key={l.personne.key} personne={l.personne} jours={jours} detail={!tout} />)}
                  {c === 0 && !personnes.length && <p className="ae-empty">{tout ? 'Aucune personne affectée à l’atelier.' : 'Aucune personne affectée à ce métier.'}</p>}
                </div>
              </div>
            ))}
          </div>
          {tout && (
            <footer className="ae-pl-legend" aria-label="Légende des chantiers" ref={pied}>
              {legende.map(a => <span key={a.code}><b data-job={a.couleur}>{a.code}</b><span>{legendeCourte ? a.court : a.nom}</span><i>{a.effectif}</i></span>)}
              {!legende.length && <span>Aucun chantier sur cette page</span>}
            </footer>
          )}
        </>}
    </section>
  );
}

function Ligne({ personne, jours, detail }: { personne: PersonneGrille; jours: readonly string[]; detail: boolean }) {
  return (
    <div className="ae-pl-row ae-pl-tracks">
      <div className="ae-pl-name">
        <span>{personne.prenom} {personne.initiale ? `${personne.initiale}.` : ''}</span>
        {PLANNING_BADGE_CHEF_ACTIF && personne.chef && <em className="ae-pl-chef">★ chef</em>}
      </div>
      {jours.map((date, i) => {
        const { blocs, supplement } = caseJour(personne, date);
        return (
          <div key={date} className="ae-pl-case" data-jour={i} data-vide={blocs.length === 0}>
            {blocs.map(b => (
              <span key={b.code} className="ae-pl-bloc" data-job={b.couleur}>
                <b>{b.code}</b>
                {detail && blocs.length === 1 && supplement === 0 && <span className="ae-pl-nom line-clamp-2">{b.nom.trim().replace(/\s+/g, ' ')}</span>}
                {supplement > 0 && <small>+{supplement}</small>}
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}
