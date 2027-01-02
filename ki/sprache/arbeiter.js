/** Arbeiter neben der Seite: nimmt Aufträge { nr, tun, … } an und antwortet mit { nr, ergebnis } oder { nr, fehler }. */
import { modellLaden } from './rechnen.js';

let m, mitte, laengen;
const LAGER = 'binf-ki-sprache-1'; // bei einem neuen Modell hochzählen

/** Holt eine Datei und merkt sie sich im Browser, damit das Modell nur einmal durchs Netz muss. */
async function holen(ort, name, melden) {
  const adresse = new URL(name, ort).href;
  const lager = await caches.open(LAGER).catch(() => null);
  const merken = lager && name !== 'kern.wasm';
  let a = merken ? await lager.match(adresse) : null;
  const neu = !a;
  if (!a) a = await fetch(adresse);
  if (!a.ok) throw new Error('Das Sprachmodell ließ sich nicht laden. Prüf deine Internetverbindung.');
  const teile = [];
  let n = 0;
  for (const r = a.body.getReader(); ;) { const { done, value } = await r.read(); if (done) break; teile.push(value); n += value.length; melden?.(n); }
  const alles = new Uint8Array(n);
  let o = 0;
  for (const t of teile) { alles.set(t, o); o += t.length; }
  if (neu && merken) await lager.put(adresse, new Response(alles)).catch(() => undefined);
  return alles;
}

/** Aus den Werten des Modells Wahrscheinlichkeiten machen. Viel Mut ebnet sie ein, wenig Mut schärft sie. */
const chancen = (ids, mut) => anteile(m.rechnen(ids), mut);
function anteile(e, mut = 1) {
  let h = -Infinity;
  for (const v of e) if (v > h) h = v;
  const p = new Float64Array(e.length);
  let s = 0;
  for (let i = 5; i < e.length; i++) s += p[i] = Math.exp((e[i] - h) / mut);
  for (let i = 5; i < e.length; i++) p[i] /= s;
  return p;
}
const beste = (p, n) => {
  const b = [];
  for (let i = 0; i < p.length; i++) if (b.length < n || p[i] > p[b.at(-1)]) { let k = b.length; while (k && p[b[k - 1]] < p[i]) k--; b.splice(k, 0, i); if (b.length > n) b.pop(); }
  return b;
};
const liste = (p, n) => beste(p, n).map(id => ({ id, text: m.text([id]), p: p[id] }));
const ids = t => (Array.isArray(t) ? t : m.zerlegen(t));

const auftraege = {
  async laden({ ort, kern }) {
    for (const n of await caches.keys().catch(() => [])) if (n.startsWith('binf-ki-sprache-') && n !== LAGER) await caches.delete(n);
    m = await modellLaden((n, melden) => holen(n === 'kern.wasm' ? kern : ort, n, melden), anteil => postMessage({ anteil }));
    return {};
  },
  stuecke: ({ text }) => ids(text).map(id => ({ id, text: m.text([id]) })),
  /** Mit „ganz“ steht in „rest“, wie ein angefangenes Wort wohl weitergeht. Die Wahrscheinlichkeit gilt für das erste Stück. */
  naechste({ text, n = 6, ganz }) {
    const davor = ids(text), l = liste(chancen(davor), n);
    if (ganz) for (const x of l) {
      x.rest = '';
      for (const w = [...davor, x.id]; /\p{L}$/u.test(x.text) && w.length < davor.length + 5;) {
        const [id] = beste(m.rechnen(w), 1), t = m.text([id]);
        if (!/^[\p{L}-]/u.test(t)) break;
        w.push(id); x.rest += t;
      }
    }
    return l;
  },
  /** Wie wahrscheinlich ist genau dieses Wort? Besteht es aus mehreren Stücken, zählen alle zusammen. */
  wort({ text, wort }) {
    const davor = ids(text), w = m.zerlegen(` ${wort}`);
    let p = 1, platz = 1;
    w.forEach((id, i) => {
      const c = chancen([...davor, ...w.slice(0, i)]);
      if (!i) for (const v of c) if (v > c[id]) platz++;
      p *= c[id];
    });
    return { p, platz, stuecke: w.length };
  },
  /** Die 40 wahrscheinlichsten Stücke so breit, wie der Würfel sie trifft */
  band({ text, mut }) {
    const davor = ids(text), echt = chancen(davor);
    if (!mut) return liste(echt, 1).map(x => ({ ...x, breit: 1 }));
    const c = chancen(davor, mut), b = beste(c, 40), s = b.reduce((a, i) => a + c[i], 0);
    return b.map(id => ({ id, text: m.text([id]), p: echt[id], breit: c[id] / s }));
  },
  /** Was im Inneren passiert: nach jeder Schicht der Zwischenstand, der Tipp und wohin jedes Stück geschaut hat */
  innen({ text, an }) {
    const i = ids(text);
    if (!i.length || i.length > 40) throw new Error(i.length ? 'Nimm zum Hineinschauen einen kürzeren Satz.' : 'Schreib zuerst einen Satzanfang.');
    m.schalten(an);
    try {
      const { blicke, stand } = m.mitschreiben(i);
      const schichten = Array.from({ length: 13 }, (_, l) => {
        const z = stand.subarray(l * 768, l * 768 + 768);
        let h = 0;
        for (const v of z) h += v * v;
        h = Math.sqrt(h / 768) || 1;
        // Jede Zahl im Verhältnis zur üblichen Größe in dieser Schicht
        return { liste: liste(anteile(m.nachSchicht(l)), 5), zahlen: Array.from(z, v => +(v / h).toFixed(2)) };
      });
      // Mittel der 12 Köpfe je Schicht
      const wohin = Array.from({ length: 12 }, (_, l) => blicke.map((b, p) => Array.from({ length: p + 1 }, (_, j) => { let s = 0; for (let k = 0; k < 12; k++) s += b[(l * 12 + k) * (p + 1) + j]; return s / 12; })));
      return { stuecke: i.map(id => ({ id, text: m.text([id]) })), schichten, wohin };
    } finally { m.schalten(Array(12).fill(true)); }
  },
  /** Ein Stück würfeln, nur unter den 40 wahrscheinlichsten */
  wuerfeln({ text, mut }) {
    const davor = ids(text);
    const echt = chancen(davor);
    if (!mut) { const [id] = beste(echt, 1); return { id, text: m.text([id]), p: echt[id] }; }
    const c = chancen(davor, mut), b = beste(c, 40);
    let r = Math.random() * b.reduce((s, i) => s + c[i], 0), id = b[0];
    for (const i of b) { r -= c[i]; if (r <= 0) { id = i; break; } }
    return { id, text: m.text([id]), p: echt[id] };
  },
  /** Lässt jedes Wort einmal weg: Wie viel Wahrscheinlichkeit verliert das Wort, das sie am liebsten hätte? */
  ohne({ worte }) {
    const c = chancen(ids(worte.join(' ')));
    const [id] = beste(c, 1);
    const verlust = worte.map((_, i) => { const t = worte.filter((_, k) => k !== i).join(' '); return t ? c[id] - chancen(ids(t))[id] : 0; });
    return { wort: m.text([id]), p: c[id], verlust };
  },
  /** Wörter, die das Modell mit ähnlichen Zahlen beschreibt */
  nachbarn({ wort, n = 12 }) {
    const B = 768, r = m.reihen, zahl = r.length / B;
    const k = m.zerlegen(` ${wort}`);
    if (k.length > 1) return { stuecke: k.map(i => m.text([i])) };
    if (!mitte) {
      mitte = new Float64Array(B);
      for (let i = 0; i < r.length; i++) mitte[i % B] += r[i] / zahl;
      laengen = new Float64Array(zahl);
      for (let z = 0; z < zahl; z++) { let s = 0; for (let i = 0; i < B; i++) s += (r[z * B + i] - mitte[i]) ** 2; laengen[z] = Math.sqrt(s); }
    }
    const w = new Float64Array(B);
    for (let i = 0; i < B; i++) w[i] = (r[k[0] * B + i] - mitte[i]) / laengen[k[0]];
    const nah = new Float64Array(zahl);
    for (let z = 5; z < zahl; z++) { let s = 0; for (let i = 0; i < B; i++) s += (r[z * B + i] - mitte[i]) * w[i]; nah[z] = s / laengen[z]; }
    const da = new Set([wort.toLowerCase()]), aus = [];
    for (const i of beste(nah, 80)) {
      const t = m.text([i]);
      // Nur ganze Wörter zeigen, jedes einmal
      if (!/^ [\p{L}\d-]{2,}$/u.test(t) || da.has(t.trim().toLowerCase())) continue;
      da.add(t.trim().toLowerCase());
      aus.push({ wort: t.trim(), naehe: nah[i] });
      if (aus.length === n) break;
    }
    return { zahlen: Array.from(r.subarray(k[0] * B, k[0] * B + 8)), aus };
  }
};
let schlange = Promise.resolve();
onmessage = ({ data: a }) => { schlange = schlange.then(async () => { try { postMessage({ nr: a.nr, ergebnis: await auftraege[a.tun](a) }); } catch (f) { console.warn(f); postMessage({ nr: a.nr, fehler: f.message }); } }); };
