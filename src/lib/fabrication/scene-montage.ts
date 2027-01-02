import * as T from 'three';
import { aspectTenue, dejaPosees, nombreDeVis, type Arrivee, type EtapeFiche, type FicheMontage, type ModuleFiche } from '@/lib/fabrication/fiche-montage';

/**
 * Le montage en trois dimensions : chaque pièce arrive par le côté libre et prend sa place.
 * Chargé à la demande. L'image n'est redessinée que quand quelque chose bouge, et toute la mémoire est rendue à la fermeture.
 * Rien n'est lu ici : la fiche arrive déjà vérifiée par `ficheMontageSchema`.
 */
export type SceneMontage = {
  charger: (m: ModuleFiche) => void;
  /** Joue l'étape n, ou la montre tout de suite avec `vite`. `fini` est appelé une seule fois, jamais si l'étape est coupée. */
  etape: (n: number, options?: { vite?: boolean; fini?: () => void }) => void;
  voirATravers: (oui: boolean) => void;
  /** L'objet entier, assemblé (0) ou écarté (1), chaque pièce dans sa couleur ; null garde celle de la matière. */
  exposer: (m: ModuleFiche, couleur: (repere: string) => string | null, ecart: number, choisie?: string | null) => void;
  /** Une image fixe de l'étape, sans toucher à ce qui est affiché. */
  image: (m: ModuleFiche, n: number, largeur: number, hauteur: number) => string;
  arreter: () => void;
  detruire: () => void;
};

const DIR: Record<Arrivee, [number, number, number]> = { top: [0, 1, 0], av: [0, 0, 1], ar: [0, 0, -1], g: [-1, 0, 0], dr: [1, 0, 0], bas: [0, -1, 0] };
const FACES = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 7, 6, 1], [3, 2, 5, 4], [1, 6, 5, 2], [0, 3, 4, 7]] as const;
const AJOUT = '#f0803c'; const TRAIT = '#4a3b2c'; const FOND = '#e6eaee';
const rad = (d: number) => (d * Math.PI) / 180;
const doux = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** Couché, debout ou retourné : l'angle de tout l'ensemble autour de l'axe gauche-droite. */
const bascule = (pl: EtapeFiche['pl']) => (pl === 2 ? Math.PI / 2 : pl === 1 ? -Math.PI / 2 : 0);
const v3 = (a: readonly number[], i = 0) => new T.Vector3(a[i] ?? 0, a[i + 1] ?? 0, a[i + 2] ?? 0);

function geometrie(p: ModuleFiche['pcs'][number]): [T.BufferGeometry, T.BufferGeometry] {
  if (p.p) {
    const q = p.p; const forme = new T.Shape(q.x.map(a => new T.Vector2(a[0], a[1])));
    for (const trou of q.t) forme.holes.push(new T.Path(trou.map(a => new T.Vector2(a[0], a[1]))));
    const g = new T.ExtrudeGeometry(forme, { depth: q.e, bevelEnabled: false }); g.translate(0, 0, -q.e / 2);
    g.applyMatrix4(new T.Matrix4().makeBasis(v3(q.u), v3(q.v), v3(q.w)).setPosition(v3(q.o)));
    return [g, new T.EdgesGeometry(g, 25)];
  }
  const h = p.h ?? []; const sommets: number[] = []; const aretes: number[] = [];
  for (let k = 0; k + 24 <= h.length; k += 24) {
    const P = Array.from({ length: 8 }, (_, i) => v3(h, k + i * 3)); const c = P.reduce((a, b) => a.add(b), new T.Vector3()).multiplyScalar(1 / 8);
    for (const f of FACES) {
      let q = f.map(i => P[i]); const n = q[1].clone().sub(q[0]).cross(q[2].clone().sub(q[0]));
      if (n.dot(q[0].clone().sub(c)) < 0) q = q.slice().reverse();
      for (const i of [0, 1, 2, 0, 2, 3]) sommets.push(q[i].x, q[i].y, q[i].z);
      // entre deux facettes d'une pièce cintrée, pas de trait
      if (h.length === 24) q.forEach((a, i) => { const b = q[(i + 1) % 4]; aretes.push(a.x, a.y, a.z, b.x, b.y, b.z); });
    }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(sommets, 3)); g.computeVertexNormals();
  if (h.length > 24) return [g, new T.EdgesGeometry(g, 30)];
  const l = new T.BufferGeometry(); l.setAttribute('position', new T.Float32BufferAttribute(aretes, 3));
  return [g, l];
}

function dessinTexte(largeur: number, hauteur: number, peindre: (x: CanvasRenderingContext2D) => void): T.CanvasTexture {
  const c = document.createElement('canvas'); c.width = largeur; c.height = hauteur; const x = c.getContext('2d'); if (x) peindre(x);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
function etiquette(texte: string): T.Sprite {
  const map = dessinTexte(160, 80, x => { x.fillStyle = '#a33c0b'; x.beginPath(); x.roundRect(4, 10, 152, 60, 16); x.fill(); x.fillStyle = '#fff'; x.font = '700 44px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(texte, 80, 42); });
  const s = new T.Sprite(new T.SpriteMaterial({ map, depthTest: false, transparent: true, sizeAttenuation: false })); s.renderOrder = 20; s.scale.set(0.092, 0.046, 1); return s;
}
function jeter(g: T.Object3D): void {
  g.traverse(o => {
    const m = o as T.Mesh; m.geometry?.dispose?.();
    for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) { (mat as T.MeshBasicMaterial).map?.dispose(); mat.dispose(); }
  });
}
const vider = (g: T.Group) => { jeter(g); g.clear(); };

/** Rend `null` si l'appareil n'affiche pas la 3D : les onglets gardent alors le texte. */
export function creerSceneMontage(hote: HTMLElement, f: FicheMontage, options: { calme: boolean; toucher?: (repere: string | null) => void }): SceneMontage | null {
  let rendu: T.WebGLRenderer;
  try { rendu = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { return null; }
  rendu.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); rendu.shadowMap.enabled = true; rendu.shadowMap.type = T.PCFShadowMap;
  const toile = rendu.domElement; toile.setAttribute('role', 'img'); toile.setAttribute('aria-label', 'Montage en trois dimensions'); toile.style.touchAction = 'none'; hote.prepend(toile);
  const monde = new T.Scene(); const camera = new T.PerspectiveCamera(30, 1, 10, 90000);
  monde.add(new T.HemisphereLight('#ffffff', '#b5ada3', 3.2));
  const soleil = new T.DirectionalLight('#fff3e2', 2.9); soleil.castShadow = true; soleil.shadow.mapSize.set(1024, 1024); soleil.shadow.bias = -0.0006; monde.add(soleil, soleil.target);
  const sol = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShadowMaterial({ opacity: 0.2 })); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; monde.add(sol);

  let groupe = new T.Group(); let marques = new T.Group(); let noms = new T.Group(); let grille: T.GridHelper | null = null; let public_: T.Mesh | null = null;
  let piece: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = []; let centres: T.Vector3[] = []; let teintes: string[] = [];
  let mod: ModuleFiche | null = null; let taille = 1; let rang = -1; let travers = false; let trame = 0; let tour = 0; let fini = false; let expose: (() => void) | null = null;
  const oeil = { az: 35, el: 24, d: 3000, c: new T.Vector3() };

  const poser = () => {
    const a = rad(oeil.az); const e = rad(oeil.el); const av = new T.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
    camera.position.copy(oeil.c).addScaledVector(av, oeil.d); camera.near = oeil.d / 60; camera.far = oeil.d * 12; camera.lookAt(oeil.c); camera.updateProjectionMatrix();
    soleil.target.position.copy(oeil.c); soleil.position.copy(oeil.c).add(new T.Vector3(-0.5, 1.5, 0.9).applyAxisAngle(new T.Vector3(0, 1, 0), a).multiplyScalar(oeil.d * 0.6));
    const o = soleil.shadow.camera; const w = oeil.d * 0.5; o.left = o.bottom = -w; o.right = o.top = w; o.near = 1; o.far = oeil.d * 2.5; o.updateProjectionMatrix();
  };
  const dessiner = () => { if (fini) return; poser(); rendu.render(monde, camera); };
  const arreter = () => { tour += 1; if (trame) cancelAnimationFrame(trame); trame = 0; };

  function charger(m: ModuleFiche): void {
    arreter(); jeter(groupe); monde.remove(groupe); if (grille) { monde.remove(grille); jeter(grille); }
    groupe = new T.Group(); marques = new T.Group(); noms = new T.Group(); monde.add(groupe); mod = m; rang = -1; centres = []; teintes = [];
    piece = m.pcs.map(p => {
      const [g, l] = geometrie(p); const teinte = f.matieres[p.c]?.c ?? '#c9a877'; teintes.push(teinte);
      const x = new T.Mesh(g, new T.MeshStandardMaterial({ color: teinte, roughness: 0.85, side: T.DoubleSide, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
      x.castShadow = true; x.receiveShadow = true; x.add(new T.LineSegments(l, new T.LineBasicMaterial({ color: TRAIT, transparent: true, opacity: 0.75 })));
      g.computeBoundingBox(); centres.push((g.boundingBox ?? new T.Box3()).getCenter(new T.Vector3())); groupe.add(x); return x;
    });
    groupe.add(marques, noms); const [b0, b1] = m.b; taille = Math.max(b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2], 1);
    grille = new T.GridHelper(taille * 3, 24, '#b9c0c8', '#cdd3d9'); grille.position.set((b0[0] + b1[0]) / 2, -2, 0); monde.add(grille); sol.scale.set(taille * 6, taille * 6, 1);
    const w = Math.min(1500, taille * 0.55); const map = dessinTexte(640, 96, x => { x.fillStyle = '#5b6672'; x.font = '700 54px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('▼  CÔTÉ PUBLIC  ▼', 320, 50); });
    public_ = new T.Mesh(new T.PlaneGeometry(w, w * 0.15), new T.MeshBasicMaterial({ map, transparent: true })); public_.rotation.x = -Math.PI / 2; public_.position.set((b0[0] + b1[0]) / 2, b0[1] + 1, b1[2] + w * 0.13); groupe.add(public_);
  }

  /** Pose l'ensemble au sol à cet angle ; les pièces comptées sont celles qui se voient à l'étape. */
  function coucher(angle: number, vues: number[]): T.Box3 {
    groupe.rotation.x = angle; groupe.position.set(0, 0, 0); const garde = vues.map(i => piece[i].position.clone()); vues.forEach(i => piece[i].position.set(0, 0, 0)); groupe.updateMatrixWorld(true);
    const b = new T.Box3(); vues.forEach(i => b.expandByObject(piece[i])); vues.forEach((i, k) => piece[i].position.copy(garde[k])); const bas = b.isEmpty() ? 0 : b.min.y; groupe.position.y = -bas; groupe.updateMatrixWorld(true); b.translate(new T.Vector3(0, -bas, 0)); return b;
  }
  /** La distance d'où tout tient dans l'image. */
  function reculer(b: T.Box3, az: number, el: number): { c: T.Vector3; d: number } {
    const c = b.getCenter(new T.Vector3()); const t = Math.tan((camera.fov * Math.PI) / 360); const A = rad(az); const E = rad(el); const av = new T.Vector3(Math.sin(A) * Math.cos(E), Math.sin(E), Math.cos(A) * Math.cos(E)); const dx = new T.Vector3(Math.cos(A), 0, -Math.sin(A)); const dy = av.clone().cross(dx); let d = 500;
    for (let i = 0; i < 8; i += 1) { const q = new T.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).sub(c); const z = q.dot(av); d = Math.max(d, z + (Math.abs(q.dot(dy)) / t) * 1.16, z + (Math.abs(q.dot(dx)) / (t * camera.aspect)) * 1.12); }
    return { c, d };
  }

  function marquer(e: EtapeFiche): void {
    vider(marques); const ep = Math.max(9, taille * 0.0055);
    const boule = (p: T.Vector3, couleur: string) => { const x = new T.Mesh(new T.SphereGeometry(ep * 1.2, 10, 8), new T.MeshBasicMaterial({ color: couleur, depthTest: false, transparent: true, opacity: 0 })); x.position.copy(p); x.renderOrder = 9; marques.add(x); };
    for (const j of e.j) {
      const { couleur } = aspectTenue(j.k, f); const segments = j.s.map(s => [v3(s), v3(s, 3)] as const); const pas = f.fixation && !f.fixation.colle ? f.fixation.pas : 0;
      if (j.k === 't') { segments.forEach(([a, b]) => boule(a.clone().lerp(b, 0.5), couleur)); continue; }
      const vis = j.k === 'v' ? (j.n ?? 2) : (j.k === 'c' || j.k === 'x') && pas ? nombreDeVis(j.l, pas) : 0;
      if (vis) { const n = Math.min(40, Math.max(1, Math.round(vis / segments.length))); segments.forEach(([a, b]) => { for (let i = 0; i < n; i += 1) boule(a.clone().lerp(b, n === 1 ? 0.5 : 0.08 + (0.84 * i) / (n - 1)), couleur); }); continue; }
      segments.forEach(([a, b]) => {
        const long = a.distanceTo(b); const x = new T.Mesh(new T.BoxGeometry(Math.max(ep, long), ep, ep), new T.MeshBasicMaterial({ color: couleur, depthTest: false, transparent: true, opacity: 0 }));
        x.position.copy(a).lerp(b, 0.5); if (long > 1) x.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), b.clone().sub(a).normalize()); x.renderOrder = 8; marques.add(x);
      });
    }
  }
  function nommer(e: EtapeFiche): void {
    vider(noms); const vus = new Map<string, number>(); const max = e.I.length > 8 ? 1 : 3;
    for (const i of e.I) { const r = mod?.pcs[i]?.r ?? ''; const n = (vus.get(r) ?? 0) + 1; vus.set(r, n); if (n > max) continue; const s = etiquette(r); s.position.copy(centres[i]); s.userData = { i }; noms.add(s); }
  }
  function peindre(e: EtapeFiche, avant: Set<number>): void {
    piece.forEach((m, i) => {
      const ajout = e.I.includes(i); const pose = avant.has(i) && !ajout; const clair = pose && travers; m.visible = pose || ajout; m.material.color.set(ajout ? AJOUT : teintes[i]); m.material.opacity = clair ? 0.22 : 1; m.material.depthWrite = !clair; m.castShadow = !clair;
      (m.children[0] as T.LineSegments<T.BufferGeometry, T.LineBasicMaterial>).material.opacity = clair ? 0.35 : 0.75;
    });
  }

  function exposer(m: ModuleFiche, couleur: (repere: string) => string | null, loin: number, choisie?: string | null): void {
    const nouveau = mod !== m; if (nouveau) charger(m); arreter(); rang = -1; vider(marques); vider(noms); if (public_) public_.visible = true; groupe.rotation.x = 0; groupe.position.set(0, 0, 0);
    const milieu = v3(m.b[0]).add(v3(m.b[1])).multiplyScalar(0.5); const vues = new Set<string>();
    piece.forEach((x, i) => {
      const r = m.pcs[i]?.r ?? ''; const sienne = choisie === r; x.visible = true; x.material.color.set(sienne ? AJOUT : (couleur(r) ?? teintes[i])); x.material.opacity = 1; x.material.depthWrite = true; x.castShadow = loin < 0.02;
      (x.children[0] as T.LineSegments<T.BufferGeometry, T.LineBasicMaterial>).material.opacity = 0.75; const d = centres[i].clone().sub(milieu); d.y *= 1.1; x.position.copy(d.multiplyScalar(loin * 0.95));
      if (loin > 0.15 && !vues.has(r)) { vues.add(r); const s = etiquette(r); s.scale.multiplyScalar(0.78); s.position.copy(centres[i]).add(x.position); noms.add(s); }
    });
    groupe.updateMatrixWorld(true); const b = new T.Box3(); piece.forEach(x => b.expandByObject(x)); const bas = b.isEmpty() ? 0 : b.min.y; groupe.position.y = -bas; groupe.updateMatrixWorld(true); b.translate(new T.Vector3(0, -bas, 0));
    const but = reculer(b, oeil.az, oeil.el); oeil.c.copy(but.c); oeil.d = but.d; dessiner(); expose = () => exposer(m, couleur, loin, choisie);
  }

  function etape(n: number, o: { vite?: boolean; fini?: () => void } = {}): void {
    expose = null; arreter(); const e = mod?.S[n]; if (!mod || !e) return; const precedente = mod.S[n - 1]; const poses = dejaPosees(mod, n); const avant = new Set(poses); const vues = [...new Set([...poses, ...e.I])]; const visibles = vues.length ? vues : piece.map((_, i) => i);
    const suite = n === rang + 1 && !e.V && !precedente?.V; rang = n; piece.forEach(m => m.position.set(0, 0, 0)); peindre(e, avant); marquer(e); nommer(e); if (public_) public_.visible = e.pl === 0;
    const a1 = bascule(e.pl); const a0 = suite && precedente ? bascule(precedente.pl) : a1; const tourne = a0 !== a1; const but = { az: e.az, el: e.el, ...reculer(coucher(a1, visibles), e.az, e.el) }; const dep = { az: oeil.az, el: oeil.el, d: oeil.d, c: oeil.c.clone() };
    const da = ((((but.az - dep.az) % 360) + 540) % 360) - 180; const loin = taille * 0.75; const inverse = new T.Euler(-a1, 0, 0); const vers = e.I.map((_, k) => v3(DIR[e.d[k] ?? 'top']).applyEuler(inverse));
    const immobile = !!o.vite || options.calme; const N = e.I.length; const pas = Math.min(0.42, 2.2 / Math.max(1, N)); const T0 = 0.55 + (tourne ? 1.3 : 0); const TV = 0.85; const total = T0 + TV + pas * Math.max(0, N - 1) + 0.5;
    const montrer = (t: number) => {
      const c = immobile ? 1 : doux(t / 0.8); coucher(immobile ? a1 : a0 + (a1 - a0) * doux((t - 0.2) / 1.2), visibles); oeil.az = dep.az + da * c; oeil.el = dep.el + (but.el - dep.el) * c; oeil.d = dep.d + (but.d - dep.d) * c; oeil.c.lerpVectors(dep.c, but.c, c);
      e.I.forEach((i, k) => { const q = immobile ? 1 : doux((t - T0 - k * pas) / TV); piece[i].position.copy(vers[k]).multiplyScalar(loin * (1 - q)); piece[i].visible = immobile || t > T0 + k * pas - 0.25; });
      noms.children.forEach(s => { const i = (s.userData as { i: number }).i; s.position.copy(centres[i]).add(piece[i].position); s.visible = piece[i].visible; }); const m = immobile ? 1 : doux((t - total + 0.45) / 0.4); marques.children.forEach(x => { ((x as T.Mesh).material as T.MeshBasicMaterial).opacity = m * 0.9; });
    };
    if (immobile) { montrer(1); dessiner(); if (o.fini) { const moi = tour; window.setTimeout(() => { if (moi === tour && !fini) o.fini?.(); }, 0); } return; }
    const moi = tour; let t0 = 0; const suivre = (x: number) => { if (moi !== tour || fini) return; if (!t0) t0 = x; const t = Math.min(total, (x - t0) / 1000); montrer(t); dessiner(); if (t < total) trame = requestAnimationFrame(suivre); else { trame = 0; o.fini?.(); } }; trame = requestAnimationFrame(suivre);
  }

  function mesurer(): void { const w = hote.clientWidth; const h = hote.clientHeight; if (!w || !h || fini) return; rendu.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  function image(m: ModuleFiche, n: number, w: number, h: number): string {
    const avant = { mod, rang, travers, ...oeil, c: oeil.c.clone() }; if (mod !== m) charger(m); travers = false; const r = rendu.getPixelRatio(); rendu.setPixelRatio(1); rendu.setSize(w, h, false); camera.aspect = w / h; rang = -2; etape(n, { vite: true });
    monde.background = new T.Color(FOND); rendu.render(monde, camera); const d = toile.toDataURL('image/jpeg', 0.85); monde.background = null; travers = avant.travers; Object.assign(oeil, { az: avant.az, el: avant.el, d: avant.d }); oeil.c.copy(avant.c); rendu.setPixelRatio(r); mesurer(); return d;
  }

  // Un doigt tourne, deux doigts rapprochent, un appui court dit le nom de la pièce.
  const doigts = new Map<number, [number, number]>(); let ecart = 0; let bouge = 0;
  const bas = (e: PointerEvent) => { toile.setPointerCapture(e.pointerId); doigts.set(e.pointerId, [e.clientX, e.clientY]); bouge = 0; ecart = 0; };
  const mouvement = (e: PointerEvent) => {
    const p = doigts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0]; const dy = e.clientY - p[1]; bouge += Math.abs(dx) + Math.abs(dy); doigts.set(e.pointerId, [e.clientX, e.clientY]);
    if (doigts.size === 1 && bouge > 5) { oeil.az -= dx * 0.4; oeil.el = Math.max(-8, Math.min(85, oeil.el + dy * 0.3)); } else if (doigts.size === 2) { const [a, b] = [...doigts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (ecart && d) oeil.d = Math.max(taille * 0.3, Math.min(taille * 12, (oeil.d * ecart) / d)); ecart = d; } else return;
    if (!trame) dessiner();
  };
  const haut = (e: PointerEvent) => {
    if (doigts.size === 1 && bouge < 6 && e.type === 'pointerup' && options.toucher && mod) { const b = toile.getBoundingClientRect(); const r = new T.Raycaster(); r.setFromCamera(new T.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), camera); const x = r.intersectObjects(piece.filter(m => m.visible), false)[0]; options.toucher(x ? (mod.pcs[piece.indexOf(x.object as (typeof piece)[number])]?.r ?? null) : null); }
    doigts.delete(e.pointerId); ecart = 0;
  };
  const molette = (e: WheelEvent) => { e.preventDefault(); oeil.d = Math.max(taille * 0.3, Math.min(taille * 12, oeil.d * Math.exp(e.deltaY * 0.001))); if (!trame) dessiner(); };
  toile.addEventListener('pointerdown', bas); toile.addEventListener('pointermove', mouvement); toile.addEventListener('pointerup', haut); toile.addEventListener('pointercancel', haut); toile.addEventListener('wheel', molette, { passive: false });
  const regard = new ResizeObserver(() => { mesurer(); if (expose) expose(); else if (!trame && rang >= 0) { const r = rang; const fin = tour; etape(r, { vite: true }); void fin; } }); regard.observe(hote); mesurer();

  return {
    charger, etape, exposer, image, arreter, voirATravers: oui => { travers = oui; const e = mod?.S[rang]; if (mod && e) { peindre(e, new Set(dejaPosees(mod, rang))); if (!trame) dessiner(); } },
    detruire: () => { if (fini) return; arreter(); fini = true; regard.disconnect(); jeter(monde); rendu.dispose(); rendu.forceContextLoss(); toile.remove(); },
  };
}
