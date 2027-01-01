/** Zerlegt Text in Wortstücke, genau wie beim Training des Modells (BPE auf Bytes). */
const ZEICHEN = (() => { // jedes Byte als druckbares Zeichen, so steht es in der Wortliste
  const z = [];
  let n = 0;
  for (let b = 0; b < 256; b++) z[b] = String.fromCharCode((b > 32 && b < 127) || (b > 160 && b !== 173) ? b : 256 + n++);
  return z;
})();
const BYTE = new Map(ZEICHEN.map((z, b) => [z, b]));
const TEILE = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;

export function zerleger({ worte, verbindungen }) {
  const nummer = new Map(worte.map((w, i) => [w, i]));
  const rang = new Map(verbindungen.map((v, i) => [v, i]));
  const bytes = worte.map((w, i) => (i < 5 ? new Uint8Array() : Uint8Array.from(w, z => BYTE.get(z) ?? 63)));
  const wort = w => {
    let t = Array.from(new TextEncoder().encode(w), b => ZEICHEN[b]);
    while (t.length > 1) {
      let best = Infinity, wo = -1;
      for (let i = 0; i < t.length - 1; i++) { const r = rang.get(`${t[i]} ${t[i + 1]}`); if (r < best) { best = r; wo = i; } }
      if (wo < 0) break;
      t.splice(wo, 2, t[wo] + t[wo + 1]);
    }
    return t.map(x => nummer.get(x) ?? 3);
  };
  const lesen = ids => { const b = ids.flatMap(i => [...bytes[i]]); return new TextDecoder().decode(Uint8Array.from(b)); };
  return { zerlegen: text => (text.match(TEILE) ?? []).flatMap(wort), text: lesen, worte: bytes.length };
}
