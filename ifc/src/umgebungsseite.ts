/** Setzt die Seite zusammen: links die Bereiche, in der Mitte das Modell, rechts die Eigenschaften. */
import { gemerkt, type IArbeit, merken } from './ablage.ts';
import { Anmerkungen } from './anmerkungen.ts';
import { Aufbau } from './aufbau.ts';
import { Details } from './details.ts';
import type { LiveBereich } from './live.ts';
import { Liste } from './liste.ts';
import type { Modell } from './lesen.ts';
import { dateiWaehlen, el, fragen, gedrueckt, hinweis, satz, taste } from './oberflaeche.ts';
import { Pruefen } from './pruefen.ts';
import { anwenden, standVon } from './stand.ts';
import { adresse, dateiname, startseite } from './start.ts';
import { Umgebung } from './umgebung.ts';
import { Werkzeuge } from './werkzeuge.ts';

const adr = new URLSearchParams(location.search);

type Bereich = 'aufbau' | 'pruefen' | 'anmerkungen' | 'liste' | 'live';
const BEREICHE: [Bereich, string, string, string][] = [
  ['aufbau', 'Aufbau', 'aufbau', 'Woraus besteht das Modell?'], ['pruefen', 'Prüfen', 'pruefen', 'Stimmen die Angaben? Stoßen Bauteile zusammen? Was ist neu?'],
  ['anmerkungen', 'Anmerkungen', 'notiz', 'Festhalten und weitergeben, was auffällt (BCF)'], ['liste', 'Liste', 'tabelle', 'Bauteile und Mengen als Tabelle'], ['live', 'Live', 'live', 'Gemeinsam dasselbe Modell ansehen']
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
  const modelle = liste.filter(d => !['ids', 'xml', 'bcf', 'bcfzip'].includes(endung(d)));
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
    }
  }
}
const dateiOeffnen = async () => dateien(await dateiWaehlen('.ifc,.ifczip,.ids,.bcf,.bcfzip', true));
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

const anmerkungen = new Anmerkungen(u), pruefen = new Pruefen(u, anmerkungen, { technik: () => void beispiel('beispielhaus-technik.ifc'), fassung: () => beispiel('beispielhaus-v02.ifc'), datei: dateiOeffnen }), liste = new Liste(u), werkzeuge = new Werkzeuge(u);
const aufbau = new Aufbau(u, () => void dateiOeffnen(), m => void schliessen(m)), details = new Details(u, t => pruefen.vergleich.zu(t));

// ---- Seite

const schiene = el('nav', 'schiene'), tafel = el('div', 'seite');
schiene.setAttribute('aria-label', 'Bereiche');
let bereich: Bereich | null = null;
let live: Promise<LiveBereich> | null = null;
/** Die Live-Runde lädt erst, wenn sie jemand braucht. */
const liveLaden = () => (live ??= import('./live.ts').then(m => new m.LiveBereich(u, { anmerkungen, oeffnen, ausNetz, zeigen: () => zeigeBereich('live'), geaendert: liveGeaendert })));
function liveGeaendert(punkt: boolean): void {
  tasten.live.classList.toggle('laeuft', punkt);
  document.body.classList.toggle('live-da', punkt);
}

const tasten = Object.fromEntries(BEREICHE.map(([id, wort, zeichen, hilfe]) => [id, taste(zeichen, wort, () => zeigeBereich(bereich === id && !verdeckt() ? null : id), hilfe)])) as Record<Bereich, HTMLButtonElement>;
schiene.append(...Object.values(tasten));

/** Am Handy ist unten nur Platz für eines: den Bereich oder die Eigenschaften. */
const verdeckt = () => innerWidth <= 700 && document.body.matches('.mit-details.details-vorn');
u.bei(['auswahl'], () => !u.gefuehrt && (!bereich || bereich === 'aufbau') && document.body.classList.add('details-vorn'));

function zeigeBereich(b: Bereich | null): void {
  bereich = b;
  document.body.classList.remove('details-vorn');
  document.body.dataset.bereich = b ?? '';
  BEREICHE.forEach(([id]) => gedrueckt(tasten[id], id === b));
  if (b === 'live') {
    tafel.replaceChildren(el('section', 'tafel', satz('Wird geladen …')));
    void liveLaden().then(l => bereich === 'live' && tafel.replaceChildren(l.node), () => hinweis('Die Live-Runde ließ sich nicht laden. Bist du online?'));
  } else {
    tafel.replaceChildren(...(b ? [{ aufbau, pruefen, anmerkungen, liste }[b].node] : []));
  }
  if (b === 'liste') {
    liste.zeigen();
  }
}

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

document.body.append(el('main', '', schiene, tafel, el('div', 'mitte', buehne, werkzeuge.karten, fortschritt, werkzeuge.leiste), details.node, start));
const leer = () => {
  const ohne = !u.modelle.length;
  document.body.classList.toggle('leer', ohne);
  start.hidden = !ohne;
  if (!ohne && !bereich && innerWidth > 900) {
    zeigeBereich('aufbau');
  }
  if (ohne && bereich && bereich !== 'live') {
    zeigeBereich(null);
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
addEventListener('keydown', e => {
  if (e.key === 'Escape' && !document.querySelector('dialog') && !(e.target as Element).matches('input, textarea, select')) {
    werkzeuge.misst ? werkzeuge.karte(null) : u.waehlen([]);
  }
});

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
} else if (adr.get('modell')) {
  // Wer den Link gebaut hat, weiß nur er selbst. Deshalb lädt die Seite erst nach einem Klick.
  const ganze = adr.getAll('modell').map(adresse).filter(a => !!a) as string[];
  if (ganze.length && (await fragen(ganze.length === 1 ? 'Dieses Modell öffnen?' : 'Diese Modelle öffnen?', ganze.map(a => `${dateiname(a)} von ${new URL(a).hostname}`), 'Öffnen')) !== null) {
    for (const a of ganze) {
      await ausNetz(a);
    }
  }
}
