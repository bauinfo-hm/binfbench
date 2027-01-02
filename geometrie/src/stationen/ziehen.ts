/** Aus Skizzen werden Körper: hochziehen, drehen, an einer Bahn entlangführen, überblenden. Mehrere lassen sich miteinander verrechnen. */
import type { IGriff } from '../buehne.ts';
import { druck } from '../druck.ts';
import { ARTEN, bedingung, bogenbahn, ENDEN, GRENZEN, HOECHSTENS, kreis, lage, MUSTER, neuer, OP, ordnen, rechteck, RICHTUNGEN, zusammen, type IKoerper } from '../formung.ts';
import { bogen, el, kurz, zeichen, type V2, type V3 } from '../helfer.ts';
import { netz, rechnen, type INetz } from '../kern.ts';
import { mitnehmen } from '../mitnehmen.ts';
import { analysieren, hatMass, strecke, umriss, type ISkizze } from '../skizze.ts';
import { Skizzenbrett } from '../skizzenbrett.ts';
import type { Halter, ILaufend, IStation, IWert, Werte } from '../station.ts';

/** einheit: was eine Eins in den Skizzen bedeutet, m am Bau oder mm für den Drucker */
export interface IBauplan { koerper: IKoerper[]; jetzt: number; anteil: number; einheit: string }
const ARTZEICHEN: Record<string, string> = { extrusion: 'M4 20h10l4-4H8zM9 16V4M6 7l3-3 3 3', rotation: 'M12 3v18M5 9c0 4 14 4 14 0M16 11l3-2 2 3', bahn: 'M4 20V12a7 7 0 0 1 7-7h9M17 2l3 3-3 3', loft: 'M4 20h16M7 5a5 2 0 1 0 10 0 5 2 0 1 0-10 0M4 20L7 5M20 20L17 5' };
const MASS: [keyof typeof GRENZEN, string, string][] = [['laenge', 'Länge', 'm'], ['neigung', 'Schräg ziehen', '°'], ['oben', 'Größe am Ende', '%'], ['verdrehung', 'Verdrehen', '°'], ['winkel', 'Drehwinkel', '°'], ['x', 'Lage x', 'm'], ['y', 'Lage y', 'm'], ['z', 'Lage z', 'm'], ['w', 'Drehung', '°']];

/** Der L-Winkel vom Anfang: waagerecht und senkrecht gezeichnet, aber noch ohne Maße */
const winkel: ISkizze = {
  punkte: [[0, 0], [0.5, 0], [1.5, 0], [1.5, 0.3], [0.8, 0.3], [0.8, 1.5], [0.5, 1.5]],
  elemente: [1, 2, 3, 4, 5, 6].map(i => ({ art: 'linie', p: [i, i % 6 + 1, -1], r: 0, hilf: false })),
  bedingungen: [0, 1, 2, 3, 4, 5].map(i => bedingung(i % 2 ? 'lotrecht' : 'waagerecht', [i]))
};
export const WERTE: Record<string, IWert> = {
  freiheiten: { name: 'Freiheiten der Skizze' }, bedingungen: { name: 'Bedingungen' }, masse: { name: 'davon Maße' }, flaeche: { name: 'Profilfläche', einheit: 'm²', stellen: 2 }, umfang: { name: 'Umfang', einheit: 'm', stellen: 2 }, loecher: { name: 'Löcher im Profil' }, weg: { name: 'Weg', einheit: 'm', stellen: 2 },
  volumen: { name: 'Volumen', einheit: 'm³', stellen: 2 }, gewicht: { name: 'aus Beton (2,5 t/m³)', einheit: 't', stellen: 1 }, hoehe: { name: 'Höhe', einheit: 'm', stellen: 2 }, ecken: { name: 'Punkte im Profil' }, gueltig: { name: 'gültiger Körper (1 = ja)' },
  flaecheK: { name: 'Profilfläche', einheit: 'cm²', stellen: 2 }, volumenK: { name: 'Volumen', einheit: 'cm³', stellen: 1 }, gewichtK: { name: 'massiv aus PLA', einheit: 'g', stellen: 0 }, wegK: { name: 'Weg', einheit: 'mm', stellen: 1 },
  koerper: { name: 'Körper im Bauplan' }, abzuege: { name: 'davon Abzüge' }, teile: { name: 'getrennte Teile' }, durchbrueche: { name: 'Durchbrüche' }
};
export const ANTEIL = { art: 'regler', name: 'So weit ist es schon', von: 0.02, bis: 1, schritt: 0.01 } as const;
export const saeubern = (z: IBauplan): IBauplan => { const koerper = ordnen(z.koerper); return { ...z, einheit: z.einheit === 'mm' ? 'mm' : 'm', koerper, jetzt: Math.min(koerper.length - 1, Math.max(0, Math.round(z.jetzt))) }; };

function alsIfc(k: IKoerper): string {
  const p = (v: number) => { const s = String(+v.toFixed(3)); return s.includes('.') ? s : `${s}.`; }, u = umriss(k.skizze), rund = k.skizze.elemente.filter(e => !e.hilf);
  if (!u.ringe.length) return '';
  const punkte = (r: V2[]) => { const l = [...r, r[0]].map(q => `(${p(q[0])},${p(q[1])})`); return l.length > 14 ? `${l.slice(0, 12).join(',')},…` : l.join(','); };
  const nurKreis = rund.length === 1 && rund[0].art === 'kreis';
  const kopf = nurKreis ? `#12=IFCCIRCLEPROFILEDEF(.AREA.,$,#10,${p(rund[0].r)});\n` : u.ringe.map((r, i) => `#1${i}0=IFCCARTESIANPOINTLIST2D((${punkte(r)}));\n#1${i}1=IFCINDEXEDPOLYCURVE(#1${i}0,$,.F.);\n`).slice(0, 4).join('') + (u.ringe.length > 1 ? '#12=IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,#101,(#111));\n' : '#12=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#101);\n');
  const s = Math.sin(bogen(k.neigung)), c = Math.cos(bogen(k.neigung)), ende = k.skizze.bedingungen.length ? '\n\n/* Die Bedingungen der Skizze stehen nicht in der Datei, nur ihr Ergebnis. */' : '';
  if (k.art === 'extrusion') return `${kopf}#13=IFCDIRECTION((${p(s)},0.,${p(c)}));\n${k.oben !== 100 || k.verdrehung ? '/* verjüngt oder verdreht: dafür braucht IFC mehr */\n' : ''}#14=IFCEXTRUDEDAREASOLID(#12,$,#13,${p(k.laenge)});${ende}`;
  if (k.art === 'rotation') return `${kopf}#13=IFCAXIS1PLACEMENT(#1,#2);\n#14=IFCREVOLVEDAREASOLID(#12,$,#13,${p(bogen(k.winkel))});${ende}`;
  if (k.art === 'bahn') return `${kopf}#13=IFCCOMPOSITECURVE((…),.F.);\n#14=IFCFIXEDREFERENCESWEPTAREASOLID(#12,$,#13,$,$,#3);${ende}`;
  return '/* Überblenden kommt in IFC meist als fertiges Netz an,\n   die Bauanleitung geht dabei verloren: */\n#14=IFCTRIANGULATEDFACESET(#15,$,.T.,((1,2,98),(1,98,97),…),$);';
}

/** Alles zum Zeichnen und Bauen. Die KI-Station setzt nur noch ihr Gespräch davor. */
export function bauen<Z extends IBauplan>(h: Halter<Z>, bessern?: (maengel: string) => void, /** Nur ansehen: keine Griffe, keine Hilfslinien */ ruhig = () => false): ILaufend<Z> & { drucken: HTMLDetailsElement } {
  let blatt: 'skizze' | 'bahn' | 'ende' = 'skizze', stand = '', letztes: INetz | null = null, warnung = '';
  const mm = (z: Z = h.z) => z.einheit === 'mm', inMetern = (): INetz | null => letztes && mm() ? { ...letztes, ecken: letztes.ecken.map(e => e.map(v => v / 1000) as V3) } : letztes;
  const jetzt = (z: Z = h.z): IKoerper => z.koerper[Math.min(z.jetzt, z.koerper.length - 1)];
  const setze = (p: Partial<IKoerper>, neu = false, i = h.z.jetzt) => h.aendern({ koerper: h.z.koerper.map((k, j) => j === i ? { ...k, ...p } : k) } as Partial<Z>, neu);
  const waehle = (i: number) => { blatt = 'skizze'; h.aendern({ jetzt: i, anteil: 1 } as Partial<Z>); };
  h.platz.classList.add('geteilt', 'mit-skizze');
  const brett = new Skizzenbrett('Skizze', () => jetzt()[blatt], s => setze({ [blatt]: s }));
  h.platz.prepend(brett.el);

  const mehr = h.eigenes(el('section.block')), liste = el('ol.bauplan', { 'aria-label': 'Körper' }), werkzeug = el('div.reihe');
  const dazu = (op: string) => {
    if (h.z.koerper.length >= HOECHSTENS) return;
    const [u, o] = letztes ? kasten(letztes) : [[0, 0, 0], mm() ? [30, 30, 30] : [1, 1, 1]] as [V3, V3], m = [(u[0] + o[0]) / 2, (u[1] + o[1]) / 2].map(v => +v.toFixed(2)), ueber = mm() ? 1 : 0.2, wege = mm() ? { bahn: bogenbahn(30, 30), ende: kreis(10) } : {}, b = +Math.max(mm() ? 2 : 0.1, Math.min(o[0] - u[0], o[1] - u[1]) * 0.5).toFixed(1), hoch = +(o[2] - u[2]).toFixed(2);
    const k = op === 'plus' ? neuer({ op, skizze: rechteck(b, b), laenge: b, ...wege, x: +(m[0] - b / 2).toFixed(2), y: +(m[1] - b / 2).toFixed(2), z: +o[2].toFixed(2) })
      // Ein Abzug geht ganz durch, so sieht man gleich, was er tut.
      : op === 'minus' ? neuer({ op, skizze: kreis(b / 2), laenge: +(hoch + 2 * ueber).toFixed(2), ...wege, x: m[0], y: m[1], z: +(u[2] - ueber).toFixed(2) })
        : neuer({ op, skizze: rechteck(+(o[0] - u[0]).toFixed(1) || 1, +(o[1] - u[1]).toFixed(1) || 1), laenge: +(hoch / 2).toFixed(2) || 0.5, ...wege, x: +u[0].toFixed(2), y: +u[1].toFixed(2), z: +u[2].toFixed(2) });
    blatt = 'skizze';
    h.aendern({ koerper: [...h.z.koerper, k], jetzt: h.z.koerper.length, anteil: 1 } as Partial<Z>);
  };
  mehr.append(liste, werkzeug, el('div.weiterer', null, el('span', null, 'Weiterer Körper:'), el('div.reihe', null, ...Object.entries(OP).map(([op, [name, z]]) => el('button.op', { type: 'button', className: `op ${op}`, onclick: () => dazu(op) }, el('b', null, z), ` ${name}`)))));
  h.wahlFrei({ name: 'Was passiert mit dem Profil?', werte: ARTEN, zeichen: ARTZEICHEN }, z => jetzt(z).art, art => { blatt = 'skizze'; setze({ art }, true); });
  /** Für Längen gibt es zwei Regler, zu sehen ist der mit der passenden Einheit. */
  const regler = (k: keyof typeof GRENZEN, wo: HTMLElement) => {
    const [, name, einheit] = MASS.find(m => m[0] === k)!, [von, bis, schritt] = GRENZEN[k], einer = (e: string, a: number, b: number, s: number) => h.reglerFrei({ name, einheit: e, von: a, bis: b, schritt: s }, z => jetzt(z)[k], v => setze({ [k]: v }), wo);
    if (einheit !== 'm') { einer(einheit, von, bis, schritt); return; }
    const m = k === 'laenge' ? einer('m', 0.05, 20, 0.05) : einer('m', -20, 20, 0.05), mm = k === 'laenge' ? einer('mm', 0.5, 300, 0.5) : einer('mm', -200, 200, 0.5);
    h.nachher(z => { m.hidden = z.einheit === 'mm'; mm.hidden = !m.hidden; });
  };
  const gruppen: Record<string, HTMLElement> = { extrusion: el('div'), rotation: el('div'), bahn: el('div'), loft: el('div') };
  for (const k of ['laenge', 'neigung', 'oben', 'verdrehung'] as const) regler(k, gruppen.extrusion);
  regler('winkel', gruppen.rotation); regler('laenge', gruppen.loft);
  h.wahlFrei({ name: 'Form am Ende', werte: ENDEN }, z => jetzt(z).oberkante, oberkante => { blatt = oberkante === 'skizze' ? 'ende' : 'skizze'; setze({ oberkante }, true); }, gruppen.loft);
  gruppen.bahn.append(el('button.knopf.zweit', { type: 'button', onclick: () => { blatt = blatt === 'bahn' ? 'skizze' : 'bahn'; h.aendern({}); } }, 'Bahn zeichnen'), el('p.leise', null, 'Die Bahn ist von oben gezeichnet. Der Nullpunkt des Profils läuft auf ihr.'));
  for (const [k, g] of Object.entries(gruppen)) { h.eigenes(g); h.nachher(z => { g.hidden = jetzt(z).art !== k; }); }
  h.nachher(() => { gruppen.bahn.querySelector('button')!.textContent = blatt === 'bahn' ? 'Zurück zum Profil' : 'Bahn zeichnen'; });
  const platz = el('div.regler2'), wo = h.eigenes(el('details', null, el('summary', null, 'Lage und Richtung')));
  h.wahlFrei({ name: 'Der Körper zeigt', werte: RICHTUNGEN }, z => jetzt(z).richtung, richtung => setze({ richtung }, true), wo);
  wo.append(platz);
  for (const k of ['x', 'y', 'z', 'w'] as const) regler(k, platz);
  h.abspielen('anteil', 'Entstehen lassen', 3);
  const zm = h.zahlen('flaeche', 'weg', 'volumen', 'gewicht'), zk = h.zahlen('flaecheK', 'wegK', 'volumenK', 'gewichtK');
  zk.hidden = true;
  h.nachher(z => { zm.hidden = z.einheit === 'mm'; zk.hidden = !zm.hidden; });
  h.satz(() => warnung, 'warnung');
  h.satz((z, w) => {
    const k = jetzt(z);
    if (!w.gueltig || z.anteil < 1) return '';
    if (z.koerper.length > 1) return w.teile! > 1 ? 'Das Ergebnis besteht aus mehreren Teilen, die sich nicht berühren.' : 'Fläche und Weg gehören zum gewählten Körper, Volumen und Gewicht zum Ergebnis.';
    if (k.art === 'extrusion') return k.oben !== 100 ? 'Wird das Profil unterwegs kleiner oder größer, reicht Fläche mal Weg nicht mehr.' : k.neigung ? 'Schräg gezogen zählt nur die senkrechte Höhe: Volumen = Fläche × Höhe.' : 'Volumen = Fläche × Länge. Verdrehen ändert daran nichts.';
    if (k.art === 'rotation') return 'Volumen = Fläche × Weg des Schwerpunkts (Regel von Guldin). Der rote Punkt im Profil ist der Schwerpunkt.';
    if (k.art === 'bahn') return 'Liegt der Schwerpunkt (rot) über dem Nullpunkt, gilt auch hier: Fläche × Weg.';
    return 'Unten und oben stehen verschiedene Formen. Der Rechner verbindet sie Punkt für Punkt.';
  });
  h.datei('So steht es in IFC', z => alsIfc(jetzt(z)));
  const ausgabe = mitnehmen(h, inMetern, z => h.aendern(z, true));
  const drucken = druck(h, inMetern, bessern);
  h.buehne.setzeBlick([0.9, -1.4, 0.9]);

  const kasten = (n: INetz): [V3, V3] => { const u: V3 = [Infinity, Infinity, Infinity], o: V3 = [-Infinity, -Infinity, -Infinity]; for (const e of n.ecken) for (let i = 0; i < 3; i++) { u[i] = Math.min(u[i], e[i]); o[i] = Math.max(o[i], e[i]); } return [u, o]; };
  const malenListe = (z: Z) => {
    const l = z.koerper, i = z.jetzt, k = jetzt(z), viele = l.length > 1;
    liste.hidden = werkzeug.hidden = !viele;
    if (!viele) return;
    const name = (x: IKoerper) => x.name || ARTEN[x.art];
    liste.replaceChildren(...l.map((x, j) => el('li', { className: `${x.op}${j === i ? ' jetzt' : ''}${x.an ? '' : ' aus'}` },
      el('button.teil', { type: 'button', 'aria-pressed': String(j === i), onclick: () => waehle(j) }, el('b', null, OP[x.op][1]), zeichen(ARTZEICHEN[x.art]), name(x)),
      el('button.still', { type: 'button', title: x.an ? 'Überspringen' : 'Wieder mitrechnen', 'aria-label': `${x.an ? 'Überspringen' : 'Wieder mitrechnen'}: ${name(x)}`, disabled: !j, onclick: () => setze({ an: !x.an }, false, j) }, zeichen(x.an ? 'M2 12c5-8 15-8 20 0-5 8-15 8-20 0zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6' : 'M3 3l18 18M4 9c-1 1-2 2-2 3 3 5 8 7 12 6M9 6c5-1 10 1 13 6l-3 3')))));
    const knopf = (n: string, pfad: string, tun: () => void, aus = false) => el('button.still', { type: 'button', title: n, 'aria-label': n, disabled: aus, onclick: tun }, zeichen(pfad));
    const neu = (koerper: IKoerper[], j: number) => { blatt = 'skizze'; h.aendern({ koerper, jetzt: j } as Partial<Z>); }, tausch = (j: number) => { const q = l.slice(); [q[i], q[j]] = [q[j], q[i]]; neu(q, j); };
    // Der erste Körper ist immer Material, sonst gäbe es nichts zum Abziehen.
    werkzeug.replaceChildren(...(i ? Object.entries(OP).map(([o, [n]]) => el('button.op', { type: 'button', 'aria-pressed': String(k.op === o), onclick: () => setze({ op: o }) }, n)) : []),
      knopf('Früher', 'M6 14l6-6 6 6', () => tausch(i - 1), i < 1 || (i === 1 && k.op !== 'plus')), knopf('Später', 'M6 10l6 6 6-6', () => tausch(i + 1), i >= l.length - 1 || (!i && l[1].op !== 'plus')),
      knopf('Verdoppeln', 'M9 9h11v11H9zM5 15H4V4h11v1', () => { const q = l.slice(); q.splice(i + 1, 0, { ...structuredClone(k), x: +(k.x + 0.5).toFixed(2) }); neu(q, i + 1); }, l.length >= HOECHSTENS),
      knopf('Löschen', 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', () => neu(l.filter((_, j) => j !== i), Math.max(0, i - 1)), !i && l[1].op !== 'plus'));
  };
  const greifen = (k: IKoerper, b: { min: readonly number[]; max: readonly number[] } | null, spur: V3[], viele: boolean, mass: number): IGriff[] => {
    const g: IGriff[] = [], schritt = mm() ? 0.5 : 0.05, hoch = 0.3 / mass, r2 = (v: number) => +(Math.round(v / schritt) * schritt).toFixed(3);
    if (b && viele) {
      const m: V3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
      g.push({ id: 'm', ort: m, name: 'Verschieben', text: '✥', farbe: 'gelb', frei: 'xy', raster: 0.01, bewegt: o => setze({ x: r2(k.x + o[0] - m[0]), y: r2(k.y + o[1] - m[1]) }) },
        { id: 'hoch', ort: [m[0], m[1], b.max[2] + hoch], name: 'Anheben', text: '↕', farbe: 'gelb', frei: 'z', raster: 0.01, bewegt: o => setze({ z: r2(k.z + o[2] - b.max[2] - hoch) }) });
    }
    if ((k.art === 'extrusion' || k.art === 'loft') && spur.length && k.w % 180 === 0) {
      const l = lage(k), a = l(spur[0]), e = l(spur[1]), i = k.richtung === 'hoch' ? 2 : k.richtung === 'vorn' ? 1 : 0, vor = Math.sign(e[i] - a[i]) || 1, c = Math.cos(bogen(k.art === 'loft' ? 0 : k.neigung));
      g.push({ id: 'l', ort: e, name: 'Länge', text: 'L', frei: (['x', 'y', 'z'] as const)[i], raster: 0.01, bewegt: o => setze({ laenge: Math.min(mm() ? 300 : 20, Math.max(schritt, r2((o[i] - a[i]) * vor / c))) }) });
    }
    // Auf der Bühne ist ein Kästchen 1 m groß, beim Drucken 10 cm.
    return g.map(x => ({ ...x, ort: x.ort.map(v => v * mass) as V3, bewegt: o => x.bewegt(o.map(v => v / mass) as V3) }));
  };

  return {
    drucken,
    zeigen(z, neu) {
      const k = jetzt(z), b = h.buehne, viele = z.koerper.length > 1, mass = mm(z) ? 0.01 : 1, gross = (n: INetz): INetz => mass === 1 ? n : { ...n, ecken: n.ecken.map(e => e.map(v => v * mass) as V3) };
      if (neu) ausgabe.still();
      if ((blatt === 'bahn' && k.art !== 'bahn') || (blatt === 'ende' && (k.art !== 'loft' || k.oberkante !== 'skizze'))) blatt = 'skizze';
      malenListe(z);
      const a = analysieren(k.skizze), u = umriss(k.skizze);
      const werte: Werte = { freiheiten: a.freiheiten, bedingungen: k.skizze.bedingungen.length, masse: k.skizze.bedingungen.filter(hatMass).length, ecken: k.skizze.punkte.length - 1, loecher: 0, umfang: k.skizze.elemente.filter(e => !e.hilf).reduce((s, e) => { const p = strecke(k.skizze, e), r = e.art === 'kreis' ? [...p, p[0]] : p; return s + r.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - r[i][0], q[1] - r[i][1]), 0); }, 0), koerper: z.koerper.length, abzuege: z.koerper.filter(x => x.an && x.op === 'minus').length };
      return rechnen(() => {
        const e = zusammen(z.koerper, z.jetzt, z.anteil), f = e.formen[z.jetzt], leer = !e.k || e.k.isEmpty(), andere = e.formen.findIndex((x, i) => i !== z.jetzt && !!x.fehler && z.koerper[i].an);
        warnung = f.fehler || (andere >= 0 ? `Körper ${andere + 1} fehlt noch etwas: ${e.formen[andere].fehler}` : viele && leer ? 'Es bleibt nichts übrig. Prüf, ob sich die Körper berühren.' : '');
        // Das Brett
        const reiter: [typeof blatt, string][] = [['skizze', 'Profil'], ...(k.art === 'bahn' ? [['bahn', 'Bahn von oben'] as [typeof blatt, string]] : []), ...(k.art === 'loft' && k.oberkante === 'skizze' ? [['ende', 'Form am Ende'] as [typeof blatt, string]] : [])];
        brett.kopf.replaceChildren(...(reiter.length > 1 ? reiter.map(([w, t]) => el('button.op', { type: 'button', 'aria-pressed': String(w === blatt), onclick: () => { blatt = w; h.aendern({}); } }, t)) : [el('b', null, viele ? `Profil: ${k.name || ARTEN[k.art]}` : 'Profil')]));
        const merk = `${z.jetzt}|${blatt}|${z.koerper.length}`;
        brett.zeigen(k[blatt], { neu: neu || merk !== stand, einheit: z.einheit, achse: blatt === 'skizze' && k.art === 'rotation', offen: blatt === 'bahn', schwer: blatt === 'skizze' && k.art !== 'extrusion' && k.art !== 'loft' ? f.schwer : null, falsch: blatt === 'skizze' && !!f.fehler && !f.unsauber, geist: blatt === 'ende' ? u.ringe : [], hinweis: blatt === 'skizze' && u.offen.length ? 'Zieh die roten Enden aufeinander, dann ist der Umriss geschlossen.' : '' });
        stand = merk;
        // Die Bühne
        b.leeren(); b.setzeGriffe([]);
        letztes = leer ? null : netz(e.k!);
        const ort = lage(k), o = (p: V3): V3 => ort(p).map(v => v * mass) as V3, ganz = letztes ? kasten(gross(letztes)) : null;
        b.grund(Math.max(4, Math.ceil((ganz ? Math.max(ganz[1][0] - ganz[0][0], ganz[1][1] - ganz[0][1]) : 3) * 2)), ganz ? [Math.round((ganz[0][0] + ganz[1][0]) / 2), Math.round((ganz[0][1] + ganz[1][1]) / 2), 0] : undefined);
        const glatt = k.art === 'loft' || (k.art === 'extrusion' && !!k.verdrehung);
        if (letztes) {
          const n = letztes, m = b.koerper(gross(n), { farbe: 'koerper', innenRot: f.unsauber, kanten: glatt ? 'keine' : 'knick', ...(viele ? { farben: (i: number) => { const j = e.ids.indexOf(n.herkunft![i]); return j === z.jetzt ? 'a' : z.koerper[j]?.op === 'minus' ? 'b' : 'koerper'; } } : {}) });
          if (viele) b.beiKlick(m, i => { const j = e.ids.indexOf(n.herkunft![i]); if (j >= 0 && j !== h.z.jetzt) waehle(j); });
        }
        if (f.k && viele && k.op !== 'plus') b.koerper(gross(netz(f.k)), { farbe: 'b', durchsicht: 0.2 });
        if (!ruhig() || !f.k) b.strecken(f.ringe.flatMap(r => r.map((q, i): [V3, V3] => [o(f.am(q)), o(f.am(r[(i + 1) % r.length]))])), f.k ? 'b' : 'rot', 4);
        if (f.spur.length > 1 && !ruhig()) b.zug3(f.spur.map(o), 'a', 4, { vorn: true });
        if (k.art === 'rotation' && f.k && !ruhig()) b.strecken([[o([0, 0, -0.3 / mass]), o([0, 0, Math.max(...f.ringe.flat().map(q => q[1])) + 0.5 / mass])]], 'rot', 3, { gestrichelt: true });
        b.setzeGriffe(z.anteil < 1 || ruhig() ? [] : greifen(k, f.k?.boundingBox() ?? null, f.spur, viele, mass));
        b.fertig(neu);
        const teile = leer ? [] : e.k!.decompose(), v = leer || f.unsauber ? null : e.k!.volume();
        return { ...werte, flaeche: f.flaeche, loecher: f.k ? Math.max(0, f.ringe.length - 1) : 0, weg: f.weg, volumen: v, gewicht: v === null ? null : v * 2.5, hoehe: ganz ? (ganz[1][2] - ganz[0][2]) / mass : null, flaecheK: f.flaeche === null ? null : f.flaeche / 100, wegK: f.weg, volumenK: v === null ? null : v / 1000, gewichtK: v === null ? null : v / 1000 * 1.24, gueltig: leer || e.formen.some((x, i) => x.fehler && z.koerper[i].an) ? 0 : 1, teile: teile.length, durchbrueche: teile.reduce((s, t) => s + t.genus(), 0) };
      });
    },
    zu() { brett.zu(); }
  };
}

export const ziehen: IStation<IBauplan> = {
  id: 'ziehen', titel: 'Vom Profil zum Körper', kurz: 'Skizze mit Bedingungen zeichnen, hochziehen, drehen, führen oder überblenden, Körper verrechnen',
  start: { koerper: [neuer({ skizze: winkel, laenge: 3 })], jetzt: 0, anteil: 1, einheit: 'm' },
  merkt: true,
  muster: { koerper: [MUSTER] },
  felder: { anteil: ANTEIL }, werte: WERTE, saeubern,
  auf: h => bauen(h)
};
