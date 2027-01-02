import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Droplets, Loader2 } from 'lucide-react';
import { francais, pluriel, type FicheMontage } from '@/lib/fabrication/fiche-montage';
import { cleEtape, COULEUR_FACES, ecrireReference, litres, motFaces, nomTeinte, referenceDe, type EtatFinition, type FicheFinition, type OngletFinition, type Teinte } from '@/lib/fabrication/fiche-finition';
import type { Coches } from '@/lib/fabrication/fiche-coches';
import type { SceneMontage } from '@/lib/fabrication/scene-montage';
import { etapeAVerifier, phraseSechage } from '@/lib/carnet/regles';
import type { Ouverture } from '@/components/carnet/Carnet';
import { CarnetDeLaTeinte, EchantillonsDemandes, FicheDepuisTeinte } from './CarnetEcran';
import type { CarnetTablette } from './useCarnet';

const nf = (v: number) => (Math.round(v * 10) / 10).toLocaleString('fr-FR').replace(/\s/g, '\u202f');
const COUCHES = [1, 2, 3] as const; const RENDEMENTS = [6, 8, 10, 12] as const;
const Pastille = ({ couleur, taille }: { couleur: string; taille: number }) => <span className="ae-pe-pastille" style={{ width: taille, height: taille, background: couleur }} aria-hidden="true" />;

function UneTeinte({ t, etat, q, carnet, onOuvrir }: { t: Teinte; etat: EtatFinition; q: number; carnet: CarnetTablette | null; onOuvrir: (o: Ouverture, cle: string) => void }) {
  const r = referenceDe(t, etat.references);
  return <section className="ae-pe-teinte"><Pastille couleur={t.ecran} taille={132} /><div>
    <h3>{r ? r.texte : nomTeinte(t)}</h3>{r && t.demande && r.texte.toLowerCase() !== t.demande.toLowerCase() && <p>Demandé dans le décor : {t.demande}</p>}
    <p><b>{t.finition}</b>{t.aspect ? `. ${t.aspect}` : ''}</p><p>{nf(t.m2)} m² à couvrir pour cet objet{q > 1 ? `, ${q} exemplaires` : ''}</p>
    {r ? r.par && <p className="ae-pe-choisie"><Check aria-hidden="true" />Choisie par {r.par}</p> : <p className="ae-fm-avis" data-k="jaune"><AlertTriangle aria-hidden="true" />Le chef n’a pas encore choisi la référence.</p>}
    {carnet && <CarnetDeLaTeinte carnet={carnet} teinte={t} etat={etat} onOuvrir={onOuvrir} />}
  </div></section>;
}
/** Couches et rendement du pot : donnés à la main, jamais supposés. Rien ne part en base. */
function Combien({ etat, couches, rendement, onCouches, onRendement }: { etat: EtatFinition; couches: number | null; rendement: number | null; onCouches: (n: number) => void; onRendement: (n: number | null) => void }) {
  const [libre, setLibre] = useState('');
  return <section className="ae-fm-bloc"><h3>Combien en préparer</h3><p>Lis le rendement sur le pot, le calcul se fait seul.</p>
    <div className="ae-pe-reglage" role="group" aria-label="Couches"><span>Couches</span>{COUCHES.map(n => <button key={n} type="button" aria-pressed={couches === n} onClick={() => onCouches(n)}>{n}</button>)}</div>
    <div className="ae-pe-reglage" role="group" aria-label="Un litre couvre"><span>Un litre couvre</span>{RENDEMENTS.map(n => <button key={n} type="button" aria-pressed={rendement === n && !libre} onClick={() => { setLibre(''); onRendement(n); }}>{n} m²</button>)}<label>Autre<input type="text" inputMode="decimal" maxLength={4} value={libre} placeholder="m²" onChange={e => { const t = e.target.value; setLibre(t); const v = Number(t.replace(',', '.')); onRendement(t && v >= 1 && v <= 40 ? v : null); }} /></label></div>
    <div className="ae-pe-tableau"><table><thead><tr><th>Teinte du chantier</th><th>Finition</th><th data-n>Surface</th><th data-n>Litres</th><th data-n>Objets</th></tr></thead><tbody>{etat.chantier.map(t => { const r = etat.references.find(x => x.cle === t.cle); const l = litres(t.m2, couches, rendement); return <tr key={t.cle}><td><Pastille couleur={t.ecran} taille={28} />{r ? ecrireReference(r) : nomTeinte(t)}</td><td>{t.finition}</td><td data-n>{nf(t.m2)} m²</td><td data-n>{l === null ? '–' : <b>{nf(l)} L</b>}</td><td data-n>{t.objets}</td></tr>; })}</tbody></table></div>
    {couches && rendement ? <p className="ae-db-note">{pluriel(couches, 'couche', 'couches')}, {nf(rendement)} m² au litre, arrondi au demi-litre. Sans apprêt ni perte.</p> : null}</section>;
}
function Teintes({ fiche, etat, carnet, affaireId }: { fiche: FicheFinition; etat: EtatFinition; carnet: CarnetTablette | null; affaireId: string | null }) {
  const [couches, setCouches] = useState<number | null>(null); const [rendement, setRendement] = useState<number | null>(null); const aPeindre = fiche.teintes.filter(t => t.peinture); const autres = fiche.teintes.filter(t => !t.peinture);
  const [ouverte, setOuverte] = useState<{ o: Ouverture; cle: string }>({ o: { mode: 'liste' }, cle: '' }); const ouvrir = (o: Ouverture, cle: string) => setOuverte({ o, cle });
  if (carnet && ouverte.o.mode !== 'liste') return <div className="ae-fm-page"><FicheDepuisTeinte carnet={carnet} cle={ouverte.cle} affaireId={affaireId} ouverture={ouverte.o} setOuverture={o => setOuverte(x => ({ ...x, o }))} /></div>;
  return <div className="ae-fm-page">
    {carnet && <EchantillonsDemandes carnet={carnet} />}
    {aPeindre.length === 0 && <p className="ae-fm-avis" data-k="vert"><Check aria-hidden="true" />Rien à peindre sur cet objet.</p>}
    {aPeindre.map(t => <UneTeinte key={t.cle} t={t} etat={etat} q={fiche.objet.q} carnet={carnet} onOuvrir={ouvrir} />)}
    {aPeindre.length > 0 && <p className="ae-pe-trompe">La couleur de l’écran trompe, vérifie sur le nuancier.</p>}
    {autres.length > 0 && <section className="ae-fm-bloc"><h3>Pas pour la peinture</h3><ul className="ae-pe-autres">{autres.map(t => <li key={t.cle}><Pastille couleur={t.ecran} taille={26} />{t.finition}{t.demande ? `, ${t.demande}` : ''}</li>)}</ul></section>}
    {aPeindre.length > 0 && <Combien etat={etat} couches={couches} rendement={rendement} onCouches={setCouches} onRendement={setRendement} />}
  </div>;
}

/** Quelles faces, pièce par pièce. Avec une fiche de montage : le volume, peint ou par nombre de faces. */
function OuPeindre({ fiche, montage }: { fiche: FicheFinition; montage: FicheMontage | null }) {
  const hote = useRef<HTMLDivElement>(null); const scene = useRef<SceneMontage | null>(null); const [etat, setEtat] = useState<'attente' | 'prete' | 'sans'>(montage ? 'attente' : 'sans'); const [mode, setMode] = useState<'fini' | 'faces'>('fini'); const [ecart, setEcart] = useState(0); const [choisie, setChoisie] = useState<string | null>(null); const [module, setModule] = useState(0);
  const parRepere = useMemo(() => { const m = new Map<string, FicheFinition['pieces'][number]>(); for (const p of fiche.pieces) { const a = m.get(p.r); if (!a || p.faces > a.faces) m.set(p.r, p); } return m; }, [fiche]);
  useEffect(() => {
    let parti = false; const boite = hote.current; if (!boite || !montage) return;
    import('@/lib/fabrication/scene-montage').then(({ creerSceneMontage }) => { if (parti) return; const s = creerSceneMontage(boite, montage, { calme: true, toucher: r => setChoisie(r) }); scene.current = s; setEtat(s ? 'prete' : 'sans'); }).catch(() => { if (!parti) setEtat('sans'); });
    return () => { parti = true; scene.current?.detruire(); scene.current = null; };
  }, [montage]);
  const m = montage?.modules[module] ?? montage?.modules[0] ?? null;
  useEffect(() => {
    if (etat !== 'prete' || !m) return;
    scene.current?.exposer(m, r => { const p = parRepere.get(r); const t = p && p.t !== null ? fiche.teintes[p.t] : undefined; if (mode === 'faces') return COULEUR_FACES[t?.peinture ? (p?.faces ?? 0) : 0]; return t && p && p.faces > 0 ? t.ecran : null; }, ecart, choisie);
  }, [etat, m, mode, ecart, choisie, parRepere, fiche]);
  const touche = choisie ? parRepere.get(choisie) : undefined; const mot = (p: FicheFinition['pieces'][number]) => (p.t !== null && fiche.teintes[p.t]?.peinture ? motFaces(p.faces) : 'Non');
  return <div className="ae-fm-page ae-pe-ou">
    {montage && etat !== 'sans' && <><div className="ae-pe-vue"><div className="ae-fm-scene" ref={hote} />{etat === 'attente' && <Loader2 className="ae-fm-attente animate-spin" aria-label="Chargement de l’objet" />}
      <div className="ae-db-quoi ae-pe-mode" role="group" aria-label="Couleurs"><button type="button" aria-pressed={mode === 'fini'} onClick={() => setMode('fini')}>Une fois peint</button><button type="button" aria-pressed={mode === 'faces'} onClick={() => setMode('faces')}>Faces à peindre</button></div>
      {touche && <p className="ae-fm-touche" role="status"><span className="ae-fm-repere">{touche.r}</span> {touche.n}<small>{mot(touche)}</small></p>}
      {mode === 'faces' && <ul className="ae-fm-legende"><li><i style={{ background: COULEUR_FACES[2] }} />2 faces</li><li><i style={{ background: COULEUR_FACES[1] }} />1 face</li><li><i style={{ background: COULEUR_FACES[0] }} />Rien</li></ul>}</div>
      <label className="ae-pe-ecart">Assemblé<input type="range" min={0} max={100} value={Math.round(ecart * 100)} aria-label="Écarter les pièces" onChange={e => setEcart(Number(e.target.value) / 100)} />Écarté</label>
      {montage.modules.length > 1 && <div className="ae-fm-modules" role="group" aria-label="Module">{montage.modules.map((x, i) => <button key={`${x.nom}-${i}`} type="button" aria-pressed={i === module} onClick={() => { setChoisie(null); setModule(i); }}>{x.nom || 'Module'}</button>)}</div>}</>}
    {montage && etat === 'sans' && <p className="ae-db-note">Cet appareil n’affiche pas la 3D. Le détail est dessous.</p>}
    <section className="ae-fm-bloc"><h3>Pièce par pièce</h3><p>Le nombre de faces vues dans le décor. Les chants visibles comptent aussi.</p>
      <div className="ae-pe-tableau"><table><thead><tr><th>Rep.</th><th>Pièce</th><th data-n>Qté</th><th>À peindre</th><th>Teinte</th></tr></thead><tbody>{fiche.pieces.map((p, i) => { const t = p.t === null ? undefined : fiche.teintes[p.t]; return <tr key={i} data-choisie={p.r === choisie || undefined} onClick={() => setChoisie(p.r)}><td><span className="ae-fm-repere">{p.r}</span></td><td>{p.n}</td><td data-n>{p.q}</td><td><b>{mot(p)}</b></td><td>{t?.peinture && p.faces > 0 ? <><Pastille couleur={t.ecran} taille={22} />{nomTeinte(t)}</> : null}</td></tr>; })}</tbody></table></div></section>
  </div>;
}

function Etapes({ etat, coches, prenom, inactif, carnet, maintenant }: { etat: EtatFinition; coches: Coches; prenom: string | null; inactif: boolean; carnet: CarnetTablette | null; maintenant: Date }) {
  const vus = coches.lire(); const faites = etat.etapes.filter(e => vus.has(cleEtape(e))).length;
  // Séchage : « Sèche jusqu'à… » sur l'étape faite, et un avertissement sur la suivante, qui reste possible.
  const sechage = carnet?.etat?.sechage ?? []; const frais = etapeAVerifier(etat.etapes.map(cleEtape), new Set(vus.keys()), sechage, maintenant);
  return <div className="ae-fm-page"><div className="ae-fm-compte"><p role="status"><b>{faites} sur {etat.etapes.length}</b> {etat.etapes.length > 1 ? 'étapes faites' : 'étape faite'}</p></div>
    <p className="ae-fm-aide">Étapes réglées par le chef peinture. Touche quand c’est fait : ton prénom s’inscrit.</p>
    <div className="ae-fm-lignes ae-pe-etapes">{etat.etapes.map((e, i) => { const cle = cleEtape(e); const fait = vus.has(cle); const par = vus.get(cle); return <button key={e.cle} type="button" className="ae-fm-ligne" aria-pressed={fait} disabled={inactif} onClick={() => coches.toucher(cle, prenom)}><b className="ae-pe-rang">{i + 1}</b><span className="ae-fm-texte"><b>{francais(e.t)}</b>{fait && par ? <small className="ae-fm-par">Fait par {par}</small> : e.x ? <small>{francais(e.x)}</small> : null}{fait && (() => { const s = sechage.find(x => x.cle === cle); const phrase = s ? phraseSechage(s.fin, maintenant) : null; return phrase ? <small className="ae-pe-sechage"><Droplets aria-hidden="true" />{phrase}</small> : null; })()}{frais === cle && <small className="ae-pe-frais"><AlertTriangle aria-hidden="true" />C’est peut-être encore frais</small>}</span><span className="ae-fm-case" aria-hidden="true">{fait && <Check />}</span></button>; })}</div></div>;
}

/** Les onglets de la Peinture. `montage` : la fiche de montage de la même pièce, pour le volume ; sans elle, le tableau suffit. */
export function Peinture({ fiche, etat, coches, onglet, montage, prenom, inactif, carnet = null, maintenant = new Date(), affaireId = null }: { fiche: FicheFinition; etat: EtatFinition; coches: Coches; onglet: OngletFinition; montage: FicheMontage | null; prenom: string | null; inactif: boolean; carnet?: CarnetTablette | null; maintenant?: Date; affaireId?: string | null }) {
  if (onglet === 'ou') return <OuPeindre fiche={fiche} montage={montage} />;
  if (onglet === 'etapes') return <Etapes etat={etat} coches={coches} prenom={prenom} inactif={inactif} carnet={carnet} maintenant={maintenant} />;
  return <Teintes fiche={fiche} etat={etat} carnet={carnet} affaireId={affaireId} />;
}
