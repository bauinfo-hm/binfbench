/** Ein Netz im Klartext: Ecken sind Geometrie, Flächen sind Topologie. Beides lässt sich ändern und wird geprüft. */
import { ShapeUtils, Vector2 } from 'three';
import { einheit, el, kreuz, kurz, minus, plus, mal, punkt, type V2, type V3 } from '../helfer.ts';
import type { INetz } from '../kern.ts';
import type { IStation } from '../station.ts';

interface Z { text: string; gespreizt: number; nummern: boolean }
interface IFlaeche { ids: number[]; zeile: number; quer: V3 }
interface IGelesen { V: V3[]; Vz: number[]; F: IFlaeche[]; fehler: string }

export function lesen(text: string): IGelesen {
  const V: V3[] = [], Vz: number[] = [], F: IFlaeche[] = [], roh: [string[], number][] = [];
  let fehler = '';
  text.split('\n').forEach((z, i) => {
    const t = z.replace(/#.*/, '').trim().split(/\s+/);
    if (t[0] === 'v') {
      const c = t.slice(1, 4).map(s => Number(s.replace(',', '.')));
      if (c.length === 3 && c.every(x => Number.isFinite(x) && Math.abs(x) < 1e5)) { V.push(c as V3); Vz.push(i); } else fehler ||= `Zeile ${i + 1}: Eine Ecke braucht drei Zahlen.`;
    } else if (t[0] === 'f') roh.push([t.slice(1), i]);
    else if (t[0] && !['vn', 'vt', 'o', 'g', 's', 'usemtl', 'mtllib'].includes(t[0])) fehler ||= `Zeile ${i + 1}: „${t[0].slice(0, 12)}“ kennt das Labor nicht. Ecken beginnen mit v, Flächen mit f.`;
  });
  for (const [t, i] of roh) {
    const ids = t.map(s => parseInt(s, 10));
    if (ids.length < 3) { fehler ||= `Zeile ${i + 1}: Eine Fläche braucht mindestens drei Ecken.`; continue; }
    const falsch = ids.find(k => !(k >= 1 && k <= V.length));
    if (falsch !== undefined) { fehler ||= `Zeile ${i + 1}: Ecke ${Number.isNaN(falsch) ? '?' : falsch} gibt es nicht.`; continue; }
    const p = ids.map(k => V[k - 1]);
    // Normale nach Newell: stimmt auch bei leicht krummen und einspringenden Flächen.
    const q = p.reduce<V3>((s, a, j) => { const b = p[(j + 1) % p.length]; return [s[0] + (a[1] - b[1]) * (a[2] + b[2]), s[1] + (a[2] - b[2]) * (a[0] + b[0]), s[2] + (a[0] - b[0]) * (a[1] + b[1])]; }, [0, 0, 0]);
    F.push({ ids: ids.map(k => k - 1), zeile: i, quer: q });
  }
  return { V, Vz, F, fehler };
}
/** Zerlegt eine Fläche in Dreiecke, auch mit einspringenden Ecken */
function zerlegen(f: IFlaeche, V: V3[]): V3[] {
  const a = f.quer.map(Math.abs), k = a.indexOf(Math.max(...a)), [u, w] = [[1, 2], [2, 0], [0, 1]][k], um = f.quer[k] < 0;
  const p = f.ids.map(i => new Vector2(um ? V[i][w] : V[i][u], um ? V[i][u] : V[i][w]));
  return ShapeUtils.triangulateShape(p, []).map(t => t.map(i => f.ids[i]) as V3);
}
export function pruefen({ V, F }: IGelesen) {
  const kanten = new Map<string, number>(), gerichtet = new Map<string, number>(), benutzt = new Set<number>(), gruppe = V.map((_, i) => i);
  const wurzel = (i: number): number => gruppe[i] === i ? i : (gruppe[i] = wurzel(gruppe[i]));
  for (const f of F) f.ids.forEach((a, i) => {
    const b = f.ids[(i + 1) % f.ids.length], k = a < b ? `${a}_${b}` : `${b}_${a}`;
    benutzt.add(a); gruppe[wurzel(a)] = wurzel(b);
    kanten.set(k, (kanten.get(k) ?? 0) + 1); gerichtet.set(`${a}>${b}`, (gerichtet.get(`${a}>${b}`) ?? 0) + 1);
  });
  const offen = [...kanten].filter(k => k[1] === 1).map(k => k[0].split('_').map(Number) as V2);
  const zuviel = [...kanten].filter(k => k[1] > 2).length, verdreht = [...gerichtet.values()].filter(c => c > 1).length;
  const dreiecke = F.map(f => zerlegen(f, V));
  const vol = dreiecke.flat().reduce((s, [a, b, c]) => s + punkt(V[a], kreuz(V[b], V[c])), 0) / 6;
  const teile = new Set([...benutzt].map(wurzel)).size, euler = benutzt.size - kanten.size + F.length, zu = !!F.length && !offen.length && !zuviel;
  let krumm = 0, krummeFlaeche = -1;
  F.forEach((f, i) => { const n = einheit(f.quer); for (const k of f.ids) { const d = Math.abs(punkt(minus(V[k], V[f.ids[0]]), n)); if (d > krumm + 1e-9) { krumm = d; krummeFlaeche = i; } } });
  return { kanten, offen, zuviel, verdreht, dreiecke, vol, teile, euler, zu, krumm, krummeFlaeche, benutzt };
}

export const netzStation: IStation<Z> = {
  id: 'netz', titel: 'Ecken, Kanten, Flächen', kurz: 'Ein Netz als Text lesen, ändern und prüfen',
  start: { text: '# Würfel\nv 0 0 0\nv 2 0 0\nv 2 2 0\nv 0 2 0\nv 0 0 2\nv 2 0 2\nv 2 2 2\nv 0 2 2\nf 4 3 2 1\nf 5 6 7 8\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8', gespreizt: 0, nummern: true },
  felder: { gespreizt: { art: 'regler', name: 'Auseinanderziehen', einheit: '%', von: 0, bis: 100, schritt: 1 }, nummern: { art: 'schalter', name: 'Ecken mit Nummern zum Ziehen' } },
  werte: {
    ecken: { name: 'Ecken' }, kanten: { name: 'Kanten' }, flaechen: { name: 'Flächen' }, volumen: { name: 'Volumen', einheit: 'm³', stellen: 2 },
    offen: { name: 'offene Kanten' }, fehler: { name: 'nicht bestandene Prüfungen' }, durchbrueche: { name: 'Durchbrüche' }, krumm: { name: 'größte Krümmung einer Fläche', einheit: 'm', stellen: 2 }
  },
  auf(h) {
    let g!: IGelesen, p!: ReturnType<typeof pruefen>, alt = '', meldung = '';
    const feld = el('textarea', { spellcheck: false, 'aria-label': 'Das Netz als Text (OBJ)', rows: 15, wrap: 'off' });
    const markiert = () => g?.F.find(f => f.zeile === feld.value.slice(0, feld.selectionStart).split('\n').length - 1);
    const springen = (zeile: number) => {
      const z = feld.value.split('\n'), von = z.slice(0, zeile).join('\n').length + (zeile ? 1 : 0);
      feld.focus({ preventScroll: true }); feld.setSelectionRange(von, von + z[zeile].length);
      feld.scrollTop = Math.max(0, zeile * 21 - 120);
      h.aendern({});
    };
    feld.oninput = () => h.aendern({ text: feld.value });
    for (const e of ['click', 'keyup'] as const) feld.addEventListener(e, () => h.aendern({}));
    h.eigenes(el('div.text', null, el('p.leise', null, el('b', null, 'v'), ' = Ecke: Wo liegt sie? (Geometrie)', el('br'), el('b', null, 'f'), ' = Fläche: Welche Ecken gehören zusammen? (Topologie)'), feld));
    const sagt = h.eigenes(el('p.satz', { 'aria-live': 'polite' }));
    h.regler('gespreizt'); h.schalter('nummern');
    h.zahlen('ecken', 'kanten', 'flaechen', 'volumen');
    h.eigenes(el('h2', null, 'Ist das Netz ein Körper?'));
    h.pruefungen(() => [
      [!g.fehler, 'Lesbar.', g.fehler || 'Alle Zeilen ergeben einen Sinn.'],
      [!!g.F.length && !p.offen.length, 'Wasserdicht.', p.offen.length ? `${p.offen.length} ${p.offen.length === 1 ? 'Kante hat' : 'Kanten haben'} nur eine Fläche. Da ist ein Loch.` : 'Jede Kante verbindet genau zwei Flächen.'],
      [!p.zuviel, 'Mannigfaltig.', p.zuviel ? `An ${p.zuviel} Kanten treffen sich mehr als zwei Flächen.` : 'Nirgends treffen sich mehr als zwei Flächen.'],
      [!p.verdreht, 'Einheitlich gedreht.', p.verdreht ? 'Mindestens eine Fläche zeigt mit der Rückseite nach außen (rot).' : 'Innen und außen sind klar getrennt.'],
      [!p.zu || p.verdreht ? null : p.vol > 0, 'Außen ist außen.', !p.zu || p.verdreht ? 'Erst prüfbar, wenn alles darüber stimmt.' : p.vol > 0 ? 'Das Volumen ist positiv.' : 'Alle Flächen zeigen nach innen, das Volumen ist negativ.'],
      [p.krumm < 0.001 ? true : null, 'Eben.', p.krumm < 0.001 ? 'Alle Flächen sind eben.' : `Die Fläche in Zeile ${g.F[p.krummeFlaeche].zeile + 1} ist verbogen (${kurz(p.krumm * 100, 1)} cm). Nur Dreiecke sind immer eben.`]
    ]);
    h.satz((_, w) => {
      const r = `Ecken − Kanten + Flächen = ${w.ecken} − ${w.kanten} + ${w.flaechen} = ${p.euler}. `;
      if (!p.zu) return `${r}Für geschlossene Körper sagt diese Zahl, wie viele Durchbrüche es gibt.`;
      const d = w.durchbrueche!;
      return r + (d ? `Also ${d === 1 ? 'ein Durchbruch' : `${d} Durchbrüche`}.` : p.teile > 1 ? `${p.teile} getrennte Körper.` : 'Das ist ein Körper ohne Durchbruch.');
    }, 'leise');

    return { zeigen(z, neu) {
      g = lesen(z.text); p = pruefen(g);
      if (feld.value !== z.text) feld.value = z.text;
      if (neu) { alt = ''; meldung = ''; }
      const topologie = JSON.stringify(g.F.map(f => f.ids)), form = JSON.stringify(g.V);
      if (alt) {
        const [t0, f0] = alt.split('|');
        if (t0 !== topologie) meldung = 'Topologie geändert: Andere Ecken gehören zusammen.';
        else if (f0 !== form) meldung = 'Nur die Geometrie hat sich geändert. Die Topologie ist gleich geblieben.';
      }
      alt = `${topologie}|${form}`;
      sagt.textContent = meldung; sagt.hidden = !meldung;
      const b = h.buehne, V = g.V, f = markiert();
      b.leeren(); b.grund(8);
      const benutzt = [...p.benutzt].map(i => V[i]), mitte = benutzt.length ? mal(benutzt.reduce((s, v) => plus(s, v), [0, 0, 0] as V3), 1 / benutzt.length) : [0, 0, 0] as V3;
      const ecken: V3[] = [], dreiecke: V3[] = [], zu: number[] = [];
      g.F.forEach((fl, i) => {
        const m = mal(fl.ids.reduce((s, k) => plus(s, V[k]), [0, 0, 0] as V3), 1 / fl.ids.length);
        const n0 = einheit(fl.quer), r = minus(m, mitte), aussen = punkt(n0, r) < 0 ? mal(n0, -1) : n0, v = mal(aussen, z.gespreizt / 100 * 1.2);
        for (const t of p.dreiecke[i]) { const o = ecken.length; ecken.push(...t.map(k => plus(V[k], v))); dreiecke.push([o, o + 1, o + 2]); zu.push(i); }
        b.strecken(fl.ids.map((k, j) => [plus(V[k], v), plus(V[fl.ids[(j + 1) % fl.ids.length]], v)]), 'kante', 2);
        if (fl === f) {
          // Umlauf der gewählten Fläche: Reihenfolge der Ecken, daraus folgt, wo außen ist.
          b.strecken([[plus(m, v), plus(plus(m, v), mal(n0, 0.7))]], 'a', 4);
          b.schild('außen', plus(plus(m, v), mal(n0, 0.85)), 'achse');
        }
      });
      const n: INetz = { ecken, dreiecke };
      if (dreiecke.length) {
        const k = b.koerper(n, { kanten: 'keine', innenRot: true, farben: i => g.F[zu[i]] === f ? 'gelb' : 'koerper' });
        b.beiKlick(k, i => springen(g.F[zu[i]].zeile));
        k.children.forEach(c => b.beiKlick(c as typeof k, i => springen(g.F[zu[i]].zeile)));
      }
      if (!z.gespreizt) b.strecken(p.offen.map(([x, y]) => [V[x], V[y]]), 'rot', 6);
      b.setzeGriffe(z.nummern && !z.gespreizt && V.length <= 40 ? V.map((v, i) => ({
        id: `e${i}`, ort: v, name: `Ecke ${i + 1}`, text: String(i + 1), frei: 'xyz', raster: 0.25, blass: true,
        bewegt: o => { const t = feld.value.split('\n'); t[g.Vz[i]] = `v ${o.join(' ')}`; h.aendern({ text: t.join('\n') }); }
      })) : []);
      b.fertig(neu);
      const pr = [!!g.fehler, !g.F.length || !!p.offen.length, !!p.zuviel, !!p.verdreht, p.zu && !p.verdreht && p.vol <= 0];
      return {
        ecken: p.benutzt.size, kanten: p.kanten.size, flaechen: g.F.length, volumen: p.zu && !p.verdreht && !g.fehler ? p.vol : null, offen: p.offen.length,
        fehler: pr.filter(Boolean).length, durchbrueche: p.zu ? (2 * p.teile - p.euler) / 2 : null, krumm: p.krumm
      };
    } };
  }
};
