/** Freies Bauen: eine Liste von Schritten, aus der der Körper jedes Mal neu entsteht */
import { bogen, de, el, kurz, laden, zeichen, type V3 } from '../helfer.ts';
import { ifc } from '../ifc.ts';
import { alsObj, alsStl, netz, rechnen, type INetz, type Koerper } from '../kern.ts';
import { lesen, schreiben } from '../satz.ts';
import { zustandLesen, type IStation } from '../station.ts';
import type { IGriff } from '../buehne.ts';
import { alsScad, bauen, FORMEN, mitte, ZEICHEN, type ITeil } from './formen.ts';

export interface ISchritt extends ITeil { op: string; an: boolean }
interface Z { schritte: ISchritt[]; vorlage: ISchritt[]; zeigeVorlage: boolean }
const OP: Record<string, [string, string]> = { plus: ['dazu', '+'], minus: ['weg', '−'], schnitt: ['nur gemeinsam', '∩'] };
const schritt = (form: string, op: string, b: number, t: number, h: number, x = 0, y = 0, z = 0, w = 0): ISchritt => ({ op, form, b, t, h, x, y, z, w, an: true });

/** Die Nummer des Schritts steckt in der Herkunft jedes Dreiecks, daran erkennt ein Klick das Teil. */
function zusammen(l: ISchritt[], ids?: number[]): Koerper | null {
  let k: Koerper | null = null;
  l.forEach((s, i) => {
    if (!s.an) return;
    // Abzüge ein Haar größer, damit an bündigen Flächen keine hauchdünne Haut stehen bleibt.
    const t = bauen(s, s.op === 'minus' ? 0.0004 : 0).asOriginal();
    if (ids) ids[i] = t.originalID();
    k = !k ? (s.op === 'plus' ? t : null) : s.op === 'plus' ? k.add(t) : s.op === 'minus' ? k.subtract(t) : k.intersect(t);
  });
  return k;
}

export const werkstatt: IStation<Z> = {
  id: 'werkstatt', titel: 'Werkstatt', kurz: 'Frei bauen, auch nach Vorlage, und die Datei mitnehmen',
  start: { schritte: [schritt('quader', 'plus', 2, 2, 1)], vorlage: [], zeigeVorlage: true },
  muster: { schritte: [schritt('quader', 'plus', 1, 1, 1)], vorlage: [schritt('quader', 'plus', 1, 1, 1)] },
  felder: { zeigeVorlage: { art: 'schalter', name: 'Vorlage zeigen' } },
  werte: {
    volumen: { name: 'Volumen', einheit: 'm³', stellen: 3 }, masse: { name: 'aus Beton (2,5 t/m³)', einheit: 't', stellen: 2 }, oberflaeche: { name: 'Oberfläche', einheit: 'm²', stellen: 2 }, teile: { name: 'getrennte Teile' }, durchbrueche: { name: 'Durchbrüche' },
    hoehe: { name: 'Höhe', einheit: 'm', stellen: 2 }, schritte: { name: 'Schritte' }, abzuege: { name: 'davon Abzüge' }, treffer: { name: 'Übereinstimmung mit der Vorlage', einheit: '%', stellen: 1 }
  },
  auf(h) {
    let wahl = 0, letztes: INetz | null = null;
    const pruefen = (l: ISchritt[]): ISchritt[] => l.map((s, i) => ({ ...s, op: i && s.op in OP ? s.op : 'plus', form: s.form in FORMEN ? s.form : 'quader' }));
    const setze = (p: Partial<ISchritt>, i = wahl) => h.aendern({ schritte: h.z.schritte.map((s, j) => j === i ? { ...s, ...p } : s) });
    const neuer = (op: string) => (form: string) => {
      if (h.z.schritte.length >= 60) return;
      const hoch = op === 'plus' ? Math.max(0, ...h.z.schritte.filter(s => s.op === 'plus').map(s => s.z + s.h)) : 0;
      wahl = h.z.schritte.length;
      h.aendern({ schritte: [...h.z.schritte, op === 'plus' ? schritt(form, op, 1, 1, 1, 0, 0, +hoch.toFixed(2)) : schritt(form, op, 0.6, 3, 0.6, 0, 0, 0.2)] });
    };
    for (const [op, text] of [['plus', 'Dazu'], ['minus', 'Weg']] as const) {
      const r = el('div.formen');
      for (const [f, n] of Object.entries(FORMEN)) r.append(el('button', { type: 'button', title: n, 'aria-label': `${text}: ${n}`, className: op, onclick: () => neuer(op)(f) }, zeichen(ZEICHEN[f])));
      h.eigenes(el('div.formreihe', null, el('span', null, text), r));
    }
    const liste = h.eigenes(el('ol.bauplan', { 'aria-label': 'Bauplan' }));
    const massfeld = h.eigenes(el('section.block')), titel = el('h2');
    massfeld.append(titel);
    const art = el('div.reihe'); massfeld.append(art);
    const M: [keyof ITeil, string, number, number, number, string][] = [['b', 'Breite', 0.05, 10, 0.05, 'm'], ['t', 'Tiefe', 0.05, 10, 0.05, 'm'], ['h', 'Höhe', 0.05, 10, 0.05, 'm'], ['x', 'Lage x', -6, 6, 0.05, 'm'], ['y', 'Lage y', -6, 6, 0.05, 'm'], ['z', 'Lage z', -3, 10, 0.05, 'm'], ['w', 'Drehung', -180, 180, 5, '°']];
    const regler = el('div.regler2'); massfeld.append(regler);
    for (const [k, name, von, bis, s, e] of M) h.reglerFrei({ name, von, bis, schritt: s, einheit: e }, z => (z.schritte[wahl]?.[k] ?? 0) as number, v => setze({ [k]: v }), regler);
    const vorlage = h.schalter('zeigeVorlage');
    h.nachher(z => { vorlage.hidden = !z.vorlage.length; });
    h.satz((z, w) => z.vorlage.length ? `Übereinstimmung mit der Vorlage: ${de(w.treffer!, 1)} %` : '', 'gross');
    h.zahlen('volumen', 'masse', 'oberflaeche', 'hoehe', 'durchbrueche', 'teile');
    h.satz((_, w) => w.teile! > 1 ? 'Der Körper besteht aus mehreren Teilen, die sich nicht berühren.' : '', 'leise');
    h.datei('Der Bauplan als Programm (OpenSCAD)', z => scad(z.schritte));
    const ausgabe = h.block('Mitnehmen', el('div.reihe')).querySelector<HTMLElement>('.reihe')!;
    const sichern = (n: string, art: string, inhalt: (k: INetz) => BlobPart) => h.knopf(n.split('.').pop()!.toUpperCase(), () => { if (letztes) laden(n, inhalt(letztes), art); }, '', ausgabe);
    sichern('koerper.stl', 'model/stl', alsStl).title = 'Netz, zum Beispiel für den 3D-Druck';
    sichern('koerper.obj', 'text/plain', n => alsObj(n)).title = 'Netz als lesbarer Text';
    sichern('koerper.ifc', 'application/x-step', n => ifc(n)).title = 'Netz als IFC-Bauteil, zum Öffnen in der IFC-Modell-Umgebung';
    h.knopf('Bauplan speichern', () => laden('bauplan.json', schreiben({ format: 'binf-geometrie', version: 1, titel: 'Mein Bauplan', kapitel: [{ titel: 'Werkstatt', blaetter: [{ station: 'werkstatt', zustand: { ...h.z } }] }] }), 'application/json'), '', ausgabe);
    const wahlDatei = el('input', { type: 'file', accept: '.json', onchange: async () => {
      const d = wahlDatei.files?.[0]; wahlDatei.value = '';
      if (!d) return;
      try {
        const b = lesen(await d.text()).kapitel.flatMap(k => k.blaetter).find(x => x.station === 'werkstatt');
        if (!b) throw new Error('In dieser Datei steckt kein Bauplan.');
        wahl = 0; h.aendern(zustandLesen(werkstatt as unknown as IStation, b.zustand) as unknown as Z, true);
      } catch (f) { hinweis.textContent = (f as Error).message; hinweis.hidden = false; }
    } });
    ausgabe.append(el('label.knopf.zweit', null, 'Bauplan öffnen', wahlDatei));
    const hinweis = h.eigenes(el('p.satz.warnung', { role: 'alert', hidden: true }));
    h.satz(() => 'STL, OBJ und IFC enthalten nur das Ergebnis. Die Schritte stecken allein im Bauplan. STL kennt keine Einheiten: Im Druckprogramm wird aus einem Meter ein Millimeter.', 'leise');

    const scad = (l: ISchritt[]): string => {
      const p = l.filter(s => s.an);
      if (!p.length) return '';
      let code = alsScad(p[0]);
      for (const s of p.slice(1)) code = `${s.op === 'plus' ? 'union' : s.op === 'minus' ? 'difference' : 'intersection'}() {\n${code.replace(/^/gm, '  ')}\n  ${alsScad(s)}\n}`;
      return `$fn = 48;\n${code}`;
    };
    const malenListe = (z: Z) => {
      const s = z.schritte[wahl], im = (i: number) => z.schritte[i];
      liste.replaceChildren(...z.schritte.map((x, i) => el('li', { className: `${x.op}${i === wahl ? ' jetzt' : ''}${x.an ? '' : ' aus'}` },
        el('button.teil', { type: 'button', 'aria-pressed': String(i === wahl), onclick: () => { wahl = i; h.aendern({}); } }, el('b', null, OP[x.op][1]), zeichen(ZEICHEN[x.form]), `${FORMEN[x.form]}`, el('small', null, `${kurz(x.b)} × ${kurz(x.t)} × ${kurz(x.h)}`)),
        el('button.still', { type: 'button', title: x.an ? 'Schritt überspringen' : 'Schritt ausführen', 'aria-label': `${x.an ? 'Schritt überspringen' : 'Schritt ausführen'}: ${FORMEN[x.form]}`, disabled: !i, onclick: () => setze({ an: !x.an }, i) }, zeichen(x.an ? 'M2 12c5-8 15-8 20 0-5 8-15 8-20 0zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6' : 'M3 3l18 18M4 9c-1 1-2 2-2 3 3 5 8 7 12 6M9 6c5-1 10 1 13 6l-3 3')))));
      titel.textContent = s ? `${FORMEN[s.form]}: ${OP[s.op][0]}` : 'Wähle einen Schritt';
      regler.hidden = !s;
      const k = (name: string, pfad: string, tun: () => void, aus = false) => el('button.still', { type: 'button', title: name, 'aria-label': name, disabled: aus, onclick: tun }, zeichen(pfad));
      const tausch = (j: number) => { const l = z.schritte.slice(); [l[wahl], l[j]] = [im(j), im(wahl)]; wahl = j; h.aendern({ schritte: l }); };
      // Der erste Schritt ist immer Material, sonst gäbe es nichts zum Abziehen.
      art.replaceChildren(...(s ? [
        ...(wahl ? Object.entries(OP).map(([o, [n]]) => el('button.op', { type: 'button', 'aria-pressed': String(s.op === o), onclick: () => setze({ op: o }) }, n)) : []),
        k('Früher', 'M6 14l6-6 6 6', () => tausch(wahl - 1), wahl < 1 || (wahl === 1 && s.op !== 'plus')), k('Später', 'M6 10l6 6 6-6', () => tausch(wahl + 1), wahl >= z.schritte.length - 1 || (!wahl && im(1).op !== 'plus')),
        k('Verdoppeln', 'M9 9h11v11H9zM5 15H4V4h11v1', () => { const l = z.schritte.slice(); l.splice(wahl + 1, 0, { ...s, x: +(s.x + Math.max(0.5, s.b)).toFixed(2), op: s.op }); wahl++; h.aendern({ schritte: l }); }),
        k('Löschen', 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', () => { const l = z.schritte.filter((_, i) => i !== wahl); wahl = Math.max(0, wahl - 1); h.aendern({ schritte: l }); }, z.schritte.length < 2 || (!wahl && im(1).op !== 'plus'))
      ] : []));
    };
    const greifen = (s: ISchritt): IGriff[] => {
      const c = Math.cos(bogen(s.w)), n = Math.sin(bogen(s.w)), m = mitte(s), welt = (x: number, y: number, z: number): V3 => [s.x + c * x - n * y, s.y + n * x + c * y, z];
      const lokal = (o: V3) => [c * (o[0] - s.x) + n * (o[1] - s.y), -n * (o[0] - s.x) + c * (o[1] - s.y)];
      const r2 = (v: number) => +(Math.round(v / 0.05) * 0.05).toFixed(2), gross = (k: 'b' | 't', i: 0 | 1) => (o: V3) => {
        const neu = Math.min(10, Math.max(0.05, r2(lokal(o)[i] - (i ? -s.t : s.b) / 2 * (i ? -1 : 1) + s[k]))), d = (neu - s[k]) / 2;
        setze({ [k]: neu, x: +(s.x + (i ? -n : c) * d).toFixed(3), y: +(s.y + (i ? c : n) * d).toFixed(3) });
      };
      const gerade = s.w % 180 === 0;
      return [
        { id: 'm', ort: m, name: 'Verschieben', text: '✥', farbe: 'gelb', frei: 'xy', raster: 0.05, bewegt: o => setze({ x: o[0], y: o[1] }) },
        { id: 'hoch', ort: [m[0], m[1], s.z + s.h + 0.55], name: 'Anheben', text: '↕', farbe: 'gelb', frei: 'z', raster: 0.05, bewegt: o => setze({ z: r2(o[2] - s.h - 0.55) }) },
        { id: 'b', ort: welt(s.b / 2, 0, m[2]), name: 'Breite', text: 'B', frei: gerade ? 'x' : 'xy', raster: 0.025, bewegt: gross('b', 0) },
        { id: 't', ort: welt(0, s.t / 2, m[2]), name: 'Tiefe', text: 'T', frei: gerade ? 'y' : 'xy', raster: 0.025, bewegt: gross('t', 1) },
        { id: 'h', ort: [m[0], m[1], s.z + s.h], name: 'Höhe', text: 'H', frei: 'z', raster: 0.05, bewegt: o => setze({ h: Math.min(10, Math.max(0.05, r2(o[2] - s.z))) }) }
      ];
    };
    return { zeigen(z, neu) {
      const sauber = pruefen(z.schritte);
      if (neu) { wahl = 0; hinweis.hidden = true; }
      wahl = Math.min(wahl, sauber.length - 1);
      malenListe({ ...z, schritte: sauber });
      return rechnen(() => {
        const ids: number[] = [], k = zusammen(sauber, ids), b = h.buehne, s = sauber[wahl], leer = !k || k.isEmpty();
        const V = z.vorlage.length ? zusammen(pruefen(z.vorlage)) : null;
        b.leeren(); b.grund(12);
        letztes = leer ? null : netz(k!);
        if (letztes) {
          const n = letztes, f = b.koerper(n, { farben: i => { const j = ids.indexOf(n.herkunft![i]); return j === wahl ? 'a' : sauber[j]?.op === 'minus' ? 'b' : 'koerper'; } });
          b.beiKlick(f, i => { const j = ids.indexOf(n.herkunft![i]); if (j >= 0) { wahl = j; h.aendern({}); } });
        }
        if (s && s.op !== 'plus') b.koerper(netz(bauen(s)), { farbe: 'b', durchsicht: 0.2 });
        if (V && z.zeigeVorlage) b.koerper(netz(V), { farbe: 'gut', durchsicht: 0.22 });
        b.setzeGriffe(s?.an ? greifen(s) : []);
        b.fertig(neu);
        const gemeinsam = V && !leer ? k!.intersect(V).volume() : 0, alles = V && !leer ? k!.add(V).volume() : 1, kasten = leer ? null : k!.boundingBox(), teile = leer ? [] : k!.decompose();
        return {
          volumen: leer ? 0 : k!.volume(), masse: leer ? 0 : k!.volume() * 2.5, oberflaeche: leer ? 0 : k!.surfaceArea(), teile: teile.length, durchbrueche: teile.reduce((a, t) => a + t.genus(), 0), hoehe: kasten ? kasten.max[2] - kasten.min[2] : 0,
          schritte: sauber.length, abzuege: sauber.filter(x => x.op === 'minus' && x.an).length, treffer: V ? gemeinsam / alles * 100 : null
        };
      });
    } };
  }
};
