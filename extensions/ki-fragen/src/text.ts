import type { Modus } from './funktionen';

/** Eine Zelle, reduziert auf das, was die KI sehen soll. */
export interface IZelle {
  id: string;
  art: 'code' | 'text';
  inhalt: string;
  ausgabe: string;
  fehler: string;
}


const MAX_VORHER = 4000;
const MAX_AUSGABE = 1500;

const UMGEBUNG =
  'Meine Umgebung ist ein Jupyter-Notebook, das mit Pyodide (Python) komplett im Browser läuft. ' +
  'Vorhanden sind unter anderem numpy, pandas, matplotlib, scipy, scikit-learn, plotly, ipywidgets und ifcopenshell. ' +
  'tkinter gibt es in einer vereinfachten Browser-Fassung für einfache Fenster. PyQt und andere Desktop-Programme gehen nicht.';

const AUFTRAG: Record<Modus, string> = {
  lernen: `Ich studiere Bauingenieurwesen und lerne gerade programmieren. Hilf mir, selbst auf die Lösung zu kommen.

- Schreib mir keine fertige Lösung, auch nicht, wenn die Aufgabe leicht ist.
- Erkläre zuerst in einfachen Worten, was mein Code tut und wo es hakt.
- Gib mir dann einen einzigen nächsten Hinweis und stell mir eine Frage dazu. Warte auf meine Antwort.
- Wenn ein Beispiel hilft, nimm ein anderes als meine Aufgabe.
- Antworte auf Deutsch und erkläre Fachbegriffe beim ersten Mal.`,
  bauen: `Ich studiere Bauingenieurwesen und möchte mit dir zusammen ein Programm bauen und dabei jeden Schritt verstehen.

- Nenne zuerst in wenigen Sätzen deinen Plan: Eingaben, Rechenschritte, Ausgabe.
- Schreib dann den Code für eine Notebook-Zelle, so einfach wie möglich und mit sprechenden Namen und Einheiten.
- Erkläre danach die wichtigen Zeilen in einfachen Worten.
- Nenne mir eine Handrechnung oder einen Test, mit dem ich das Ergebnis selbst prüfen kann.
- Antworte auf Deutsch. Frag nach, wenn meine Beschreibung nicht reicht.`
};

export const ohneFarben = (text: string) => text.replace(/\x1b\[[0-9;]*m/g, '');

/** Behält das Ende, denn dort steht bei Fehlern die eigentliche Meldung. */
const ende = (text: string, max: number) => (text.length > max ? `[…]\n${text.slice(-max)}` : text);

const block = (titel: string, inhalt: string, sprache = '') => {
  // Der Zaun muss länger sein als jede Folge von Backticks im Inhalt.
  const laengste = Math.max(2, ...(inhalt.match(/`+/g) ?? []).map(t => t.length));
  const zaun = '`'.repeat(laengste + 1);
  return `## ${titel}\n\n${zaun}${sprache}\n${inhalt}\n${zaun}`;
};

/** Die Codezelle, um die es vermutlich geht. Umschalt+Enter springt nach einem Fehler eine Zelle weiter. */
export function gemeinteZelle(zellen: IZelle[], aktiv: number): number {
  const code = zellen.map((z, i) => (z.art === 'code' && z.inhalt.trim() ? i : -1)).filter(i => i >= 0);
  if (code.includes(aktiv) && zellen[aktiv].fehler) {
    return aktiv;
  }
  const davor = code.filter(i => i < aktiv).at(-1);
  if (davor !== undefined && zellen[davor].fehler) {
    return davor;
  }
  return code.includes(aktiv) ? aktiv : davor ?? code[0] ?? -1;
}

/** Text vor der Zelle, zurück bis zur nächsten Überschrift. */
export function aufgabe(zellen: IZelle[], ziel: number): string {
  const teile: string[] = [];
  for (let i = ziel - 1; i >= 0; i--) {
    if (zellen[i].art !== 'text') {
      continue;
    }
    teile.unshift(zellen[i].inhalt.trim());
    if (/^#{1,6} /m.test(zellen[i].inhalt)) {
      break;
    }
  }
  return teile.join('\n\n');
}

export function prompt(zellen: IZelle[], ziel: number, modus: Modus, frage: string): string {
  const teile = [AUFTRAG[modus], UMGEBUNG];
  const text = aufgabe(zellen, ziel < 0 ? zellen.length : ziel);
  if (text) {
    teile.push(block('Aufgabe aus dem Notebook', text, 'markdown'));
  }
  const vorher = zellen
    .slice(0, Math.max(ziel, 0))
    .filter(z => z.art === 'code' && z.inhalt.trim())
    .map(z => z.inhalt.trim())
    .join('\n\n');
  if (vorher) {
    teile.push(block('Code aus den Zellen davor', ende(vorher, MAX_VORHER), 'python'));
  }
  const zelle = zellen[ziel];
  if (zelle) {
    teile.push(block('Mein Code', zelle.inhalt.trim(), 'python'));
    if (zelle.fehler) {
      teile.push(block('Fehlermeldung', ende(ohneFarben(zelle.fehler).trim(), MAX_AUSGABE)));
    } else if (zelle.ausgabe.trim()) {
      teile.push(block('Ausgabe', ende(ohneFarben(zelle.ausgabe).trim(), MAX_AUSGABE)));
    }
  }
  const standard = zelle?.fehler
    ? 'Was bedeutet die Fehlermeldung, und wie finde ich die Ursache?'
    : modus === 'lernen'
      ? 'Ich komme hier nicht weiter. Was wäre ein guter nächster Schritt?'
      : 'Hilf mir, die Aufgabe umzusetzen.';
  teile.push(`## Meine Frage\n\n${frage.trim() || standard}`);
  return teile.join('\n\n');
}

const AUFTRAG_SQL: Record<Modus, string> = {
  lernen: AUFTRAG.lernen.replace('programmieren', 'SQL und Datenbanken').replace('mein Code', 'mein SQL'),
  bauen: `Ich studiere Bauingenieurwesen und möchte mit dir zusammen SQL-Anweisungen schreiben und dabei jeden Schritt verstehen.

- Nenne zuerst in wenigen Sätzen deinen Plan: welche Tabellen, welche Verknüpfungen, welches Ergebnis.
- Schreib dann das SQL für SQLite, so einfach wie möglich, und erkläre die wichtigen Teile in einfachen Worten.
- Sag mir, wie ich das Ergebnis selbst prüfen kann.
- Antworte auf Deutsch. Frag nach, wenn meine Beschreibung nicht reicht.`
};

export const promptSQL = (abschrift: string, modus: Modus, frage: string): string =>
  [AUFTRAG_SQL[modus], 'Ich arbeite mit SQLite im Browser.', abschrift, `# Meine Frage\n\n${frage}`].join('\n\n');
