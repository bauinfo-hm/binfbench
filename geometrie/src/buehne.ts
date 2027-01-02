/** Die 3D-Ansicht. z zeigt nach oben, Längen sind Meter. Griffe und Schilder liegen als HTML darüber: scharf, groß genug für Finger und mit der Tastatur erreichbar. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { el, rund, zeichen, type V3 } from './helfer.ts';
import type { INetz } from './kern.ts';

THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

export type Farbe = 'koerper' | 'a' | 'b' | 'rot' | 'gut' | 'gelb' | 'kante' | 'blass';
export interface IAussehen {
  farbe?: Farbe;
  /** Farbe je Dreieck, statt einer für alle */
  farben?: (i: number) => Farbe | THREE.Color;
  durchsicht?: number;
  kanten?: 'knick' | 'alle' | 'keine';
  glatt?: boolean;
  /** Die Innenseite rot zeigen: So fallen verdrehte Flächen und Löcher auf. */
  innenRot?: boolean;
  innen?: Farbe;
  schnitt?: THREE.Plane;
  lage?: THREE.Matrix4;
}
export interface IGriff {
  id: string;
  ort: V3;
  name: string;
  /** In welche Richtungen er sich ziehen lässt */
  frei: 'x' | 'y' | 'z' | 'xy' | 'xz' | 'yz' | 'xyz';
  raster?: number;
  text?: string;
  farbe?: Farbe;
  /** Blasser zeigen, solange der Körper ihn verdeckt */
  blass?: boolean;
  bewegt(ort: V3): void;
  gewaehlt?(): void;
}
interface IKlick { netz: THREE.Mesh; tun: (dreieck: number, zusatz: MouseEvent) => void }
const ACHSE: Record<string, V3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

export class Buehne {
  readonly el = el('div.buehne');
  private bild: THREE.WebGLRenderer;
  private szene = new THREE.Scene();
  private kamera = new THREE.PerspectiveCamera(32, 1.4, 0.05, 2000);
  private steuerung: OrbitControls;
  private inhalt = new THREE.Group();
  private ueber = el('div.ueber');
  private griffe = new Map<string, { g: IGriff; e: HTMLButtonElement }>();
  private schilder: { ort: V3; e: HTMLElement }[] = [];
  private klicks: IKlick[] = [];
  private zug: { id: string; ebene: THREE.Plane; versatz: THREE.Vector3; achse?: V3 } | null = null;
  private kasten = new THREE.Box3();
  private beobachter: ResizeObserver;
  private gefordert = 0;
  private eingepasst = false;
  private vonHand = false;
  private blick: V3 = [0.95, -1.5, 0.85];
  private boden = new THREE.Group();

  constructor() {
    this.bild = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.bild.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.bild.localClippingEnabled = true;
    const c = this.bild.domElement;
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', '3D-Ansicht. Ziehen dreht, das Mausrad zoomt.');
    const knopf = (name: string, pfad: string, tun: () => void) => el('button.still', { type: 'button', title: name, 'aria-label': name, onclick: tun }, zeichen(pfad));
    this.el.append(c, this.ueber, el('div.blicke', null,
      knopf('Ganz zeigen', 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', () => this.blicken([0.95, -1.5, 0.85])),
      knopf('Ansicht von oben', 'M5 5h14v14H5zM12 9v6M9.500 12.500L12 15l2.500-2.500', () => this.blicken([0, -0.001, 1])),
      knopf('Ansicht von vorn', 'M4 19h16M6 19V9l6-5 6 5v10', () => this.blicken([0, -1, 0.0001]))));
    this.steuerung = new OrbitControls(this.kamera, c);
    this.steuerung.addEventListener('change', () => this.fordern());
    this.steuerung.addEventListener('start', () => { this.vonHand = true; });
    const licht = new THREE.DirectionalLight(0xffffff, 2.1), gegen = new THREE.DirectionalLight(0xffffff, 0.5);
    licht.position.set(-2, 3, 4); gegen.position.set(4, -1, 1);
    this.kamera.add(licht, gegen);
    this.szene.add(this.kamera, new THREE.HemisphereLight(0xffffff, 0x8890a0, 1.5), this.inhalt, this.boden);
    this.beobachter = new ResizeObserver(() => this.messen());
    this.beobachter.observe(this.el);
    // Ein Klick ist es nur, wenn sich dazwischen nichts gedreht hat.
    let von = [0, 0];
    c.addEventListener('pointerdown', e => { von = [e.clientX, e.clientY]; });
    c.addEventListener('click', e => { if (Math.hypot(e.clientX - von[0], e.clientY - von[1]) < 5) this.treffen(e); });
  }

  farbe(name: Farbe): THREE.Color { return new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim()); }

  /** Alles wegräumen. Danach baut die Station neu, Kamera und angefasste Griffe bleiben. */
  leeren(): void {
    const weg = (o: THREE.Object3D) => { const m = o as THREE.Mesh; m.geometry?.dispose(); for (const x of [m.material].flat()) x?.dispose(); };
    this.inhalt.traverse(weg); this.inhalt.clear();
    this.boden.traverse(weg); this.boden.clear();
    this.schilder.forEach(s => s.e.remove()); this.schilder = []; this.klicks = [];
    this.kasten.makeEmpty();
  }

  koerper(n: INetz, a: IAussehen = {}): THREE.Mesh {
    const ort = new Float32Array(n.dreiecke.length * 9);
    n.dreiecke.forEach((d, i) => d.forEach((e, j) => ort.set(n.ecken[e], i * 9 + j * 3)));
    let form = new THREE.BufferGeometry();
    if (a.glatt) { form.setAttribute('position', new THREE.Float32BufferAttribute(n.ecken.flat(), 3)); form.setIndex(n.dreiecke.flat()); } else form.setAttribute('position', new THREE.BufferAttribute(ort, 3));
    form.computeVertexNormals();
    if (a.farben) {
      const f = new Float32Array(ort.length);
      n.dreiecke.forEach((_, i) => { const c = a.farben!(i), q = typeof c === 'string' ? this.farbe(c) : c; for (let j = 0; j < 3; j++) q.toArray(f, i * 9 + j * 3); });
      form.setAttribute('color', new THREE.BufferAttribute(f, 3));
    }
    const schnitt = a.schnitt ? [a.schnitt] : null, durch = a.durchsicht !== undefined;
    const stoff = (farbe: Farbe, seite: THREE.Side, bunt: boolean) => new THREE.MeshStandardMaterial({
      color: bunt ? 0xffffff : this.farbe(farbe), vertexColors: bunt, roughness: 0.85, side: seite, clippingPlanes: schnitt,
      transparent: durch, opacity: a.durchsicht ?? 1, depthWrite: !durch, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
    });
    const innen = a.innenRot ? 'rot' : a.innen;
    const m = new THREE.Mesh(form, stoff(a.farbe ?? 'koerper', innen ? THREE.FrontSide : durch ? THREE.FrontSide : THREE.DoubleSide, !!a.farben));
    if (innen) m.add(new THREE.Mesh(form, stoff(innen, THREE.BackSide, false)));
    if (a.kanten !== 'keine') {
      const rand = a.kanten === 'alle' ? new THREE.WireframeGeometry(form) : new THREE.EdgesGeometry(form, 12);
      m.add(this.strich(rand.getAttribute('position').array as Float32Array, a.durchsicht !== undefined ? a.farbe ?? 'kante' : 'kante', a.kanten === 'alle' ? 1.2 : 1.8, schnitt));
      rand.dispose();
    }
    if (a.lage) m.applyMatrix4(a.lage);
    this.inhalt.add(m);
    m.updateMatrixWorld(true);
    this.kasten.union(new THREE.Box3().setFromBufferAttribute(new THREE.BufferAttribute(ort, 3)).applyMatrix4(m.matrixWorld));
    return m;
  }

  private strich(punkte: ArrayLike<number>, farbe: Farbe, breite: number, schnitt: THREE.Plane[] | null = null, gestrichelt = false): LineSegments2 {
    const form = new LineSegmentsGeometry().setPositions(Array.from(punkte));
    const l = new LineSegments2(form, new LineMaterial({ color: this.farbe(farbe).getHex(), linewidth: breite, clippingPlanes: schnitt, dashed: gestrichelt, dashSize: 0.12, gapSize: 0.08 }));
    if (gestrichelt) l.computeLineDistances();
    return l;
  }
  /** Einzelne Strecken: immer zwei Punkte je Strecke */
  strecken(liste: [V3, V3][], farbe: Farbe = 'kante', breite = 3, o: { vorn?: boolean; gestrichelt?: boolean } = {}): void {
    if (!liste.length) return;
    const l = this.strich(liste.flat(2), farbe, breite, null, o.gestrichelt);
    if (o.vorn) { l.material.depthTest = false; l.renderOrder = 5; }
    this.inhalt.add(l);
    for (const p of liste.flat()) this.kasten.expandByPoint(new THREE.Vector3(...p));
  }
  zug3(punkte: V3[], farbe: Farbe, breite = 3, o: { vorn?: boolean; gestrichelt?: boolean } = {}): void { this.strecken(punkte.slice(1).map((p, i) => [punkte[i], p]), farbe, breite, o); }

  punktwolke(orte: Float32Array, farbe: Farbe, groesse: number, schnitt?: THREE.Plane): void {
    const form = new THREE.BufferGeometry();
    form.setAttribute('position', new THREE.BufferAttribute(orte, 3));
    this.inhalt.add(new THREE.Points(form, new THREE.PointsMaterial({ color: this.farbe(farbe), size: groesse, sizeAttenuation: true, clippingPlanes: schnitt ? [schnitt] : null })));
    this.kasten.union(new THREE.Box3().setFromBufferAttribute(form.getAttribute('position') as THREE.BufferAttribute));
  }
  /** Viele gleiche Körper auf einmal. Gespeichert ist die Form nur einmal. */
  vielfach(n: INetz, lagen: THREE.Matrix4[], farbe: Farbe): void {
    const form = new THREE.BufferGeometry();
    form.setAttribute('position', new THREE.Float32BufferAttribute(n.dreiecke.flatMap(d => d.flatMap(e => n.ecken[e])), 3));
    form.computeVertexNormals();
    const m = new THREE.InstancedMesh(form, new THREE.MeshStandardMaterial({ color: this.farbe(farbe), roughness: 0.85 }), lagen.length);
    lagen.forEach((l, i) => m.setMatrixAt(i, l));
    this.inhalt.add(m);
    m.computeBoundingBox();
    this.kasten.union(m.boundingBox!);
  }
  /** Achsenkreuz an einer Stelle */
  kreuz(lage: THREE.Matrix4, laenge = 0.8, namen = false): void {
    const o = new THREE.Vector3().setFromMatrixPosition(lage);
    (['x', 'y', 'z'] as const).forEach((a, i) => {
      const e = new THREE.Vector3(...ACHSE[a]).multiplyScalar(laenge).applyMatrix4(lage);
      this.strecken([[o.toArray() as V3, e.toArray() as V3]], (['rot', 'gut', 'a'] as const)[i], 4, { vorn: true });
      if (namen) this.schild(a, e.toArray() as V3, 'achse');
    });
  }
  schild(text: string, ort: V3, art = ''): void {
    const e = el('span.schild', null, text);
    if (art) e.classList.add(art);
    this.ueber.append(e);
    this.schilder.push({ ort, e });
  }
  /** Raster auf dem Boden, Kästchen sind 1 m groß */
  grund(groesse = 10, mitte: V3 = [0, 0, 0]): void {
    const l: [V3, V3][] = [], h = groesse / 2;
    for (let i = 0; i <= groesse; i++) l.push([[i - h, -h, 0], [i - h, h, 0]], [[-h, i - h, 0], [h, i - h, 0]]);
    const s = this.strich(l.flat(2), 'blass', 1);
    s.position.set(...mitte);
    this.boden.add(s);
  }

  setzeGriffe(liste: IGriff[]): void {
    for (const [id, x] of this.griffe) if (!liste.some(g => g.id === id)) { x.e.remove(); this.griffe.delete(id); }
    for (const g of liste) {
      let x = this.griffe.get(g.id);
      if (!x) {
        const e = el('button.griff', { type: 'button' });
        x = { g, e };
        const id = g.id;
        e.onpointerdown = ev => { ev.preventDefault(); e.focus(); e.setPointerCapture(ev.pointerId); this.ziehenAnfang(id, ev); this.griffe.get(id)?.g.gewaehlt?.(); };
        e.onpointermove = ev => this.ziehen(id, ev);
        e.onpointerup = e.onpointercancel = () => { this.zug = null; };
        e.onkeydown = ev => this.taste(id, ev);
        this.ueber.append(e);
        this.griffe.set(id, x);
      }
      x.g = g;
      x.e.textContent = g.text ?? '';
      x.e.dataset.farbe = g.farbe ?? '';
      x.e.title = `${g.name}: ziehen oder Pfeiltasten`;
      x.e.setAttribute('aria-label', x.e.title);
    }
    this.fordern();
  }
  private strahl(e: PointerEvent | MouseEvent): THREE.Raycaster {
    const r = this.el.getBoundingClientRect(), s = new THREE.Raycaster();
    s.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.kamera);
    return s;
  }
  private ziehenAnfang(id: string, e: PointerEvent): void {
    const g = this.griffe.get(id)!.g, ort = new THREE.Vector3(...g.ort), blick = this.kamera.getWorldDirection(new THREE.Vector3());
    let quer = blick.clone(), achse: V3 | undefined;
    if (g.frei.length === 1) {
      achse = ACHSE[g.frei];
      const a = new THREE.Vector3(...achse);
      quer = blick.clone().sub(a.clone().multiplyScalar(blick.dot(a)));
      if (quer.lengthSq() < 1e-4) quer = blick.clone();
    } else if (g.frei.length === 2) quer = new THREE.Vector3(+!g.frei.includes('x'), +!g.frei.includes('y'), +!g.frei.includes('z'));
    const ebene = new THREE.Plane().setFromNormalAndCoplanarPoint(quer.normalize(), ort);
    const t = this.strahl(e).ray.intersectPlane(ebene, new THREE.Vector3());
    this.zug = { id, ebene, achse, versatz: t ? ort.sub(t) : new THREE.Vector3() };
  }
  private ziehen(id: string, e: PointerEvent): void {
    if (this.zug?.id !== id) return;
    const t = this.strahl(e).ray.intersectPlane(this.zug.ebene, new THREE.Vector3()), g = this.griffe.get(id)?.g;
    if (!t || !g) return;
    t.add(this.zug.versatz);
    this.melden(g, t.toArray() as V3);
  }
  private melden(g: IGriff, neu: V3): void {
    const r = g.raster ?? 0.1;
    const ort = (['x', 'y', 'z'] as const).map((a, i) => g.frei.includes(a) ? rund(neu[i], r) : g.ort[i]) as V3;
    if (ort.some((v, i) => Math.abs(v - g.ort[i]) > 1e-9)) g.bewegt(ort);
  }
  private taste(id: string, e: KeyboardEvent): void {
    const g = this.griffe.get(id)?.g;
    const weg = ({ ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, 1, 0], ArrowDown: [0, -1, 0], PageUp: [0, 0, 1], PageDown: [0, 0, -1] } as Record<string, V3>)[e.key];
    if (!g || !weg) return;
    e.preventDefault();
    // Wer nur nach oben kann, soll das auch mit den Pfeilen können.
    const w: V3 = g.frei.includes('z') && !g.frei.includes('y') && weg[1] ? [0, 0, weg[1]] : g.frei === 'y' && weg[0] ? [0, weg[0], 0] : weg;
    this.melden(g, g.ort.map((v, i) => v + w[i] * (g.raster ?? 0.1)) as V3);
  }

  beiKlick(netz: THREE.Mesh, tun: IKlick['tun']): void { this.klicks.push({ netz, tun }); }
  private treffen(e: MouseEvent): void {
    const t = this.strahl(e).intersectObjects(this.klicks.map(k => k.netz), false)[0];
    if (t) this.klicks.find(k => k.netz === t.object)!.tun(t.faceIndex ?? 0, e);
  }

  /** Beim ersten Mal und nach einem Wechsel passt sich die Kamera ein. Sonst bleibt, was jemand eingestellt hat. */
  fertig(neu = false): void {
    if (neu) this.vonHand = false;
    if (neu || !this.eingepasst) this.blicken(this.blick); else if (!this.vonHand && !this.zug) this.nachfuehren();
    this.fordern();
  }
  /** Geht nur weiter weg, nie näher: Sonst sähe es beim Vergrößern aus, als änderte sich nichts. */
  private nachfuehren(): void {
    const k = this.kasten.getBoundingSphere(new THREE.Sphere()), weite = this.kamera.position.distanceTo(this.steuerung.target);
    if (this.weit(k.radius) + k.center.distanceTo(this.steuerung.target) * 0.8 > weite * 1.15) this.blicken(this.blick);
  }
  private weit(radius: number): number {
    const halb = Math.min(this.kamera.fov, this.kamera.fov * this.kamera.aspect) * Math.PI / 360;
    return radius / Math.sin(halb) * 1.05;
  }
  setzeBlick(b: V3): void { this.blick = b; }
  blicken(richtung: V3): void {
    if (this.kasten.isEmpty()) return;
    this.blick = richtung;
    const k = this.kasten.getBoundingSphere(new THREE.Sphere()), d = this.weit(Math.max(k.radius, 0.2));
    this.steuerung.target.copy(k.center);
    this.kamera.position.copy(k.center).addScaledVector(new THREE.Vector3(...richtung).normalize(), d);
    this.kamera.near = d / 100; this.kamera.far = d * 40; this.kamera.updateProjectionMatrix();
    this.steuerung.update();
    this.eingepasst = this.el.clientWidth > 0;
    this.vonHand = false;
    this.fordern();
  }
  private messen(): void {
    const b = this.el.clientWidth, h = this.el.clientHeight;
    if (!b || !h) return;
    this.bild.setSize(b, h, false);
    this.kamera.aspect = b / h;
    this.kamera.updateProjectionMatrix();
    if (!this.vonHand) this.blicken(this.blick);
    this.zeichnen();
  }
  fordern(): void { this.gefordert ||= requestAnimationFrame(() => { this.gefordert = 0; this.zeichnen(); }); }
  private zeichnen(): void {
    this.bild.render(this.szene, this.kamera);
    const b = this.el.clientWidth, h = this.el.clientHeight, v = new THREE.Vector3();
    const setzen = (e: HTMLElement, ort: V3) => {
      v.set(...ort).project(this.kamera);
      e.style.transform = `translate(${((v.x + 1) / 2 * b).toFixed(1)}px,${((1 - v.y) / 2 * h).toFixed(1)}px) translate(-50%,-50%)`;
      e.style.visibility = v.z < 1 ? '' : 'hidden';
    };
    const auge = this.kamera.position, s = new THREE.Raycaster();
    for (const { g, e } of this.griffe.values()) {
      setzen(e, g.ort);
      if (!g.blass) continue;
      const weg = new THREE.Vector3(...g.ort).sub(auge), weit = weg.length();
      s.set(auge, weg.normalize()); s.far = weit * 0.995;
      e.classList.toggle('dahinter', s.intersectObjects(this.klicks.map(k => k.netz), false).length > 0);
    }
    for (const s of this.schilder) setzen(s.e, s.ort);
  }
  zu(): void {
    this.beobachter.disconnect(); cancelAnimationFrame(this.gefordert); this.leeren(); this.steuerung.dispose(); this.bild.dispose(); this.bild.forceContextLoss(); this.el.remove();
  }
}
