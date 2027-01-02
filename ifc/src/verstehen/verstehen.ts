/**
 * „IFC verstehen“ (ifc/?verstehen): Übungen zu den Grundlagen, mit dem Modell und dem Text der Datei nebeneinander.
 * Ein eigener Bereich neben der Modellansicht. Was hier geschieht, merkt sich die Modellansicht nicht, und umgekehrt.
 */
import './verstehen.css';

import { istDozent, schalten } from '../../../extensions/lektion/src/dozent.ts';
import { bildtaste, dateiWaehlen, el, fragen, griff, hinweis, knopf, langdruck, satz as absatz, speichern, symbol, taste } from '../oberflaeche.ts';
import { adresse, dateiname } from '../start.ts';
import type { ITeil } from '../szene.ts';
import { Umgebung } from '../umgebung.ts';
import { Netz, nachbarn } from './netz.ts';
import { type ISatz, type ISchritt, type IUebung, lesen } from './satz.ts';
import { Datei, erfuellt, type IFehler } from './step.ts';
import { textbild } from './textbild.ts';
import { werte } from './werte.ts';

const ORDNER = 'verstehen/', MERKER = 'binf-ifc-verstehen', GRENZE = 5e6;
type Fertig = Record<string, string[]>;
const fertige = (): Fertig => {
  try {
    return JSON.parse(localStorage.getItem(MERKER) ?? '{}') as Fertig;
  } catch {
    return {};
  }
};

let satz: ISatz;
/** Modelle, die schon geholt sind */
const texte = new Map<string, string>();
const uebungen = (): { u: IUebung; kapitel: string }[] => satz.kapitel.flatMap(k => k.uebungen.map(u => ({ u, kapitel: k.titel })));

// ---- Seite

const haupt = el('main', 'auswahl');
const kopf = document.querySelector<HTMLElement>('#kopf')!, ort = el('span', 'ort');

/** `#12` in einem Text führt zu dieser Zeile. */
function mitVerweisen(p: HTMLElement, hin: (id: number) => void): HTMLElement {
  const lauf = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), orte: Text[] = [];
  while (lauf.nextNode()) {
    orte.push(lauf.currentNode as Text);
  }
  for (const t of orte) {
    const teile = t.data.split(/(#\d+\b)/);
    // Ganze Beispielzeilen bleiben, wie sie sind.
    if (teile.length > 1 && !/^#\d+=/.test(t.data)) {
      t.replaceWith(...teile.map(x => (/^#\d+$/.test(x) ? knopf(x, () => hin(Number(x.slice(1))), 'verweis', 'Diese Zeile zeigen') : x)));
    }
  }
  return p;
}

// ---- Arbeitsplatz: einmal gebaut, für alle Übungen derselbe

class Platz {
  readonly node = el('div', 'platz');
  datei = new Datei('DATA;\nENDSEC;');
  jetzt: number | null = null;
  schritt: ISchritt = { text: '' };
  /** Anfangstext der Übung */
  private urtext = '';
  private netz = new Netz(id => this.waehlen(id));
  private tabelle = el('div', 'tabelle');
  private stand = el('div', 'fortschritt');
  private meldung = el('div', 'textstand');
  private u: Umgebung;
  private text;
  private uhren = [0, 0];
  private gezeigt = '';
  private lauf = 0;
  private name = 'modell.ifc';

  constructor(private geaendert: () => void) {
    const buehne = el('div', 'buehne');
    this.stand.setAttribute('role', 'status');
    this.meldung.setAttribute('role', 'status');
    this.u = new Umgebung(buehne, t => {
      // Beim Tippen soll nichts aufblitzen.
      this.stand.hidden = !t || !!this.u?.modelle.length;
      this.stand.textContent = t;
    });
    this.text = textbild({ geaendert: t => this.getippt(t), stelle: p => this.stelle(p), folgen: id => this.waehlen(id), datei: () => this.datei });
    const { szene } = this.u, { flaeche } = szene;
    let runter: [number, number] | null = null;
    flaeche.addEventListener('pointerdown', e => (runter = e.isPrimary && !e.button ? [e.clientX, e.clientY] : null));
    flaeche.addEventListener('contextmenu', e => e.preventDefault());
    flaeche.addEventListener('pointerup', e => {
      const t = runter && Math.hypot(e.clientX - runter[0], e.clientY - runter[1]) < 5 && szene.treffen(e.clientX, e.clientY);
      t && this.waehlen(t.id);
    });
    flaeche.addEventListener('dblclick', e => {
      const t = szene.treffen(e.clientX, e.clientY);
      t && szene.auf([t]);
    });
    const mitte = el('section', 'mitte', buehne, this.stand, el('div', 'werkzeugleiste', bildtaste('ganz', 'Übersicht', () => szene.ganz(), 'Alles ins Bild holen')));
    mitte.setAttribute('aria-label', 'Modell');
    const textseite = el('section', 'textseite', el('header', '', el('h2', '', 'Text der Datei'), el('span', 'dehnen'), bildtaste('zurueck', 'Ursprünglicher Text', () => this.zurueck(), 'Nimmt alle Änderungen zurück. Mit Strg+Z geht es einzeln.'),
      bildtaste('sichern', 'Speichern', () => speichern(this.name, new Blob([this.text.text])), 'Die Datei mit deinen Änderungen als .ifc speichern')), this.text.node, this.meldung);
    textseite.setAttribute('aria-label', 'Text der Datei');
    const unten = el('section', 'detail', this.tabelle, this.netz.node);
    unten.setAttribute('aria-label', 'Die gewählte Zeile');
    this.node.append(mitte, griff('v-text', 'Breite des Textes', false, Math.round(innerWidth * 0.39), () => [240, Math.max(260, innerWidth * 0.55)], -1), textseite, griff('v-unten', 'Höhe der Erklärung', true, Math.round(innerHeight * 0.38), () => [120, Math.max(160, innerHeight * 0.6)], -1), unten);
  }

  async laden(name: string, text: string): Promise<void> {
    this.name = name;
    this.urtext = text;
    clearTimeout(this.uhren[0]);
    clearTimeout(this.uhren[1]);
    this.text.neuerText(text);
    this.datei = new Datei(text);
    this.jetzt = null;
    await this.zeichnen(false);
  }
  zurueck(): void {
    this.text.ersetzen(this.urtext);
  }
  /** Für „Eigene Übungen“: gewählte Zeile, Text vorher und jetzt */
  get fuerLehrende(): { zeile: number | null; vorher: string; text: string } {
    return { zeile: this.jetzt, vorher: this.urtext, text: this.text.text };
  }
  get veraendert(): boolean {
    return this.text.text !== this.urtext;
  }
  /** Trägt die Lösung ein. Was es schon gibt, wird ersetzt, was fehlt, kommt hinter die nächstkleinere Nummer. */
  loesen(l: NonNullable<ISchritt['loesung']>): void {
    let t = this.text.text;
    for (const { zeile, text } of l) {
      const d = new Datei(t), z = d.zeilen.get(zeile);
      if (z) {
        t = t.slice(0, z.von) + text + t.slice(!text && t[z.bis] === '\n' ? z.bis + 1 : z.bis);
      } else if (text) {
        const davor = d.alle.reduce((a, b) => (b.id < zeile && b.id > (a?.id ?? 0) ? b : a), undefined as (typeof d.alle)[number] | undefined);
        t = davor ? `${t.slice(0, davor.bis)}\n${text}${t.slice(davor.bis)}` : t;
      }
    }
    this.text.ersetzen(t);
  }

  // ---- Auswahl: dieselbe Zeile im Text, im Modell, in der Tabelle und im Bild der Beziehungen

  private stelle(p: number): void {
    const z = this.datei.bei(p);
    z && z.id !== this.jetzt && this.waehlen(z.id, false);
  }
  waehlen(id: number | null, hin = true): void {
    if (id !== null && !this.datei.zeilen.has(id)) {
      return hinweis(`Die Zeile #${id} gibt es nicht mehr.`);
    }
    this.jetzt = id;
    this.malen(hin);
    this.geaendert();
  }
  /** Was der Schritt markiert und heranholt */
  aufschritt(s: ISchritt): void {
    this.schritt = s;
    const erste = s.zeilen?.find(x => this.datei.zeilen.has(x)) ?? null;
    this.jetzt = erste;
    this.malen(true);
    const teile = (s.hin ?? []).map(x => this.teil(x)).filter(t => !!t);
    teile.length ? this.u.szene.auf(teile) : this.u.szene.ganz();
  }
  private teil(id: number): ITeil | undefined {
    const m = this.u.modelle[0];
    return m && this.u.szene.teil(m, id);
  }
  private malen(hin: boolean): void {
    const { datei: d, jetzt, schritt: s } = this;
    this.text.markieren({ jetzt, zeilen: s.zeilen ?? [], datei: d }, hin ? jetzt : null);
    const oben = this.tabelle.scrollTop, gleich = this.tabelle.dataset.zeile === String(jetzt);
    this.tabelle.replaceChildren(werte(d, jetzt, x => this.waehlen(x)));
    this.tabelle.dataset.zeile = String(jetzt);
    this.tabelle.scrollTop = gleich ? oben : 0;
    // Das Bild aus der Übung bleibt, solange man sich darin bewegt.
    if (s.netz && (jetzt === null || s.netz.flat().includes(jetzt))) {
      this.netz.bauen(d, s.netz, jetzt);
    } else {
      const n = jetzt === null ? { spalten: [], mehr: 0 } : nachbarn(d, jetzt);
      this.netz.bauen(d, n.spalten, jetzt, n.mehr);
    }
    this.leuchten();
    const f = [...d.fehler, ...(d.fehler.length ? [] : d.hinweise)], erster = f[0];
    this.meldung.className = `textstand ${d.fehler.length ? 'schlecht' : f.length ? 'hinweis' : ''}`;
    this.meldung.replaceChildren(...(erster ? [symbol(d.fehler.length ? 'warnung' : 'info'), this.fehlerknopf(erster), ...(f.length > 1 ? [el('small', '', `und ${f.length - 1} weitere`)] : [])] : []));
  }
  private fehlerknopf(f: IFehler): HTMLElement {
    return knopf(f.text, () => this.text.hinrollen(f.von), 'verweis', 'Diese Stelle zeigen');
  }
  private leuchten(): void {
    const { u } = this, teile = this.jetzt === null ? [] : this.datei.bauteile(this.jetzt).map(x => this.teil(x)).filter(t => !!t);
    u.allesZeigen();
    // Öffnungen und Räume sind sonst unsichtbar.
    const versteckt = teile.filter(t => u.szene.verborgen.has(t));
    versteckt.length && u.zeigen(versteckt, true);
    u.waehlen(teile);
    u.durchsehen(versteckt.length > 0);
  }

  // ---- Tippen

  private getippt(t: string): void {
    clearTimeout(this.uhren[0]);
    clearTimeout(this.uhren[1]);
    this.uhren[0] = window.setTimeout(() => {
      this.datei = new Datei(t);
      if (this.jetzt !== null && !this.datei.zeilen.has(this.jetzt)) {
        this.jetzt = null;
      }
      this.malen(false);
      this.geaendert();
      this.uhren[1] = window.setTimeout(() => void this.zeichnen(true), 250);
    }, t.length > 1e6 ? 600 : 200);
  }
  /** Rechnet das Modell aus dem Text neu. Mit einem Fehler im Text bleibt das letzte stehen. */
  private async zeichnen(blickBleibt: boolean): Promise<void> {
    const { u } = this, { text } = this.datei, lauf = ++this.lauf;
    if (this.datei.fehler.length || text === this.gezeigt) {
      return;
    }
    const alte = [...u.modelle], blick = u.szene.blick;
    const fehler = await u.oeffnen([{ name: this.name, daten: new Blob([text]) }]);
    if (fehler.length) {
      this.meldung.className = 'textstand schlecht';
      this.meldung.replaceChildren(symbol('warnung'), 'Daraus lässt sich kein Modell zeichnen. Strg+Z nimmt die letzte Änderung zurück.');
      return;
    }
    alte.filter(m => u.modelle.length > 1 && m !== u.modelle.at(-1)).forEach(m => u.schliessen(m));
    this.gezeigt = text;
    blickBleibt && alte.length ? u.szene.blicken(blick, false) : u.szene.ganz(false);
    lauf === this.lauf && this.leuchten();
  }
}

// ---- Eine Übung

let platz: Platz | null = null;
let gang: { pruefen(): void } | null = null;
/** Welche Übung und welcher Schritt offen ist, für „Eigene Übungen“ */
let offen: { nr: number; schritt: number } | null = null;

const buehne = (): Platz => (platz ??= new Platz(() => gang?.pruefen()));

async function modelltext(name: string): Promise<string> {
  const q = satz.modelle[name];
  if (q.text) {
    return q.text;
  }
  let t = texte.get(q.datei!);
  if (t === undefined) {
    const a = await fetch(ORDNER + q.datei!);
    if (!a.ok) {
      throw new Error(`Das Modell „${q.name}“ war nicht zu laden. Bist du online?`);
    }
    texte.set(q.datei!, (t = await a.text()));
  }
  return t;
}

async function uebungZeigen(nr: number): Promise<void> {
  const alle = uebungen(), { u, kapitel } = alle[nr], p = buehne(), fuehrung = el('section', 'fuehrung');
  fuehrung.setAttribute('aria-label', 'Übung');
  ort.textContent = u.titel;
  document.title = `${u.titel} · IFC verstehen`;
  haupt.className = 'uebung';
  haupt.replaceChildren(fuehrung, griff('v-seite', 'Breite der Übung', false, 330, () => [240, Math.max(260, innerWidth * 0.4)], 1), p.node);
  fuehrung.append(el('p', 'kapitel', kapitel), el('h2', '', u.titel));
  gang = null;
  await p.laden(satz.modelle[u.modell].name, await modelltext(u.modell));

  let stelle = 0;
  const geschafft = new Set<number>(), antwort = new Map<number, number>();
  const offenNoch = (i: number) => {
    const s = u.schritte[i];
    return (!!s.ziele?.length || !!s.finde || !!s.frage) && !geschafft.has(i);
  };
  const inhalt = el('div', 'schritt');
  inhalt.setAttribute('aria-live', 'polite');
  const fuss = el('div', 'fuss');
  fuehrung.append(inhalt, fuss);

  const merken = () => {
    const f = fertige(), l = (f[satz.titel] ??= []);
    if (!l.includes(u.titel)) {
      l.push(u.titel);
      try {
        localStorage.setItem(MERKER, JSON.stringify(f));
      } catch { /* dann eben nicht */ }
    }
  };
  const gehe = (n: number) => {
    stelle = n;
    offen = { nr, schritt: n };
    const s = u.schritte[n];
    if (s) {
      // Erst die Vorgaben der vorigen Schritte, dann dieser
      s.neu && p.veraendert && p.zurueck();
      p.aufschritt(s);
    } else {
      u.schritte.every((_, i) => !offenNoch(i)) && merken();
    }
    malen();
    inhalt.scrollTop = 0;
  };
  const verweise = (text: string, klasse = '') => mitVerweisen(absatz(text, klasse), id => p.waehlen(id));

  function malen(): void {
    const s = u.schritte[stelle], ende = !s;
    const punkte = el('div', 'punkte', ...[...u.schritte, null].map((x, i) => {
      const k = knopf('', () => gehe(i), i === stelle ? 'jetzt' : '', '');
      k.removeAttribute('title');
      k.dataset.tipp = x ? `Schritt ${i + 1}` : 'Das nimmst du mit';
      k.setAttribute('aria-label', `${k.dataset.tipp}${x && !offenNoch(i) && i < stelle ? ', erledigt' : ''}`);
      k.classList.toggle('gut', !!x && geschafft.has(i));
      i === stelle && k.setAttribute('aria-current', 'step');
      return k;
    }));
    const vor = taste('weiter', ende ? (alle[nr + 1] ? 'Nächste Übung' : 'Zur Übersicht') : offenNoch(stelle) ? 'Überspringen' : 'Weiter', () => (ende ? (location.hash = alle[nr + 1] ? `#${nr + 2}` : '') : gehe(stelle + 1)), '', !ende && offenNoch(stelle) ? '' : 'haupt');
    const zurueck = bildtaste('links', 'Zurück', () => gehe(stelle - 1));
    zurueck.disabled = !stelle;
    fuss.replaceChildren(punkte, el('div', 'leiste', zurueck, el('span', 'dehnen'), vor));
    if (ende) {
      inhalt.replaceChildren(el('h3', '', 'Das nimmst du mit'), ...(u.mitnehmen ? [verweise(u.mitnehmen)] : []), ...(u.begriffe?.length ? [el('dl', 'begriffe', ...u.begriffe.flatMap(b => [el('dt', '', b.wort), el('dd', '', ...absatz(b.heisst).childNodes)]))] : []));
      return;
    }
    const gut = geschafft.has(stelle), teile: HTMLElement[] = s.text.split('\n').map(x => verweise(x));
    if (s.frage) {
      const f = s.frage, a = antwort.get(stelle);
      teile.push(verweise(f.frage, 'fragetext'));
      const reihe = el('div', 'antworten', ...f.antworten.map((x, i) => {
        const k = knopf('', () => {
          antwort.set(stelle, i);
          i === f.richtig && geschafft.add(stelle);
          malen();
          inhalt.querySelectorAll<HTMLElement>('.antworten button')[i]?.focus();
        });
        k.removeAttribute('title');
        k.append(...absatz(x).childNodes);
        k.setAttribute('aria-pressed', String(a === i));
        if (a === i) {
          k.classList.add(i === f.richtig ? 'richtig' : 'falsch');
          k.prepend(symbol(i === f.richtig ? 'richtig' : 'beenden'));
        }
        return k;
      }));
      reihe.setAttribute('role', 'group');
      reihe.setAttribute('aria-label', 'Antworten');
      teile.push(reihe, ...(a === undefined ? [] : a === f.richtig ? [lob(f.danach ?? '')] : [absatz('Das ist es nicht. Sieh noch einmal hin.', 'daneben')]));
    }
    if (s.ziele?.length || s.finde) {
      const aufgabe = el('div', `aufgabe ${gut ? 'gut' : ''}`, el('strong', '', symbol(gut ? 'richtig' : s.finde ? 'suche' : 'stift'), gut ? 'Geschafft' : s.finde ? 'Finden: im Text oder im Modell anklicken' : 'Ändern: im Text der Datei'));
      if (gut) {
        s.danach && aufgabe.append(verweise(s.danach));
      } else {
        const hilfe = el('div', 'leiste');
        if (s.tipp) {
          const tipp = knopf('Tipp', () => (tipp.remove(), aufgabe.insertBefore(verweise(s.tipp!), hilfe)));
          hilfe.append(tipp);
        }
        hilfe.append(knopf('Lösung zeigen', () => {
          s.finde ? p.waehlen(s.finde[0]) : s.loesung && p.loesen(s.loesung);
        }));
        (s.finde || s.loesung) ? 0 : hilfe.lastElementChild!.remove();
        aufgabe.append(hilfe);
      }
      teile.push(aufgabe);
    }
    inhalt.replaceChildren(...teile);
  }
  const lob = (text: string) => el('div', 'aufgabe gut', el('strong', '', symbol('richtig'), 'Richtig'), ...(text ? [verweise(text)] : []));

  gang = {
    pruefen() {
      const s = u.schritte[stelle];
      if (s && offenNoch(stelle) && !s.frage && (s.finde ? p.jetzt !== null && s.finde.includes(p.jetzt) : !p.datei.fehler.length && s.ziele!.every(z => erfuellt(p.datei, z)))) {
        geschafft.add(stelle);
        malen();
      }
    }
  };
  gehe(0);
}

// ---- Eigene Datei aufschlüsseln, ohne Aufgaben

async function freiZeigen(name: string, text: string): Promise<void> {
  const p = buehne();
  ort.textContent = name;
  document.title = `${name} · IFC verstehen`;
  haupt.className = 'uebung frei';
  haupt.replaceChildren(p.node);
  gang = offen = null;
  p.schritt = { text: '' };
  await p.laden(name, text);
  const wand = p.datei.alle.find(z => p.datei.istEin(z.klasse, 'IfcElement'));
  wand && p.waehlen(wand.id);
}
async function eigeneDatei(): Promise<void> {
  const [d] = await dateiWaehlen('.ifc', false);
  if (!d) {
    return;
  }
  const text = d.size <= GRENZE ? await d.text() : '';
  if (!text.includes('ISO-10303-21')) {
    return hinweis(text ? 'Das ist keine IFC-Datei.' : 'Die Datei ist größer als 5 MB. Zum Lesen als Text ist das zu viel, in der Modellansicht geht sie.');
  }
  history.pushState(null, '', '#datei');
  await freiZeigen(d.name, text);
}

// ---- Auswahl

function auswahl(): void {
  ort.textContent = '';
  document.title = 'IFC verstehen · BINF Bench';
  gang = offen = null;
  haupt.className = 'auswahl';
  const da = fertige()[satz.titel] ?? [];
  let nr = 0;
  haupt.replaceChildren(el('div', 'einstieg', el('h2', '', satz.ueberschrift ?? satz.titel), ...(satz.text ? [absatz(satz.text)] : [])), ...satz.kapitel.map(k => el('section', '', el('h3', '', k.titel), ...(k.text ? [absatz(k.text)] : []), el('ol', 'uebungskarten', ...k.uebungen.map(u => {
    const a = el('a', '', u.titel);
    a.href = `#${++nr}`;
    return el('li', '', a, ...(u.kurz ? [el('p', '', u.kurz)] : []), ...(da.includes(u.titel) ? [el('p', 'erledigt', symbol('richtig'), 'Geschafft')] : []));
  })))), el('section', '', el('h3', '', 'Mit deiner eigenen Datei'), absatz('Öffne eine IFC-Datei bis 5 MB und sieh nach, wie sie aufgebaut ist. Sie bleibt auf deinem Gerät.'), taste('dateien', 'IFC-Datei aufschlüsseln', () => void eigeneDatei())));
}

function zeigen(): void {
  const nr = Number.parseInt(location.hash.slice(1), 10) - 1, was = uebungen()[nr];
  if (!was) {
    return auswahl();
  }
  void uebungZeigen(nr).catch((e: Error) => {
    console.error(e);
    auswahl();
    hinweis(e.message);
  });
}
export function einsetzen(neu: ISatz, nr = -1): void {
  satz = neu;
  inhalteknopf.lastElementChild!.textContent = neu.titel;
  const ziel = nr < 0 ? '' : `#${nr + 1}`;
  if (location.hash !== ziel) {
    history.replaceState(null, '', ziel || location.pathname + location.search);
  }
  zeigen();
}

// ---- Andere Inhalte

const ausText = (t: string) => {
  try {
    einsetzen(lesen(t));
  } catch (e) {
    void fragen('Das hat nicht geklappt', [(e as Error).message], 'Verstanden', undefined, '');
  }
};
const standard = async () => {
  const a = await fetch(`${ORDNER}grundlagen.json`);
  return lesen(await a.text());
};
const inhalteknopf = taste('dateien', '', () => {
  const d = el('dialog', 'fenster'), zu = () => d.close(), lehrende = el('section', 'lehrende');
  const malen = (): void => lehrende.replaceChildren(...(istDozent() ? [el('h3', '', 'Für Lehrende'), absatz('Stell eigene Übungen zusammen: Reihenfolge, Modelle, Texte, Fragen und Aufgaben.'),
    el('div', 'leiste', taste('stift', 'Eigene Übungen', async () => {
      zu();
      (await import('./erstellen.ts')).oeffnen(satz, offen && { ...offen, ...buehne().fuerLehrende }, modelltext, einsetzen);
    }), knopf('Dozentenmodus aus', () => (schalten(false), malen())))] : [taste('bildschirme', 'Dozentenmodus einschalten', () => (schalten(true), malen()), 'Für Lehrende: eigene Übungen zusammenstellen')]));
  malen();
  d.append(el('h2', '', 'Übungen'), absatz(`Geöffnet ist „${satz.titel}“. Hat dir jemand eine Datei mit anderen Übungen gegeben, öffne sie hier.`),
    el('div', 'leiste', taste('dateien', 'Datei öffnen', async () => {
      const [f] = await dateiWaehlen('.json', false);
      if (f) {
        zu();
        f.size > 2e7 ? hinweis('Diese Datei ist zu groß.') : ausText(await f.text());
      }
    }, '', 'haupt'), taste('zurueck', 'Mitgelieferte Übungen', async () => (zu(), einsetzen(await standard())))), lehrende, el('div', 'leiste', knopf('Schließen', zu)));
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
}, 'Andere Übungen öffnen oder eigene zusammenstellen', 'inhalte');

// ---- Start

export async function verstehen(wert: string): Promise<void> {
  document.body.classList.add('verstehen');
  const titel = kopf.querySelector('h1')!, uebersicht = el('a', '', 'IFC verstehen'), modelle = el('a', 'zurmodell');
  uebersicht.href = '#';
  uebersicht.addEventListener('click', e => {
    e.preventDefault();
    location.hash ? (location.hash = '') : auswahl();
  });
  titel.replaceChildren(uebersicht, ort);
  modelle.href = './';
  modelle.dataset.tipp = 'Zur IFC-Modell-Umgebung: eigene Modelle ansehen und prüfen';
  modelle.append(symbol('haus'), el('span', '', 'Modellansicht'));
  titel.after(el('span', 'dehnen'), inhalteknopf, modelle);
  document.body.append(haupt);
  langdruck();
  addEventListener('hashchange', zeigen);
  satz = await standard();
  const fremd = adresse(wert);
  // Wer den Link gebaut hat, weiß nur er selbst. Deshalb lädt die Seite erst nach einem Klick.
  if (fremd && (await fragen('Diese Übungen öffnen?', [`${dateiname(fremd)} von ${new URL(fremd).hostname}`], 'Öffnen')) !== null) {
    try {
      const a = await fetch(fremd, { credentials: 'omit' });
      if (!a.ok) {
        throw new Error(String(a.status));
      }
      satz = lesen(await a.text());
    } catch (e) {
      console.warn(e);
      hinweis('Die Übungen sind dort nicht zu holen. Lade die Datei selbst herunter und öffne sie oben rechts.');
    }
  }
  const nr = Number.parseInt(location.hash.slice(1), 10);
  einsetzen(satz, Number.isNaN(nr) ? -1 : nr - 1);
}
