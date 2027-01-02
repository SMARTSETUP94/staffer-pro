import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Check, ListTree, Maximize2, Minus, Plus, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { pluriel, sortirPleinEcran } from '@/lib/fabrication/fiche-montage';
import {
  avance, couleurUsinage, encombrement, faitsDuPanneau, lettresDeLaPiece, NOM_MACHINE, nomUsinage, panneauxDuPlan, poser, sortDuPanneau,
  type Faits, type FicheDebit, type LotDebit, type OngletDebit, type PanneauDebit, type PanneauPlace, type PieceDebit,
} from '@/lib/fabrication/fiche-debit';
import type { DebitOuvert } from './useFichesMetier';

const nf = (v: number) => (Math.round(v * 10) / 10).toLocaleString('fr-FR').replace(/\s/g, '\u202f');
const r1 = (v: number) => Math.round(v * 10) / 10;
const TRAIT = '#4a3b2c'; const BOIS = '#f7e7cc'; const GRIS = '#f1f1ef'; const TRAIT_GRIS = '#a9a6a2'; const FOND = '#e3e7ea';
const nomMatiere = (f: FicheDebit, l: LotDebit) => `${f.matieres[l.k]?.n ?? ''}${l.e > 0 ? ` ${nf(l.e)} mm` : ''}`;

/** Une vignette : l'encombrement des pièces suffit à reconnaître un panneau. */
const Vignette = memo(function Vignette({ fiche, lot, p, lettres }: { fiche: FicheDebit; lot: LotDebit; p: PanneauDebit; lettres: ReadonlySet<string> }) {
  const [W, H] = lot.F;
  return <svg viewBox={`-10 -10 ${W + 20} ${H + 20}`} aria-hidden="true"><rect width={W} height={H} fill={FOND} stroke="#7d8890" strokeWidth={14} />
    {p.pl.map((q, i) => { const g = fiche.pieces[q[0]]; if (!g) return null; const b = encombrement(g, q); return <rect key={i} x={b.x} y={H - b.y - b.h} width={b.w} height={b.h} fill={lettres.size === 0 || lettres.has(g.o) ? '#e9c48f' : GRIS} stroke={TRAIT} strokeWidth={10} />; })}</svg>;
});

/** Le panneau tel qu'il part à la machine : origine en bas à gauche, pièces, usinages en couleur, chutes à garder. */
const Dessin = memo(function Dessin({ fiche, lot, p, lettres, choisie }: { fiche: FicheDebit; lot: LotDebit; p: PanneauDebit; lettres: ReadonlySet<string>; choisie: string | null }) {
  const [W, H] = lot.F; const pt = (a: readonly [number, number]) => `${r1(a[0])},${r1(H - a[1])}`;
  return <><rect width={W} height={H} fill={FOND} stroke="#7d8890" strokeWidth={5} />
    {p.pl.map((q, i) => {
      const g = fiche.pieces[q[0]]; if (!g) return null; const sien = lettres.size === 0 || lettres.has(g.o); const b = encombrement(g, q); const place = (c: readonly (readonly [number, number])[]) => c.map(a => pt(poser(g, q, a[0], a[1]))).join(' ');
      const cx = b.x + b.w / 2; const cy = H - b.y - b.h / 2; const etroit = Math.min(b.w, b.h); const debout = b.h > b.w * 1.15; const long = debout ? b.h : b.w; const f = Math.min(118, etroit * 0.62, long / (q[0].length * 0.72)); const mesures = `${nf(g.w)} × ${nf(g.h)}`; const f2 = Math.min(66, etroit * 0.2, long / (mesures.length * 0.62)); const deux = f2 >= 15 && etroit > 130;
      return <g key={i} data-repere={q[0]}>
        <polygon points={place(g.g)} fill={choisie === q[0] ? '#ffb27d' : sien ? BOIS : GRIS} stroke={sien ? TRAIT : TRAIT_GRIS} strokeWidth={choisie === q[0] ? 7 : 4} />
        {(g.t ?? []).map((t, k) => <polygon key={k} points={place(t)} fill={FOND} stroke={sien ? TRAIT : TRAIT_GRIS} strokeWidth={4} />)}
        {g.u.map((u, k) => { const c = sien ? couleurUsinage(u.c) : '#c3c0bb'; if ('P' in u) return <polygon key={k} points={place(u.P)} fill={c} fillOpacity={0.22} stroke={c} strokeWidth={2.5} />; const a = poser(g, q, u.x, u.y); return <circle key={k} cx={r1(a[0])} cy={r1(H - a[1])} r={Math.max(u.d / 2, 5)} fill={c} />; })}
        {f > 9 && <g transform={debout ? `rotate(-90 ${cx} ${cy})` : undefined} textAnchor="middle" fill={sien ? '#1d1a24' : '#8b8790'} paintOrder="stroke" stroke="#fff" strokeLinejoin="round">
          <text x={cx} y={cy + f * 0.35 - (deux ? f2 * 0.6 : 0)} fontSize={f} fontWeight={800} strokeWidth={f * 0.16}>{q[0]}</text>
          {deux && <text x={cx} y={cy + f * 0.35 + f2 * 0.95} fontSize={f2} fontWeight={600} strokeWidth={f2 * 0.16}>{mesures}</text>}</g>}
      </g>;
    })}
    {p.ch.map((c, i) => { const f = Math.min(58, c[3] * 0.3, c[2] / 9); return <g key={`c${i}`}><rect x={c[0]} y={H - c[1] - c[3]} width={c[2]} height={c[3]} fill="none" stroke="#237a4b" strokeWidth={5} strokeDasharray="22 14" />{f > 12 && <text x={c[0] + c[2] / 2} y={H - c[1] - c[3] / 2 + f * 0.35} textAnchor="middle" fontSize={f} fontWeight={650} fill="#17603a">Chute {nf(c[2])} × {nf(c[3])}</text>}</g>; })}
    <path d={`M0 ${H - 26}L26 ${H}L0 ${H + 26}L-26 ${H}z`} fill="#d65f1e" />
    <g fontSize={58} fontWeight={650} fill="#4b4554" textAnchor="middle"><text x={W / 2} y={H + 80}>{nf(W)} mm</text><text transform={`translate(-38 ${H / 2}) rotate(-90)`}>{nf(H)} mm</text></g></>;
});

/** Glisser d'un doigt, écarter de deux, toucher une pièce. Le zoom ne redessine pas : il déplace le cadre. */
function Vue({ fiche, place, lettres, choisie, onToucher }: { fiche: FicheDebit; place: PanneauPlace; lettres: ReadonlySet<string>; choisie: string | null; onToucher: (r: string | null) => void }) {
  const { lot, p } = place; const svg = useRef<SVGSVGElement>(null); const toucher = useRef(onToucher); toucher.current = onToucher; const geste = useRef<{ zoom: (k: number) => void; tout: () => void } | null>(null);
  const cadre = useMemo<[number, number, number, number]>(() => { const m = 104; return [-m, -m * 0.4, lot.F[0] + m * 1.4, lot.F[1] + m * 1.4]; }, [lot]);
  useEffect(() => {
    const s = svg.current; if (!s) return; const b = cadre; let v: [number, number, number, number] = [...b]; const doigts = new Map<number, [number, number]>(); let ecart = 0; let bouge = 0;
    const borner = () => { const z = Math.min(Math.max(v[2], b[2] / 14), b[2] * 1.3); const k = z / v[2]; v = [v[0], v[1], v[2] * k, v[3] * k]; v[0] = Math.max(-v[2] * 0.6, Math.min(lot.F[0] - v[2] * 0.4, v[0])); v[1] = Math.max(-v[3] * 0.6, Math.min(lot.F[1] - v[3] * 0.4, v[1])); s.setAttribute('viewBox', v.join(' ')); };
    const echelle = () => { const r = s.getBoundingClientRect(); return Math.max(v[2] / Math.max(1, r.width), v[3] / Math.max(1, r.height)); };
    const zoomer = (k: number, x: number, y: number) => { const r = s.getBoundingClientRect(); const e = echelle(); const cx = v[0] + v[2] / 2 + (x - r.left - r.width / 2) * e; const cy = v[1] + v[3] / 2 + (y - r.top - r.height / 2) * e; v = [cx - (cx - v[0]) * k, cy - (cy - v[1]) * k, v[2] * k, v[3] * k]; borner(); };
    geste.current = { zoom: k => { const r = s.getBoundingClientRect(); zoomer(k, r.left + r.width / 2, r.top + r.height / 2); }, tout: () => { v = [...b]; borner(); } }; borner();
    const bas = (e: PointerEvent) => { s.setPointerCapture(e.pointerId); doigts.set(e.pointerId, [e.clientX, e.clientY]); bouge = doigts.size > 1 ? 99 : 0; ecart = 0; };
    const mouvement = (e: PointerEvent) => {
      const q = doigts.get(e.pointerId); if (!q) return; const dx = e.clientX - q[0]; const dy = e.clientY - q[1]; bouge += Math.abs(dx) + Math.abs(dy); doigts.set(e.pointerId, [e.clientX, e.clientY]);
      if (doigts.size === 1 && bouge > 6) { const k = echelle(); v = [v[0] - dx * k, v[1] - dy * k, v[2], v[3]]; borner(); } else if (doigts.size === 2) { const [a, c] = [...doigts.values()] as [[number, number], [number, number]]; const d = Math.hypot(a[0] - c[0], a[1] - c[1]); if (ecart && d) zoomer(ecart / d, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2); ecart = d; }
    };
    const haut = (e: PointerEvent) => { if (doigts.size === 1 && bouge < 7 && e.type === 'pointerup') { const t = document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest('g[data-repere]')).find(Boolean); toucher.current(t?.getAttribute('data-repere') ?? null); } doigts.delete(e.pointerId); ecart = 0; };
    const molette = (e: WheelEvent) => { e.preventDefault(); zoomer(Math.exp(e.deltaY * 0.0016), e.clientX, e.clientY); };
    s.addEventListener('pointerdown', bas); s.addEventListener('pointermove', mouvement); s.addEventListener('pointerup', haut); s.addEventListener('pointercancel', haut); s.addEventListener('wheel', molette, { passive: false });
    return () => { geste.current = null; s.removeEventListener('pointerdown', bas); s.removeEventListener('pointermove', mouvement); s.removeEventListener('pointerup', haut); s.removeEventListener('pointercancel', haut); s.removeEventListener('wheel', molette); };
  }, [cadre, lot, p.cle]);
  const couches = useMemo(() => [...new Set(sortDuPanneau(fiche, p).flatMap(x => x.piece.u.map(u => u.c)))], [fiche, p]);
  return <div className="ae-db-vue" style={{ '--forme': lot.F[1] / lot.F[0] } as CSSProperties}>
    <div className="ae-db-toile"><svg ref={svg} role="img" aria-label={`Panneau ${place.numero}, ${nomMatiere(fiche, lot)} : ${pluriel(p.pl.length, 'pièce', 'pièces')}`} viewBox={cadre.join(' ')}><Dessin fiche={fiche} lot={lot} p={p} lettres={lettres} choisie={choisie} /></svg></div>
    <div className="ae-db-zoom"><Button variant="outline" size="icon" aria-label="Agrandir" onClick={() => geste.current?.zoom(0.7)}><ZoomIn /></Button><Button variant="outline" size="icon" aria-label="Réduire" onClick={() => geste.current?.zoom(1.43)}><ZoomOut /></Button><Button variant="outline" size="icon" aria-label="Voir tout le panneau" onClick={() => geste.current?.tout()}><Maximize2 /></Button></div>
    {couches.length > 0 && <ul className="ae-fm-legende">{couches.map(c => <li key={c}><i style={{ background: couleurUsinage(c) }} />{nomUsinage(c).replace(' de profondeur', '')}</li>)}</ul>}
  </div>;
}

/** Le plan coté d'une pièce, vu de la face usinée. */
function PlanCote({ r, g }: { r: string; g: PieceDebit }) {
  const m = Math.max(g.w, g.h) * 0.13; const H = g.h; const f = m * 0.34; const pt = (c: readonly (readonly [number, number])[]) => c.map(a => `${r1(a[0])},${r1(H - a[1])}`).join(' ');
  return <svg className="ae-db-cote" viewBox={[-m * 0.9, -m * 0.25, g.w + m * 1.15, H + m * 1.05].map(r1).join(' ')} role="img" aria-label={`Plan de la pièce ${r}`}>
    <polygon points={pt(g.g)} fill={BOIS} stroke={TRAIT} strokeWidth={f * 0.09} />{(g.t ?? []).map((t, k) => <polygon key={k} points={pt(t)} fill="#fff" stroke={TRAIT} strokeWidth={f * 0.09} />)}
    {g.u.map((u, k) => { const c = couleurUsinage(u.c); return 'P' in u ? <polygon key={k} points={pt(u.P)} fill={c} fillOpacity={0.25} stroke={c} strokeWidth={f * 0.06} /> : <circle key={k} cx={u.x} cy={H - u.y} r={Math.max(u.d / 2, f * 0.16)} fill={c} />; })}
    <path d={`M0 ${H + m * 0.25}H${g.w}M0 ${H + m * 0.15}v${m * 0.2}M${g.w} ${H + m * 0.15}v${m * 0.2}M${-m * 0.25} 0V${H}M${-m * 0.35} 0h${m * 0.2}M${-m * 0.35} ${H}h${m * 0.2}`} stroke="#1d1a24" strokeWidth={f * 0.07} fill="none" />
    <g fontSize={f} fontWeight={700} fill="#1d1a24" textAnchor="middle"><text x={g.w / 2} y={H + m * 0.65}>{nf(g.w)}</text><text transform={`translate(${-m * 0.42} ${H / 2}) rotate(-90)`}>{nf(H)}</text></g>
    <path d={`M0 ${H - f * 0.3}L${f * 0.3} ${H}L0 ${H + f * 0.3}L${-f * 0.3} ${H}z`} fill="#d65f1e" /></svg>;
}
function FichePiece({ fiche, r, onFermer }: { fiche: FicheDebit; r: string | null; onFermer: () => void }) {
  const g = r ? fiche.pieces[r] : undefined; const us = new Map<string, number>(); g?.u.forEach(u => us.set(u.c, (us.get(u.c) ?? 0) + 1));
  return <Dialog open={Boolean(g)} onOpenChange={o => { if (!o) onFermer(); }}>{g && r && <DialogContent className="ae-db-fiche max-w-2xl"><DialogHeader><DialogTitle className="text-2xl"><span className="ae-fm-repere">{r}</span> {g.n}</DialogTitle></DialogHeader>
    <p>{fiche.objets[g.o]?.nom}. {nf(g.w)} × {nf(g.h)} mm, {pluriel(g.q, 'pièce', 'pièces')} en tout.</p><PlanCote r={r} g={g} />
    {us.size > 0 ? <ul className="ae-db-usinages">{[...us].map(([c, n]) => <li key={c}><i style={{ background: couleurUsinage(c) }} />{nomUsinage(c)}{n > 1 ? ` : ${n}` : ''}</li>)}</ul> : <p>Contour seul, aucun usinage.</p>}
    <p className="ae-db-note">Vue de la face usinée. Le losange orange est l’origine.</p><Button className="h-14 text-lg" onClick={onFermer}>Fermer</Button></DialogContent>}</Dialog>;
}
function CeQuiEnSort({ fiche, place, lettres, ouvert, onFermer, onPiece }: { fiche: FicheDebit; place: PanneauPlace; lettres: ReadonlySet<string>; ouvert: boolean; onFermer: () => void; onPiece: (r: string) => void }) {
  return <Dialog open={ouvert} onOpenChange={o => { if (!o) onFermer(); }}><DialogContent className="ae-db-fiche max-w-2xl"><DialogHeader><DialogTitle className="text-2xl">Ce qui sort du panneau {place.numero}</DialogTitle></DialogHeader>
    <div className="ae-db-sort">{sortDuPanneau(fiche, place.p).map(x => <button key={x.r} type="button" onClick={() => onPiece(x.r)} data-autre={(lettres.size > 0 && !lettres.has(x.piece.o)) || undefined}><span><b><span className="ae-fm-repere">{x.r}</span> {x.piece.n}</b><small>{nf(x.piece.w)} × {nf(x.piece.h)} mm{lettres.size > 0 && !lettres.has(x.piece.o) ? `. ${fiche.objets[x.piece.o]?.nom ?? ''}` : ''}</small></span><b>× {x.ici}</b></button>)}</div>
    {place.p.ch.length > 0 && <p className="ae-db-note">À garder : {place.p.ch.map(c => `${nf(c[2])} × ${nf(c[3])} mm`).join(' ; ')}.</p>}<Button className="h-14 text-lg" onClick={onFermer}>Fermer</Button></DialogContent></Dialog>;
}

function Matiere({ fiche, faits, lettres, onLot }: { fiche: FicheDebit; faits: Faits; lettres: ReadonlySet<string>; onLot: (l: LotDebit) => void }) {
  return <div className="ae-fm-page"><section className="ae-fm-bloc ae-db-matiere"><h3>Panneaux à sortir du stock</h3><p>Pour tout le chantier : les objets sont découpés ensemble, c’est ce qui part à la machine.</p>
    <table><thead><tr><th>Matière</th><th>Format</th><th data-n>À sortir</th><th data-n>Découpés</th><th data-n>Utilisé</th></tr></thead><tbody>{fiche.lots.map((l, i) => { const a = avance(l.pan.map(p => ({ p })), faits); const touche = lettres.size ? panneauxDuPlan(fiche, lettres).filter(x => x.lot === l && x.sien).reduce((n, x) => n + x.p.n, 0) : 0;
      return <tr key={i} data-sien={touche > 0 || undefined}><td><button type="button" onClick={() => onLot(l)}><b>{nomMatiere(fiche, l)}</b><small>{NOM_MACHINE[l.m]}{touche > 0 ? `. Cet objet en touche ${touche}` : ''}</small></button></td><td>{nf(l.F[0])} × {nf(l.F[1])}</td><td data-n><b>{a.total}</b></td><td data-n data-fini={a.faits >= a.total || undefined}>{a.faits}</td><td data-n>{l.tx} %</td></tr>; })}</tbody></table></section></div>;
}

/** Les deux onglets du Numérique. Les panneaux de l'objet ouvert d'abord, ou tout le chantier. */
export function PlanDebit({ debit, fiche, piece, onglet, prenom, inactif, onVoirPlan }: { debit: DebitOuvert; fiche: FicheDebit; piece: string; onglet: OngletDebit; prenom: string | null; inactif: boolean; onVoirPlan: () => void }) {
  const lettres = useMemo(() => lettresDeLaPiece(fiche, piece), [fiche, piece]); const tous = useMemo(() => panneauxDuPlan(fiche, lettres), [fiche, lettres]); const siens = useMemo(() => tous.filter(x => x.sien), [tous]);
  const [tout, setTout] = useState(false); const [choisie, setChoisie] = useState<string | null>(null); const [vue, setVue] = useState<string | null>(null); const [sort, setSort] = useState(false); const bande = useRef<HTMLDivElement>(null);
  const entier = tout || siens.length === 0; const liste = entier ? tous : siens; const montrees = entier ? new Set<string>() : lettres;
  // Le panneau ouvert ; sinon le premier qui reste à découper.
  const place = liste.find(x => x.p.cle === debit.panneau) ?? liste.find(x => faitsDuPanneau(x.p, debit.faits) < x.p.n) ?? liste[0]; const a = avance(liste, debit.faits);
  useEffect(() => { bande.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [place?.p.cle, entier, onglet]);
  useEffect(() => { setChoisie(null); }, [place?.p.cle]);
  if (!place) return <p className="ae-empty">Aucun panneau dans ce plan.</p>;
  if (onglet === 'matiere') return <Matiere fiche={fiche} faits={debit.faits} lettres={lettres} onLot={l => { setTout(true); const p = l.pan.find(x => faitsDuPanneau(x, debit.faits) < x.n) ?? l.pan[0]; if (p) debit.choisir(p.cle); onVoirPlan(); }} />;
  const { lot, p } = place; const n = faitsDuPanneau(p, debit.faits); const regler = (vers: number) => { debit.choisir(p.cle); debit.regler(p.cle, n, vers, prenom); }; const ouvrir = (r: string) => { sortirPleinEcran(); setSort(false); setChoisie(r); setVue(r); }; const qui = debit.par.get(p.cle);
  return <div className="ae-db">
    <div className="ae-db-liste" ref={bande}>
      <p className="ae-db-compte" role="status"><b>{a.faits} sur {a.total}</b> découpés</p>
      {siens.length > 0 && <div className="ae-db-quoi" role="group" aria-label="Panneaux montrés"><button type="button" aria-pressed={!entier} onClick={() => setTout(false)}>Cet objet</button><button type="button" aria-pressed={entier} onClick={() => setTout(true)}>Tout le chantier</button></div>}
      {siens.length === 0 && <p className="ae-db-note">Aucun panneau n’est relié à cette pièce : voici tout le chantier.</p>}
      <div className="ae-db-panneaux">{liste.map((x, i) => { const faits = faitsDuPanneau(x.p, debit.faits); const titre = i === 0 || liste[i - 1]?.lot !== x.lot; const suite = titre ? liste.filter(y => y.lot === x.lot).length : 0; return <div key={x.p.cle} className="ae-db-un">{titre && <h4 data-seul={suite === 1 || undefined} style={{ maxWidth: suite > 1 ? suite * 100 - 8 : undefined }}>{nomMatiere(fiche, x.lot)}</h4>}
        <button type="button" aria-current={x === place} data-fait={faits >= x.p.n || undefined} aria-label={`Panneau ${x.numero}, ${nomMatiere(fiche, x.lot)}${faits >= x.p.n ? ', découpé' : faits ? `, ${faits} sur ${x.p.n}` : ''}`} onClick={() => debit.choisir(x.p.cle)}><Vignette fiche={fiche} lot={x.lot} p={x.p} lettres={montrees} /><span>{x.numero}{x.p.n > 1 && <small>× {x.p.n}</small>}{faits >= x.p.n ? <Check aria-hidden="true" /> : faits > 0 && <em>{faits}</em>}</span></button></div>; })}</div>
    </div>
    <div className="ae-db-principal">
      <Vue fiche={fiche} place={place} lettres={montrees} choisie={choisie} onToucher={r => { if (r) ouvrir(r); else setChoisie(null); }} />
      <div className="ae-db-barre">
        <div className="ae-db-quel"><b>Panneau {place.numero}{lot.pan.length > 1 ? ` sur ${lot.pan.length}` : ''}</b><span>{nomMatiere(fiche, lot)}, {nf(lot.F[0])} × {nf(lot.F[1])} mm. {NOM_MACHINE[lot.m]}{fiche.matieres[lot.k]?.f ? ', fil dans la longueur' : ''}.</span>{p.f && <small>{p.f}</small>}</div>
        <div className="ae-db-gestes"><Button variant="outline" onClick={() => { sortirPleinEcran(); setSort(true); }}><ListTree />Ce qui en sort</Button>
          {p.n === 1 ? <Button className="ae-db-fait" data-fait={n > 0 || undefined} aria-pressed={n > 0} disabled={inactif} onClick={() => regler(n ? 0 : 1)}><Check />{n ? 'Découpé' : 'C’est découpé'}</Button>
            : <div className="ae-db-compteur" role="group" aria-label="Exemplaires découpés"><Button variant="outline" size="icon" aria-label="Un de moins" disabled={inactif || n === 0} onClick={() => regler(n - 1)}><Minus /></Button><p aria-live="polite" data-fini={n >= p.n || undefined}>Découpés <b>{n} sur {p.n}</b></p><Button variant="outline" size="icon" aria-label="Un de plus" disabled={inactif || n >= p.n} onClick={() => regler(n + 1)}><Plus /></Button></div>}</div>
        {n > 0 && qui && <small className="ae-db-par">{qui}</small>}
      </div>
    </div>
    <CeQuiEnSort fiche={fiche} place={place} lettres={montrees} ouvert={sort} onFermer={() => setSort(false)} onPiece={ouvrir} />
    <FichePiece fiche={fiche} r={vue} onFermer={() => setVue(null)} />
  </div>;
}
