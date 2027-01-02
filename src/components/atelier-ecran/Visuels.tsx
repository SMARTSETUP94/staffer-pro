/** Les visuels au métier Impression UV : ceux de la pièce ouverte, ou « La file ». Un seul geste : « C'est imprimé ». */
import { lazy, Suspense, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Check, FileText, Loader2, Maximize, Scissors, Undo2, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { imprimerVisuel, readScreenVisuels } from '@/lib/fabrication/ecran.functions';
import { readApercuVisuels } from '@/lib/fabrication/apercu.functions';
import { ZOOM_PLAN_MAX, ZOOM_PLAN_MIN, ZOOM_PLAN_PAS, borneZoom } from '@/lib/fabrication/ecran-plan';
import { peutAnnuler, peutImprimer, type VisuelEcran } from '@/lib/visuels/ecran';
import { calculerLes, deborde } from '@/lib/visuels/les';
import { ceQuiManque, etatAffiche, format, jourCourt, matiereFinition, nomImprimeur } from '@/lib/visuels/regles';
import { DessinLes, ListeLes } from '@/components/visuels/DessinLes';

const PlanPdf = lazy(() => import('./PlanPdf').then(m => ({ default: m.PlanPdf })));
const RELECTURE_MS = 30_000;

export type VisuelsEcran = {
  /** null : la base ne connaît pas encore les visuels ; l'écran reste inchangé. */
  file: VisuelEcran[] | null; dePiece: VisuelEcran[]; chargement: boolean;
  imprimer: (v: VisuelEcran, sens: 1 | -1, prenom: string | null) => Promise<void>; occupe: string | null;
};

export function useVisuelsEcran({ poste, piece, apercu, actif, onMessage }: { poste: string | undefined; piece: string | null; apercu: boolean; actif: boolean; onMessage: (m: string) => void }): VisuelsEcran {
  const qc = useQueryClient();
  const lirePoste = useServerFn(readScreenVisuels), lireVue = useServerFn(readApercuVisuels), ecrire = useServerFn(imprimerVisuel);
  const lire = (p: string | null) => (apercu ? lireVue : lirePoste)({ data: { piece: p } });
  const reglages = { retry: false, refetchInterval: (q: { state: { data?: VisuelEcran[] | null } }) => (q.state.data ? RELECTURE_MS : false), refetchOnWindowFocus: false } as const;
  // La file sert aussi de sonde : tant qu'elle rend « rien en base », aucune autre lecture n'est faite.
  const file = useQuery({ queryKey: ['atelier-visuels', poste, 'file'], enabled: actif && Boolean(poste), queryFn: () => lire(null), ...reglages, staleTime: 10_000, refetchOnMount: q => q.state.data !== null });
  const pret = Array.isArray(file.data);
  const dePiece = useQuery({ queryKey: ['atelier-visuels', poste, piece], enabled: actif && pret && Boolean(piece), queryFn: () => lire(piece), ...reglages });
  const [occupe, setOccupe] = useState<string | null>(null);

  async function imprimer(v: VisuelEcran, sens: 1 | -1, prenom: string | null) {
    if (!v.fichier || occupe) return;
    setOccupe(v.id);
    const operation = crypto.randomUUID(); // le même envoi refait ne compte qu'une fois
    const envoi = () => ecrire({ data: { visuel: v.id, fichier: v.fichier!.id, de: v.imprimes, a: v.imprimes + sens, operation, ...(prenom ? { prenom } : {}) } });
    try {
      const r = await envoi().catch(() => new Promise(res => setTimeout(res, 1200)).then(envoi));
      qc.setQueriesData<VisuelEcran[] | null>({ queryKey: ['atelier-visuels', poste] }, l => l?.map(x => (x.id === v.id ? { ...x, etat: r.etat, imprimes: r.imprimes, par: r.par } : x)) ?? l);
      if (!r.ecrit) onMessage('Ce visuel vient de changer. Voici le vrai compte.');
    } catch { onMessage('Impression non enregistrée. Touchez à nouveau.'); }
    finally { setOccupe(null); void qc.invalidateQueries({ queryKey: ['atelier-visuels', poste] }); }
  }
  return { file: actif && pret ? file.data! : null, dePiece: actif && pret && piece ? dePiece.data ?? [] : [], chargement: Boolean(piece) && dePiece.isPending && pret, imprimer, occupe };
}

function Fichier({ visuel, onFermer }: { visuel: VisuelEcran; onFermer: () => void }) {
  const [zoom, setZoom] = useState(1);
  const f = visuel.fichier!;
  const url = `/api/public/atelier/visuel?visuel=${visuel.id}&v=${f.id}`;
  const pdf = f.mime === 'application/pdf';
  return (
    <Dialog open onOpenChange={o => !o && onFermer()}>
      <DialogContent className="flex h-[96dvh] max-w-[96vw] flex-col gap-2 p-3">
        <DialogHeader><DialogTitle className="pr-8 text-lg break-words">{visuel.nom}</DialogTitle></DialogHeader>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" aria-label="Agrandir le fichier" onClick={() => setZoom(z => borneZoom(z * ZOOM_PLAN_PAS))} disabled={zoom >= ZOOM_PLAN_MAX}><ZoomIn /></Button>
          <Button variant="outline" size="icon" aria-label="Réduire le fichier" onClick={() => setZoom(z => borneZoom(z / ZOOM_PLAN_PAS))} disabled={zoom <= ZOOM_PLAN_MIN}><ZoomOut /></Button>
        </div>
        <div className="ae-media-stage">
          {pdf ? <Suspense fallback={<Loader2 className="animate-spin" />}><PlanPdf url={url} filename={f.nom} zoom={zoom} onZoom={setZoom} onProbleme={() => {}} problemeInactif /></Suspense>
            : f.mime.startsWith('image/') ? <img src={url} alt={f.nom} style={{ transform: `scale(${zoom})` }} />
              : <p className="ae-empty">Ce format ne s’affiche pas sur la tablette.</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Carte({ v, visuels, inactif, apercu, prenom, avecChantier }: { v: VisuelEcran; visuels: VisuelsEcran; inactif: boolean; apercu: boolean; prenom: string | null; avecChantier?: boolean }) {
  const [ouvrir, setOuvrir] = useState(false);
  const [voirLes, setVoirLes] = useState(false);
  const manque = ceQuiManque(v);
  const les = v.les && deborde(v.largeur_mm, v.hauteur_mm, v.les) ? calculerLes(v.largeur_mm!, v.hauteur_mm!, v.les) : null;
  const occupe = visuels.occupe === v.id;
  return (
    <li className="ae-visuel" data-gris={manque ? '' : undefined}>
      <article aria-label={v.nom}>
        <div className="ae-visuel-haut">
          {v.fichier?.vignette && !apercu
            ? <img src={`/api/public/atelier/visuel?visuel=${v.id}&vignette=1&v=${v.fichier.id}`} alt={`Aperçu de ${v.nom}`} loading="lazy" />
            : <span className="ae-visuel-vide"><FileText aria-hidden="true" /></span>}
          <div className="min-w-0">
            <h3>{v.nom}</h3>
            <p className="ae-visuel-format">{format(v)}{v.a_verifier ? ' (à vérifier)' : ''}</p>
            <p>{[`${v.exemplaires} ex.`, matiereFinition(v), v.imprimeur !== 'atelier' ? `chez ${nomImprimeur(v)}` : ''].filter(Boolean).join(' · ')}</p>
            {avecChantier && v.piece_nom && <p className="text-muted-foreground">{v.piece_code ? `${v.piece_code} · ` : ''}{v.piece_nom}</p>}
            {v.mot && <p className="ae-visuel-mot">{v.mot}</p>}
          </div>
        </div>
        <p className="ae-visuel-etat">
          <strong>{etatAffiche(v)}</strong>
          {v.etat === 'imprime' && v.par ? <span> par {v.par}</span> : null}
          {manque ? <span className="ae-visuel-manque">{manque}</span> : null}
        </p>
        <div className="ae-visuel-actions">
          {v.fichier && !apercu && <Button variant="outline" onClick={() => setOuvrir(true)}><Maximize />Voir le fichier</Button>}
          {les && <Button variant="outline" aria-expanded={voirLes} onClick={() => setVoirLes(x => !x)}><Scissors />{les.les.length} lés</Button>}
          {peutAnnuler(v) && <Button variant="outline" disabled={inactif || occupe} onClick={() => void visuels.imprimer(v, -1, prenom)}><Undo2 />Annuler le dernier</Button>}
          {peutImprimer(v) && <Button className="ae-visuel-imprime" disabled={inactif || occupe} onClick={() => void visuels.imprimer(v, 1, prenom)}><Check />C’est imprimé{v.exemplaires > 1 ? ` (${v.imprimes + 1} sur ${v.exemplaires})` : ''}</Button>}
        </div>
        {voirLes && les && <div className="ae-visuel-les"><DessinLes d={les} largeur={v.largeur_mm!} hauteur={v.hauteur_mm!} titre={v.nom} /><ListeLes d={les} /></div>}
      </article>
      {ouvrir && v.fichier && <Fichier visuel={v} onFermer={() => setOuvrir(false)} />}
    </li>
  );
}

export function VisuelsPiece({ visuels, inactif, apercu, prenom }: { visuels: VisuelsEcran; inactif: boolean; apercu: boolean; prenom: string | null }) {
  return <ul className="ae-visuels">{visuels.dePiece.map(v => <Carte key={v.id} v={v} visuels={visuels} inactif={inactif} apercu={apercu} prenom={prenom} />)}</ul>;
}

/** « La file » : par date de montage, tous les chantiers affichés aux écrans. */
export function LaFile({ visuels, inactif, apercu, prenom }: { visuels: VisuelsEcran; inactif: boolean; apercu: boolean; prenom: string | null }) {
  const groupes: { cle: string; titre: string; montage: string | null; lignes: VisuelEcran[] }[] = [];
  for (const v of visuels.file ?? []) {
    let g = groupes.find(x => x.cle === v.affaire_id);
    if (!g) { g = { cle: v.affaire_id, titre: [v.numero, v.chantier].filter(Boolean).join(' · '), montage: v.date_montage, lignes: [] }; groupes.push(g); }
    g.lignes.push(v);
  }
  const prets = (visuels.file ?? []).filter(peutImprimer).length;
  return (
    <section className="ae-file" aria-label="La file d’impression">
      <p className="ae-file-titre" role="status">{prets} visuel{prets > 1 ? 's' : ''} à imprimer</p>
      {!groupes.length && <p className="ae-empty">Rien dans la file.</p>}
      {groupes.map(g => (
        <section key={g.cle} aria-label={g.titre}>
          <h2>{g.titre}<span>{g.montage ? `Montage ${jourCourt(g.montage)}` : 'Montage à préciser'}</span></h2>
          <ul className="ae-visuels">{g.lignes.map(v => <Carte key={v.id} v={v} visuels={visuels} inactif={inactif} apercu={apercu} prenom={prenom} avecChantier />)}</ul>
        </section>
      ))}
    </section>
  );
}
