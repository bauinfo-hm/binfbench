/** Setzt die Seite zusammen: links die Bereiche, in der Mitte das Modell, rechts die Eigenschaften. */
import { gemerkt, type IArbeit, merken } from './ablage.ts';
import { Anmerkungen } from './anmerkungen.ts';
import { Aufbau } from './aufbau.ts';
import { Details } from './details.ts';
import type { Ki } from './ki/ki.ts';
import type { LiveBereich } from './live.ts';
import type { Programm } from './programm.ts';
import { Liste } from './liste.ts';
import { mehrzahl } from './begriffe.ts';
import type { Modell } from './lesen.ts';
import { bildtaste, dateiWaehlen, el, fragen, gedrueckt, griff, hinweis, langdruck, menue, satz } from './oberflaeche.ts';
import { Pruefen } from './pruefen.ts';
import { anwenden, standVon } from './stand.ts';
import { adresse, dateiname, lernen, startseite } from './start.ts';
import { Umgebung } from './umgebung.ts';
import { Werkzeuge } from './werkzeuge.ts';

const adr = new URLSearchParams(location.search);

type Bereich = 'aufbau' | 'pruefen' | 'anmerkungen' | 'programm' | 'live';
const BEREICHE: [Bereich, string, string, string][] = [
  ['aufbau', 'Aufbau', 'aufbau', 'Woraus besteht das Modell?'], ['pruefen', 'Prüfen', 'pruefen', 'Stimmen die Angaben? Stoßen Bauteile zusammen? Was ist neu?'],
  ['anmerkungen', 'Anmerkungen', 'notiz', 'Festhalten und weitergeben, was auffällt'], ['programm', 'Programmieren', 'programm', 'Mit Python und IfcOpenShell am Modell arbeiten'], ['live', 'Live', 'live', 'Gemeinsam dasselbe Modell ansehen']
];

const buehne = el('div', 'buehne'), fortschritt = el('div', 'fortschritt');
fortschritt.setAttribute('role', 'status');
fortschritt.hidden = true;
const u = new Umgebung(buehne, text => {
  fortschritt.hidden = !text;
  fortschritt.textContent = text;
});

async function oeffnen(dateien: { name: string; daten: Blob; quelle?: string }[]): Promise<boolean> {
  const fehler = await u.oeffnen(dateien);
  if (fehler.length) {
    await fragen(fehler.length === 1 ? 'Das hat nicht geklappt' : 'Nicht alles hat geklappt', fehler, 'Verstanden', undefined, '');
  }
  return !fehler.length;
}
/** Was jemand auswählt oder hineinzieht: Modelle, Prüfungen und Anmerkungen gehen alle hier durch. */
async function dateien(liste: File[]): Promise<void> {
  const endung = (d: File) => d.name.toLowerCase().split('.').pop() ?? '';
  const modelle = liste.filter(d => !['ids', 'xml', 'bcf', 'bcfzip', 'ipynb', 'py'].includes(endung(d)));
  if (modelle.length) {
    await oeffnen(modelle.map(d => ({ name: d.name, daten: d })));
  }
  for (const d of liste) {
    if (['ids', 'xml'].includes(endung(d))) {
      zeigeBereich('pruefen');
      await pruefen.laden(await d.text(), d.name);
    } else if (['bcf', 'bcfzip'].includes(endung(d))) {
      zeigeBereich('anmerkungen');
      await anmerkungen.laden(d, d.name);
    } else if (['ipynb', 'py'].includes(endung(d))) {
      zeigeBereich('programm');
      await (await programmLaden()).oeffnen(await d.text(), d.name);
    }
  }
}
const dateiOeffnen = async () => dateien(await dateiWaehlen('.ifc,.ifczip,.ids,.bcf,.bcfzip,.ipynb', true));
async function ausNetz(a: string, name = dateiname(a)): Promise<boolean> {
  fortschritt.hidden = false;
  fortschritt.textContent = `${name} wird heruntergeladen …`;
  try {
    const antwort = await fetch(a, { credentials: 'omit' });
    if (!antwort.ok) {
      throw new Error(String(antwort.status));
    }
    const daten = await antwort.blob();
    return await oeffnen([{ name, daten, quelle: new URL(a, location.href).href }]);
  } catch (e) {
    console.warn(e);
    fortschritt.hidden = true;
    await fragen('Das Modell ist dort nicht zu holen', ['Entweder stimmt die Adresse nicht, oder der Server erlaubt das Laden von anderen Seiten nicht. Lade die Datei selbst herunter und öffne sie hier.'], 'Verstanden', undefined, '');
    return false;
  }
}
const beispiel = (name: string) => ausNetz(name, name);

async function schliessen(m: Modell): Promise<void> {
  if (u.modelle.length > 1 || !(await anmerkungen.packen()) || (await fragen('Modell schließen?', ['Die Anmerkungen gehen dabei verloren, wenn du sie nicht als BCF gespeichert hast.'], 'Schließen')) !== null) {
    u.schliessen(m);
    if (!u.modelle.length) {
      anmerkungen.leeren();
      pruefen.leeren();
    }
  }
}

const anmerkungen = new Anmerkungen(u), pruefen = new Pruefen(u, anmerkungen, { technik: () => void beispiel('beispielhaus-technik.ifc'), fassung: () => beispiel('beispielhaus-v02.ifc'), datei: dateiOeffnen }), liste = new Liste(u, () => zeigeUnten(false)), werkzeuge = new Werkzeuge(u, () => anmerken());
const aufbau = new Aufbau(u, () => void dateiOeffnen(), m => void schliessen(m)), details = new Details(u, t => pruefen.vergleich.zu(t));

// ---- Seite

const schiene = el('nav', 'schiene'), tafel = el('div', 'seite'), unten = el('section', 'unten', liste.node);
unten.setAttribute('aria-label', 'Liste');
unten.hidden = true;
schiene.setAttribute('aria-label', 'Bereiche');
let bereich: Bereich | null = null;
let live: Promise<LiveBereich> | null = null;
/** Die Live-Runde lädt erst, wenn sie jemand braucht. */
const liveLaden = () => (live ??= import('./live.ts').then(m => new m.LiveBereich(u, { anmerkungen, oeffnen, ausNetz, zeigen: () => zeigeBereich('live'), geaendert: liveGeaendert })));
/** Editor und Python laden erst, wenn jemand programmieren will. */
let programm: Promise<Programm> | null = null;
const programmLaden = () => (programm ??= import('./programm.ts').then(m => new m.Programm(u, { oeffnen, dateien, beispiel: () => beispiel('beispielhaus.ifc') })).then(p => (programmDa = p)));
/** Das KI-Fenster steht rechts anstelle der Eigenschaften, damit Modell und Programm daneben sichtbar bleiben. */
let ki: Promise<Ki> | null = null;
const kiHalter = el('div', 'kihalter');
let programmDa: Programm | null = null;
const kiLaden = () => (ki ??= import('./ki/ki.ts').then(m => new m.Ki(u, {
  da: () => programmDa, schliessen: () => zeigeKi(false), legende: () => handy() || werkzeuge.misst || werkzeuge.karte('farbe'),
  programm: async () => {
    // Am Handy ist nur Platz für eines, dort bleibt das Gespräch vorn.
    handy() || bereich === 'programm' || zeigeBereich('programm');
    return programmLaden();
  }
})));
function zeigeKi(an: boolean): void {
  document.body.classList.toggle('mit-ki', an);
  gedrueckt(kitaste, an);
  if (!an) {
    return kitaste.focus();
  }
  if (handy()) {
    zeigeUnten(false);
    zeigeBereich(null);
    document.body.classList.add('mit-ki');
    gedrueckt(kitaste, true);
  }
  kiHalter.childElementCount || kiHalter.append(satz('Wird geladen …'));
  void kiLaden().then(k => {
    kiHalter.replaceChildren(k.node);
    k.fokus();
  }, e => {
    console.error(e);
    ki = null;
    zeigeKi(false);
    hinweis('Das KI-Fenster ließ sich nicht laden. Bist du online?');
  });
}
function liveGeaendert(punkt: boolean): void {
  tasten.live.classList.toggle('laeuft', punkt);
  document.body.classList.toggle('live-da', punkt);
}

const handy = () => innerWidth <= 700;
const tasten = Object.fromEntries(BEREICHE.map(([id, wort, zeichen, hilfe]) => [id, bildtaste(zeichen, wort, () => zeigeBereich(bereich === id && !verdeckt() ? null : id), hilfe)])) as Record<Bereich, HTMLButtonElement>;
const listentaste = bildtaste('tabelle', 'Liste', () => zeigeUnten(unten.hidden), 'Bauteile, Mengen und Kosten als Tabelle unter dem Modell');
const kitaste = gedrueckt(bildtaste('fragen', 'KI fragen', () => zeigeKi(!document.body.classList.contains('mit-ki')), 'Fragen zum Modell stellen oder Skripte schreiben lassen, mit eigenem Schlüssel'), false);
/** Wer die Symbole noch nicht kennt, blendet die Wörter dazu ein. Auf dem Beamer hilft das auch. */
const WORTE = 'binf-ifc-worte', worte = bildtaste('worte', 'Beschriftungen', () => {
  const an = document.body.classList.toggle('mit-worten');
  an ? localStorage.setItem(WORTE, 'an') : localStorage.removeItem(WORTE);
  gedrueckt(worte, an);
}, 'Zu jedem Symbol das Wort zeigen', 'worte');
document.body.classList.toggle('mit-worten', localStorage.getItem(WORTE) === 'an');
gedrueckt(worte, document.body.classList.contains('mit-worten'));
schiene.append(tasten.aufbau, tasten.pruefen, tasten.anmerkungen, listentaste, tasten.programm, kitaste, tasten.live, el('span', 'dehnen'), worte);

/** Am Handy ist unten nur Platz für eines: den Bereich oder die Eigenschaften. */
const verdeckt = () => handy() && document.body.matches('.mit-details.details-vorn');
u.bei(['auswahl'], () => !u.gefuehrt && (!bereich || bereich === 'aufbau') && document.body.classList.add('details-vorn'));

function zeigeBereich(b: Bereich | null): void {
  bereich = b;
  document.body.classList.remove('details-vorn');
  document.body.dataset.bereich = b ?? '';
  if (b && handy()) {
    zeigeUnten(false);
    document.body.classList.remove('mit-ki');
    gedrueckt(kitaste, false);
  }
  BEREICHE.forEach(([id]) => gedrueckt(tasten[id], id === b));
  if (b === 'live') {
    tafel.replaceChildren(el('section', 'tafel', satz('Wird geladen …')));
    void liveLaden().then(l => bereich === 'live' && tafel.replaceChildren(l.node), () => hinweis('Die Live-Runde ließ sich nicht laden. Bist du online?'));
  } else if (b === 'programm') {
    tafel.replaceChildren(el('section', 'tafel', satz('Wird geladen …')));
    void programmLaden().then(p => {
      if (bereich === 'programm') {
        tafel.replaceChildren(p.node);
        p.gezeigt();
      }
    }, e => {
      console.error(e);
      programm = null;
      hinweis('Das Programmierfenster ließ sich nicht laden. Bist du online?');
    });
  } else {
    tafel.replaceChildren(...(b ? [{ aufbau, pruefen, anmerkungen }[b].node] : []));
    tafel.scrollTop = 0;
  }
  if (b === 'pruefen') {
    pruefen.gezeigt();
  }
}
/** Tabellen brauchen Breite. Sie liegen deshalb unter dem Modell und nicht daneben. */
function zeigeUnten(an: boolean): void {
  unten.hidden = !an;
  document.body.classList.toggle('mit-unten', an);
  gedrueckt(listentaste, an);
  if (an) {
    if (handy()) {
      zeigeBereich(null);
      document.body.classList.remove('mit-ki');
      gedrueckt(kitaste, false);
    }
    liste.zeigen();
  }
}
gedrueckt(listentaste, false);
anmerkungen.nachVorn = () => bereich !== 'anmerkungen' && zeigeBereich('anmerkungen');
function anmerken(teile = u.auswahl): void {
  zeigeBereich('anmerkungen');
  anmerkungen.schreiben(teile);
}
u.bei(['anmerkungen'], () => (tasten.anmerkungen.dataset.zahl = anmerkungen.anzahl ? String(anmerkungen.anzahl) : ''));

const start = startseite({
  datei: () => void dateiOeffnen(), beispiel: () => void beispiel('beispielhaus.ifc'), link: a => {
    const ganz = adresse(a);
    ganz ? void ausNetz(ganz) : hinweis('Das ist keine Adresse, die mit https:// beginnt.');
  },
  live: () => zeigeBereich('live'), weiter: a => void fortsetzen(a)
});

async function fortsetzen(a: IArbeit): Promise<void> {
  if (!(await oeffnen(a.modelle))) {
    return;
  }
  if (a.bcf) {
    await anmerkungen.laden(a.bcf);
  }
  if (a.ids) {
    await pruefen.laden(a.ids.text, a.ids.name, false);
  }
  if (a.stand) {
    anwenden(u, a.stand, false);
  }
}

const verstehen = lernen('IFC verstehen');
verstehen.className = 'zumlernen';
verstehen.dataset.tipp = 'Übungen zu den Grundlagen von IFC\nÖffnet einen eigenen Tab, hier bleibt alles stehen.';
document.querySelector('#kopf h1')!.after(el('span', 'dehnen'), verstehen);

const halb = (teil: number) => (): [number, number] => [200, Math.max(220, innerWidth * teil)];
document.body.append(el('main', '', schiene, tafel, griff('seite', 'Breite der linken Seite', false, 304, halb(0.5), 1), griff('programm', 'Breite des Programmierfensters', false, 480, halb(0.6), 1), el('div', 'mitte', buehne, werkzeuge.wuerfel, werkzeuge.karten, fortschritt, werkzeuge.leiste),
  griff('details', 'Breite der Eigenschaften', false, 304, halb(0.45), -1), details.node, griff('ki', 'Breite des KI-Fensters', false, 380, halb(0.5), -1), kiHalter, griff('unten', 'Höhe der Liste', true, Math.round(innerHeight * 0.36), () => [120, Math.max(160, innerHeight * 0.75)], -1), unten, start));
const leer = () => {
  const ohne = !u.modelle.length;
  document.body.classList.toggle('leer', ohne);
  start.hidden = !ohne;
  if (!ohne && !bereich && innerWidth > 900) {
    zeigeBereich('aufbau');
  }
  if (ohne) {
    zeigeUnten(false);
    document.body.classList.remove('mit-ki');
    gedrueckt(kitaste, false);
    bereich && bereich !== 'live' && zeigeBereich(null);
  }
};
u.bei(['modelle'], leer);
leer();

// ---- Maus und Finger im Modell

let runter: [number, number, number] | null = null;
const flaeche = u.szene.flaeche;
flaeche.addEventListener('pointerdown', e => (runter = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY, e.timeStamp] : null));
flaeche.addEventListener('pointerup', e => {
  if (!runter || Math.hypot(e.clientX - runter[0], e.clientY - runter[1]) > 5 || e.timeStamp - runter[2] > 700) {
    return;
  }
  if (werkzeuge.misst) {
    return werkzeuge.messpunkt(u.szene.punkt(e.clientX, e.clientY));
  }
  if (anmerkungen.setzt) {
    const t = u.szene.treffen(e.clientX, e.clientY), p = u.szene.punkt(e.clientX, e.clientY);
    return t && p ? anmerkungen.stelle(t, p) : undefined;
  }
  const t = u.szene.treffen(e.clientX, e.clientY), dazu = e.ctrlKey || e.metaKey || e.shiftKey;
  if (t || !dazu) {
    u.waehlen(t ? [t] : [], dazu);
    document.body.classList.add('details-vorn');
  }
});
flaeche.addEventListener('dblclick', e => {
  const t = !werkzeuge.misst && u.szene.treffen(e.clientX, e.clientY);
  if (t) {
    u.szene.auf([t]);
  }
});
// Die rechte Maustaste verschiebt. Nur wer damit klickt, ohne zu ziehen, bekommt das Menü.
let rechts: [number, number] | null = null;
flaeche.addEventListener('pointerdown', e => (rechts = e.button === 2 ? [e.clientX, e.clientY] : null));
flaeche.addEventListener('contextmenu', e => e.preventDefault());
flaeche.addEventListener('pointerup', e => {
  if (e.button !== 2 || !rechts || Math.hypot(e.clientX - rechts[0], e.clientY - rechts[1]) > 4) {
    return;
  }
  const t = u.szene.treffen(e.clientX, e.clientY);
  if (!t) {
    return;
  }
  if (!u.auswahl.includes(t)) {
    u.waehlen([t]);
  }
  const gleiche = u.teile.filter(x => x.klasse === t.klasse);
  menue(e.clientX, e.clientY, [
    ['lupe', 'Hinzoomen', () => u.szene.auf(u.auswahl)], ['augezu', 'Ausblenden', () => u.zeigen(u.auswahl, false)], ['nurdas', 'Nur das zeigen', () => u.nurZeigen(u.auswahl)], ['durchsicht', 'Durchsicht', () => u.durchsehen(true)], null,
    ['zeiger', `Alle ${gleiche.length.toLocaleString('de-DE')} ${mehrzahl(t.klasse)} wählen`, () => u.waehlen(gleiche)], ['notiz', 'Anmerken', () => anmerken()], ...(u.etwasVerborgen ? [null, ['auge', 'Alles zeigen', () => u.allesZeigen()] as [string, string, () => void]] : [])
  ]);
});
addEventListener('keydown', e => {
  if (e.key === 'Escape' && !document.querySelector('dialog') && !(e.target as Element).matches('input, textarea, select')) {
    werkzeuge.misst ? werkzeuge.karte(null) : anmerkungen.setzt ? anmerkungen.abbrechen() : u.auswahl.length || u.objekt ? u.waehlen([]) : werkzeuge.letztesAus();
  }
});

langdruck();

let drueber = 0;
addEventListener('dragenter', () => document.body.classList.toggle('zieht', ++drueber > 0));
addEventListener('dragleave', () => document.body.classList.toggle('zieht', --drueber > 0));
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault();
  drueber = 0;
  document.body.classList.remove('zieht');
  void dateien([...(e.dataTransfer?.files ?? [])]);
});

// ---- Weiterarbeiten nach dem Neuladen

let uhr = 0;
u.bei(['modelle', 'sicht', 'anmerkungen', 'pruefung'], () => {
  clearTimeout(uhr);
  uhr = window.setTimeout(async () => {
    if (u.modelle.length) {
      const bcf = await anmerkungen.packen();
      await merken({ zeit: Date.now(), modelle: u.modelle.map(m => ({ name: m.name, quelle: m.quelle, daten: m.datei, summe: m.summe })), stand: standVon(u), bcf: bcf && new Uint8Array(await bcf.arrayBuffer()), ids: pruefen.datei });
    }
  }, 1500);
});

// ---- Was im Link steht

const runde = JSON.parse(sessionStorage.getItem('binf-ifc-live') ?? 'null') as { folgen?: string } | null;
if (runde && (!adr.get('live') || adr.get('live') === runde.folgen)) {
  // Neu geladen während einer Live-Runde: Modelle und Runde sind gleich wieder da.
  zeigeBereich('live');
  const a = await gemerkt();
  if (a?.modelle.length) {
    await fortsetzen(a);
  }
  void liveLaden();
} else if (adr.get('live')) {
  zeigeBereich('live');
  void liveLaden().then(l => l.beitreten(adr.get('live')!));
} else if (adr.get('beispiel') !== null) {
  void beispiel('beispielhaus.ifc');
} else if (adr.get('modell') || adr.get('uebung')) {
  // Wer den Link gebaut hat, weiß nur er selbst. Deshalb lädt die Seite erst nach einem Klick.
  const ganze = adr.getAll('modell').map(adresse).filter(a => !!a) as string[], uebung = adresse(adr.get('uebung') ?? '');
  const frage = uebung ? 'Diese Übung öffnen?' : ganze.length === 1 ? 'Dieses Modell öffnen?' : 'Diese Modelle öffnen?';
  if ((ganze.length || uebung) && (await fragen(frage, [...ganze, ...(uebung ? [uebung] : [])].map(a => `${dateiname(a)} von ${new URL(a).hostname}`), 'Öffnen')) !== null) {
    for (const a of ganze) {
      await ausNetz(a);
    }
    if (uebung) {
      ganze.length || (await beispiel('beispielhaus.ifc'));
      try {
        const a = await fetch(uebung, { credentials: 'omit' });
        if (!a.ok) {
          throw new Error(String(a.status));
        }
        const text = await a.text();
        zeigeBereich('programm');
        await (await programmLaden()).oeffnen(text, dateiname(uebung));
      } catch (e) {
        console.warn(e);
        hinweis('Die Übung ist dort nicht zu holen. Lade die Datei selbst herunter und zieh sie hier ins Fenster.');
      }
    }
  }
}
