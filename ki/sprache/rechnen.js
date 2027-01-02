/** Lädt das Modell in den Rechenkern (kern.wasm) und rechnet damit. Läuft im Arbeiter und in den Tests. */
import { zerleger } from './zerlegen.js';

const LANG = 256;
const halb = h => { const e = (h >> 10) & 31, m = h & 1023, v = h & 32768 ? -1 : 1; return e ? v * 2 ** (e - 15) * (1 + m / 1024) : v * 2 ** -24 * m; };

export async function modellLaden(holen, fortschritt = () => {}) {
  const art = JSON.parse(new TextDecoder().decode(await holen('modell.json')));
  const { instance } = await WebAssembly.instantiate(await holen('kern.wasm'), {});
  const k = instance.exports;
  const start = (k.heap() + 15) & ~15;
  const kommas = (start + art.klein + 15) & ~15;
  const ende = kommas + (art.genau + art.halb / 2) * 4;
  k.memory.grow(Math.max(0, Math.ceil((ende - k.memory.buffer.byteLength) / 65536)));
  const speicher = new Uint8Array(k.memory.buffer);
  const rest = new Uint8Array(art.bytes - art.klein);
  let da = 0;
  for (let t = 1; t <= art.teile; t++) {
    const d = await holen(`modell-${t}.bin`, n => fortschritt((da + n) / art.bytes));
    const grenze = Math.max(0, Math.min(d.length, art.klein - da));
    speicher.set(d.subarray(0, grenze), start + da);
    if (grenze < d.length) rest.set(d.subarray(grenze), da + grenze - art.klein);
    da += d.length;
    fortschritt(da / art.bytes);
  }
  if (da !== art.bytes) throw new Error('Das Modell ist unvollständig angekommen.');
  // Maße und genaue Zahlen so ordnen, wie der Kern sie liest
  const ziel = new Float32Array(k.memory.buffer, kommas);
  const h = new Uint16Array(rest.buffer, 0, art.halb / 2);
  const g = new Float32Array(rest.buffer.slice(art.halb));
  let z = 0, hi = 0, gi = 0;
  const genau = n => { ziel.set(g.subarray(gi, gi + n), z); z += n; gi += n; };
  const mass = n => { for (let i = 0; i < n; i++) ziel[z++] = halb(h[hi++]); };
  genau(art.zeilen); genau(LANG);
  for (let l = 0; l < 12; l++) { genau(4 * 768); for (const [aus, ein] of [[2304, 768], [768, 768], [3072, 768], [768, 3072]]) { mass(aus * ein / 32); genau(aus); } }
  genau(2 * 768);
  k.einrichten(kommas, start, art.zeilen);
  const woerter = zerleger(JSON.parse(new TextDecoder().decode(await holen('woerter.json'))));
  const ergebnis = new Float32Array(k.memory.buffer, k.ergebnisOrt(), art.zeilen);

  let verlauf = [];
  /** Rechnet nur, was seit dem letzten Mal neu ist. Die Werte für das nächste Stück stehen danach in „ergebnis“. */
  function rechnen(ids) {
    if (!ids.length || ids.length > LANG) throw new Error(ids.length ? 'Der Text ist zu lang für dieses Modell.' : 'Schreib zuerst einen Satzanfang.');
    let n = 0;
    while (n < ids.length - 1 && n < verlauf.length && verlauf[n] === ids[n]) n++;
    for (let p = n; p < ids.length; p++) k.schritt(ids[p], p, p === ids.length - 1 ? 1 : 0);
    verlauf = ids.slice();
    return ergebnis;
  }
  /** Die 768 Zahlen, mit denen das Modell ein Stück beschreibt */
  const reihen = new Int8Array(k.memory.buffer, start, art.zeilen * 768);
  const achtung = new Float32Array(k.memory.buffer, k.achtungOrt(), 144 * LANG);
  const stand = new Float32Array(k.memory.buffer, k.standOrt(), 13 * 768);
  /** Rechnet den Text von vorn und hält fest, was innen passiert: je Stelle die Blicke aller 144 Köpfe, für die letzte alle Zwischenstände. */
  function mitschreiben(ids) {
    verlauf = [];
    const blicke = ids.map((id, p) => {
      k.schritt(id, p, 0);
      const a = new Float32Array(144 * (p + 1));
      for (let c = 0; c < 144; c++) a.set(achtung.subarray(c * LANG, c * LANG + p + 1), c * (p + 1));
      return a;
    });
    return { blicke, stand: stand.slice() };
  }
  const nachSchicht = l => { k.raten(l); return ergebnis; };
  const schalten = an => { verlauf = []; k.schalten(an.reduce((b, x, l) => b | (x ? 1 << l : 0), 0)); };
  return { ...woerter, rechnen, mitschreiben, nachSchicht, schalten, reihen, LANG };
}
