/** Python im eigenen Arbeiter. Rechnet eine Zelle lange, bleibt das Modell bedienbar, und „Anhalten“ beendet einfach den Arbeiter. */
import viewer from './viewer.py?raw';
import zellen from './zellen.py?raw';

export type Auftrag = { art: 'start'; basis: string } | { art: 'modelle'; modelle: { name: string; daten: Uint8Array }[]; weg: string[] } | { art: 'lauf'; id: number; code: string; auswahl: string[] }
  | { art: 'ergaenzen' | 'erklaeren'; id: number; code: string; zeile: number; spalte: number } | { art: 'datei'; id: number; name: string };
export type Ausgabe = { was: 'text' | 'fehltext' | 'wert' | 'html'; text: string } | { was: 'bild'; daten: string } | { was: 'fehler'; art: string; meldung: string; zeile: number | null; spur: string } | { was: 'datei'; name: string; groesse: number };
export type Antwort = { art: 'stand'; text: string } | { art: 'bereit' } | { art: 'kaputt'; text: string } | { art: 'aus'; id: number; aus: Ausgabe } | { art: 'viewer'; befehl: string } | { art: 'fertig'; id: number; gut: boolean } | { art: 'antwort'; id: number; wert: unknown };

const ich = self as unknown as { postMessage(a: Antwort, mit: Transferable[]): void; onmessage: (e: MessageEvent<Auftrag>) => void };
const sende = (a: Antwort, mit: Transferable[] = []) => ich.postMessage(a, mit);
const ORDNER = '/home/pyodide/modelle/';
let lauf = 0, auswahl: string[] = [], py: any, z: any;

/** Jede Zeile einzeln zu melden wäre bei langen Schleifen zu langsam. */
const strom = (was: 'text' | 'fehltext') => {
  const entziffern = new TextDecoder();
  let text = '', zuletzt = 0;
  const los = () => {
    text && sende({ art: 'aus', id: lauf, aus: { was, text } });
    text = '';
    zuletzt = Date.now();
  };
  return { write: (b: Uint8Array) => {
    text += entziffern.decode(b, { stream: true });
    Date.now() - zuletzt > 60 && los();
    return b.length;
  }, los };
};
const aus = strom('text'), fehl = strom('fehltext');
const allesRaus = () => (aus.los(), fehl.los());

async function starten(basis: string): Promise<void> {
  sende({ art: 'stand', text: 'Python wird geladen …' });
  const ordner = `${basis}static/pyodide/`, { loadPyodide } = await import(/* @vite-ignore */ `${ordner}pyodide.mjs`);
  py = await loadPyodide({ indexURL: ordner });
  sende({ art: 'stand', text: 'IfcOpenShell wird geladen …' });
  const still = { messageCallback: () => undefined };
  await py.loadPackage(['ifcopenshell'], still);
  py.setStdout({ write: aus.write });
  py.setStderr({ write: fehl.write });
  py.registerJsModule('_bruecke', {
    senden: (befehl: string) => (allesRaus(), sende({ art: 'viewer', befehl })), auswahl: () => JSON.stringify(auswahl),
    aus: (a: string) => (allesRaus(), sende({ art: 'aus', id: lauf, aus: JSON.parse(a) }))
  });
  py.FS.writeFile('/lib/python3.13/site-packages/viewer.py', viewer);
  py.FS.writeFile('/lib/python3.13/site-packages/_zellen.py', zellen);
  z = py.pyimport('_zellen');
  await py.runPythonAsync('import ifcopenshell, ifcopenshell.util.element');
  sende({ art: 'bereit' });
  // Die Vorschläge im Editor kommen kurz danach. Wer gleich losrechnet, wartet nicht darauf.
  await py.loadPackage(['jedi'], still);
}

async function laufen(id: number, code: string): Promise<void> {
  lauf = id;
  let gut = false;
  try {
    await py.loadPackagesFromImports(code, { messageCallback: (t: string) => /^Loading/.test(t) && sende({ art: 'stand', text: 'Pakete werden geladen …' }) });
  } catch (e) {
    console.warn(e); // ohne Netz. Was fehlt, meldet gleich der Import.
  }
  sende({ art: 'stand', text: '' });
  try {
    gut = await z.laufen(code, id);
  } catch (e) {
    sende({ art: 'aus', id, aus: { was: 'fehler', art: 'Absturz', meldung: String(e).trim().slice(-1500), zeile: null, spur: '' } });
  }
  allesRaus();
  sende({ art: 'fertig', id, gut });
}

// Streng nacheinander: Eine Zelle darf mittendrin warten, die nächste beginnt trotzdem erst danach.
let kette: Promise<unknown> = Promise.resolve();
ich.onmessage = ({ data: a }) => {
  kette = kette.then(async () => {
    if (a.art === 'start') {
      await starten(a.basis).catch(e => {
        console.error(e);
        sende({ art: 'kaputt', text: String(e) });
      });
    } else if (!z) {
      return;
    } else if (a.art === 'modelle') {
      a.weg.forEach(n => py.FS.analyzePath(ORDNER + n).exists && py.FS.unlink(ORDNER + n));
      a.modelle.forEach(m => py.FS.writeFile(ORDNER + m.name, m.daten));
      z.merken();
    } else if (a.art === 'lauf') {
      auswahl = a.auswahl;
      await laufen(a.id, a.code);
    } else if (a.art === 'datei') {
      const daten = py.FS.readFile(ORDNER + a.name) as Uint8Array;
      sende({ art: 'antwort', id: a.id, wert: daten }, [daten.buffer]);
    } else {
      let wert = '';
      try {
        wert = z[a.art](a.code, a.zeile, a.spalte);
      } catch (e) {
        console.warn(e);
      }
      sende({ art: 'antwort', id: a.id, wert });
    }
  });
};
