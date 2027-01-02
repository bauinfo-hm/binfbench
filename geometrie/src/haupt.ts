/** Die Seite: Auswahl, ein Thema mit Bühne, Gang und Bedienfeld, Inhalte aus einer Datei */
import { arbeit, dozent, istDozent, merken, vergessen } from './ablage.ts';
import { bild } from './bilder.ts';
import { Buehne } from './buehne.ts';
import { el, zeichen } from './helfer.ts';
import { kernLaden } from './kern.ts';
import { erfuellt, lesen, type IAufgabe, type IBlatt, type ISatz } from './satz.ts';
import { Halter, zustandLesen, type ILaufend, type Werte, type Zustand } from './station.ts';
import { STATIONEN, WERTE } from './stationen/index.ts';

const $ = <E extends HTMLElement>(s: string): E => document.querySelector<E>(s)!;
const haupt = $('#haupt'), meldung = $('#meldung'), satzknopf = $('#satzknopf'), ort = $('#ort');
const HAKEN = 'M5 13l4 4L19 7', ZURUECK = 'M15 5l-7 7 7 7', VOR = 'M9 5l7 7-7 7', UNDO = 'M9 5L4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3';
let satz: ISatz, blaetter: { b: IBlatt; kapitel: string }[] = [], offen: { zu(): void } | null = null;
let beispiel = '';

const melde = (t: string, ...k: Node[]): void => { meldung.hidden = !t; meldung.replaceChildren(t, ...k); };
const fertige = (): string[] => arbeit().fertig[satz.titel] ?? [];
/** Woran ein Thema wiedererkannt wird, auch wenn sich die Reihenfolge ändert */
const schluessel = (b: IBlatt): string => `${b.station}|${b.titel ?? ''}`;

export function einsetzen(neu: ISatz, gehe = true): void {
  satz = neu;
  blaetter = satz.kapitel.flatMap(k => k.blaetter.map(b => ({ b, kapitel: k.titel })));
  satzknopf.replaceChildren(zeichen('M4 5h6l2 2h8v12H4zM4 10h16'), el('span', null, satz.titel));
  if (gehe) { if (location.hash && location.hash !== '#') location.hash = ''; else zeigen(); }
}

function auswahl(): void {
  ort.textContent = ''; document.title = 'Geometrie-Labor · BINF Bench';
  const da = fertige();
  let nr = 0;
  haupt.className = 'auswahl';
  haupt.replaceChildren(el('h1', { tabIndex: -1 }, satz.ueberschrift ?? satz.titel), satz.text ? el('p.gross', null, satz.text) : '', ...satz.kapitel.map(k => el('section', null, el('h2', null, k.titel), k.text ? el('p', null, k.text) : null, el('ul.karten', null, ...k.blaetter.map(b => {
    const s = STATIONEN.get(b.station)!, n = ++nr, f = da.includes(schluessel(b));
    return el('li', null, bild(b.station === 'ziehen' && b.zustand?.koerper ? 'skizze' : b.station, !!(b.zustand?.vorlage as unknown[] | undefined)?.length), el('h3', null, el('a', { href: `#${n}` }, b.titel ?? s.titel)), el('p', null, b.kurz ?? s.kurz), f ? el('p.erledigt', null, zeichen(HAKEN), 'Aufgaben geschafft') : null);
  })))));
}

function blattZeigen(nr: number): void {
  const { b, kapitel } = blaetter[nr], s = STATIONEN.get(b.station)!, titel = b.titel ?? s.titel;
  ort.textContent = titel; document.title = `${titel} · Geometrie-Labor`;
  const merker = `${satz.titel}|${schluessel(b)}`, frei = !!s.merkt && !b.aufgaben?.length;
  let z: Zustand = zustandLesen(s, frei ? arbeit().zustand[merker] ?? b.zustand : b.zustand);
  const zurueck: string[] = [];
  // 0: losgelassen, 1: gedrückt, 2: gedrückt und schon festgehalten
  let gedrueckt = 0, zeitpunkt = 0, gefordert = 0, neu = true, beruehrt = false, spielend = false, werte: Werte = {}, sichern = 0;

  const buehne = new Buehne(), platz = el('div.platz', null, buehne.el), gang = el('section.gang', { 'aria-label': 'Aufgaben', 'aria-live': 'polite' }), seite = el('div.seite');
  if (s.flach) buehne.el.hidden = true;
  haupt.className = 'blatt';
  haupt.replaceChildren(el('div.links', null, platz, gang), seite);

  const undo = el('button.still', { type: 'button', title: 'Rückgängig (Strg+Z)', onclick: () => { const t = zurueck.pop(); if (t) { z = JSON.parse(t) as Zustand; zeitpunkt = 0; fordern(true); } } }, zeichen(UNDO), el('span', null, 'Rückgängig'));
  const vonvorn = el('button.still', { type: 'button', title: 'Alles wie am Anfang', onclick: () => { festhalten(); z = zustandLesen(s, b.zustand); beruehrt = false; fordern(true); } }, zeichen('M4 12a8 8 0 1 0 3-6.200M4 3v5h5'), el('span', null, 'Von vorn'));
  seite.append(el('p.kapitel', null, kapitel), el('h1', { tabIndex: -1 }, titel), b.text ? el('p', null, b.text) : '');
  if (b.varianten?.length) seite.append(el('div.varianten', { role: 'group', 'aria-label': 'Beispiele' }, ...b.varianten.map(v => el('button', { type: 'button', onclick: () => { festhalten(); halter.anhalten(); beruehrt = true; z = zustandLesen(s, { ...b.zustand, ...v.zustand }); fordern(true); } }, v.name))));
  const halter = new Halter(s, buehne, platz, seite, (patch, ganz, spiel) => {
    if (!spielend && !spiel) festhalten();
    spielend = spiel;
    if (Object.keys(patch).length) beruehrt = true;
    z = { ...z, ...patch };
    halter.z = z;
    fordern(ganz);
  });
  halter.z = z;
  const lauf: ILaufend<Zustand> = s.auf(halter);
  if (b.begriffe?.length) seite.append(el('details', null, el('summary', null, 'Begriffe'), el('dl.begriffe', null, ...b.begriffe.flatMap(x => [el('dt', null, x.wort), el('dd', null, x.heisst)]))));
  seite.append(el('div.fuss', null, undo, vonvorn));

  /** Was bei gedrückter Maus oder rasch hintereinander geschieht, ist ein Schritt. */
  function festhalten(): void {
    const t = JSON.stringify(z), derselbe = gedrueckt === 2;
    if (gedrueckt) gedrueckt = 2;
    if (!derselbe && performance.now() - zeitpunkt > 600 && zurueck.at(-1) !== t) { zurueck.push(t); if (zurueck.length > 80) zurueck.shift(); }
    zeitpunkt = performance.now();
  }
  function fordern(ganz = false): void { neu ||= ganz; gefordert ||= requestAnimationFrame(malen); }
  function malen(): void {
    gefordert = 0;
    halter.z = z;
    const n = neu;
    neu = false;
    try {
      werte = lauf.zeigen(z, n);
      halter.aktualisieren(werte);
    } catch (f) { console.error(f); melde('Diese Einstellung lässt sich nicht berechnen. „Rückgängig“ hilft.'); }
    undo.disabled = !zurueck.length;
    if (beruehrt && !spielend) pruefen();
    if (frei && beruehrt) { clearTimeout(sichern); sichern = window.setTimeout(ablegen, 400); }
  }
  function ablegen(): void { const a = arbeit(); a.zustand[merker] = z; merken(a); }

  /* ---------- Der Gang: erst vermuten, dann Aufgaben, dann mitnehmen ---------- */
  type Schritt = { art: 'vermuten' } | { art: 'aufgabe'; a: IAufgabe; nr: number } | { art: 'ende' };
  const weg: Schritt[] = [...(b.vermuten ? [{ art: 'vermuten' } as const] : []), ...(b.aufgaben ?? []).map((a, i) => ({ art: 'aufgabe', a, nr: i } as const)), ...(b.mitnehmen || b.aufgaben?.length || b.vermuten ? [{ art: 'ende' } as const] : [])];
  let stelle = 0, tipp = -1, aufgeloest = false;
  const geschafft = new Set<number>();
  function pruefen(): void {
    const x = weg[stelle];
    if (x?.art !== 'aufgabe' || geschafft.has(x.nr) || !x.a.ziele.length) return;
    if (!x.a.ziele.every(q => erfuellt(q, werte[q.wert], s.werte[q.wert]?.stellen))) return;
    geschafft.add(x.nr);
    if ((b.aufgaben ?? []).every((a, i) => geschafft.has(i) || !a.ziele.length)) { const a = arbeit(), l = a.fertig[satz.titel] ??= []; if (!l.includes(schluessel(b))) { l.push(schluessel(b)); merken(a); } }
    gangMalen();
  }
  function gehe(n: number): void { stelle = n; gangMalen(); if (beruehrt && !spielend) pruefen(); gang.querySelector<HTMLElement>('button:not(.pfeil)')?.focus({ preventScroll: true }); }
  function gangMalen(): void {
    const x = weg[stelle];
    gang.hidden = !x;
    const punkte = el('div.punkte', { 'aria-hidden': 'true' }, ...weg.map((w, i) => el('i', { className: `${i === stelle ? 'jetzt' : ''}${w.art === 'aufgabe' && geschafft.has(w.nr) || i < stelle ? ' gut' : ''}` })));
    const weiter = (t = 'Weiter') => stelle < weg.length - 1 ? el('button.knopf', { type: 'button', onclick: () => gehe(stelle + 1) }, t) : null;
    const inhalt = el('div.inhalt');
    if (x?.art === 'vermuten') {
      const v = b.vermuten!;
      inhalt.append(el('p', null, el('b', null, 'Erst vermuten: '), v.frage));
      if (!aufgeloest) {
        inhalt.append(el('div.antworten', { role: 'group', 'aria-label': 'Deine Vermutung' }, ...v.antworten.map((a, i) => el('button', { type: 'button', 'aria-pressed': String(tipp === i), onclick: () => { tipp = i; gangMalen(); gang.querySelectorAll<HTMLElement>('.antworten button')[i].focus(); } }, a))));
        if (tipp >= 0) inhalt.append(el('div.reihe', null, el('span', null, 'Gemerkt. Probier es jetzt oben aus.'), el('button.knopf', { type: 'button', onclick: () => { aufgeloest = true; gangMalen(); gang.querySelector<HTMLElement>('.knopf')?.focus(); } }, 'Auflösen')));
      } else inhalt.append(el('p', null, el('b', { className: tipp === v.richtig ? 'gut' : '' }, tipp === v.richtig ? 'Richtig vermutet: ' : 'Es ist: '), v.antworten[v.richtig], '. ', v.danach ?? ''), weiter() ?? '');
    } else if (x?.art === 'aufgabe') {
      const gut = geschafft.has(x.nr), t = el('p.tipp', { hidden: true }, x.a.tipp ?? '');
      inhalt.append(el('p', null, el('b', null, `Aufgabe${(b.aufgaben?.length ?? 0) > 1 ? ` ${x.nr + 1}` : ''}: `), x.a.text));
      if (gut) inhalt.append(el('p.geschafft', null, zeichen(HAKEN), el('span', null, el('b', null, 'Geschafft. '), x.a.danach ?? '')));
      inhalt.append(el('div.reihe', null, gut || !x.a.ziele.length ? weiter() : null, !gut && x.a.tipp ? el('button.knopf.zweit', { type: 'button', onclick: (e: Event) => { t.hidden = false; (e.target as HTMLElement).remove(); } } as never, 'Tipp') : null, !gut && x.a.ziele.length && stelle < weg.length - 1 ? el('button.still', { type: 'button', onclick: () => gehe(stelle + 1) }, 'Überspringen') : null), t);
    } else if (x) inhalt.append(el('p', null, el('b', null, 'Das nimmst du mit: '), b.mitnehmen ?? 'Alle Aufgaben durch.'), nr < blaetter.length - 1 ? el('a.knopf', { href: `#${nr + 2}` }, `Weiter: ${blaetter[nr + 1].b.titel ?? STATIONEN.get(blaetter[nr + 1].b.station)!.titel}`) : el('a.knopf', { href: '#' }, 'Zur Auswahl'));
    const pfeil = (d: number, name: string, pfad: string) => el('a.pfeil', { href: `#${nr + 1 + d}`, title: name, 'aria-label': name, hidden: !blaetter[nr + d] }, zeichen(pfad));
    gang.replaceChildren(pfeil(-1, 'Voriges Thema', ZURUECK), el('div.mitte', null, inhalt, weg.length > 1 ? punkte : null), pfeil(1, 'Nächstes Thema', VOR));
  }
  gangMalen();
  fordern(true);
  const tasten = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !(e.target as HTMLElement).closest('textarea, input:not([type=range])')) { e.preventDefault(); undo.click(); } };
  addEventListener('keydown', tasten);
  const runter = () => { gedrueckt = 1; zeitpunkt = 0; }, hoch = () => { gedrueckt = 0; };
  addEventListener('pointerdown', runter, true); addEventListener('pointerup', hoch, true); addEventListener('pointercancel', hoch, true);
  const design = new MutationObserver(() => fordern());
  design.observe(document.documentElement, { attributes: true, attributeFilter: ['data-design'] });
  offen = { zu: () => { halter.anhalten(); cancelAnimationFrame(gefordert); if (sichern) { clearTimeout(sichern); ablegen(); } design.disconnect(); removeEventListener('keydown', tasten); removeEventListener('pointerdown', runter, true); removeEventListener('pointerup', hoch, true); removeEventListener('pointercancel', hoch, true); lauf.zu?.(); buehne.zu(); } };
  // Lehrende übernehmen den Stand vom Bildschirm in ihre Datei, siehe erstellen.ts
  aktuell = () => ({ nr, zustand: structuredClone(z) });
}
export let aktuell: () => { nr: number; zustand: Zustand } | null = () => null;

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
const ausDatei = async (d: File): Promise<void> => { try { if (d.size > 5e6) throw new Error('Diese Datei ist zu groß.'); einsetzen(lesen(await d.text(), WERTE)); } catch (f) { melde((f as Error).message); } };
satzknopf.onclick = () => {
  const d = el('dialog'), zu = () => d.close(), datei = el('input', { type: 'file', accept: '.json', onchange: () => { const f = datei.files?.[0]; if (f) { zu(); void ausDatei(f); } } });
  const lehrende = el('section');
  const malen = () => lehrende.replaceChildren(...(istDozent() ? [el('h3', null, 'Für Lehrende'), el('p', null, 'Stell eigene Inhalte zusammen: Themen, Reihenfolge, Startwerte, Fragen und Aufgaben.'), el('div.reihe', null, el('button.knopf.zweit', { type: 'button', onclick: async () => { zu(); (await import('./erstellen.ts')).oeffnen(satz, aktuell(), (s, n) => { einsetzen(s, n === undefined); if (n !== undefined) { if (location.hash === `#${n + 1}`) zeigen(); else location.hash = String(n + 1); } }); } }, 'Diese Inhalte ändern')), el('button.still', { type: 'button', onclick: () => { dozent(false); malen(); } }, 'Dozentenmodus ausschalten')]
    : [el('button.still', { type: 'button', onclick: () => { dozent(true); malen(); } }, 'Dozentenmodus einschalten')]));
  malen();
  d.append(el('h2', null, 'Inhalte'), el('p', null, 'Gerade offen: ', el('b', null, satz.titel)), el('div.reihe', null, el('label.knopf', null, 'Datei öffnen', datei), el('button.knopf.zweit', { type: 'button', onclick: () => { zu(); einsetzen(lesen(beispiel, WERTE)); } }, 'Grundlagen')),
    el('p.leise', null, 'Dieser Browser merkt sich, welche Aufgaben du geschafft hast, und deine Arbeit in der Werkstatt. Der Zugang zur KI bleibt davon unberührt.'), el('button.still', { type: 'button', onclick: () => { vergessen(); zu(); zeigen(); } }, 'Fortschritt löschen'), lehrende, el('div.reihe.ende', null, el('button.knopf.zweit', { type: 'button', onclick: zu }, 'Schließen')));
  d.onclose = () => d.remove();
  document.body.append(d); d.showModal();
};
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f?.name.endsWith('.json') && !document.querySelector('dialog[open]')) void ausDatei(f); });
addEventListener('hashchange', zeigen);

async function start(): Promise<void> {
  const q = new URLSearchParams(location.search), adresse = q.get('satz');
  if (q.get('modus') === 'dozent') dozent(true);
  try {
    const [a] = await Promise.all([fetch('beispiele/grundlagen.json'), kernLaden()]);
    if (!a.ok) throw new Error();
    beispiel = await a.text();
  } catch (f) { console.error(f); melde('Das Geometrie-Labor ließ sich nicht laden. Prüf deine Internetverbindung und lade die Seite neu.'); return; }
  einsetzen(lesen(beispiel, WERTE), false);
  zeigen();
  if (!adresse) return;
  let ziel: URL;
  try { ziel = new URL(adresse, location.href); if (ziel.protocol !== 'https:' && ziel.origin !== location.origin) throw new Error(); } catch { melde('Der Link zu den Inhalten stimmt nicht.'); return; }
  const holen = async () => {
    try {
      const a = await fetch(ziel, { credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!a.ok) throw new Error(`Unter dieser Adresse liegt nichts (${a.status}).`);
      melde(''); einsetzen(lesen(await a.text(), WERTE));
    } catch (f) { melde(f instanceof TypeError ? 'Die Inhalte ließen sich nicht laden. Prüf deine Internetverbindung.' : (f as Error).message); }
  };
  melde(`Dieser Link lädt Inhalte von ${ziel.host}. `, el('button.knopf', { type: 'button', onclick: holen }, 'Inhalte laden'));
}
void start();
