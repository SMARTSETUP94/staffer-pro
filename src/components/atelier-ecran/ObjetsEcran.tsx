import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Check, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ScreenPiece } from '@/lib/fabrication/ecran-contracts';
import { dimensionsCompletes, nomRepere } from '@/lib/fabrication/helpers';
import {
  densiteCartes, echelleEcran, geometrieCartes, lignesObjets, objetsEclates, ordonnerPieces, paginerObjets,
  OBJETS_PAGE_MS, OBJETS_PAUSE_MS, type Densite, type Geometrie, type LigneObjets, type TailleCartes,
} from '@/lib/fabrication/ecran-objets-grille';
import { chaineLue, chaineMetiers, etatCarte, jetonMetier, libelleTerminer, nomMetier, type etatPiece, type MaillonChaine, type Pastille, type SuiviEtat } from '@/lib/fabrication/ecran-objets-etat';
import { quantiteComptee } from '@/lib/fabrication/ecran-suivi';

type Props = {
  pieces: ScreenPiece[] | undefined; loading: boolean; affaire: string | null; titre: string;
  /** Chaîne des métiers par pièce (absente tant que sa lecture n'existe pas : les cartes gardent leur badge). */
  chaines?: ReadonlyMap<string, readonly MaillonChaine[]>;
  /** Pièces commencées (vide tant que le suivi n'existe pas en base). */
  suivi?: ReadonlyMap<string, SuiviEtat>;
  tout: boolean; metier: number; reglage: TailleCartes; disabled: boolean;
  /** Onglet « Tous » : chaque carte montre l'état de tous ses métiers ; on ne valide qu'en touchant une pastille (confirmation par l'écran). */
  tousMetiers?: boolean; onPastille?: (piece: string, metier: number) => void;
  /** Page affichée sur CETTE tablette (mémorisée par l'écran, jamais envoyée au serveur). */
  page: number; onPageChange: (page: number) => void; onOuvrir: (piece: string) => void; onTerminer: (piece: string) => void;
};
type Plan = { cle: string; zone: string; densite: Densite; g: Geometrie; pages: LigneObjets[][] };
const signature = (plan: Plan) => `${plan.cle}#${plan.densite}#${JSON.stringify(plan.pages)}`;

/** Vue « Objets » : cartes calibrées sur le nombre de pièces et la zone mesurée, sans défilement ; le surplus tourne en pages. */
export function ObjetsEcran({ pieces, loading, affaire, titre, chaines, suivi, tout, metier, reglage, disabled, tousMetiers = false, onPastille, page, onPageChange, onOuvrir, onTerminer }: Props) {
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
  const [maintenant, setMaintenant] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setMaintenant(new Date()), 60_000); return () => clearInterval(t); }, []);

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
  const cle = `${affaire}|${tout}|${tousMetiers}|${reglage}|${mobile}|${taille.largeur}|${taille.hauteur}|${echelle}`;
  const source = useRef({ pieces, tout, tousMetiers, reglage, taille, echelle, mobile, cle });
  source.current = { pieces, tout, tousMetiers, reglage, taille, echelle, mobile, cle };
  /** Recalcule densité et pages à partir des pièces du moment. Entre deux recalculs, la page en cours ne bouge pas. */
  function recalculer() {
    const s = source.current; if (!s.pieces) return;
    // Téléphone : cartes complètes, pleine largeur (badge, chaîne des métiers et bouton libellé).
    const calculee = s.mobile ? 'grande' : densiteCartes(ordonnerPieces(s.pieces, s.tout).length, s.reglage);
    // « Tous » : les pastilles de métiers sont les boutons de validation, il leur faut la place d'une carte moyenne au moins.
    const densite = s.tousMetiers && calculee === 'compacte' ? 'moyenne' : calculee;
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
  const style = { '--ae-ob-e': echelle, '--ae-ob-gap': `${plan?.g.gap ?? 16}px`, '--ae-ob-rangee': `${plan?.g.rangee ?? 0}px`, '--ae-ob-max': `${plan?.g.rangeeMax ?? 0}px`, '--ae-ob-titre': `${plan?.g.titre ?? 0}px`, '--ae-metier': tousMetiers ? 'var(--primary)' : `var(--${jetonMetier(metier)})` } as CSSProperties;

  return (
    <section className="ae-work ae-ob" style={style} data-densite={densite} data-mobile={mobile} aria-label="Pièces du chantier" title={titre}
      onPointerDownCapture={e => toucher(e.target)} onKeyDownCapture={e => toucher(e.target)}>
      {/* Le nom du chantier est dans l'en-tête au-dessus : cette ligne n'existe que pour les pages, la place va aux cartes. */}
      {pages.length > 1 && <div className="ae-work-title">
          <div className="ae-pl-pages">
            <Button variant="ghost" size="icon" aria-label="Page précédente" onClick={() => aller(-1)}><ChevronLeft /></Button>
            <span aria-label="Page des pièces">Page {current + 1}/{pages.length}</span>
            <Button variant="ghost" size="icon" aria-label="Page suivante" onClick={() => aller(1)}><ChevronRight /></Button>
            <Button data-ob-pause variant="outline" size="icon" title={pause ? 'Reprendre le défilement automatique' : 'Suspendre le défilement automatique'}
              aria-label={pause ? 'Reprendre les pages automatiques' : 'Suspendre les pages automatiques'} onClick={basculer}>{pause ? <Play /> : <Pause />}</Button>
          </div>
      </div>}
      {pages.length > 1 && <div className="ae-pl-progress" aria-hidden="true"><span key={`${current}-${cycle}`} data-pause={pause} /></div>}
      <div className="ae-ob-zone" ref={zone} data-calcul={plan?.zone ?? ''}>
        {loading && affaire ? <p className="ae-empty">Chargement…</p>
          : pieces && affaire && restantes === 0 ? <p className="ae-empty">{tousMetiers ? (tout ? 'Aucune pièce sur ce chantier.' : 'Tout est terminé, tous métiers confondus.') : tout ? 'Aucune pièce pour ce métier.' : 'Tout est terminé pour ce métier.'}</p>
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
                      return <Carte key={id} piece={p} densite={densite} repere={l.repere} metier={metier} chaine={chaines?.get(id)} suivi={suivi?.get(id)} maintenant={maintenant} disabled={disabled} tousMetiers={tousMetiers} onPastille={onPastille} onOuvrir={onOuvrir} onTerminer={onTerminer} />;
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

/** Badge d'état : À FAIRE (contour du métier), EN COURS (commencée), TERMINÉ (vert plein, coche, auteur et heure), EN ATTENTE de … (gris). */
export function BadgeEtat({ e, court }: { e: ReturnType<typeof etatPiece>; court?: boolean }) {
  return (
    <span className="ae-badge" data-etat={e.etat}>
      {e.etat === 'termine' && <Check aria-hidden="true" />}
      <b>{e.libelle}</b>
      {e.detail && !(court && e.etat === 'termine') && <span>{e.detail}</span>}
    </span>
  );
}
/** Chaîne des métiers de la pièce : « Num ✓ · Métal ✓ · Bois ● · Peint ○ ». */
export function Chaine({ pastilles, onPastille, disabled }: { pastilles: Pastille[]; onPastille?: (metier: number) => void; disabled?: boolean }) {
  if (pastilles.length === 0) return null;
  // Onglet « Tous » : chaque pastille est un bouton à la couleur de son métier ; l'écran demande confirmation avant de valider.
  if (onPastille) return (
    <span className="ae-chaine ae-chaine-action" role="group" aria-label="Métiers de la pièce">
      {pastilles.map(m => <button key={m.metier_id} type="button" className="ae-pastille" data-etat={m.etat} disabled={disabled && m.etat !== 'termine'}
        style={{ '--m': `var(--${jetonMetier(m.metier_id)})` } as CSSProperties}
        aria-label={m.etat === 'termine' ? `${m.nom} : terminé` : `${m.nom} : à faire — valider`} onClick={() => onPastille(m.metier_id)}>{m.court} {m.symbole}</button>)}
    </span>
  );
  return (
    <span className="ae-chaine" role="img" aria-label={`Métiers : ${chaineLue(pastilles)}`}>
      {pastilles.map(m => <span key={m.metier_id} className="ae-pastille" data-etat={m.etat} data-poste={m.poste} aria-hidden="true">{m.court} {m.symbole}</span>)}
    </span>
  );
}

/** Tuile compacte : « EN COURS · 2 sur 4 ». */
const enCours = (suivi: SuiviEtat | undefined, total: number | null) => suivi && total !== null ? `EN COURS · ${Math.min(suivi.faits, total)} sur ${total}` : 'EN COURS';
type CarteProps = { piece: ScreenPiece; densite: Densite; repere: boolean; metier: number; chaine: readonly MaillonChaine[] | undefined; suivi: SuiviEtat | undefined; maintenant: Date; disabled: boolean; tousMetiers: boolean; onPastille: ((piece: string, metier: number) => void) | undefined; onOuvrir: (id: string) => void; onTerminer: (id: string) => void };
function Carte({ piece: p, densite, repere, metier, chaine, suivi, maintenant, disabled, tousMetiers, onPastille, onOuvrir, onTerminer }: CarteProps) {
  const nom = nomRepere(p.nom, p.code); const e = etatCarte(p, maintenant, suivi); const cotes = dimensionsCompletes(p.dimensions);
  const pastilles = chaine ? chaineMetiers(chaine, tousMetiers ? 0 : metier) : [];
  const valider = tousMetiers && onPastille ? (m: number) => onPastille(p.id, m) : undefined;
  const libelle = libelleTerminer(metier); const cible = p.code ?? p.nom;
  // Compte complet : rien ne se termine tout seul, le bouton « Terminer » est mis en avant.
  const total = quantiteComptee(p.quantite); const complet = e.etat === 'en_cours' && !tousMetiers && total !== null && (suivi?.faits ?? 0) >= total;
  const titre = `${p.code ? `${p.code} · ` : ''}${nom} — ${e.libelle}${e.detail ? ` ${e.detail}` : ''}`;
  if (densite === 'grande') {
    return (
      <article className="ae-piece" data-etat={e.etat}>
        <div className="ae-piece-top">
          <div className="ae-carte-tete"><BadgeEtat e={e} />{!tousMetiers && <span className="ae-metier-ligne">{nomMetier(metier)}</span>}</div>
          <h3>{p.code && <span className="ae-code">{p.code}</span>}{nom}</h3>
          <Chaine pastilles={pastilles} onPastille={valider} disabled={disabled} />
          <p>Qté {p.quantite} · {cotes || 'Cotes à préciser'}</p>
          <p>{[p.emplacement?.trim(), p.finition || 'Finition à préciser'].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="ae-piece-actions">
          <Button variant="outline" onClick={() => onOuvrir(p.id)} aria-label={`Ouvrir ${cible}`}>Fiche</Button>
          {!tousMetiers && p.statut === 'a_faire' && <Button className="ae-done" data-complet={complet || undefined} disabled={disabled} aria-label={`${libelle} · ${cible}`} onClick={() => onTerminer(p.id)}><Check aria-hidden="true" />{libelle}</Button>}
        </div>
      </article>
    );
  }
  if (densite === 'moyenne') {
    // Carte moyenne : toucher le texte ouvre la fiche, le bouton du bas valide pour le métier du poste.
    return (
      <article className="ae-ob-carte ae-ob-moyenne" data-etat={e.etat}>
        <button type="button" className="ae-ob-fiche" onClick={() => onOuvrir(p.id)} aria-label={`Ouvrir ${cible}`} title={titre}>
          <span className="ae-ob-ligne"><BadgeEtat e={e} court />{p.code && <span className="ae-code">{p.code}</span>}{p.quantite !== 1 && <span className="ae-ob-qte">Qté {p.quantite}</span>}{!tousMetiers && <span className="ae-metier-ligne">{nomMetier(metier)}</span>}</span>
          <strong>{nom}</strong>
          {tousMetiers ? <span className="ae-ob-detail">{[cotes, p.finition].filter(Boolean).join(' · ') || 'Cotes et finition à préciser'}</span>
            : e.etat === 'attente' ? <span className="ae-ob-attente">En attente {e.detail}</span>
            : pastilles.length > 0 ? <Chaine pastilles={pastilles} />
            : <span className="ae-ob-detail">{[cotes, p.finition].filter(Boolean).join(' · ') || 'Cotes et finition à préciser'}</span>}
        </button>
        {tousMetiers ? <Chaine pastilles={pastilles} onPastille={valider} disabled={disabled} />
          : p.statut === 'a_faire'
          ? <Button className="ae-done" data-complet={complet || undefined} disabled={disabled} aria-label={`${libelle} · ${cible}`} onClick={() => onTerminer(p.id)}><Check aria-hidden="true" />{libelle}</Button>
          : <span className="ae-ob-par">{e.detail || 'Terminé'}</span>}
      </article>
    );
  }
  // Tuiles compactes : la couleur du bord dit l'état, le bouton est libellé ; la chaîne des métiers est dans la fiche.
  return (
    <article className={`ae-ob-carte ${repere ? 'ae-ob-repere' : 'ae-ob-tuile'}`} data-etat={e.etat}>
      <button type="button" className="ae-ob-fiche" onClick={() => onOuvrir(p.id)} aria-label={`Ouvrir ${cible}`} title={titre}>
        {repere ? <>
          <span className="ae-ob-code">{p.code}</span>
          {e.etat === 'en_cours' ? <span className="ae-ob-cours">{enCours(suivi, total)}</span> : e.etat === 'attente' ? <span className="ae-ob-attente">Attente</span> : p.quantite !== 1 && <span className="ae-ob-qte">Qté {p.quantite}</span>}
        </> : <>
          <span className="ae-ob-code">{p.code ?? nom}</span>
          {e.etat === 'en_cours' ? <span className="ae-ob-cours">{enCours(suivi, total)}</span> : e.etat === 'attente' ? <span className="ae-ob-attente">En attente {e.detail}</span> : <span className="ae-ob-nom">{p.code ? nom : `Qté ${p.quantite}`}</span>}
        </>}
      </button>
      {p.statut === 'a_faire'
        ? <Button className="ae-done" data-complet={complet || undefined} disabled={disabled} title={libelle} aria-label={`${libelle} · ${cible}`} onClick={() => onTerminer(p.id)}><Check aria-hidden="true" /><span>Terminer</span></Button>
        : <span className="ae-ob-fait" role="img" aria-label={`Terminé ${e.detail}`}><Check aria-hidden="true" /><span>Terminé</span></span>}
    </article>
  );
}
