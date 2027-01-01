/** Zeichnet Strecke und Rover als SVG. Klein unter der Zelle, groß und bewegt im Fenster „Parcours“. */
import { type IFahrt, standBei } from './fahrt';

const NS = 'http://www.w3.org/2000/svg';
const RAND = 320;

function form(name: string, klasse: string, werte: Record<string, string | number> = {}): SVGElement {
  const e = document.createElementNS(NS, name);
  e.setAttribute('class', klasse);
  for (const [k, v] of Object.entries(werte)) {
    e.setAttribute(k, String(v));
  }
  return e;
}
/** Im Bild zeigt y nach unten, in der Simulation nach oben. */
const ecken = (feld: [number, number][]) => feld.map(([x, y]) => `${x},${-y}`).join(' ');

export class Bild {
  readonly node = form('svg', 'binf-parcours-bild', { role: 'img', preserveAspectRatio: 'xMidYMid meet' });
  private spur = form('polyline', 'binf-p-spur');
  private marken = form('g', '');
  private rover = form('g', 'binf-p-rover');
  private strahl = form('line', 'binf-p-strahl');
  private ring = form('circle', 'binf-p-ring', { r: 190 });
  private ir: SVGElement[] = [];
  private gemalt = -1;

  constructor(private fahrt: IFahrt) {
    const { band, ziel, hindernisse, rover: [laenge, breite] } = fahrt.welt;
    const x = band.map(p => p[0]);
    const y = band.map(p => -p[1]);
    const [links, oben] = [Math.min(...x) - RAND, Math.min(...y) - RAND];
    this.node.setAttribute('viewBox', `${links} ${oben} ${Math.max(...x) + RAND - links} ${Math.max(...y) + RAND - oben}`);
    this.node.setAttribute('aria-label', `${fahrt.name} mit ${hindernisse.length} ${hindernisse.length === 1 ? 'Hindernis' : 'Hindernissen'}${fahrt.weit === undefined ? '' : `, gefahren: ${fahrt.weit} Prozent der Runde`}`);
    this.node.append(
      this.spur, form('polygon', 'binf-p-band', { points: ecken(band) }), form('polygon', 'binf-p-ziel', { points: ecken(ziel) }),
      ...hindernisse.map(h => form('polygon', 'binf-p-hindernis', { points: ecken(h) })), this.marken, this.rover
    );
    const [v, s] = [laenge / 2, breite / 2];
    this.strahl.setAttribute('x1', String(v));
    this.rover.append(this.ring, this.strahl);
    for (const [rx, ry] of [[v - 62, -s - 8], [v - 62, s - 14], [-v + 8, -s - 8], [-v + 8, s - 14]]) {
      this.rover.append(form('rect', 'binf-p-rad', { x: rx, y: ry, width: 54, height: 22, rx: 6 }));
    }
    this.rover.append(
      form('rect', 'binf-p-rumpf', { x: -v, y: -s + 6, width: laenge, height: breite - 12, rx: 18 }),
      form('path', 'binf-p-pfeil', { d: `M${-v + 45} -34L${v - 70} 0L${-v + 45} 34z` })
    );
    // Die vier IR-Sensoren liegen vorn, der linke zuerst
    for (const quer of [-36, -12, 12, 36]) {
      const punkt = form('circle', 'binf-p-ir', { cx: 100, cy: quer, r: 10 });
      this.ir.push(punkt);
      this.rover.append(punkt);
    }
    this.stelle(0);
  }

  stelle(wo: number): void {
    const b = this.fahrt.bilder;
    const jetzt = standBei(b, wo);
    this.rover.setAttribute('transform', `translate(${jetzt.x} ${-jetzt.y}) rotate(${(-jetzt.w * 180) / Math.PI / 1000})`);
    this.ir.forEach((punkt, i) => punkt.setAttribute('class', `binf-p-ir${(jetzt.ir >> i) & 1 ? '' : ' binf-an'}`));
    this.ring.toggleAttribute('hidden', !jetzt.ton);
    this.strahl.toggleAttribute('hidden', jetzt.us === null || jetzt.us > 1500);
    this.strahl.setAttribute('x2', String(this.fahrt.welt.rover[0] / 2 + (jetzt.us ?? 0)));
    this.strahl.setAttribute('class', `binf-p-strahl${(jetzt.us ?? 9999) < 400 ? ' binf-nah' : ''}`);
    const i = Math.floor(wo);
    if (i !== this.gemalt) {
      this.gemalt = i;
      const teil: string[] = [];
      const marken: SVGElement[] = [];
      for (let k = 0; k <= Math.min(i, b.x.length - 1); k++) {
        const [x, y] = [b.x[k]!, -b.y[k]!];
        teil.push(`${x},${y}`);
        if (k && b.stoss[k]! > b.stoss[k - 1]!) {
          marken.push(form('path', 'binf-p-stoss', { d: `M${x - 60} ${y - 60}l120 120M${x + 60} ${y - 60}l-120 120` }));
        } else if (b.ton[k] && !b.ton[k - 1]) {
          marken.push(form('circle', 'binf-p-ton', { cx: x, cy: y, r: 38 }));
        }
      }
      this.spur.setAttribute('points', teil.join(' '));
      this.marken.replaceChildren(...marken);
    }
  }
}
