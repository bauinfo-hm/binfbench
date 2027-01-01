/** Die 3D-Ansicht. Gezeichnet wird nur, wenn sich etwas ändert, damit Laptops und Handys kühl bleiben. */
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import { ANFANGS_AUS } from './begriffe.ts';
import type { INetz, Modell, Punkt } from './lesen.ts';
import { type ISchnittteil, schneiden } from './schnittflaeche.ts';

/** Ein zusammenhängender Speicherblock aus vielen Bauteilen. So bleiben auch Zehntausende Bauteile flüssig. */
interface IBlock {
  netz: T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>;
  voll: Uint32Array;
  modell: Modell;
}
interface IStueck {
  block: IBlock;
  ecke: number;
  ecken: number;
  start: number;
  anzahl: number;
  farbe: Farbe;
}
export type Farbe = [number, number, number, number];
/** Ein Bauteil mit Form */
export interface ITeil {
  nr: number;
  modell: Modell;
  id: number;
  klasse: string;
  kiste: T.Box3;
  stuecke: IStueck[];
  /** Diagonale der Kiste in Metern */
  readonly umfang: number;
}
export type Achse = 'hoehe' | 'laengs' | 'quer';
export interface ISchnitt {
  achse: Achse;
  /** Lage in Metern, in IFC-Koordinaten */
  lage: number;
  umgekehrt: boolean;
}
/** Standort und Blickziel in IFC-Koordinaten */
export type Blick = [number, number, number, number, number, number];

const HOECHSTENS = 3e6; // Ecken je Block
const linear = Float32Array.from({ length: 256 }, (_, i) => new T.Color().setRGB(i / 255, 0, 0, T.SRGBColorSpace).r);
const u16 = (x: number) => Math.round(linear[Math.max(0, Math.min(255, Math.round(x * 255)))] * 65535);
const RICHTUNG: Record<Achse, T.Vector3> = { hoehe: new T.Vector3(0, -1, 0), laengs: new T.Vector3(-1, 0, 0), quer: new T.Vector3(0, 0, 1) };
const INDEX: Record<Achse, number> = { laengs: 0, hoehe: 1, quer: 2 };
/** Blick auf das Modell, wie ihn der Würfel oben rechts anbietet */
export type Seite = 'vorn' | 'rechts' | 'hinten' | 'links' | 'oben' | 'unten';
export const SEITEN: [Seite, string, [number, number, number]][] = [
  ['vorn', 'Vorn', [0, 0, 1]], ['rechts', 'Rechts', [1, 0, 0]], ['hinten', 'Hinten', [0, 0, -1]], ['links', 'Links', [-1, 0, 0]], ['oben', 'Oben', [0, 1, 0.001]], ['unten', 'Unten', [0, -1, 0.001]]
];
const AUSWAHL = 0x1f5eff, ZWEITE = 0xe66a00;

export class Szene {
  readonly teile: ITeil[] = [];
  readonly verborgen = new Set<ITeil>();
  auswahl: ITeil[] = [];
  schnitt: ISchnitt | null = null;
  messung: [Punkt, Punkt] | null = null;
  /** Alles außer der Auswahl ist fast durchsichtig. */
  durchsicht = false;
  /** Verschiebung ins Blickfeld, in IFC-Koordinaten. Sie gilt für alle Modelle zugleich. */
  versatz: Punkt = [0, 0, 0];
  beiBlick: (gefuehrt: boolean) => void = () => undefined;

  private zeichner: T.WebGLRenderer;
  private szene = new T.Scene();
  private kamera = new T.PerspectiveCamera(45, 1, 0.1, 1000);
  private steuerung: OrbitControls;
  private ebene = new T.Plane(new T.Vector3(0, -1, 0), 1e9);
  private bloecke: IBlock[] = [];
  private je = new Map<Modell, Map<number, ITeil>>();
  private marke = new T.Group();
  private linie = new T.Group();
  private schild = document.createElement('div');
  private kappe = new T.Group();
  private kappen = new Map<ITeil, ISchnittteil>();
  private kappeAlt = false;
  /** Ecken der Schnittflächen, an denen das Messen einrastet */
  private kappenecken: T.Vector3[] = [];
  private amSchnitt = false;
  private gefaerbt: ((t: ITeil) => Farbe | null) | null = null;
  /** Was über dem Bild an einer Stelle des Modells klebt: Nadeln der Anmerkungen, der Griff am Schnitt */
  private angeheftet = new Map<string, { knoten: HTMLElement; punkt: Punkt }[]>();
  private ueber = document.createElement('div');
  private bild = 0;
  private flug = 0;
  /** Bewegt sich die Kamera gerade, weil sie der Ansicht von vorn folgt? */
  private gefuehrt = false;
  private ziel = new T.WebGLRenderTarget(1, 1);
  private sucher = new T.ShaderMaterial({
    side: T.DoubleSide, clipping: true, clippingPlanes: [this.ebene],
    vertexShader: '#include <clipping_planes_pars_vertex>\nattribute vec4 nr; varying vec4 vNr; void main() { vNr = nr;\n#include <begin_vertex>\n#include <project_vertex>\n#include <clipping_planes_vertex>\n }',
    fragmentShader: '#include <clipping_planes_pars_fragment>\nvarying vec4 vNr; void main() {\n#include <clipping_planes_fragment>\n gl_FragColor = vNr; }'
  });

  /** Schnittflächen liegen in der Ebene und sind schraffiert, wie in einer Zeichnung. */
  private schraffur = new T.ShaderMaterial({
    side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: 'attribute vec2 ort; attribute vec3 farbe; varying vec2 vOrt; varying vec3 vFarbe; void main() { vOrt = ort; vFarbe = farbe; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vOrt; varying vec3 vFarbe; void main() {
      float s = (vOrt.x + vOrt.y) * 9.0, fein = fwidth(s), strich = 1.0 - smoothstep(0.1, 0.1 + fein * 1.5, abs(fract(s) - 0.5));
      gl_FragColor = vec4(mix(vFarbe, vFarbe * 0.3, strich * (1.0 - smoothstep(0.3, 0.8, fein)) * 0.75), 1.0);
      #include <colorspace_fragment>
    }`
  });

  constructor(private halter: HTMLElement) {
    this.zeichner = new T.WebGLRenderer({ antialias: true, alpha: true });
    this.zeichner.localClippingEnabled = true;
    const flaeche = this.flaeche;
    flaeche.tabIndex = 0;
    flaeche.className = 'modellbild'; // daran finden Lektionen das Bild, um es auf dem Beamer zu spiegeln
    flaeche.setAttribute('role', 'application');
    flaeche.setAttribute('aria-label', '3D-Ansicht. Pfeiltasten drehen, Plus und Minus zoomen, Pos1 zeigt das ganze Modell.');
    this.schild.className = 'masszahl';
    this.schild.hidden = true;
    this.ueber.className = 'ueber';
    halter.append(flaeche, this.schild, this.ueber);
    this.szene.add(new T.HemisphereLight(0xffffff, 0x9a9aa5, 2.1), this.kappe, this.marke, this.linie, this.kamera);
    const licht = new T.DirectionalLight(0xffffff, 1.5);
    licht.position.set(2, 3, 2); // geht mit der Kamera mit, so liegt nie eine Seite ganz im Dunkeln
    this.kamera.add(licht, licht.target);
    licht.target.position.set(0, 0, -5);
    this.steuerung = new OrbitControls(this.kamera, flaeche);
    this.steuerung.zoomToCursor = true;
    this.steuerung.maxPolarAngle = Math.PI - 0.01;
    this.steuerung.addEventListener('start', () => {
      this.gefuehrt = false;
      cancelAnimationFrame(this.flug);
      this.flug = 0;
    });
    this.steuerung.addEventListener('change', () => {
      this.malen();
      this.beiBlick(this.gefuehrt);
    });
    flaeche.addEventListener('keydown', e => this.taste(e));
    new ResizeObserver(() => this.malen()).observe(halter);
  }

  get flaeche(): HTMLCanvasElement {
    return this.zeichner.domElement;
  }

  private taste(e: KeyboardEvent): void {
    const dreh: Record<string, [number, number]> = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] };
    const seite = SEITEN[Number(e.key) - 1];
    const zoom: Record<string, number> = { '+': 0.85, '-': 1.18 };
    const weg = this.kamera.position.clone().sub(this.steuerung.target);
    if (e.ctrlKey || e.metaKey || e.altKey || !this.teile.length) {
      return;
    }
    if (dreh[e.key]) {
      const k = new T.Spherical().setFromVector3(weg);
      k.theta += dreh[e.key][0];
      k.phi = Math.max(0.01, Math.min(Math.PI - 0.01, k.phi + dreh[e.key][1]));
      weg.setFromSpherical(k);
    } else if (zoom[e.key]) {
      weg.multiplyScalar(zoom[e.key]);
    } else if (e.key === 'Home') {
      e.preventDefault();
      return this.ganz();
    } else if (seite) {
      return this.vonSeite(seite[0]);
    } else {
      return;
    }
    e.preventDefault();
    this.gefuehrt = false;
    this.kamera.position.copy(this.steuerung.target).add(weg);
    this.steuerung.update();
  }

  // ---- Modelle ------------------------------------------------------------------------------

  hinzu(modell: Modell, netze: INetz[]): void {
    const meine = new Map<number, ITeil>();
    this.je.set(modell, meine);
    for (const glas of [false, true]) {
      let gruppe: INetz[] = [], ecken = 0;
      const fertig = () => {
        if (gruppe.length) {
          this.block(modell, gruppe, glas, meine);
        }
        gruppe = [];
        ecken = 0;
      };
      for (const n of netze) {
        if (n.farbe[3] < 0.99 === glas && n.dreiecke.length) {
          if (ecken + n.ecken.length / 3 > HOECHSTENS) {
            fertig();
          }
          gruppe.push(n);
          ecken += n.ecken.length / 3;
        }
      }
      fertig();
    }
    for (const t of meine.values()) {
      if (ANFANGS_AUS.has(t.klasse)) {
        this.verborgen.add(t);
      }
    }
    this.sichtbarkeit();
  }

  private block(modell: Modell, netze: INetz[], glas: boolean, meine: Map<number, ITeil>): void {
    const e = netze.reduce((s, n) => s + n.ecken.length / 3, 0), d = netze.reduce((s, n) => s + n.dreiecke.length, 0);
    const ort = new Float32Array(e * 3), farbe = new Uint16Array(e * 4), nr = new Uint8Array(e * 4), voll = new Uint32Array(d);
    const form = new T.BufferGeometry();
    const block: IBlock = {
      voll, modell,
      netz: new T.Mesh(form, new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: T.DoubleSide, clippingPlanes: [this.ebene], transparent: glas, depthWrite: !glas }))
    };
    const punkt = new T.Vector3();
    let a = 0, b = 0;
    for (const n of netze) {
      let t = meine.get(n.id);
      if (!t) {
        t = { nr: this.teile.length + 1, modell, id: n.id, klasse: modell.klasseVon(n.id), kiste: new T.Box3(), stuecke: [], get umfang() { return this.kiste.getSize(new T.Vector3()).length(); } };
        meine.set(n.id, t);
        this.teile.push(t);
      }
      const anzahl = n.ecken.length / 3;
      for (let i = 0; i < anzahl; i++) {
        punkt.set(n.ecken[3 * i] + n.ursprung[0], n.ecken[3 * i + 1] + n.ursprung[1], n.ecken[3 * i + 2] + n.ursprung[2]);
        t.kiste.expandByPoint(punkt);
        punkt.toArray(ort, 3 * (a + i));
        nr.set([t.nr & 255, (t.nr >> 8) & 255, (t.nr >> 16) & 255, 255], 4 * (a + i));
      }
      for (let i = 0; i < n.dreiecke.length; i++) {
        voll[b + i] = n.dreiecke[i] + a;
      }
      const s: IStueck = { block, ecke: a, ecken: anzahl, start: b, anzahl: n.dreiecke.length, farbe: n.farbe };
      t.stuecke.push(s);
      this.malFarbe(farbe, s, n.farbe);
      a += anzahl;
      b += n.dreiecke.length;
    }
    form.setAttribute('position', new T.BufferAttribute(ort, 3));
    form.setAttribute('color', new T.BufferAttribute(farbe, 4, true));
    form.setAttribute('nr', new T.BufferAttribute(nr, 4, true));
    form.setIndex(new T.BufferAttribute(voll.slice(), 1));
    block.netz.renderOrder = glas ? 1 : 0;
    this.bloecke.push(block);
    this.szene.add(block.netz);
  }

  private malFarbe(ziel: Uint16Array, s: IStueck, f: Farbe): void {
    const wert = [u16(f[0]), u16(f[1]), u16(f[2]), Math.round(f[3] * 65535)];
    for (let i = s.ecke; i < s.ecke + s.ecken; i++) {
      ziel.set(wert, 4 * i);
    }
  }

  weg(modell: Modell): void {
    this.bloecke = this.bloecke.filter(b => {
      if (b.modell === modell) {
        b.netz.removeFromParent();
        b.netz.geometry.dispose();
        b.netz.material.dispose();
      }
      return b.modell !== modell;
    });
    this.je.get(modell)?.forEach(t => {
      this.verborgen.delete(t);
      delete this.teile[t.nr - 1]; // die Nummern der übrigen bleiben
    });
    this.je.delete(modell);
    this.waehlen(this.auswahl.filter(t => t.modell !== modell));
  }

  teil(modell: Modell, id: number): ITeil | undefined {
    return this.je.get(modell)?.get(id);
  }
  /** Die Bauteile eines Modells, immer in derselben Reihenfolge */
  von(modell: Modell): ITeil[] {
    return [...(this.je.get(modell)?.values() ?? [])].sort((a, b) => a.id - b.id);
  }
  zuSehen(t: ITeil): boolean {
    return t.modell.an && !this.verborgen.has(t);
  }

  /** Nach jeder Änderung an verborgen oder an einem Modell aufrufen */
  sichtbarkeit(): void {
    this.kappeAlt = true;
    for (const b of this.bloecke) {
      b.netz.visible = b.modell.an;
      (b.netz.geometry.index!.array as Uint32Array).set(b.voll);
      b.netz.geometry.index!.needsUpdate = true;
    }
    // Weggelassene Dreiecke fallen auf einen Punkt zusammen und kosten fast nichts.
    for (const t of this.verborgen) {
      for (const s of t.stuecke) {
        (s.block.netz.geometry.index!.array as Uint32Array).fill(0, s.start, s.start + s.anzahl);
      }
    }
    this.waehlen(this.auswahl);
  }

  /** null stellt die Farben der Datei wieder her */
  einfaerben(farbe: ((t: ITeil) => Farbe | null) | null): void {
    this.gefaerbt = farbe;
    this.kappeAlt = true;
    for (const t of this.teile) {
      const neu = t && farbe?.(t);
      for (const s of t?.stuecke ?? []) {
        this.malFarbe(s.block.netz.geometry.attributes.color.array as Uint16Array, s, neu ? [neu[0], neu[1], neu[2], s.farbe[3] < 0.99 ? 0.55 : 1] : s.farbe);
      }
    }
    this.bloecke.forEach(b => (b.netz.geometry.attributes.color.needsUpdate = true));
    this.malen();
  }

  waehlen(teile: ITeil[]): void {
    this.auswahl = teile;
    this.kappeAlt = true;
    for (const m of [...this.marke.children] as T.Mesh[]) {
      m.geometry.deleteAttribute('position'); // gehört dem Block und darf nicht mit weg
      m.geometry.dispose();
      m.material instanceof T.Material && m.material.dispose();
      m.removeFromParent();
    }
    for (const t of teile.filter(x => this.zuSehen(x))) {
      // Bei einer Kollision soll man die beiden auseinanderhalten.
      const color = this.durchsicht && teile.length === 2 && t === teile[1] ? ZWEITE : AUSWAHL;
      for (const s of t.stuecke) {
        const form = new T.BufferGeometry();
        form.setAttribute('position', s.block.netz.geometry.attributes.position);
        form.setIndex(new T.BufferAttribute(s.block.voll.slice(s.start, s.start + s.anzahl), 1));
        const m = new T.Mesh(form, new T.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.35, flatShading: true, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, clippingPlanes: [this.ebene] }));
        // Was in der Wand oder hinter dem Dach steckt, scheint schwach durch. Sonst sucht man es vergeblich.
        const durch = new T.Mesh(form, new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthTest: false, depthWrite: false, clippingPlanes: [this.ebene] }));
        durch.renderOrder = 3;
        m.frustumCulled = durch.frustumCulled = false;
        this.marke.add(m, durch);
      }
    }
    this.malen();
  }

  durchsehen(an: boolean): void {
    this.durchsicht = an;
    this.waehlen(this.auswahl);
    for (const { netz } of this.bloecke) {
      const m = netz.material, klar = netz.renderOrder === 1 || an;
      Object.assign(m, { transparent: klar, depthWrite: !klar, opacity: an ? 0.13 : 1, needsUpdate: true });
    }
    this.malen();
  }

  // ---- Blick ----------------------------------------------------------------------------------

  private nachWelt(p: T.Vector3): Punkt {
    return [p.x + this.versatz[0], -p.z + this.versatz[1], p.y + this.versatz[2]];
  }
  private vonWelt([x, y, z]: Punkt): T.Vector3 {
    return new T.Vector3(x - this.versatz[0], z - this.versatz[2], -(y - this.versatz[1]));
  }

  get blick(): Blick {
    return this.alsBlick(this.kamera.position, this.steuerung.target);
  }
  alsBlick(ort: T.Vector3, ziel: T.Vector3): Blick {
    return [...this.nachWelt(ort), ...this.nachWelt(ziel)].map(x => Math.round(x * 1000) / 1000) as Blick;
  }
  get seitenverhaeltnis(): number {
    return this.halter.clientWidth / this.halter.clientHeight || 1.5;
  }
  get blickwinkel(): number {
    return this.kamera.fov;
  }

  /** Ist von dort wenigstens eines dieser Bauteile zu sehen? */
  zuErkennen(b: Blick, teile: ITeil[]): boolean {
    const { kamera } = this, ort = kamera.position.clone(), lage = kamera.quaternion.clone(), k = this.flaeche.getBoundingClientRect();
    const setzen = () => kamera.updateMatrixWorld(true);
    kamera.position.copy(this.vonWelt([b[0], b[1], b[2]]));
    kamera.lookAt(this.vonWelt([b[3], b[4], b[5]]));
    setzen();
    // Die Mitte einer Wand ist oft ein Fenster. Deshalb zählen auch ein paar Stellen auf der Oberfläche.
    const stellen = (t: ITeil) => {
      const s = t.stuecke[0], ort = s.block.netz.geometry.attributes.position;
      return [t.kiste.getCenter(new T.Vector3()), ...[0, 0.25, 0.5, 0.75, 0.95].map(a => {
        const i = s.start + 3 * Math.floor((a * s.anzahl) / 3);
        return [0, 1, 2].reduce((m, k) => m.add(new T.Vector3().fromBufferAttribute(ort, s.block.voll[i + k])), new T.Vector3()).divideScalar(3);
      })];
    };
    const da = teile.slice(0, 6).some(t => stellen(t).some(x => {
      const p = x.project(kamera);
      return Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && p.z < 1 && teile.includes(this.treffen(k.left + ((p.x + 1) / 2) * k.width, k.top + ((1 - p.y) / 2) * k.height)!);
    }));
    kamera.position.copy(ort);
    kamera.quaternion.copy(lage);
    setzen();
    return da;
  }

  /** weich: true fliegt sanft hin, eine Zahl gleitet so viele Millisekunden gleichmäßig. So läuft „Folgen“ ohne Ruckeln. */
  blicken(b: Blick, weich: boolean | number = true, gefuehrt = false): void {
    this.hin(this.vonWelt([b[0], b[1], b[2]]), this.vonWelt([b[3], b[4], b[5]]), weich);
    this.gefuehrt = gefuehrt;
  }

  /** Fliegt die Kamera gerade? Dann ist der jetzige Blick nicht der, bei dem sie ankommt. */
  get unterwegs(): boolean {
    return !!this.flug;
  }
  private hin(ort: T.Vector3, ziel: T.Vector3, weich: boolean | number): void {
    cancelAnimationFrame(this.flug);
    this.flug = 0;
    this.gefuehrt = false;
    const setzen = (o: T.Vector3, z: T.Vector3) => {
      this.kamera.position.copy(o);
      this.steuerung.target.copy(z);
      this.steuerung.update();
      this.malen();
    };
    if (!weich || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return setzen(ort, ziel);
    }
    const o = this.kamera.position.clone(), z = this.steuerung.target.clone(), los = performance.now();
    const schritt = (jetzt: number) => {
      const t = Math.min(1, Math.max(0, jetzt - los) / (weich === true ? 450 : weich)), k = weich === true ? t * t * (3 - 2 * t) : t;
      setzen(o.clone().lerp(ort, k), z.clone().lerp(ziel, k));
      this.flug = t < 1 ? requestAnimationFrame(schritt) : 0;
    };
    this.flug = requestAnimationFrame(schritt);
  }

  /** Die Kiste um alles, was zu sehen ist. Einzelne weit entfernte Punkte, etwa ein Vermessungspunkt, zählen nicht mit. */
  private kiste(teile: ITeil[]): T.Box3 {
    const alle = new T.Box3();
    teile.forEach(t => alle.union(t.kiste));
    if (teile.length < 8) {
      return alle;
    }
    const mitten = (['x', 'y', 'z'] as const).map(a => teile.map(t => (t.kiste.min[a] + t.kiste.max[a]) / 2).sort((p, q) => p - q));
    const bei = (k: number) => new T.Vector3(...mitten.map(m => m[Math.round(k * (m.length - 1))]));
    const kern = new T.Box3(bei(0.1), bei(0.9));
    kern.expandByScalar(Math.max(5, kern.getSize(new T.Vector3()).length() * 2));
    const dicht = new T.Box3();
    teile.filter(t => t.kiste.intersectsBox(kern)).forEach(t => dicht.union(t.kiste));
    return dicht.isEmpty() ? alle : dicht;
  }

  ganz(weich = true): void {
    const da = this.teile.filter(t => t && this.zuSehen(t));
    this.auf(da.length ? da : this.teile.filter(Boolean), weich, new T.Vector3(-0.55, 0.45, 0.8));
  }

  vonSeite(seite: Seite): void {
    const da = this.teile.filter(t => t && this.zuSehen(t));
    this.auf(da.length ? da : this.teile.filter(Boolean), true, new T.Vector3(...SEITEN.find(s => s[0] === seite)![2]));
  }
  /** Drehung der Kamera als CSS, für den Würfel. In CSS zeigt y nach unten. */
  get drehung(): string {
    const m = this.kamera.matrixWorldInverse.elements;
    return `matrix3d(${[m[0], -m[1], m[2], 0, -m[4], m[5], -m[6], 0, m[8], -m[9], m[10], 0, 0, 0, 0, 1].map(x => x.toFixed(5)).join()})`;
  }

  /** Bauteile formatfüllend zeigen. Ohne Richtung bleibt der Blick, wie er ist. */
  auf(teile: ITeil[], weich = true, richtung?: T.Vector3): void {
    const b = this.blickAuf(teile, richtung);
    if (b) {
      this.hin(...b, weich);
    }
  }
  blickAuf(teile: ITeil[], richtung?: T.Vector3): [ort: T.Vector3, ziel: T.Vector3] | null {
    if (!teile.length) {
      return null;
    }
    const k = this.kiste(teile), kugel = k.getBoundingSphere(new T.Sphere());
    const halb = (this.kamera.fov * Math.PI) / 360, eng = Math.atan(Math.tan(halb) * Math.min(1, this.seitenverhaeltnis));
    const r = (richtung ?? this.kamera.position.clone().sub(this.steuerung.target)).clone().normalize();
    return [kugel.center.clone().addScaledVector(r, Math.max(0.5, (kugel.radius * (richtung ? 1 : 1.5)) / Math.sin(eng))), kugel.center];
  }

  /** Mitte eines Bauteils in IFC-Koordinaten */
  mitte(t: ITeil): Punkt {
    return this.nachWelt(t.kiste.getCenter(new T.Vector3()));
  }
  /** Unter- und Oberkante in Metern, in IFC-Koordinaten */
  hoehe(t: ITeil): [unten: number, oben: number] {
    return [t.kiste.min.y + this.versatz[2], t.kiste.max.y + this.versatz[2]];
  }
  /** Alle Dreiecke eines Bauteils an einem Stück */
  koerper(t: ITeil): { ecken: Float32Array; dreiecke: Uint32Array } {
    const ecken = new Float32Array(3 * t.stuecke.reduce((n, s) => n + s.ecken, 0)), dreiecke = new Uint32Array(t.stuecke.reduce((n, s) => n + s.anzahl, 0));
    let a = 0, b = 0;
    for (const s of t.stuecke) {
      ecken.set((s.block.netz.geometry.attributes.position.array as Float32Array).subarray(3 * s.ecke, 3 * (s.ecke + s.ecken)), 3 * a);
      for (let i = 0; i < s.anzahl; i++) {
        dreiecke[b + i] = s.block.voll[s.start + i] - s.ecke + a;
      }
      a += s.ecken;
      b += s.anzahl;
    }
    return { ecken, dreiecke };
  }

  /** Oberfläche und Rauminhalt. Beide zusammen verraten auch eine andere Form in derselben Kiste. */
  inhalt(t: ITeil): [flaeche: number, raum: number] {
    const { ecken: e, dreiecke: d } = this.koerper(t), { x, y, z } = t.kiste.min;
    let flaeche = 0, raum = 0;
    for (let i = 0; i < d.length; i += 3) {
      const a = 3 * d[i], b = 3 * d[i + 1], c = 3 * d[i + 2];
      const ux = e[b] - e[a], uy = e[b + 1] - e[a + 1], uz = e[b + 2] - e[a + 2], vx = e[c] - e[a], vy = e[c + 1] - e[a + 1], vz = e[c + 2] - e[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      flaeche += Math.hypot(nx, ny, nz) / 2;
      raum += (nx * (e[a] - x) + ny * (e[a + 1] - y) + nz * (e[a + 2] - z)) / 6;
    }
    return [flaeche, raum];
  }

  /** Ausdehnung der Modelle entlang einer Achse, in IFC-Koordinaten */
  spannweite(achse: Achse): [von: number, bis: number] {
    const k = this.kiste(this.teile.filter(t => t?.modell.an && !ANFANGS_AUS.has(t.klasse)));
    const a = this.nachWelt(k.min), b = this.nachWelt(k.max), i = { laengs: 0, quer: 1, hoehe: 2 }[achse];
    return [Math.min(a[i], b[i]), Math.max(a[i], b[i])];
  }

  schneiden(s: ISchnitt | null): void {
    this.schnitt = s;
    this.kappen.clear();
    this.kappeAlt = true;
    if (s) {
      const i = { laengs: 0, quer: 1, hoehe: 2 }[s.achse], p = [...this.versatz] as Punkt;
      p[i] = s.lage;
      this.ebene.setFromNormalAndCoplanarPoint(RICHTUNG[s.achse].clone().multiplyScalar(s.umgekehrt ? -1 : 1), this.vonWelt(p));
    } else {
      this.ebene.set(new T.Vector3(0, -1, 0), 1e9);
    }
    this.malen();
  }

  /** Lage des Schnitts im Blickfeld */
  get schnittlage(): { achse: 'x' | 'y' | 'z'; lage: number } | null {
    const s = this.schnitt;
    return s && { achse: (['x', 'y', 'z'] as const)[INDEX[s.achse]], lage: -this.ebene.constant * (this.ebene.normal.x + this.ebene.normal.y + this.ebene.normal.z) };
  }
  /** Mitte der Schnittebene in IFC-Koordinaten. Dort sitzt der Griff. */
  get schnittmitte(): Punkt | null {
    const s = this.schnitt;
    if (!s) {
      return null;
    }
    return (['laengs', 'quer', 'hoehe'] as const).map(a => {
      const [von, bis] = this.spannweite(a);
      return a === s.achse ? s.lage : (von + bis) / 2;
    }) as Punkt;
  }
  /** Um wie viele Meter wandert der Schnitt, wenn jemand den Griff auf dem Bildschirm so weit zieht? */
  schnittweg(dx: number, dy: number): number {
    const s = this.schnitt, mitte = this.schnittmitte;
    if (!s || !mitte) {
      return 0;
    }
    const daneben = [...mitte] as Punkt;
    daneben[{ laengs: 0, quer: 1, hoehe: 2 }[s.achse]] += 1;
    const [a, b] = [mitte, daneben].map(p => this.vonWelt(p).project(this.kamera)), x = ((b.x - a.x) * this.halter.clientWidth) / 2, y = (-(b.y - a.y) * this.halter.clientHeight) / 2, n = x * x + y * y;
    // Schaut man genau entlang, gibt es keine Richtung auf dem Bildschirm. Dann zählt hoch und runter.
    return n < 16 ? -dy / 40 : (dx * x + dy * y) / n;
  }

  private kappeBauen(): void {
    this.kappeAlt = false;
    for (const k of [...this.kappe.children] as T.Mesh[]) {
      k.geometry.dispose();
      k.removeFromParent();
    }
    this.kappenecken = [];
    const lage = this.schnittlage;
    if (!lage) {
      return;
    }
    const a = INDEX[this.schnitt!.achse], u = a === 0 ? 1 : 0, v = a === 2 ? 1 : 2, { achse } = lage, gewaehlt = new Set(this.auswahl);
    // Ein Haar auf der Seite, die stehen bleibt: So trifft ein Klick die Fläche und nicht das Leere.
    const ebene = lage.lage + 0.0005 * this.ebene.normal.getComponent(a);
    const ort: number[] = [], flach: number[] = [], farbe: number[] = [], nr: number[] = [], linien: number[] = [];
    const punkt = (ziel: number[], x: number, y: number) => {
      const p = [0, 0, 0];
      [p[a], p[u], p[v]] = [ebene, x, y];
      ziel.push(...p);
    };
    for (const t of this.teile) {
      if (!t || !this.zuSehen(t) || t.kiste.min[achse] >= lage.lage || t.kiste.max[achse] < lage.lage || (this.durchsicht && !gewaehlt.has(t))) {
        continue;
      }
      let k = this.kappen.get(t);
      if (!k) {
        this.kappen.set(t, (k = schneiden(t, a, lage.lage)));
      }
      const f = gewaehlt.has(t) ? new T.Color(AUSWAHL) : new T.Color().setRGB(...((this.gefaerbt?.(t) ?? t.stuecke[0].farbe).slice(0, 3) as Punkt), T.SRGBColorSpace);
      for (let i = 0; i < k.flaeche.length; i += 2) {
        punkt(ort, k.flaeche[i], k.flaeche[i + 1]);
        flach.push(k.flaeche[i], k.flaeche[i + 1]);
        farbe.push(f.r, f.g, f.b);
        nr.push(t.nr & 255, (t.nr >> 8) & 255, (t.nr >> 16) & 255, 254);
      }
      for (let i = 0; i < k.umriss.length; i += 2) {
        punkt(linien, k.umriss[i], k.umriss[i + 1]);
      }
    }
    if (!linien.length) {
      return;
    }
    const form = new T.BufferGeometry();
    form.setAttribute('position', new T.Float32BufferAttribute(ort, 3));
    form.setAttribute('ort', new T.Float32BufferAttribute(flach, 2));
    form.setAttribute('farbe', new T.Float32BufferAttribute(farbe, 3));
    form.setAttribute('nr', new T.BufferAttribute(new Uint8Array(nr), 4, true));
    const netz = new T.Mesh(form, this.schraffur), rand = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(linien, 3)), new T.LineBasicMaterial({ color: 0x111111 }));
    netz.frustumCulled = rand.frustumCulled = false;
    rand.renderOrder = 2;
    rand.name = 'rand';
    this.kappe.add(netz, rand);
    for (let i = 0; i < linien.length; i += 3) {
      this.kappenecken.push(new T.Vector3(linien[i], linien[i + 1], linien[i + 2]));
    }
  }

  /** Hängt Knöpfe an Stellen im Modell. Jede Gruppe ersetzt ihre vorigen. */
  anheften(gruppe: string, was: { knoten: HTMLElement; punkt: Punkt }[]): void {
    this.angeheftet.get(gruppe)?.forEach(x => !was.some(y => y.knoten === x.knoten) && x.knoten.remove());
    this.angeheftet.set(gruppe, was);
    was.forEach(x => x.knoten.parentElement !== this.ueber && this.ueber.append(x.knoten));
    this.malen();
  }

  // ---- Zeichnen und treffen ---------------------------------------------------------------------

  malen(): void {
    this.bild ||= requestAnimationFrame(() => {
      this.bild = 0;
      this.jetztMalen();
    });
  }
  private jetztMalen(): void {
    const { clientWidth: w, clientHeight: h } = this.halter;
    if (!w || !h) {
      return;
    }
    const fein = Math.min(devicePixelRatio, 2), groesse = this.zeichner.getSize(new T.Vector2());
    if (groesse.x !== w || groesse.y !== h || this.zeichner.getPixelRatio() !== fein) {
      this.zeichner.setPixelRatio(fein);
      this.zeichner.setSize(w, h, false);
      this.kamera.aspect = w / h;
    }
    const weit = Math.max(1, this.kamera.position.distanceTo(this.steuerung.target));
    this.kamera.near = weit / 200;
    this.kamera.far = weit * 60 + 2000;
    this.kamera.updateProjectionMatrix();
    if (this.kappeAlt) {
      this.kappeBauen();
    }
    this.zeichner.render(this.szene, this.kamera);
    this.schildSetzen();
    this.kleben();
  }

  /** Bild der Ansicht als PNG, höchstens so breit */
  foto(breite = 900): string {
    this.jetztMalen();
    const q = this.flaeche, k = Math.min(1, breite / q.width), b = document.createElement('canvas');
    b.width = Math.round(q.width * k);
    b.height = Math.round(q.height * k);
    const s = b.getContext('2d')!;
    s.fillStyle = getComputedStyle(this.halter).backgroundColor;
    s.fillRect(0, 0, b.width, b.height);
    s.drawImage(q, 0, 0, b.width, b.height);
    return b.toDataURL('image/png');
  }

  /** Welches Bauteil liegt unter dieser Stelle? Die Grafikkarte zeichnet dafür ein einziges Pixel mit Nummern statt Farben. */
  treffen(x: number, y: number): ITeil | null {
    const k = this.flaeche.getBoundingClientRect(), rand = this.kappe.getObjectByName('rand');
    if (this.kappeAlt) {
      this.kappeBauen();
    }
    rand && (rand.visible = false);
    this.kamera.setViewOffset(k.width, k.height, x - k.left, y - k.top, 1, 1);
    this.marke.visible = this.linie.visible = false;
    this.szene.overrideMaterial = this.sucher;
    const klar = this.zeichner.getClearAlpha();
    this.zeichner.setClearAlpha(0);
    this.zeichner.setRenderTarget(this.ziel);
    this.zeichner.clear();
    this.zeichner.render(this.szene, this.kamera);
    const p = new Uint8Array(4);
    this.zeichner.readRenderTargetPixels(this.ziel, 0, 0, 1, 1, p);
    this.zeichner.setRenderTarget(null);
    this.zeichner.setClearAlpha(klar);
    this.szene.overrideMaterial = null;
    this.marke.visible = this.linie.visible = true;
    rand && (rand.visible = true);
    this.amSchnitt = p[3] === 254;
    this.kamera.clearViewOffset();
    return p[3] ? this.teile[p[0] + (p[1] << 8) + (p[2] << 16) - 1] ?? null : null;
  }

  /** Punkt auf der Oberfläche, der nächsten Ecke zuliebe etwas verschoben */
  punkt(x: number, y: number): Punkt | null {
    const t = this.treffen(x, y);
    if (!t) {
      return null;
    }
    const k = this.flaeche.getBoundingClientRect(), maus = new T.Vector2(((x - k.left) / k.width) * 2 - 1, 1 - ((y - k.top) / k.height) * 2);
    const strahl = new T.Raycaster();
    strahl.setFromCamera(maus, this.kamera);
    let bester: T.Vector3 | null = this.amSchnitt ? strahl.ray.intersectPlane(this.ebene, new T.Vector3()) : null, dreieck: T.Vector3[] = bester ? [...this.kappenecken] : [];
    for (const s of bester ? [] : t.stuecke) {
      const ort = s.block.netz.geometry.attributes.position, ecke = (i: number) => new T.Vector3().fromBufferAttribute(ort, s.block.voll[i]);
      for (let i = s.start; i < s.start + s.anzahl; i += 3) {
        const d = [ecke(i), ecke(i + 1), ecke(i + 2)], p = strahl.ray.intersectTriangle(d[0], d[1], d[2], false, new T.Vector3());
        if (p && this.ebene.distanceToPoint(p) >= -1e-4 && (!bester || p.distanceTo(strahl.ray.origin) < bester.distanceTo(strahl.ray.origin))) {
          bester = p;
          dreieck = d;
        }
      }
    }
    if (!bester) {
      return null;
    }
    const weit = (p: T.Vector3) => {
      const q = p.clone().project(this.kamera);
      return Math.hypot(((q.x - maus.x) * k.width) / 2, ((q.y - maus.y) * k.height) / 2);
    };
    const nah = dreieck.sort((a, b) => weit(a) - weit(b))[0];
    return this.nachWelt(weit(nah) < 14 ? nah : bester);
  }

  messen(m: [Punkt, Punkt] | null): void {
    this.messung = m;
    for (const k of [...this.linie.children] as T.Line[]) {
      k.geometry.dispose();
      k.removeFromParent();
    }
    if (m) {
      const form = new T.BufferGeometry().setFromPoints(m.map(p => this.vonWelt(p)));
      this.linie.add(new T.Line(form, new T.LineBasicMaterial({ color: 0xfc5555, depthTest: false })), new T.Points(form, new T.PointsMaterial({ color: 0xfc5555, size: 9, sizeAttenuation: false, depthTest: false })));
      this.linie.children.forEach(k => (k.renderOrder = 5));
    }
    this.malen();
  }

  private kleben(): void {
    const { clientWidth: w, clientHeight: h } = this.halter;
    for (const { knoten, punkt } of [...this.angeheftet.values()].flat()) {
      const p = this.vonWelt(punkt).project(this.kamera);
      knoten.hidden = p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1;
      knoten.style.transform = `translate(${((p.x + 1) / 2) * w}px, ${((1 - p.y) / 2) * h}px)`;
    }
  }

  private schildSetzen(): void {
    const m = this.messung;
    const mitte = m && this.vonWelt(m[0]).lerp(this.vonWelt(m[1]), 0.5).project(this.kamera);
    this.schild.hidden = !mitte || mitte.z > 1 || m![0].every((x, i) => x === m![1][i]);
    if (mitte && !this.schild.hidden) {
      const meter = Math.hypot(...[0, 1, 2].map(i => m![1][i] - m![0][i]));
      this.schild.textContent = `${meter.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;
      this.schild.style.transform = `translate(-50%, -50%) translate(${((mitte.x + 1) / 2) * this.halter.clientWidth}px, ${((1 - mitte.y) / 2) * this.halter.clientHeight}px)`;
    }
  }
}
