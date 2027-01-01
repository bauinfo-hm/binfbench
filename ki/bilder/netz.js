/**
 * Ein kleines faltendes Netz zum Hineinschauen, ohne Bibliothek.
 * Bild (32 × 32 Grauwerte) → Detektoren (je 7 × 7 Gewichte) → mittlere Treffer je Detektor → gewichtete Summe → Sicherheit.
 * Weil nach den Detektoren nur noch gemittelt und addiert wird, lässt sich jede Entscheidung exakt auf Stellen im Bild zurückführen.
 */
export const SEITE = 32;
export const KERN = 7;
export const KARTE = SEITE - KERN + 1;
const PUNKTE = KARTE * KARTE;
/** Macht aus mittleren Treffern Zahlen in der Größenordnung von 1, damit das Lernen zügig geht. */
const SKALA = 10;

/** Wiederholbarer Zufall: dieselbe Zahl, derselbe Anfang. */
export function zufall(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Netz {
  constructor(detektoren = 6, keim = 1) {
    const z = zufall(keim);
    const g = () => Math.sqrt(-2 * Math.log(1 - z())) * Math.cos(2 * Math.PI * z());
    this.n = detektoren;
    this.kern = Float32Array.from({ length: detektoren * KERN * KERN }, () => g() * 0.12);
    this.schwelle = new Float32Array(detektoren);
    this.gewicht = Float32Array.from({ length: detektoren }, (_, i) => (i % 2 ? -0.05 : 0.05));
    this.grund = new Float32Array(1);
    this.teile = [this.kern, this.schwelle, this.gewicht, this.grund];
    this.m = this.teile.map(t => new Float32Array(t.length));
    this.v = this.teile.map(t => new Float32Array(t.length));
    this.takt = 0;
  }

  /** Alles, was das Netz zu einem Bild ausrechnet. */
  ansehen(bild, karten = new Float32Array(this.n * PUNKTE)) {
    const mittel = new Float32Array(this.n);
    let summe = this.grund[0];
    for (let k = 0; k < this.n; k++) {
      let s = 0;
      for (let y = 0, p = k * PUNKTE; y < KARTE; y++) {
        for (let x = 0; x < KARTE; x++, p++) {
          let a = this.schwelle[k];
          for (let j = 0, q = k * KERN * KERN; j < KERN; j++) {
            for (let i = 0, r = (y + j) * SEITE + x; i < KERN; i++) {
              a += this.kern[q++] * bild[r++];
            }
          }
          karten[p] = a > 0 ? a : 0;
          s += karten[p];
        }
      }
      mittel[k] = (s / PUNKTE) * SKALA;
      summe += mittel[k] * this.gewicht[k];
    }
    return { karten, mittel, summe, wert: 1 / (1 + Math.exp(-summe)) };
  }

  /** Ein Lernschritt: raten, mit der richtigen Antwort vergleichen, alle Gewichte ein wenig nachstellen. */
  lernen(bilder, marken, rate = 0.01) {
    const grad = this.teile.map(t => new Float32Array(t.length));
    const karten = new Float32Array(this.n * PUNKTE);
    let fehler = 0;
    bilder.forEach((bild, b) => {
      const { mittel, wert } = this.ansehen(bild, karten);
      const y = marken[b];
      fehler -= Math.log(Math.max(1e-7, y ? wert : 1 - wert));
      const d = (wert - y) / bilder.length;
      grad[3][0] += d;
      for (let k = 0; k < this.n; k++) {
        grad[2][k] += d * mittel[k];
        const e = (d * this.gewicht[k] * SKALA) / PUNKTE;
        for (let yy = 0, p = k * PUNKTE; yy < KARTE; yy++) {
          for (let x = 0; x < KARTE; x++, p++) {
            if (karten[p] > 0) {
              grad[1][k] += e;
              for (let j = 0, q = k * KERN * KERN; j < KERN; j++) {
                for (let i = 0, r = (yy + j) * SEITE + x; i < KERN; i++) {
                  grad[0][q++] += e * bild[r++];
                }
              }
            }
          }
        }
      }
    });
    // Adam: merkt sich, in welche Richtung es zuletzt ging
    this.takt++;
    this.teile.forEach((t, n) => {
      for (let i = 0; i < t.length; i++) {
        const g = grad[n][i] + (n === 0 ? 1e-4 * t[i] : 0);
        this.m[n][i] = 0.9 * this.m[n][i] + 0.1 * g;
        this.v[n][i] = 0.999 * this.v[n][i] + 0.001 * g * g;
        t[i] -= (rate * this.m[n][i]) / (1 - 0.9 ** this.takt) / (Math.sqrt(this.v[n][i] / (1 - 0.999 ** this.takt)) + 1e-8);
      }
    });
    return fehler / bilder.length;
  }

  /**
   * Welche Bildpunkte für die erste Klasse sprechen. Jeder Treffer wird auf die Punkte seines Fensters verteilt,
   * die ihn ausgelöst haben: dunkle Punkte, wo das Muster Dunkles sucht, und helle, wo es Helles sucht.
   */
  spuren(karten, bild) {
    const s = new Float32Array(SEITE * SEITE);
    const anteil = new Float32Array(KERN * KERN);
    for (let k = 0; k < this.n; k++) {
      if (this.gewicht[k] <= 0) continue;
      for (let p = 0; p < PUNKTE; p++) {
        const treffer = (karten[k * PUNKTE + p] * this.gewicht[k] * SKALA) / PUNKTE;
        if (!treffer) continue;
        const ort = Math.floor(p / KARTE) * SEITE + (p % KARTE);
        let summe = 0;
        for (let q = 0; q < anteil.length; q++) {
          summe += anteil[q] = Math.max(0, this.kern[k * KERN * KERN + q] * bild[ort + Math.floor(q / KERN) * SEITE + (q % KERN)]);
        }
        for (let q = 0; summe && q < anteil.length; q++) {
          s[ort + Math.floor(q / KERN) * SEITE + (q % KERN)] += (treffer * anteil[q]) / summe;
        }
      }
    }
    return s;
  }
}

/** Dreht oder spiegelt ein Bild, damit Risse in jeder Richtung zählen. art: 0 bis 7 */
export function drehen(bild, art) {
  const aus = new Float32Array(bild.length);
  const m = SEITE - 1;
  for (let y = 0; y < SEITE; y++) {
    for (let x = 0; x < SEITE; x++) {
      let [a, b] = art & 4 ? [y, x] : [x, y];
      if (art & 1) a = m - a;
      if (art & 2) b = m - b;
      aus[y * SEITE + x] = bild[b * SEITE + a];
    }
  }
  return aus;
}
