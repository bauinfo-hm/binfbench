/**
 * Legt das Sprachmodell für „KI erleben: Sprache“ unter .cache/sprachmodell ab: node werkzeuge/sprachmodell.mjs
 *
 * Vorlage ist dbmdz/german-gpt2 (MIT). Die Schichten bekommen 4 Bit je Zahl in Gruppen zu 32, Wortliste und Stellen
 * 8 Bit je Zeile, aus 509 MB werden 87 MB. Gesucht wird der Reihe nach: schon da, auf der veröffentlichten Seite, beim
 * Original. Die Prüfsummen unten gelten für alle Wege. In JavaScript, weil dort auf jedem Rechner dasselbe herauskommt.
 * Neues Modell: FASSUNG, ORIGINAL und FERTIG ändern und LAGER in ki/sprache/arbeiter.js hochzählen.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ORDNER = new URL('../.cache/sprachmodell/', import.meta.url);
const SEITE = 'https://bauinfo-hm.github.io/binfbench/ki/sprache/modell/';
const FASSUNG = 'https://huggingface.co/dbmdz/german-gpt2/resolve/0579faad6d549cb924aa34e53baf3a0b3add7cda/';
const ORIGINAL = {
  'model.safetensors': 'fb9d37175ff0520fdd688221e4c80fa5bbf123d5849d43698b8a4bc52eb0069c',
  'tokenizer.json': '3a71b5f040f581c983dc1d9b367b9fc3b82962ef240834a0adc605fdb96d7ed8'
};
const FERTIG = {
  'modell-1.bin': 'fd18e30bea0e3c8a701a9dac5b900a39388a1ab030b1f7800ae88a56e59b52a8',
  'modell-2.bin': 'bdd99771a9ca850053e6cdcc53537f0e63dbdb949de2f775805cf1e974da1588',
  'modell-3.bin': '4870e97d000416db7bbcd3b336428842b06b26e47b6d4822b0a80904fc4604b3',
  'modell.json': '69f24493cdcc4ec79364b933a2d5d4d9337d9e3d52bb138b16301c73a7f50a3f',
  'woerter.json': '96aab945aaa13d7fc88404200d8fabe3b7138d4eedcfed310ec76d0e45a292ff'
};
const LANG = 256, TEIL = 30_000_000;

const summe = d => createHash('sha256').update(d).digest('hex');
const stimmt = (ordner, soll) => Object.entries(soll).every(([n, s]) => existsSync(new URL(n, ordner)) && summe(readFileSync(new URL(n, ordner))) === s);

async function holen(basis, soll) {
  for (const [name, s] of Object.entries(soll)) {
    let d;
    for (let versuch = 1; !d; versuch++) {
      try {
        const a = await fetch(basis + name, { signal: AbortSignal.timeout(180_000) });
        if (!a.ok) throw Object.assign(new Error(`${name}: ${a.status}`), { endgueltig: a.status === 404 });
        d = Buffer.from(await a.arrayBuffer());
      } catch (f) { if (f.endgueltig || versuch === 3) throw f; }
    }
    if (summe(d) !== s) throw new Error(`${name}: Die Prüfsumme stimmt nicht.`);
    writeFileSync(new URL(name, ORDNER), d);
  }
}

/** Kommazahl mit 16 Bit, als Bitmuster */
function halb(x) {
  const e = Math.max(-14, (new Uint32Array(new Float32Array([Math.abs(x)]).buffer)[0] >>> 23) - 127);
  return (x < 0 ? 0x8000 : 0) | (((e + 15) << 10) + Math.round(Math.abs(x) / 2 ** (e - 10)) - 1024);
}

/** Je 32 Zahlen werden zu ganzen Zahlen von −8 bis 7 und einem gemeinsamen Maß. Von zehn Maßen gewinnt das mit dem kleinsten Fehler. */
function vier(m) {
  const aus = new Uint8Array(m.length / 2), mass = new Uint16Array(m.length / 32), q = new Int8Array(32), gut = new Int8Array(32);
  for (let g = 0; g < mass.length; g++) {
    const o = g * 32;
    let spitze = 0, bester = Infinity, z = 0;
    for (let i = 0; i < 32; i++) if (Math.abs(m[o + i]) > Math.abs(spitze)) spitze = m[o + i];
    for (const f of [1, 0.92, 0.85, 0.78, 0.7]) for (const v of [1, -1]) {
      const s = spitze ? spitze * v / -8 * f : 1e-9;
      let gq = 0, qq = 0, e = 0;
      for (let i = 0; i < 32; i++) { const x = Math.max(-8, Math.min(7, Math.round(m[o + i] / s))); q[i] = x; gq += m[o + i] * x; qq += x * x; }
      const k = gq / Math.max(qq, 1);
      for (let i = 0; i < 32; i++) e += (m[o + i] - q[i] * k) ** 2;
      if (e < bester) { bester = e; z = k; gut.set(q); }
    }
    for (let i = 0; i < 16; i++) aus[g * 16 + i] = (gut[i] + 8) | ((gut[i + 16] + 8) << 4);
    mass[g] = halb(z);
  }
  return [aus, mass];
}

function acht(m, breit) {
  const aus = new Int8Array(m.length), mass = new Float32Array(m.length / breit);
  for (let r = 0; r < mass.length; r++) {
    let h = 1e-9;
    for (let i = r * breit; i < (r + 1) * breit; i++) h = Math.max(h, Math.abs(m[i]));
    for (let i = r * breit; i < (r + 1) * breit; i++) aus[i] = Math.round(m[i] / (h / 127));
    mass[r] = h / 127;
  }
  return [aus, mass];
}

function umwandeln() {
  const datei = readFileSync(new URL('model.safetensors', ORDNER));
  const kopf = Number(datei.readBigUInt64LE(0)), liste = JSON.parse(datei.subarray(8, 8 + kopf));
  const werte = name => {
    const t = liste[`transformer.${name}`] ?? liste[name];
    if (t?.dtype !== 'F32') throw new Error(`${name}: fehlt oder hat keine 32 Bit.`);
    return new Float32Array(new Uint8Array(datei.subarray(8 + kopf + t.data_offsets[0], 8 + kopf + t.data_offsets[1])).buffer);
  };
  const klein = [], halbe = [], genau = [];
  const worte = werte('wte.weight');
  for (const m of [worte, werte('wpe.weight').subarray(0, LANG * 768)]) { const [a, s] = acht(m, 768); klein.push(a); genau.push(s); }
  for (let l = 0; l < 12; l++) {
    for (const n of ['ln_1', 'ln_2']) genau.push(werte(`h.${l}.${n}.weight`), werte(`h.${l}.${n}.bias`));
    for (const n of ['attn.c_attn', 'attn.c_proj', 'mlp.c_fc', 'mlp.c_proj']) {
      const w = werte(`h.${l}.${n}.weight`), b = werte(`h.${l}.${n}.bias`), aus = b.length, ein = w.length / aus;
      const quer = new Float32Array(w.length);
      for (let i = 0; i < ein; i++) for (let j = 0; j < aus; j++) quer[j * ein + i] = w[i * aus + j];
      const [a, s] = vier(quer);
      klein.push(a); halbe.push(s); genau.push(b);
    }
  }
  genau.push(werte('ln_f.weight'), werte('ln_f.bias'));
  const groesse = x => x.reduce((s, y) => s + y.byteLength, 0);
  const alles = Buffer.concat([...klein, ...halbe, ...genau].map(x => new Uint8Array(x.buffer, x.byteOffset, x.byteLength)));
  const teile = Math.ceil(alles.length / TEIL);
  for (let t = 0; t < teile; t++) writeFileSync(new URL(`modell-${t + 1}.bin`, ORDNER), alles.subarray(t * TEIL, (t + 1) * TEIL));

  // Die Reihenfolge der Verbindungen reicht, um Texte genauso zu zerlegen wie das Original.
  const z = JSON.parse(readFileSync(new URL('tokenizer.json', ORDNER), 'utf8')).model;
  const namen = Object.keys(z.vocab).sort((a, b) => z.vocab[a] - z.vocab[b]);
  if (namen.some((n, i) => z.vocab[n] !== i)) throw new Error('Die Wortliste hat Lücken.');
  writeFileSync(new URL('woerter.json', ORDNER), JSON.stringify({ worte: namen, verbindungen: z.merges.map(m => (Array.isArray(m) ? m.join(' ') : m)) }));
  writeFileSync(new URL('modell.json', ORDNER), JSON.stringify({ name: 'german-gpt2', zeilen: worte.length / 768, klein: groesse(klein), halb: groesse(halbe), genau: groesse(genau) / 4, teile, bytes: alles.length }));
}

mkdirSync(ORDNER, { recursive: true });
if (stimmt(ORDNER, FERTIG)) console.log('Sprachmodell: schon da');
else {
  try {
    await holen(SEITE, FERTIG);
    console.log('Sprachmodell: von der veröffentlichten Seite übernommen');
  } catch (f) {
    console.log(`Sprachmodell: nicht von der Seite (${f.message}), es entsteht neu aus dem Original`);
    await holen(FASSUNG, ORIGINAL);
    umwandeln();
    if (!stimmt(ORDNER, FERTIG)) { console.error('Sprachmodell: Das Ergebnis passt nicht zu den Prüfsummen in werkzeuge/sprachmodell.mjs.'); process.exit(1); }
    for (const n of Object.keys(ORIGINAL)) rmSync(fileURLToPath(new URL(n, ORDNER)));
  }
}
