/** Wirklichkeit und Zwilling in einem Bild: zwei Ausschnitte derselben Kamera. Sensoren liegen als Knöpfe darüber. z zeigt nach oben, Längen sind Meter. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { el, zeichen } from './helfer.ts';
import { PLAETZE, type Bauart } from './welt.ts';

THREE.Object3D.DEFAULT_UP.set(0, 0, 1);
export type Lage = 'gut' | 'fremd' | 'alarm' | 'stumm' | 'lernt' | 'leer';
type P3 = [number, number, number];
const FARBE: Record<Lage, string> = { gut: 'ruhig', lernt: 'koerper', fremd: 'b', alarm: 'rot', stumm: 'stumm', leer: 'blass' };
/** Wohin ein Schild ausweichen darf, das Nächste zuerst */
const AUSWEICHEN = Array.from({ length: 17 * 17 }, (_, i) => [(i % 17 - 8) * 15, (Math.floor(i / 17) - 8) * 6] as const).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
/** Blickrichtung und der Quader, der immer ganz im Bild sein soll */
const BLICK: Record<Bauart, { ort: P3; von: P3; bis: P3 }> = { bruecke: { ort: [-0.22, -1, 0.22], von: [-54, -5, 0], bis: [54, 5, 11] }, haus: { ort: [-0.3, -1, 0.3], von: [-5.8, -4.3, -2.8], bis: [5.8, 4.3, 9] } };

/** Eine Hälfte des Bilds: eigener Aufbau, damit der Zwilling sich bewegen und färben kann, ohne dass die Wirklichkeit mitgeht */
class Haelfte {
  readonly szene = new THREE.Scene();
  /** Teile je Messort, die gefärbt werden */
  readonly teile = new Map<string, THREE.Mesh[]>();
  readonly gruppen = new Map<string, THREE.Group>();
  private stoffe = new Map<THREE.Mesh, string>();
  private linien: THREE.LineSegments[] = [];
  readonly wagen = new THREE.Group();
  constructor(readonly bauwerk: Bauart, readonly zwilling: boolean) {
    const sonne = new THREE.DirectionalLight(0xffffff, 2.3); sonne.position.set(-3, -5, 7);
    this.szene.add(sonne, new THREE.HemisphereLight(0xffffff, 0x8890a0, 1.7));
    if (bauwerk === 'bruecke') this.bruecke(); else this.haus();
  }
  private gruppe(name: string, ort: P3 = [0, 0, 0]): THREE.Group { const g = new THREE.Group(); g.position.set(...ort); this.gruppen.set(name, g); this.szene.add(g); return g; }
  private koerper(form: THREE.BufferGeometry, farbe: string, platz = '', in_: THREE.Object3D = this.szene, kanten = true): THREE.Mesh {
    const m = new THREE.Mesh(form, new THREE.MeshStandardMaterial({ roughness: 0.9, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, side: THREE.DoubleSide }));
    this.stoffe.set(m, farbe);
    if (kanten) { const l = new THREE.LineSegments(new THREE.EdgesGeometry(form, 20), new THREE.LineBasicMaterial()); this.linien.push(l); m.add(l); }
    if (platz) this.teile.set(platz, [...this.teile.get(platz) ?? [], m]);
    in_.add(m);
    return m;
  }
  private quader(b: P3, o: P3, farbe: string, platz = '', in_?: THREE.Object3D, kanten = true): THREE.Mesh { const m = this.koerper(new THREE.BoxGeometry(...b), farbe, platz, in_, kanten); m.position.set(...o); return m; }
  /** Umriss in der xz-Ebene, von y = von bis y = bis gezogen */
  private gezogen(punkte: [number, number][], von: number, bis: number, farbe: string, platz = '', in_?: THREE.Object3D, kanten = true): THREE.Mesh {
    const form = new THREE.ExtrudeGeometry(new THREE.Shape(punkte.map(([x, z]) => new THREE.Vector2(x, z))), { depth: bis - von, bevelEnabled: false });
    form.rotateX(Math.PI / 2); form.translate(0, bis, 0);
    return this.koerper(form, farbe, platz, in_, kanten);
  }
  private bruecke(): void {
    if (!this.zwilling) {
      this.gezogen([[-62, -3], [-62, 10], [-51, 10], [-44, 5.500], [-27, 1.500], [-12, 0.600], [8, 0.400], [11, -1.200], [29, -1.200], [32, 0.800], [42, 5], [51, 10], [62, 10], [62, -3]], -11, 11, 'gras');
      this.quader([21, 22.04, 1.1], [20, 0, -0.55], 'fluss', '', undefined, false);
      this.quader([11, 8, 0.1], [-56.500, 0, 10.05], 'strasse', '', undefined, false); this.quader([11, 8, 0.1], [56.500, 0, 10.05], 'strasse', '', undefined, false);
      this.wagen.add(this.quader([6, 2.300, 2.500], [-1, -1.700, 12.9], 'wagen', '', this.wagen), this.quader([1.800, 2.300, 2], [3.200, -1.700, 12.600], 'koerper', '', this.wagen));
      this.wagen.visible = false; this.szene.add(this.wagen);
    }
    this.quader([3, 10, 5.500], [-51.700, 0, 6.600], 'koerper', 'west', this.gruppe('west'));
    this.quader([3, 10, 5.500], [51.700, 0, 6.600], 'koerper', 'ost', this.gruppe('ost'));
    for (const [n, x] of [['pfeiler1', -20], ['pfeiler2', 20]] as const) { const g = this.gruppe(n, [x, 0, -1]); this.quader([1.700, 5, 9.300], [0, 0, 4.650], 'koerper', n, g); this.quader([4, 7, 1], [0, 0, 0.300], 'koerper', n, g); }
    for (const [n, a, b] of [['feld1', -50, -20], ['feld2', -20, 20], ['feld3', 20, 50]] as const) { const g = this.gruppe(n, [a, 0, 0]); this.quader([b - a, 5, 1.700], [(b - a) / 2, 0, 9.350], 'koerper', n, g); this.quader([b - a, 9.500, 0.500], [(b - a) / 2, 0, 10.450], 'koerper', n, g); for (const y of [-4.600, 4.600]) this.quader([b - a, 0.120, 1], [(b - a) / 2, y, 11.200], 'koerper', n, g); }
    for (const x of [-49.300, -20, 20, 49.300]) this.quader([0.800, 3.500, 0.300], [x, 0, 8.350], 'kante', '', undefined, false);
  }
  private haus(): void {
    if (!this.zwilling) {
      this.gezogen([[-8, -3.400], [-8, 0], [-5.150, 0], [-5.150, -2.850], [5.150, -2.850], [5.150, 0], [8, 0], [8, -3.400]], -3.980, 5, 'erde');
      this.quader([2.850, 8.980, 0.060], [-6.575, 0.510, 0.030], 'gras', '', undefined, false); this.quader([2.850, 8.980, 0.060], [6.575, 0.510, 0.030], 'gras', '', undefined, false);
    }
    const raum = (n: string, x0: number, x1: number, z0: number, h: number) => { const g = this.gruppe(n), b = x1 - x0, m = (x0 + x1) / 2; this.quader([b, 8, 0.200], [m, 0, z0 - 0.100], 'koerper', n, g); this.quader([b, 0.200, h], [m, 3.900, z0 + h / 2], 'koerper', n, g); };
    raum('keller', -5, 0, -2.650, 2.450); raum('technik', 0, 5, -2.650, 2.450); raum('wohnen', -5, 0.800, 0, 2.650); raum('bad', 0.800, 5, 0, 2.650); raum('schlafen', -5, 5, 2.850, 2.500);
    const g = this.gruppe('aussen');
    this.quader([0.300, 8, 8.200], [-5.150, 0, 1.450], 'koerper', 'aussen', g); this.quader([0.300, 8, 8.200], [5.150, 0, 1.450], 'koerper', 'aussen', g);
    this.quader([0.150, 7.800, 2.650], [0.800, 0, 1.325], 'koerper', 'bad', this.gruppen.get('bad')); this.quader([0.150, 7.800, 2.450], [0, 0, -1.425], 'koerper', 'technik', this.gruppen.get('technik'));
    this.gezogen([[-5.800, 5.300], [0, 9], [5.800, 5.300], [5.300, 5.300], [0, 8.600], [-5.300, 5.300]], -4.300, 4.300, 'dach', '', g);
    for (const [x, z] of [[-2.400, 1.550], [2.900, 1.550], [0, 4.250]]) this.quader([1.500, 0.120, 1.200], [x, 3.780, z], 'glas');
    this.quader([0.900, 0.700, 1.500], [3.900, 3, -1.900], 'kante');
  }
  faerben(hole: (n: string) => THREE.Color, lagen: Map<string, Lage> | null): void {
    for (const [m, farbe] of this.stoffe) {
      const ort = [...this.teile].find(([, l]) => l.includes(m))?.[0], lage = ort && lagen ? lagen.get(ort) ?? 'leer' : null, stoff = m.material as THREE.MeshStandardMaterial;
      stoff.color = hole(lage ? FARBE[lage] : this.zwilling ? 'blass' : farbe);
      // Worüber der Zwilling nichts weiß, bleibt durchsichtig.
      const durch = this.zwilling && (!lage || lage === 'leer');
      if (stoff.transparent !== durch) { stoff.transparent = durch; stoff.needsUpdate = true; }
      stoff.opacity = durch ? 0.28 : 1; stoff.depthWrite = !durch;
    }
    for (const l of this.linien) (l.material as THREE.LineBasicMaterial).color = hole('kante');
  }
  weg(): void { this.szene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); for (const s of [m.material].flat()) s?.dispose(); }); }
}

export class Szene {
  readonly el = el('div.szene');
  readonly echt: Haelfte;
  readonly zwilling: Haelfte;
  readonly kopfEcht = el('div.kopfzeile');
  readonly kopfZwilling = el('div.kopfzeile');
  private bild: THREE.WebGLRenderer;
  private kamera = new THREE.PerspectiveCamera(26, 2, 0.5, 900);
  private steuerung: OrbitControls;
  private ueber = el('div.ueber');
  private marken = new Map<string, { ort: P3; e: HTMLElement; zweite: boolean }>();
  private gefordert = 0;
  private vonHand = false;
  private beobachter: ResizeObserver;
  constructor(readonly bauwerk: Bauart) {
    this.bild = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.bild.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); this.bild.setScissorTest(true);
    const c = this.bild.domElement;
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Zwei 3D-Ansichten: das Bauwerk und sein digitaler Zwilling. Ziehen dreht, das Mausrad zoomt.');
    this.el.classList.add(bauwerk);
    this.echt = new Haelfte(bauwerk, false); this.zwilling = new Haelfte(bauwerk, true);
    this.el.append(c, this.kopfEcht, this.kopfZwilling, this.ueber, el('button.still.zurueck', { type: 'button', title: 'Ganz zeigen', 'aria-label': 'Ganz zeigen', onclick: () => { this.vonHand = false; this.messen(); } }, zeichen('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5')));
    this.steuerung = new OrbitControls(this.kamera, c);
    this.steuerung.maxPolarAngle = Math.PI * 0.55;
    this.steuerung.addEventListener('change', () => this.fordern()); this.steuerung.addEventListener('start', () => { this.vonHand = true; });
    this.beobachter = new ResizeObserver(() => this.messen()); this.beobachter.observe(this.el);
  }
  farbe = (n: string): THREE.Color => new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(`--${n}`).trim());
  /** Brücken sind breit: übereinander. Häuser sind hoch: nebeneinander. Auf dem Handy immer übereinander. */
  private get gestapelt(): boolean { return this.bauwerk === 'bruecke' || this.el.clientWidth < 520; }
  private messen(): void {
    const b = this.el.clientWidth, h = this.el.clientHeight;
    if (!b || !h) return;
    this.el.classList.toggle('gestapelt', this.gestapelt);
    this.bild.setSize(b, h, false);
    const B = this.gestapelt ? b : b / 2, H = this.gestapelt ? h / 2 : h, k = BLICK[this.bauwerk];
    this.kamera.aspect = B / H; this.kamera.updateProjectionMatrix();
    if (!this.vonHand) {
      // Oben bleibt Platz für die Beschriftung, bei der Brücke rechts auch für den Umschalter. Nach ein paar Schritten sitzt der Quader genau im Rest.
      const halb = Math.tan(this.kamera.fov * Math.PI / 360), ziel = new THREE.Vector3().addVectors(new THREE.Vector3(...k.von), new THREE.Vector3(...k.bis)).multiplyScalar(0.5), ort = new THREE.Vector3(...k.ort).normalize(), v = new THREE.Vector3(), rechts = new THREE.Vector3(), hoch = new THREE.Vector3();
      const oben = 1 - 2 * Math.min(0.25, (b < 520 ? 48 : 32) / H), unten = -0.95, links = -0.97, rand = this.bauwerk === 'bruecke' && b >= 520 ? 1 - 300 / B : 0.97;
      let d = 60;
      for (let i = 0; i < 12; i++) {
        this.kamera.position.copy(ziel).addScaledVector(ort, d); this.kamera.lookAt(ziel); this.kamera.updateMatrixWorld();
        let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
        for (let e = 0; e < 8; e++) { v.set((e & 1 ? k.bis : k.von)[0], (e & 2 ? k.bis : k.von)[1], (e & 4 ? k.bis : k.von)[2]).project(this.kamera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
        rechts.setFromMatrixColumn(this.kamera.matrixWorld, 0); hoch.setFromMatrixColumn(this.kamera.matrixWorld, 1);
        ziel.addScaledVector(rechts, ((x0 + x1) / 2 - (links + rand) / 2) * halb * this.kamera.aspect * d).addScaledVector(hoch, ((y0 + y1) / 2 - (oben + unten) / 2) * halb * d);
        d *= Math.max((x1 - x0) / (rand - links), (y1 - y0) / (oben - unten));
      }
      this.steuerung.target.copy(ziel); this.kamera.position.copy(ziel).addScaledVector(ort, d); this.steuerung.update();
    }
    this.fordern();
  }
  /** Setzt HTML an die Messorte, links am Bauwerk und rechts am Zwilling */
  markieren(echt: Map<string, HTMLElement>, zwilling: Map<string, HTMLElement>): void {
    this.ueber.replaceChildren(); this.marken.clear();
    for (const [l, zweite] of [[echt, false], [zwilling, true]] as const) for (const [id, e] of l) { this.marken.set(`${id}${zweite}`, { ort: PLAETZE[this.bauwerk].find(p => p.id === id)!.ort, e, zweite }); this.ueber.append(e); }
    this.fordern();
  }
  fordern(): void { this.gefordert ||= requestAnimationFrame(() => { this.gefordert = 0; this.zeichnen(); }); }
  private zeichnen(): void {
    const b = this.el.clientWidth, h = this.el.clientHeight, s = this.gestapelt, B = s ? b : b / 2, H = s ? h / 2 : h;
    if (!b || !h) return;
    // Der Ursprung liegt bei WebGL unten links.
    for (const [q, x, y] of [[this.echt, 0, s ? H : 0], [this.zwilling, s ? 0 : B, 0]] as const) { this.bild.setViewport(x, y, B, H); this.bild.setScissor(x, y, B, H); this.bild.render(q.szene, this.kamera); }
    const v = new THREE.Vector3(), belegt: [number, number, number, number][] = [];
    for (const { ort, e, zweite } of this.marken.values()) {
      v.set(...ort).project(this.kamera);
      const x = (v.x + 1) / 2 * B + (zweite && !s ? B : 0), y = (1 - v.y) / 2 * H + (zweite && s ? H : 0), rand = e.offsetWidth / 2 + 2, links = zweite && !s ? B : 0;
      const da = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1, hoehe = e.offsetHeight, oben = zweite && s ? H : 0, X = Math.min(links + B - rand, Math.max(links + rand, x));
      // Überdeckt das Schild ein anderes, weicht es ein Stück aus.
      let Y = y, X2 = X;
      const frei = (u: number, t: number): boolean => u - rand >= links - 1 && u + rand <= links + B + 1 && t - hoehe / 2 >= oben + 2 && t + hoehe / 2 <= oben + H - 2 && belegt.every(([a, b2, c, d]) => Math.abs(u - a) >= (e.offsetWidth + c) / 2 + 1 || Math.abs(t - b2) >= (hoehe + d) / 2 + 1);
      if (da) { const n = AUSWEICHEN.find(([dx, dy]) => frei(X + dx, y + dy)); if (n) { X2 = X + n[0]; Y = y + n[1]; } belegt.push([X2, Y, e.offsetWidth, hoehe]); }
      e.style.transform = `translate(${X2.toFixed(1)}px,${Y.toFixed(1)}px) translate(-50%,-50%)`;
      e.style.visibility = da ? '' : 'hidden';
    }
  }
  zu(): void { this.beobachter.disconnect(); cancelAnimationFrame(this.gefordert); this.echt.weg(); this.zwilling.weg(); this.steuerung.dispose(); this.bild.dispose(); this.bild.forceContextLoss(); this.el.remove(); }
}
