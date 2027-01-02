import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Eye, Loader2, Minus, Pause, Play, Plus, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { creerCoches, type Coches } from '@/lib/fabrication/fiche-coches';
import {
  aspectTenue, cleModuleSuivante, cotes, estEnModules, francais, lignesReunir, modulesMontes, phraseEtape, piecesDeLEtape, pluriel, sortirPleinEcran, texteALire,
  type EtatFiche, type FicheMontage as Fiche, type GesteCoche, type LigneReunir, type ModuleFiche, type OngletFiche, type PieceReunir,
} from '@/lib/fabrication/fiche-montage';
import type { SceneMontage } from '@/lib/fabrication/scene-montage';
import { phraseDecoupe, type Decoupe } from '@/lib/fabrication/fiche-debit';

/** Où en est le montage : gardé par la fiche ouverte, pour revenir à la même étape après un détour par le plan. */
export type PositionFiche = { module: number; etape: number };

const moinsDeMouvement = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Entre deux étapes, pendant « Voir le montage » : le temps de lire. */
const PAUSE_ETAPE_MS = 1900;

function FormePiece({ piece, fiche, largeur = 54 }: { piece: Pick<PieceReunir, 'L' | 'l' | 'k'>; fiche: Fiche; largeur?: number }) {
  const l = piece.l || 60; const k = Math.min((largeur - 6) / Math.max(1, piece.L), 40 / l); const a = Math.max(8, piece.L * k); const b = Math.max(5, l * k);
  return <svg className="ae-fm-forme" width={largeur} height={46} viewBox={`0 0 ${largeur} 46`} aria-hidden="true"><rect x={(largeur - a) / 2} y={(46 - b) / 2} width={a} height={b} rx={2} fill={fiche.matieres[piece.k]?.c ?? '#c9a877'} stroke="#4a3b2c" strokeWidth={1.5} /></svg>;
}
const Repere = ({ children }: { children: string }) => <span className="ae-fm-repere">{children}</span>;

function Reunir({ fiche, coches, decoupe, prenom, inactif, onToutDecocher, onMonter }: { fiche: Fiche; coches: Coches; decoupe: Decoupe | null; prenom: string | null; inactif: boolean; onToutDecocher: () => void; onMonter: () => void }) {
  const lignes = useMemo(() => lignesReunir(fiche), [fiche]); const [question, setQuestion] = useState(false);
  const vus = coches.lire(); const faites = lignes.filter(l => vus.has(l.cle)).length;
  const bloc = (genre: LigneReunir['genre'], titre: string, aide: string) => {
    const L = lignes.filter(l => l.genre === genre); if (!L.length) return null;
    return <section className="ae-fm-bloc"><h3>{titre}</h3><p>{aide}</p><div className="ae-fm-lignes">{L.map(l => {
      const coche = vus.has(l.cle); const par = vus.get(l.cle); const scie = l.piece ? phraseDecoupe(decoupe, l.piece.r, l.piece.n) : null;
      return <button key={l.cle} type="button" className="ae-fm-ligne" aria-pressed={coche} disabled={inactif} onClick={() => coches.toucher(l.cle, prenom)}>
        {l.piece && <FormePiece piece={l.piece} fiche={fiche} />}
        <span className="ae-fm-texte"><b>{l.piece && <><Repere>{l.piece.r}</Repere> </>}{l.titre}</b>{l.detail && <small>{l.detail}</small>}{l.note && <small>{l.note}</small>}{scie && <small className="ae-fm-decoupe" data-k={scie.etat}>{scie.texte}</small>}{coche && par && <small className="ae-fm-par">{par}</small>}</span>
        {l.combien && <span className="ae-fm-combien">{/^[\d\s\u202f]+$/.test(l.combien) ? `× ${l.combien}` : l.combien}</span>}
        <span className="ae-fm-case" aria-hidden="true">{coche && <Check />}</span>
      </button>;
    })}</div></section>;
  };
  return <div className="ae-fm-page">
    <div className="ae-fm-compte"><p role="status"><b>{faites} sur {lignes.length}</b> {lignes.length > 1 ? 'lignes cochées' : 'ligne cochée'}</p>{faites > 0 && !inactif && <Button variant="ghost" onClick={() => { sortirPleinEcran(); setQuestion(true); }}>Tout décocher</Button>}{faites === lignes.length && <Button onClick={onMonter}><Check />Tout est réuni, je monte</Button>}</div>
    {fiche.objet.consigne && <p className="ae-fm-consigne">{francais(fiche.objet.consigne)}</p>}
    {fiche.reunir.avis.map(a => <p key={a} className="ae-fm-avis" data-k="rouge"><AlertTriangle aria-hidden="true" />{francais(a)}</p>)}
    {fiche.achoisir > 0 ? <p className="ae-fm-avis" data-k="jaune"><AlertTriangle aria-hidden="true" />Le chef n’a pas encore choisi comment ça tient&nbsp;: {pluriel(fiche.achoisir, 'jonction', 'jonctions')}.</p>
      : fiche.fixation && <p className="ae-fm-avis" data-k="vert"><Check aria-hidden="true" />{fiche.fixation.nom}{fiche.fixation.pas > 0 ? `, une tous les ${fiche.fixation.pas / 10} cm` : ''}{fiche.fixation.par ? `. Choisi par ${fiche.fixation.par}` : ''}.</p>}
    {fiche.reunir.tient.length > 0 && <ul className="ae-fm-tient">{fiche.reunir.tient.map(t => <li key={t}>{francais(t)}</li>)}</ul>}
    {bloc('piece', 'Les pièces', `Le repère est sur l’étiquette collée à la pièce. Touche une ligne quand tu l’as.${fiche.objet.q > 1 ? ` Quantités pour les ${fiche.objet.q} exemplaires.` : ''}`)}
    {bloc('quinc', 'Quincaillerie et colle', fiche.achoisir > 0 ? 'Les vis s’ajouteront quand le chef aura choisi.' : 'Les vis comptent 10 % de réserve.')}
    {bloc('outil', 'Outils', 'Liste proposée, à valider par le chef.')}
    <Dialog open={question} onOpenChange={setQuestion}><DialogContent className="max-w-xl"><DialogHeader><DialogTitle className="text-2xl">Tout décocher ?</DialogTitle></DialogHeader><p className="text-lg">{pluriel(faites, 'ligne cochée repart', 'lignes cochées repartent')} de zéro, sur toutes les tablettes.{estEnModules(fiche) ? ' Le compte des modules montés ne change pas.' : ''}</p><div className="grid grid-cols-2 gap-3"><Button variant="outline" className="h-16 text-lg" onClick={() => setQuestion(false)}>Annuler</Button><Button className="h-16 text-lg" onClick={() => { setQuestion(false); onToutDecocher(); }}>Tout décocher</Button></div></DialogContent></Dialog>
  </div>;
}

function ChoixModule({ fiche, coches, choisi, onChoisir }: { fiche: Fiche; coches: Coches; choisi: number; onChoisir: (n: number) => void }) {
  const boite = useRef<HTMLDivElement>(null);
  useEffect(() => { boite.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [choisi]);
  if (!estEnModules(fiche)) return null;
  const vus = coches.lire();
  return <div className="ae-fm-modules" role="group" aria-label="Module" ref={boite}>{fiche.modules.map((m, i) => {
    const faits = modulesMontes(fiche, i, vus);
    return <button key={`${m.nom}-${i}`} type="button" aria-pressed={i === choisi} data-fait={faits >= m.q || undefined} onClick={() => onChoisir(i)}>{faits >= m.q && <Check aria-label="Monté" />}{m.nom || 'Module'}{m.q > 1 && <small>{faits} sur {m.q}</small>}</button>;
  })}</div>;
}
/** Un objet fait de modules se compte ici, module par module. Une pièce simple garde le compte de sa fiche. */
function CompteModules({ fiche, coches, module, prenom, inactif }: { fiche: Fiche; coches: Coches; module: number; prenom: string | null; inactif: boolean }) {
  const q = fiche.modules[module]?.q ?? 0; if (!estEnModules(fiche) || q < 1) return null;
  const vus = coches.lire(); const faits = modulesMontes(fiche, module, vus); const plus = cleModuleSuivante(fiche, module, vus, 1); const moins = cleModuleSuivante(fiche, module, vus, -1);
  if (q === 1) return <Button variant={faits ? 'default' : 'outline'} className="ae-fm-monte" aria-pressed={faits > 0} disabled={inactif} onClick={() => { const cle = plus ?? moins; if (cle) coches.toucher(cle, prenom); }}><Check />{faits ? 'Monté' : 'C’est monté'}</Button>;
  return <div className="ae-fm-montes" role="group" aria-label="Modules montés"><Button variant="outline" size="icon" aria-label="Un de moins" disabled={inactif || !moins} onClick={() => { if (moins) coches.toucher(moins, prenom); }}><Minus /></Button><p aria-live="polite">Montés <b>{faits} sur {q}</b></p><Button variant="outline" size="icon" aria-label="Un de plus" disabled={inactif || !plus} onClick={() => { if (plus) coches.toucher(plus, prenom); }}><Plus /></Button></div>;
}
function CeQuiTient({ fiche, lignes, court }: { fiche: Fiche; lignes: ModuleFiche['S'][number]['T']; court?: boolean }) {
  return <>{lignes.map(t => <p key={t.k + t.n} className="ae-fm-tenue" data-manque={(t.k === 'x' || t.k === 'c') && !fiche.fixation ? true : undefined}><b><i style={{ background: aspectTenue(t.k, fiche).couleur }} />{francais(t.n)}</b>{!court && <span>{francais(t.x)}</span>}</p>)}</>;
}

/** La voix française de l'appareil, si elle existe. Rien ne part sur le réseau : on écarte les voix distantes. */
function useVoix(): { possible: boolean; parle: boolean; dire: (t: string) => void; taire: () => void } {
  const [voix, setVoix] = useState<SpeechSynthesisVoice | null>(null); const [parle, setParle] = useState(false);
  useEffect(() => {
    const s = typeof window !== 'undefined' ? window.speechSynthesis : undefined; if (!s) return;
    const lire = () => { const L = s.getVoices().filter(v => /^fr/i.test(v.lang)); setVoix(L.find(v => v.localService) ?? null); };
    lire(); s.addEventListener?.('voiceschanged', lire); return () => { s.removeEventListener?.('voiceschanged', lire); s.cancel(); };
  }, []);
  const taire = () => { window.speechSynthesis?.cancel(); setParle(false); };
  return { possible: voix !== null, parle, taire, dire: t => { if (!voix) return; taire(); const m = new SpeechSynthesisUtterance(t); m.voice = voix; m.lang = voix.lang; m.rate = 0.95; m.onend = () => setParle(false); m.onerror = () => setParle(false); setParle(true); window.speechSynthesis.speak(m); } };
}

/** L'écran ne s'éteint pas pendant qu'on suit le montage, les mains prises. Sans cette possibilité, rien ne change. */
function useEcranAllume() {
  useEffect(() => {
    let fini = false; let verrou: { release: () => Promise<void> } | undefined;
    const prendre = () => { if (fini || document.visibilityState !== 'visible') return; navigator.wakeLock?.request('screen').then(v => { if (fini) void v.release(); else verrou = v; }).catch(() => undefined); };
    prendre(); document.addEventListener('visibilitychange', prendre);
    return () => { fini = true; document.removeEventListener('visibilitychange', prendre); void verrou?.release().catch(() => undefined); };
  }, []);
}

function Monter({ fiche, coches, position, onPosition, prenom, inactif, onProbleme }: { fiche: Fiche; coches: Coches; position: PositionFiche; onPosition: (p: PositionFiche) => void; prenom: string | null; inactif: boolean; onProbleme: (note: string) => void }) {
  useEcranAllume();
  const hote = useRef<HTMLDivElement>(null); const scene = useRef<SceneMontage | null>(null); const [etat, setEtat] = useState<'attente' | 'prete' | 'sans'>('attente'); const [travers, setTravers] = useState(false); const [lecture, setLecture] = useState(false); const [touche, setTouche] = useState<PieceReunir | null>(null);
  const m = fiche.modules[position.module] ?? fiche.modules[0]; const n = Math.min(position.etape, m.S.length - 1); const e = m.S[n]; const dernier = n === m.S.length - 1; const voix = useVoix(); const minuteur = useRef<number>(0); const montree = useRef<string>(''); const suite = useRef<() => void>(() => undefined);
  const arreter = () => { window.clearTimeout(minuteur.current); setLecture(false); voix.taire(); };
  const aller = (etape: number) => { setTouche(null); onPosition({ module: position.module, etape }); };
  useEffect(() => {
    let parti = false; const boite = hote.current; if (!boite) return;
    import('@/lib/fabrication/scene-montage').then(({ creerSceneMontage }) => {
      if (parti) return; const s = creerSceneMontage(boite, fiche, { calme: moinsDeMouvement(), toucher: r => setTouche(r ? (fiche.reunir.pieces.find(p => p.r === r) ?? null) : null) });
      scene.current = s; montree.current = ''; setEtat(s ? 'prete' : 'sans');
    }).catch(() => { if (!parti) setEtat('sans'); });
    return () => { parti = true; window.clearTimeout(minuteur.current); scene.current?.detruire(); scene.current = null; };
  }, [fiche]);
  // Après chaque étape jouée en continu, un temps pour lire, puis la suivante.
  suite.current = () => { if (!lecture) return; window.clearTimeout(minuteur.current); minuteur.current = window.setTimeout(() => { if (dernier) setLecture(false); else aller(n + 1); }, PAUSE_ETAPE_MS); };
  useEffect(() => {
    const s = scene.current; if (etat !== 'prete' || !s) return; const cle = `${position.module}-${n}`; if (montree.current === cle && !lecture) return; const avant = montree.current; if (!avant.startsWith(`${position.module}-`)) s.charger(m);
    montree.current = cle; s.etape(n, { vite: avant === '' || avant === `${position.module}-${n + 1}`, fini: () => suite.current() });
  }, [etat, position.module, n, lecture]);
  useEffect(() => { scene.current?.voirATravers(travers); }, [travers, etat, n]);
  useEffect(() => { if (lecture && etat === 'sans') suite.current(); }, [lecture, etat, n]);
  const pieces = piecesDeLEtape(fiche, m, e);
  const jouer = () => { if (lecture) { arreter(); scene.current?.arreter(); scene.current?.etape(n, { vite: true }); return; } voix.taire(); if (dernier) { montree.current = `${position.module}-`; aller(0); } else montree.current = `${position.module}-`; setLecture(true); };
  return <div className="ae-fm-monter">
    <div className="ae-fm-vue">
      <div className="ae-fm-scene" ref={hote} />
      {etat === 'attente' && <Loader2 className="ae-fm-attente animate-spin" aria-label="Chargement du montage" />}
      {etat === 'sans' && <p className="ae-empty">Cet appareil n’affiche pas la 3D. Les étapes se lisent à côté.</p>}
      {etat === 'prete' && <><Button variant="outline" className="ae-fm-travers" aria-pressed={travers} onClick={() => setTravers(v => !v)}><Eye />Voir à travers</Button>
        {touche && <p className="ae-fm-touche" role="status"><Repere>{touche.r}</Repere> {touche.n}<small>{cotes(touche)}</small></p>}
        <ul className="ae-fm-legende">{pieces.length > 0 && <li><i style={{ background: '#f0803c' }} />Ce que tu ajoutes</li>}{[...new Map(e.T.map(t => aspectTenue(t.k, fiche)).map(a => [a.mot, a])).values()].map(a => <li key={a.mot}><i data-rond style={{ background: a.couleur }} />{a.mot}</li>)}</ul></>}
    </div>
    <div className="ae-fm-etape">
      <ChoixModule fiche={fiche} coches={coches} choisi={position.module} onChoisir={i => { arreter(); setTouche(null); onPosition({ module: i, etape: 0 }); }} />
      <div className="ae-fm-dit" aria-live="polite">
        <p className="ae-fm-numero">Étape {n + 1} sur {m.S.length}</p><h3>{francais(e.t)}</h3>
        {e.dit ? <p>{francais(e.dit)}</p> : pieces.length > 0 ? <><h4>Tu prends</h4>{pieces.map(p => <div key={p.r} className="ae-fm-prend"><FormePiece piece={p} fiche={fiche} largeur={46} /><span><b><Repere>{p.r}</Repere> {p.n}</b><small>{cotes(p)}</small></span><b>× {p.ici}</b></div>)}</> : e.kg ? <p>L’ensemble pèse environ {e.kg}&nbsp;kg&nbsp;: à plusieurs.</p> : null}
        <CeQuiTient fiche={fiche} lignes={e.T} />
        {e.dg !== undefined && <p className="ae-fm-tenue" data-k="controle"><b>Contrôle</b><span>Mesure les deux diagonales. {e.dg.toLocaleString('fr-FR')}&nbsp;mm dans les deux sens&nbsp;: c’est d’équerre.</span></p>}
        {dernier && <p className="ae-fm-tenue" data-k="fini"><b>Dernière étape</b><span>Compare avec le plan.{estEnModules(fiche) ? '' : ' Puis termine la pièce.'}</span></p>}
        <div className="ae-fm-aides">{voix.possible && <Button variant="outline" onClick={() => (voix.parle ? voix.taire() : voix.dire(texteALire(fiche, m, n)))}>{voix.parle ? <VolumeX /> : <Volume2 />}{voix.parle ? 'Arrêter la voix' : 'Lire à voix haute'}</Button>}<Button variant="outline" disabled={inactif} onClick={() => { arreter(); onProbleme(phraseEtape(m, n)); }}><AlertTriangle />Un problème ici</Button></div>
      </div>
      {dernier && <CompteModules fiche={fiche} coches={coches} module={position.module} prenom={prenom} inactif={inactif} />}
      <ol className="ae-fm-points" aria-label="Étapes">{m.S.map((s, i) => <li key={`${i}-${s.n}`}><button type="button" aria-label={`Étape ${i + 1}`} aria-current={i === n ? 'step' : undefined} data-vue={i < n || undefined} onClick={() => { arreter(); aller(i); }} /></li>)}</ol>
      <div className="ae-fm-nav"><Button variant="outline" size="icon" aria-label="Étape précédente" disabled={n === 0} onClick={() => { arreter(); aller(n - 1); }}><ChevronLeft /></Button><Button className="ae-fm-jouer" onClick={jouer}>{lecture ? <Pause /> : dernier ? <RotateCcw /> : <Play />}{lecture ? 'Pause' : dernier ? 'Rejouer' : 'Jouer'}</Button><Button variant="outline" size="icon" aria-label="Étape suivante" disabled={dernier} onClick={() => { arreter(); aller(n + 1); }}><ChevronRight /></Button></div>
    </div>
  </div>;
}

function Guide({ fiche, coches, position, onPosition, onMontrer }: { fiche: Fiche; coches: Coches; position: PositionFiche; onPosition: (p: PositionFiche) => void; onMontrer: (p: PositionFiche) => void }) {
  useEcranAllume();
  const m = fiche.modules[position.module] ?? fiche.modules[0]; const [images, setImages] = useState<Record<number, string>>({}); const [sans, setSans] = useState(false); const atelier = useRef<HTMLDivElement>(null);
  // Une image à la fois, dans une boîte cachée : l'écran reste libre.
  useEffect(() => {
    let parti = false; let s: SceneMontage | null = null; let t = 0; setImages({}); const boite = atelier.current; if (!boite) return;
    import('@/lib/fabrication/scene-montage').then(({ creerSceneMontage }) => {
      if (parti) return; s = creerSceneMontage(boite, fiche, { calme: true }); if (!s) { setSans(true); return; }
      const une = (i: number) => { if (parti || !s) return; if (i >= m.S.length) { s.detruire(); s = null; return; } const d = s.image(m, i, 640, 480); setImages(x => ({ ...x, [i]: d })); t = window.setTimeout(() => une(i + 1), 30); }; t = window.setTimeout(() => une(0), 30);
    }).catch(() => { if (!parti) setSans(true); });
    return () => { parti = true; window.clearTimeout(t); s?.detruire(); };
  }, [fiche, m]);
  return <div className="ae-fm-page">
    <div className="ae-fm-cachee" ref={atelier} aria-hidden="true" />
    <ChoixModule fiche={fiche} coches={coches} choisi={position.module} onChoisir={i => onPosition({ module: i, etape: 0 })} />
    <p className="ae-fm-aide">{sans ? 'Cet appareil n’affiche pas la 3D. Les étapes restent à lire.' : 'Touche une image pour la voir bouger.'}</p>
    <ol className="ae-fm-guide">{m.S.map((e, i) => <li key={`${i}-${e.n}`}><button type="button" onClick={() => onMontrer({ module: position.module, etape: i })}>
      {!sans && (images[i] ? <img src={images[i]} alt="" /> : <span className="ae-fm-image"><Loader2 className="animate-spin" aria-hidden="true" /></span>)}
      <span className="ae-fm-sous"><b>{i + 1}. {francais(e.t)}</b><span>{piecesDeLEtape(fiche, m, e).map(p => <Repere key={p.r}>{p.ici > 1 ? `${p.r} × ${p.ici}` : p.r}</Repere>)}</span><CeQuiTient fiche={fiche} lignes={e.T} court />{e.dg !== undefined && <small>Diagonales égales&nbsp;: {e.dg.toLocaleString('fr-FR')}&nbsp;mm</small>}</span>
    </button></li>)}</ol>
  </div>;
}

/** Les trois onglets d'une pièce qui a une fiche de montage. À remonter (`key`) quand la fiche est remplacée. Sans fiche, rien de tout cela n'est chargé. */
export function FicheMontage({ fiche, etat, decoupe = null, onglet, position, onPosition, onMontrer, prenom, inactif, onCocher, onToutDecocher, onProbleme }: {
  fiche: Fiche; etat: EtatFiche; /** Ce que le Numérique a déjà découpé, si un plan de débit existe. */ decoupe?: Decoupe | null; onglet: OngletFiche; position: PositionFiche; onPosition: (p: PositionFiche) => void; onMontrer: (p: PositionFiche) => void; prenom: string | null; inactif: boolean;
  onCocher: (cle: string, coche: boolean) => Promise<GesteCoche | null>; onToutDecocher: () => void; onProbleme: (note: string) => void;
}) {
  const [, redessiner] = useReducer((n: number) => n + 1, 0); const envoyer = useRef(onCocher); envoyer.current = onCocher;
  const [coches] = useState(() => creerCoches(etat.coches, (cle, coche) => envoyer.current(cle, coche), redessiner));
  useEffect(() => { coches.relire(etat.coches); }, [coches, etat.coches]);
  if (onglet === 'reunir') return <Reunir fiche={fiche} coches={coches} decoupe={decoupe} prenom={prenom} inactif={inactif} onToutDecocher={onToutDecocher} onMonter={() => onMontrer(position)} />;
  if (onglet === 'guide') return <Guide fiche={fiche} coches={coches} position={position} onPosition={onPosition} onMontrer={onMontrer} />;
  return <Monter fiche={fiche} coches={coches} position={position} onPosition={onPosition} prenom={prenom} inactif={inactif} onProbleme={onProbleme} />;
}
