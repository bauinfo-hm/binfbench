/** Die Seite: Auswahl der Fälle und die Werkstatt mit Bauwerk, Netz, Messkurven, Gang und Bedienfeld */
import { arbeit, dozent, istDozent, merken, vergessen } from './ablage.ts';
import { auswerten, kennzahlen, wirdUeberwacht, type IBefund, type ISpur, type Werte } from './deutung.ts';
import { de, el, svg, wenigBewegung, zeichen } from './helfer.ts';
import { Kurven, mitEinheit, wann } from './kurven.ts';
import { fuer } from './netz.ts';
import { netzbild } from './netzbild.ts';
import { erfuellt, lesen, type IAufgabe, type IBlatt, type ISatz, type IVermuten } from './satz.ts';
import { SENSOREN_HOECHSTENS, rufname, standLesen, type IStand } from './stand.ts';
import { Szene, type Lage } from './szene.ts';
import { Tafel, type IHaus } from './tafel.ts';
import { ARTEN, GROESSEN, JE_TAG, PLAETZE, artenFuer, wuerfel, type IEreignis } from './welt.ts';

const $ = <E extends HTMLElement>(s: string): E => document.querySelector<E>(s)!;
const haupt = $('#haupt'), meldung = $('#meldung'), satzknopf = $('#satzknopf'), ort = $('#ort');
const HAKEN = 'M5 13l4 4L19 7', ZURUECK = 'M15 5l-7 7 7 7', VOR = 'M9 5l7 7-7 7', UNDO = 'M9 5L4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3', SPIEL = 'M7 4l13 8-13 8z', HALT = 'M8 5v14M16 5v14';
const LAGEN: Record<Lage, [string, string]> = { gut: ['wie erwartet', HAKEN], lernt: ['lernt noch', 'M12 6v6l4 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z'], fremd: ['weicht ab', 'M12 5v9M12 18v.01'], alarm: ['gemeldet', 'M12 4l9 16H3zM12 10v5M12 17.500v.01'], stumm: ['keine Nachricht', 'M6 6l12 12M18 6L6 18'], leer: ['unbekannt', ''] };
const RANG: Lage[] = ['leer', 'gut', 'lernt', 'fremd', 'stumm', 'alarm'];
let satz: ISatz, blaetter: { b: IBlatt; kapitel: string }[] = [], offen: { zu(): void } | null = null, beispiel = '';

const melde = (t: string, ...k: Node[]): void => { meldung.hidden = !t; meldung.replaceChildren(t, ...k); };
const fertige = (): string[] => arbeit().fertig[satz.titel] ?? [];

export function einsetzen(neu: ISatz, gehe = true): void {
  satz = neu;
  blaetter = satz.kapitel.flatMap(k => k.blaetter.map(b => ({ b, kapitel: k.titel })));
  satzknopf.replaceChildren(zeichen('M4 5h6l2 2h8v12H4zM4 10h16'), el('span', null, satz.titel));
  if (gehe) { if (location.hash && location.hash !== '#') location.hash = ''; else zeigen(); }
}

/** Kleines Bild der Karte: das Bauwerk und was daran gemessen wird */
function bild(b: IBlatt): SVGElement {
  const haus = b.stand.bauwerk === 'haus', i = svg('svg', { viewBox: '0 0 280 130', class: 'vorschau', 'aria-hidden': 'true' });
  const t = (d: string, klasse: string) => svg('path', { d, class: klasse });
  if (haus) i.append(t('M0 92H280V130H0z', 'boden'), t('M84 92V46L140 16L196 46V92z', 'k1'), t('M84 92h112v28H84z', 'k2'), t('M84 58H196M146 58V92M140 92v28', 'linie'), t('M76 50L140 14L204 50', 'linie'));
  else i.append(t('M0 48H22L44 84Q110 112 176 112H206L240 84L258 48H280V130H0z', 'boden'), t('M160 104H214L206 112H170z', 'nass'), t('M16 42H264V54H16z', 'k1'), t('M90 54h10v54H90zM180 54h10v58h-10z', 'k2'));
  const wo: Record<string, [number, number]> = { west: [22, 62], feld1: [58, 54], pfeiler1: [95, 82], feld2: [140, 54], pfeiler2: [185, 84], feld3: [222, 54], ost: [258, 62], aussen: [80, 70], wohnen: [114, 76], bad: [172, 76], schlafen: [140, 44], keller: [112, 106], technik: [168, 106] };
  for (const p of new Set(b.stand.sensoren.map(s => s.platz))) i.append(svg('circle', { cx: wo[p][0], cy: wo[p][1], r: 7, class: 'punkt' }));
  if (b.verdeckt || b.zufall) i.append(svg('text', { x: 262, y: 30 }, '?'));
  return i;
}
function auswahl(): void {
  ort.textContent = ''; document.title = 'Zwillings-Werkstatt · BINF Bench';
  const da = fertige();
  let nr = 0;
  haupt.className = 'auswahl';
  haupt.replaceChildren(el('h1', { tabIndex: -1 }, satz.ueberschrift ?? satz.titel), satz.text ? el('p.gross', null, satz.text) : '', ...satz.kapitel.map(k => el('section', null, el('h2', null, k.titel), k.text ? el('p', null, k.text) : null, el('ul.karten', null, ...k.blaetter.map(b => {
    const n = ++nr;
    return el('li', null, bild(b), el('h3', null, el('a', { href: `#${n}` }, b.titel)), b.kurz ? el('p', null, b.kurz) : null, da.includes(b.titel) ? el('p.erledigt', null, zeichen(HAKEN), 'geschafft') : null);
  })))), el('p.leise.hinweis', null, 'Bauwerke, Wetter, Funk und Schäden sind nachgebildet und stark vereinfacht. Zum Verstehen reicht das, für die Überwachung eines echten Bauwerks nicht.'));
}

const ANTWORTEN = ['Nur das Wetter oder der Alltag', 'Ein Sensor ist kaputt', 'Am Bauwerk ist wirklich etwas'];
/** Ein zufälliger Fall: gleiche Werkstatt, aber niemand weiß vorher, was kommt */
function auswuerfeln(st: IStand): { stand: IStand; diagnose: IVermuten } {
  const saat = Math.floor(Math.random() * 90000) + 1, w = wuerfel(saat, 'fall'), aus = <T>(l: T[]): T => l[Math.floor(w() * l.length)], richtig = Math.floor(w() * 3), tag = Math.max(st.deutung.lernen + 4, st.tage * (0.4 + 0.25 * w()));
  const ereignisse: IEreignis[] = [];
  if (richtig !== 2 || w() < 0.5) ereignisse.push({ art: aus(['hitze', 'frost']), tag: Math.max(st.deutung.lernen + 1, tag - 6 * w()), dauer: 9, staerke: 0.7 + 0.3 * w() });
  // Nur was die eingebauten Sensoren überhaupt merken können, ist ein lösbarer Fall.
  const sieht: Record<string, string[]> = { risswaechst: ['riss', 'dehnung', 'frequenz'], setzung: ['neigung', 'frequenz'], lager: ['weg'], fenster: ['temperatur', 'heizung', 'fenster'], leck: ['wasser', 'wand'], wandnass: ['wand', 'feuchte'], heizungaus: ['heizung', 'temperatur'] };
  if (richtig === 2) { const art = aus(artenFuer(st.bauwerk, 'schaden').filter(a => st.sensoren.some(s => sieht[a].includes(s.groesse) && wirdUeberwacht(st, s)))), a = ARTEN[art], orte = a.plaetze!.filter(p => st.sensoren.some(s => s.platz === p)); ereignisse.push({ art, tag, dauer: a.dauer, staerke: 0.8 + 0.4 * w(), platz: aus(orte.length ? orte : a.plaetze!) }); }
  if (richtig === 1) ereignisse.push({ art: aus(['haengt', 'drift', 'wackelt']), tag, dauer: 0, staerke: 0.8 + 0.6 * w(), sensor: aus(st.sensoren.filter(s => wirdUeberwacht(st, s))).id });
  const e = ereignisse.at(-1)!, a = ARTEN[e.art], s = st.sensoren.find(x => x.id === e.sensor), datum = wann(auswerten({ ...st, saat, ereignisse: [] }), Math.round(e.tag * JE_TAG), true).split(',')[0].replace(/\.$/, '');
  return { stand: { ...st, saat, ereignisse }, diagnose: { frage: 'Was ist hier los?', antworten: ANTWORTEN, richtig, danach: `${a.name}${s ? ` (${rufname(st, s)})` : e.platz ? ` (${PLAETZE[st.bauwerk].find(p => p.id === e.platz)!.name})` : ''}, ab ${datum}${richtig === 2 && ereignisse.length > 1 ? `. Dazu kam ${ARTEN[ereignisse[0].art].name === 'Hitzewelle' ? 'eine Hitzewelle' : 'ein Kälteeinbruch'} zur Ablenkung` : ''}.` } };
}
let punkte = { gut: 0, alle: 0 };

function blattZeigen(nr: number): void {
  const { b: vorlage, kapitel } = blaetter[nr], neuer = vorlage.zufall ? auswuerfeln(vorlage.stand) : null, b: IBlatt = neuer ? { ...vorlage, ...neuer, verdeckt: true } : vorlage;
  ort.textContent = b.titel; document.title = `${b.titel} · Zwillings-Werkstatt`;
  const merker = `${satz.titel}|${b.titel}`, frei = !b.aufgaben.length && !b.verdeckt, anfang = (): IStand => structuredClone(b.stand);
  let z: IStand = frei && arbeit().stand[merker] ? standLesen(arbeit().stand[merker]) : anfang();
  const zurueck: string[] = [];
  let befund: IBefund = auswerten(z), werte: Werte = kennzahlen(befund), pruefstand: Werte = {}, sichern = 0, gefordert = 0, ganz = false, zeitpunkt = 0, beruehrt = false, gedrueckt = 0;
  let ansicht = b.ansicht, erwartung = true, wahrheit = false, offenbart = !b.verdeckt, spielt = 0, letztes = 0;

  const szene = new Szene(z.bauwerk), netz = el('div.netz', { hidden: true }), umschalter = el('div.umschalter', { role: 'group', 'aria-label': 'Ansicht' }), steuer = el('div.steuer'), buehne = el('div.platz2', null, szene.el, netz, umschalter), gang = el('section.gang', { 'aria-label': 'Aufgaben', 'aria-live': 'polite' }), seite = el('div.seite');
  const h: IHaus = {
    get z() { return z; }, get befund() { return befund; }, get werte() { return { ...werte, ...pruefstand }; }, get offen() { return offenbart; }, gewaehlt: 0, setzt: '', jetzt: befund.welt.n - 1, besuche: 0,
    aendern(neu, nurWerte = false) {
      festhalten(nurWerte); beruehrt = true;
      const bauen = !!neu.sensoren;
      z = { ...z, ...neu };
      if (Object.keys(neu).some(k => k !== 'abo')) { pruefstand = {}; tafel.veraltet(); }
      if (bauen && !z.sensoren.some(s => s.id === h.gewaehlt)) h.gewaehlt = 0;
      fordern(!nurWerte);
    },
    waehlen(id) { h.gewaehlt = id; h.setzt = ''; h.malen(); },
    springen(i) { halt(); h.jetzt = i; zeitMalen(); tafel.aktualisieren(); },
    ansicht(a) { ansicht = a; },
    geprueft(w) { pruefstand = w; beruehrt = true; pruefen(); },
    malen() { bildMalen(); kurvenMalen(); tafel.malen(); }
  };
  const tafel = new Tafel(h, b.reiter), kurven = new Kurven(id => h.waehlen(id), i => h.springen(i));
  haupt.className = 'blatt';
  haupt.replaceChildren(el('div.links', null, buehne, steuer, kurven.el, gang), seite);
  const undo = el('button.still', { type: 'button', title: 'Rückgängig (Strg+Z)', onclick: () => { const t = zurueck.pop(); if (t) { z = JSON.parse(t) as IStand; zeitpunkt = 0; pruefstand = {}; tafel.veraltet(); fordern(true); } } }, zeichen(UNDO), el('span', null, 'Rückgängig'));
  const vonvorn = el('button.still', { type: 'button', title: 'Alles wie am Anfang', onclick: () => { festhalten(false); z = anfang(); beruehrt = false; h.gewaehlt = 0; pruefstand = {}; tafel.veraltet(); fordern(true); } }, zeichen('M4 12a8 8 0 1 0 3-6.200M4 3v5h5'), el('span', null, 'Von vorn'));
  seite.append(el('p.kapitel', null, kapitel), el('h1', { tabIndex: -1 }, b.titel), b.text ? el('p', null, b.text) : '', tafel.el, b.begriffe.length ? el('details', null, el('summary', null, 'Begriffe'), el('dl.begriffe', null, ...b.begriffe.flatMap(x => [el('dt', null, x.wort), el('dd', null, x.heisst)]))) : '', el('div.fuss', null, undo, vonvorn));

  /* ---------- Ändern und neu rechnen ---------- */
  function festhalten(rasch: boolean): void {
    const t = JSON.stringify(z), derselbe = gedrueckt === 2;
    if (gedrueckt) gedrueckt = 2;
    if (!derselbe && (!rasch || performance.now() - zeitpunkt > 600) && zurueck.at(-1) !== t) { zurueck.push(t); if (zurueck.length > 60) zurueck.shift(); }
    zeitpunkt = performance.now();
  }
  function fordern(alles: boolean): void { ganz ||= alles; gefordert ||= requestAnimationFrame(() => { gefordert = 0; rechnen(); }); }
  function rechnen(): void {
    const alles = ganz, amEnde = h.jetzt >= befund.welt.n - 1;
    ganz = false;
    befund = auswerten(z); werte = kennzahlen(befund);
    h.jetzt = amEnde ? befund.welt.n - 1 : Math.min(h.jetzt, befund.welt.n - 1);
    undo.disabled = !zurueck.length;
    if (alles) h.malen(); else { bildMalen(); kurvenMalen(); tafel.aktualisieren(); }
    if (beruehrt) pruefen();
    if (frei && beruehrt) { clearTimeout(sichern); sichern = window.setTimeout(ablegen, 400); }
  }
  function ablegen(): void { const a = arbeit(); a.stand[merker] = z; merken(a); }

  /* ---------- Bauwerk, Zwilling, Netz ---------- */
  const stelle = (q: ISpur): { lage: Lage; wert: number | null; alt: number } => {
    let p = null; for (const k of q.punkte) { if (k.an > h.jetzt) { if (k.i > h.jetzt) break; continue; } p = k; }
    if (!p) return { lage: 'leer', wert: null, alt: Infinity };
    const takt = fuer(z.netz, q.s).intervall / 10, alt = h.jetzt - p.i;
    const lage: Lage = alt > 4 * takt + 12 ? 'stumm' : q.alarme.some(m => h.jetzt >= m.von && h.jetzt <= m.bis + 2 * takt) ? 'alarm' : h.jetzt < z.deutung.lernen * JE_TAG ? 'lernt' : Math.abs(p.wert - p.soll) > p.breite ? 'fremd' : 'gut';
    return { lage, wert: p.wert, alt };
  };
  const zweite = new Map<number, HTMLElement>();
  function bildMalen(): void {
    umschalter.replaceChildren(...([['bauwerk', z.bauwerk === 'haus' ? 'Haus' : 'Brücke'], ['netz', 'Netz']] as const).map(([a, t]) => el('button', { type: 'button', 'aria-pressed': String(a === ansicht), onclick: () => { ansicht = a; bildMalen(); } }, t)));
    szene.el.hidden = ansicht === 'netz'; netz.hidden = ansicht !== 'netz';
    if (ansicht === 'netz') { netz.replaceChildren(z.sensoren.length ? netzbild(befund, h.gewaehlt, id => h.waehlen(id)) : el('p', null, 'Noch kein Sensor eingebaut, also gibt es auch kein Netz.')); return; }
    const echt = new Map<string, HTMLElement>(), zwilling = new Map<string, HTMLElement>();
    zweite.clear();
    for (const p of PLAETZE[z.bauwerk]) {
      const da = z.sensoren.filter(s => s.platz === p.id), darf = h.setzt && p.groessen.includes(h.setzt) && z.sensoren.length < SENSOREN_HOECHSTENS;
      if (da.length || darf) echt.set(p.id, el('div.marken', null, ...da.map(s => el('button.sensor', { type: 'button', 'aria-pressed': String(s.id === h.gewaehlt), title: rufname(z, s), 'aria-label': rufname(z, s), onclick: () => h.waehlen(s.id === h.gewaehlt ? 0 : s.id) }, zeichen(GROESSEN[s.groesse].pfad))), darf ? el('button.plus', { type: 'button', title: `${GROESSEN[h.setzt].name} einbauen: ${p.name}`, 'aria-label': `${GROESSEN[h.setzt].name} einbauen: ${p.name}`, onclick: () => einbauen(p.id) }, zeichen('M12 5v14M5 12h14')) : null));
      if (da.length) zwilling.set(p.id, el('div.marken.werte', null, ...da.map(s => { const e = el('button.wert', { type: 'button', onclick: () => h.waehlen(s.id === h.gewaehlt ? 0 : s.id) }); zweite.set(s.id, e); return e; })));
    }
    szene.markieren(echt, zwilling);
    zeitMalen();
  }
  function einbauen(p: string): void {
    const id = Math.max(0, ...z.sensoren.map(s => s.id)) + 1, groesse = h.setzt;
    h.aendern({ sensoren: [...z.sensoren, { id, platz: p, groesse }] });
    h.gewaehlt = id;
  }
  function zeitMalen(): void {
    const i = h.jetzt, lagen = new Map<string, Lage>(), sicht = new Map<string, number>();
    let frisch = Infinity;
    for (const q of befund.spuren) {
      const s = stelle(q), e = zweite.get(q.s.id), schon = lagen.get(q.s.platz);
      if (!schon || RANG.indexOf(s.lage) > RANG.indexOf(schon)) lagen.set(q.s.platz, s.lage);
      if (s.wert !== null) sicht.set(`${q.s.platz}/${q.s.groesse}`, s.wert);
      frisch = Math.min(frisch, s.alt);
      if (!e) continue;
      const t = `${rufname(z, q.s)}: ${LAGEN[s.lage][0]}${s.wert === null ? '' : `, ${mitEinheit(s.wert, q.s.groesse)}`}`;
      e.className = `wert ${s.lage}`; e.title = t; e.setAttribute('aria-label', t); e.setAttribute('aria-pressed', String(q.s.id === h.gewaehlt));
      e.replaceChildren(LAGEN[s.lage][1] ? zeichen(LAGEN[s.lage][1]) : '', el('span', null, s.wert === null ? '?' : mitEinheit(s.wert, q.s.groesse)));
    }
    if (z.bauwerk === 'bruecke') {
      // Der Zwilling bewegt sich so, wie es die Messwerte sagen, hundertfach übertrieben.
      szene.zwilling.gruppen.get('ost')!.position.x = (sicht.get('ost/weg') ?? 0) * 0.1;
      const feld = szene.zwilling.gruppen.get('feld3')!; feld.scale.x = (30 + (sicht.get('ost/weg') ?? 0) * 0.1) / 30;
      for (const p of ['pfeiler1', 'pfeiler2']) szene.zwilling.gruppen.get(p)!.rotation.y = (sicht.get(`${p}/neigung`) ?? 0) * 0.1;
    }
    szene.echt.faerben(szene.farbe, null); szene.zwilling.faerben(szene.farbe, lagen);
    szene.kopfEcht.replaceChildren(el('b', null, 'Wirklichkeit'), el('span', null, `${wann(befund, i)} Uhr, ${de(befund.welt.luft[i], 0)} °C`));
    szene.kopfZwilling.replaceChildren(el('b', null, 'Digitaler Zwilling'), el('span', null, !befund.spuren.length ? 'weiß noch nichts' : frisch === Infinity ? 'noch keine Nachricht' : `${frisch < 6 ? 'eben gehört' : frisch < 2 * JE_TAG ? `zuletzt gehört vor ${de(frisch / 6, 0)} Std.` : `seit ${de(frisch / JE_TAG, 0)} Tagen nichts gehört`}${z.bauwerk === 'bruecke' && (sicht.has('ost/weg') || sicht.has('pfeiler1/neigung') || sicht.has('pfeiler2/neigung')) ? ' · Bewegung 100-fach' : ''}`));
    szene.fordern(); leisteMalen();
  }

  /* ---------- Zeit ---------- */
  const zeitleiste = el('input', { type: 'range', min: '0', max: String(befund.welt.n - 1), step: '6', 'aria-label': 'Zeitpunkt', oninput: () => h.springen(+zeitleiste.value) });
  const abspielen = el('button.still', { type: 'button', onclick: () => { if (spielt) halt(); else { if (h.jetzt >= befund.welt.n - 2) h.jetzt = 0; letztes = performance.now(); spielt = requestAnimationFrame(weiter); knopf(); } } });
  const knopf = (): void => { abspielen.replaceChildren(zeichen(spielt ? HALT : SPIEL), el('span', null, spielt ? 'Anhalten' : 'Abspielen')); };
  function halt(): void { if (!spielt) return; cancelAnimationFrame(spielt); spielt = 0; szene.echt.wagen.visible = false; knopf(); }
  function weiter(t: number): void {
    const vor = h.jetzt;
    h.jetzt = Math.min(befund.welt.n - 1, h.jetzt + Math.max(1, Math.round(Math.min(100, t - letztes) * 0.3))); letztes = t;
    if (szene.echt.bauwerk === 'bruecke' && !wenigBewegung()) { const w = szene.echt.wagen; w.visible = true; w.position.x = t / 1000 * 26 % 124 - 62; }
    zeitMalen(); tafel.aktualisieren();
    if (!wenigBewegung() && ansicht === 'bauwerk') fliegen(vor, h.jetzt, t);
    if (h.jetzt >= befund.welt.n - 1) { spielt = 0; szene.echt.wagen.visible = false; knopf(); } else spielt = requestAnimationFrame(weiter);
  }
  /** Beim Abspielen sieht man Nachrichten vom Bauwerk zum Zwilling wandern. Verlorene bleiben auf halbem Weg liegen. */
  const zuletzt = new Map<number, number>();
  function fliegen(von: number, bis: number, t: number): void {
    for (const q of befund.spuren) {
      if (t - (zuletzt.get(q.s.id) ?? -1e4 + q.s.id * 90) < 900) continue;
      const m = q.nachrichten.find(x => x.i >= von && x.i < bis), a = szene.el.querySelector(`.marken:not(.werte) button[title="${CSS.escape(rufname(z, q.s))}"]`)?.getBoundingClientRect(), c = zweite.get(q.s.id)?.getBoundingClientRect(), r = szene.el.getBoundingClientRect();
      if (!m || !a || !c) continue;
      zuletzt.set(q.s.id, t);
      const weg = m.aus === 'da' || m.aus === 'fremd' ? 1 : 0.5, e = el('i.bote', { className: `bote${weg < 1 ? ' verloren' : ''}` }), x = a.left + a.width / 2 - r.left, y = a.top + a.height / 2 - r.top, dx = (c.left + c.width / 2 - r.left - x) * weg, dy = (c.top + c.height / 2 - r.top - y) * weg;
      szene.el.append(e);
      e.animate([{ transform: `translate(${x}px,${y}px)`, opacity: 1 }, { transform: `translate(${x + dx}px,${y + dy}px)`, opacity: 1, offset: 0.85 }, { transform: `translate(${x + dx}px,${y + dy}px)`, opacity: 0 }], { duration: 650 * weg + 150, easing: 'ease-in-out' }).onfinish = () => e.remove();
    }
  }
  function leisteMalen(): void { kurven.zeit(h.jetzt); zeitleiste.max = String(befund.welt.n - 1); zeitleiste.value = String(h.jetzt); zeitleiste.setAttribute('aria-valuetext', wann(befund, h.jetzt)); }
  const haken = (name: string, an: boolean, setze: (v: boolean) => void, aus = false, titel = '') => { const e = el('input', { type: 'checkbox', checked: an, disabled: aus, onchange: () => { setze(e.checked); kurvenMalen(); } }); return el('label.schalter', { title: titel }, e, name); };
  function kurvenMalen(): void {
    const n = z.sensoren.length;
    steuer.replaceChildren(abspielen, zeitleiste, el('span.legende2', null, el('i.l-gemessen'), 'gemessen'), haken('erwartet', erwartung, v => { erwartung = v; }), haken('wirklich', wahrheit && offenbart, v => { wahrheit = v; }, !offenbart, offenbart ? 'Den wahren Verlauf kennt nur die Simulation.' : 'Erst nach deiner Diagnose'));
    kurven.el.classList.toggle('leer', !n);
    kurven.zeigeBefund(befund, { jetzt: h.jetzt, gewaehlt: h.gewaehlt, erwartung, wahrheit: wahrheit && offenbart });
    leisteMalen();
  }
  knopf();

  /* ---------- Der Gang: vermuten, Aufgaben, Diagnose, mitnehmen ---------- */
  type Schritt = { art: 'frage'; v: IVermuten; was: 'vermuten' | 'diagnose' } | { art: 'aufgabe'; a: IAufgabe; nr: number } | { art: 'ende' };
  const weg: Schritt[] = [...(b.vermuten ? [{ art: 'frage', v: b.vermuten, was: 'vermuten' } as const] : []), ...b.aufgaben.map((a, i) => ({ art: 'aufgabe', a, nr: i } as const)), ...(b.diagnose ? [{ art: 'frage', v: b.diagnose, was: 'diagnose' } as const] : []), ...(b.mitnehmen || b.aufgaben.length || b.diagnose || b.vermuten ? [{ art: 'ende' } as const] : [])];
  let pos = 0;
  const tipps = new Map<number, number>(), geloest = new Set<number>(), geschafft = new Set<number>();
  const fertig = (): void => { if (!b.aufgaben.every((a, i) => geschafft.has(i) || !a.ziele.length) || b.diagnose && !geloest.has(weg.findIndex(w => w.art === 'frage' && w.was === 'diagnose'))) return; const a = arbeit(), l = a.fertig[satz.titel] ??= []; if (!l.includes(b.titel)) { l.push(b.titel); merken(a); } };
  function pruefen(): void {
    const x = weg[pos];
    if (x?.art !== 'aufgabe' || geschafft.has(x.nr) || !x.a.ziele.length || !x.a.ziele.every(q => erfuellt(q, h.werte[q.wert]))) return;
    geschafft.add(x.nr); fertig(); gangMalen();
  }
  function gehe(n: number): void { pos = n; gangMalen(); if (beruehrt) pruefen(); gang.querySelector<HTMLElement>('button:not(.pfeil)')?.focus({ preventScroll: true }); }
  function aufloesen(): void {
    const x = weg[pos]; if (x?.art !== 'frage') return;
    geloest.add(pos);
    if (x.was === 'diagnose') { offenbart = true; wahrheit = true; if (neuer) { punkte.alle++; if (tipps.get(pos) === x.v.richtig) punkte.gut++; } fertig(); h.malen(); }
    gangMalen(); gang.querySelector<HTMLElement>('.knopf')?.focus({ preventScroll: true });
  }
  function gangMalen(): void {
    const x = weg[pos], inhalt = el('div.inhalt');
    gang.hidden = !x;
    const weiter = () => pos < weg.length - 1 ? el('button.knopf', { type: 'button', onclick: () => gehe(pos + 1) }, 'Weiter') : null;
    if (x?.art === 'frage') {
      const tipp = tipps.get(pos) ?? -1, d = x.was === 'diagnose';
      inhalt.append(el('p', null, el('b', null, d ? 'Deine Diagnose: ' : 'Erst vermuten: '), x.v.frage));
      if (!geloest.has(pos)) {
        inhalt.append(el('div.antworten', { role: 'group', 'aria-label': d ? 'Deine Diagnose' : 'Deine Vermutung' }, ...x.v.antworten.map((a, i) => el('button', { type: 'button', 'aria-pressed': String(tipp === i), onclick: () => { tipps.set(pos, i); gangMalen(); gang.querySelectorAll<HTMLElement>('.antworten button')[i].focus(); } }, a))));
        if (tipp >= 0) inhalt.append(el('div.reihe', null, d ? null : el('span', null, 'Gemerkt.'), el('button.knopf', { type: 'button', onclick: aufloesen }, d ? 'Festlegen und auflösen' : 'Auflösen')));
      } else inhalt.append(el('p', null, el('b', { className: tipp === x.v.richtig ? 'gut' : '' }, tipp === x.v.richtig ? 'Richtig: ' : 'Es ist: '), `${x.v.antworten[x.v.richtig]}. `, x.v.danach ?? '', d ? ' Die gepunktete Linie zeigt jetzt, wie es wirklich war.' : ''), el('div.reihe', null, weiter(), neuer ? el('button.knopf.zweit', { type: 'button', onclick: zeigen }, 'Nächster Fall') : null, neuer ? el('span', null, `${punkte.gut} von ${punkte.alle} richtig`) : null));
    } else if (x?.art === 'aufgabe') {
      const gut = geschafft.has(x.nr), t = el('p.tipp', { hidden: true }, x.a.tipp ?? '');
      inhalt.append(el('p', null, el('b', null, `Aufgabe${b.aufgaben.length > 1 ? ` ${x.nr + 1}` : ''}: `), x.a.text));
      if (gut) inhalt.append(el('p.geschafft', null, zeichen(HAKEN), el('span', null, el('b', null, 'Geschafft. '), x.a.danach ?? '')));
      inhalt.append(el('div.reihe', null, gut || !x.a.ziele.length ? weiter() : null, !gut && x.a.tipp ? el('button.knopf.zweit', { type: 'button', onclick: (e: Event) => { t.hidden = false; (e.currentTarget as HTMLElement).remove(); } }, 'Tipp') : null, !gut && x.a.ziele.length && pos < weg.length - 1 ? el('button.still', { type: 'button', onclick: () => gehe(pos + 1) }, 'Überspringen') : null), t);
    } else if (x) inhalt.append(el('p', null, el('b', null, 'Das nimmst du mit: '), b.mitnehmen ?? 'Alles durch.'), el('div.reihe', null, neuer ? el('button.knopf', { type: 'button', onclick: zeigen }, 'Nächster Fall') : nr < blaetter.length - 1 ? el('a.knopf', { href: `#${nr + 2}` }, `Weiter: ${blaetter[nr + 1].b.titel}`) : el('a.knopf', { href: '#' }, 'Zur Auswahl')));
    const pfeil = (d: number, name: string, pfad: string) => el('a.pfeil', { href: `#${nr + 1 + d}`, title: name, 'aria-label': name, hidden: !blaetter[nr + d] }, zeichen(pfad));
    gang.replaceChildren(pfeil(-1, 'Voriger Fall', ZURUECK), el('div.mitte', null, inhalt, weg.length > 1 ? el('div.punkte', { 'aria-hidden': 'true' }, ...weg.map((w, i) => el('i', { className: `${i === pos ? 'jetzt' : ''}${w.art === 'aufgabe' && geschafft.has(w.nr) || i < pos ? ' gut' : ''}` }))) : null), pfeil(1, 'Nächster Fall', VOR));
  }
  gangMalen(); undo.disabled = true; h.malen();

  const tasten = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !(e.target as HTMLElement).closest('textarea, input[type=text]')) { e.preventDefault(); undo.click(); } else if (e.key === 'Escape' && h.setzt) { h.setzt = ''; h.malen(); } };
  const runter = () => { gedrueckt = 1; }, hoch = () => { gedrueckt = 0; };
  addEventListener('keydown', tasten); addEventListener('pointerdown', runter, true); addEventListener('pointerup', hoch, true); addEventListener('pointercancel', hoch, true);
  const design = new MutationObserver(() => zeitMalen());
  design.observe(document.documentElement, { attributes: true, attributeFilter: ['data-design'] });
  offen = { zu: () => { halt(); tafel.zu(); cancelAnimationFrame(gefordert); if (sichern) { clearTimeout(sichern); ablegen(); } design.disconnect(); removeEventListener('keydown', tasten); removeEventListener('pointerdown', runter, true); removeEventListener('pointerup', hoch, true); removeEventListener('pointercancel', hoch, true); kurven.zu(); szene.zu(); } };
  // Lehrende übernehmen den Stand vom Bildschirm in ihre Datei, siehe erstellen.ts
  aktuell = () => ({ nr, stand: structuredClone(z) });
}
export let aktuell: () => { nr: number; stand: IStand } | null = () => null;

function zeigen(): void {
  offen?.zu(); offen = null; aktuell = () => null;
  melde('');
  const nr = parseInt(location.hash.slice(1), 10) - 1;
  if (blaetter[nr]) {
    try { blattZeigen(nr); } catch (f) { console.error(f); haupt.className = 'auswahl'; haupt.replaceChildren(el('h1', null, 'Die 3D-Ansicht startet nicht'), el('p', null, 'Dein Browser zeigt hier kein 3D (WebGL). Schalte die Hardwarebeschleunigung in den Einstellungen ein oder nimm einen anderen Browser.')); }
  } else auswahl();
  scrollTo(0, 0);
  haupt.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
}

/* ---------- Andere Inhalte ---------- */
const ausDatei = async (d: File): Promise<void> => { try { if (d.size > 5e6) throw new Error('Diese Datei ist zu groß.'); einsetzen(lesen(await d.text())); } catch (f) { melde((f as Error).message); } };
satzknopf.onclick = () => {
  const d = el('dialog'), zu = () => d.close(), datei = el('input', { type: 'file', accept: '.json', onchange: () => { const f = datei.files?.[0]; if (f) { zu(); void ausDatei(f); } } }), lehrende = el('section');
  const malen = () => lehrende.replaceChildren(...(istDozent() ? [el('h3', null, 'Für Lehrende'), el('p', null, 'Stell eigene Anwendungsfälle zusammen: Bauwerk, Sensoren, Netz, was passiert, Fragen und Aufgaben.'), el('div.reihe', null, el('button.knopf.zweit', { type: 'button', onclick: async () => { zu(); (await import('./erstellen.ts')).oeffnen(satz, aktuell(), (s, n) => { einsetzen(s, false); if (location.hash === `#${n + 1}`) zeigen(); else location.hash = String(n + 1); }); } }, 'Diese Inhalte ändern')), el('button.still', { type: 'button', onclick: () => { dozent(false); malen(); } }, 'Dozentenmodus ausschalten')]
    : [el('button.still', { type: 'button', onclick: () => { dozent(true); malen(); } }, 'Dozentenmodus einschalten')]));
  malen();
  d.append(el('h2', null, 'Inhalte'), el('p', null, 'Gerade offen: ', el('b', null, satz.titel)), el('div.reihe', null, el('label.knopf', null, 'Datei öffnen', datei), el('button.knopf.zweit', { type: 'button', onclick: () => { zu(); einsetzen(lesen(beispiel)); } }, 'Mitgelieferte Fälle')),
    el('p.leise', null, 'Dieser Browser merkt sich, welche Fälle du geschafft hast, und deine eigene Werkstatt.'), el('button.still', { type: 'button', onclick: () => { offen?.zu(); offen = null; vergessen(); zu(); zeigen(); } }, 'Fortschritt löschen'), lehrende, el('div.reihe.ende', null, el('button.knopf.zweit', { type: 'button', onclick: zu }, 'Schließen')));
  d.onclose = () => d.remove();
  document.body.append(d); d.showModal();
};
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f?.name.endsWith('.json') && !document.querySelector('dialog[open]')) void ausDatei(f); });
addEventListener('hashchange', zeigen);

async function start(): Promise<void> {
  const q = new URLSearchParams(location.search), adresse = q.get('satz');
  if (q.get('modus') === 'dozent') dozent(true);
  try { const a = await fetch('beispiele/grundlagen.json'); if (!a.ok) throw new Error(); beispiel = await a.text(); } catch (f) { console.error(f); melde('Die Werkstatt ließ sich nicht laden. Prüf deine Internetverbindung und lade die Seite neu.'); return; }
  einsetzen(lesen(beispiel), false);
  zeigen();
  if (!adresse) return;
  let ziel: URL;
  try { ziel = new URL(adresse, location.href); if (ziel.protocol !== 'https:' && ziel.origin !== location.origin) throw new Error(); } catch { melde('Der Link zu den Inhalten stimmt nicht.'); return; }
  const holen = async () => {
    try {
      const a = await fetch(ziel, { credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!a.ok) throw new Error(`Unter dieser Adresse liegt nichts (${a.status}).`);
      melde(''); einsetzen(lesen(await a.text()));
    } catch (f) { melde(f instanceof TypeError ? 'Die Inhalte ließen sich nicht laden. Prüf deine Internetverbindung.' : (f as Error).message); }
  };
  melde(`Dieser Link lädt Inhalte von ${ziel.host}. `, el('button.knopf', { type: 'button', onclick: holen }, 'Inhalte laden'));
}
void start();
