// Alles, was zum Beispiel „Risse im Beton“ gehört. Das Werkzeug selbst kennt nur zwei Gruppen von Bildern.
export { BETON, BOGEN, LERNEN, MARKEN } from './fotos.js';

const dunkel = '#26221f';

function linie(c, punkte, breite) {
  c.strokeStyle = dunkel;
  c.lineCap = c.lineJoin = 'round';
  for (let i = 1; i < punkte.length; i++) {
    c.lineWidth = breite(i);
    c.beginPath();
    c.moveTo(...punkte[i - 1]);
    c.lineTo(...punkte[i]);
    c.stroke();
  }
}

/** Gezeichnete Motive auf 256 × 256 Punkten. z liefert Zufall zwischen 0 und 1. */
export const MOTIVE = {
  riss: {
    name: 'Riss',
    malen(c, z) {
      let x = 50 + z() * 150;
      const p = [];
      for (let y = -6; y < 264; y += 13) {
        p.push([x, y]);
        x = Math.min(240, Math.max(16, x + (z() - 0.5) * 42));
      }
      linie(c, p, () => 5 + z() * 8);
    }
  },
  schatten: {
    name: 'Schatten',
    mehrzahl: 'Schatten',
    malen(c, z) {
      const w = z() * Math.PI * 2;
      const o = (z() - 0.5) * 90;
      c.save();
      c.translate(128, 128);
      c.rotate(w);
      const v = c.createLinearGradient(o - 7, 0, o + 7, 0);
      v.addColorStop(0, 'rgba(18,18,26,0)');
      v.addColorStop(1, 'rgba(18,18,26,.56)');
      c.fillStyle = v;
      c.fillRect(-260, -260, 520, 520);
      c.restore();
    }
  },
  fuge: {
    name: 'Fuge',
    mehrzahl: 'Fugen',
    malen(c, z) {
      const w = z() * Math.PI;
      const o = (z() - 0.5) * 100;
      const [a, b] = [Math.cos(w), Math.sin(w)];
      const breite = 10 + z() * 4;
      linie(c, [[128 - b * o - a * 260, 128 + a * o - b * 260], [128 - b * o + a * 260, 128 + a * o + b * 260]], () => breite);
    }
  },
  loch: {
    name: 'Bohrloch',
    mehrzahl: 'Bohrlöcher',
    dativ: 'Bohrlöchern',
    malen(c, z) {
      c.fillStyle = dunkel;
      for (let n = 1 + z() * 2; n > 0; n--) {
        c.beginPath();
        c.arc(45 + z() * 165, 45 + z() * 165, 14 + z() * 12, 0, 7);
        c.fill();
      }
    }
  },
  gesicht: {
    name: 'Smiley',
    malen(c) {
      c.strokeStyle = c.fillStyle = dunkel;
      c.lineWidth = 9;
      c.lineCap = 'round';
      for (const [x, y, r, von, bis, voll] of [[128, 128, 88, 0, 7], [98, 104, 9, 0, 7, 1], [158, 104, 9, 0, 7, 1], [128, 134, 46, 0.4, 2.75]]) {
        c.beginPath();
        c.arc(x, y, r, von, bis);
        voll ? c.fill() : c.stroke();
      }
    }
  }
};
/** Motive, auf die die KI hereinfällt und die man ihr zeigen kann */
export const FALLEN = ['schatten', 'fuge', 'loch'];
export const KLASSEN = ['Kein Riss', 'Riss'];
