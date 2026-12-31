import type { NotebookPanel } from '@jupyterlab/notebook';

import { ANWEISUNG, Modus } from './funktionen';
import { abschrift, aendern, anlegen, ausfuehren, inhalt } from './notebook';
import type { IZugang } from './verbindung';

const MAX_SCHRITTE = 16;

interface IAufruf {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

type Nachricht =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; tool_calls?: IAufruf[] }
  | { role: 'tool'; tool_call_id: string; content: string };

/** Was die Seitenleiste während einer Antwort anzeigen soll. */
export interface IAnzeige {
  /** Beginnt eine Antwort und liefert Funktionen, die Text anhängen und abschließen. */
  antwort(): { mehr(text: string): void; fertig(): void };
  hinweis(text: string): void;
  /** Fragt nach, bevor die KI etwas ausführt oder ändert. */
  erlauben(frage: string, code: string, ja: string): Promise<boolean>;
}

const text = (beschreibung: string) => ({ type: 'string', description: beschreibung });
const werkzeug = (name: string, description: string, properties: Record<string, object>, required: string[]) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required } }
});

const WERKZEUGE = [
  werkzeug(
    'zelle_anlegen',
    'Fügt eine neue Zelle ins Notebook ein und liefert ihre Kennung.',
    {
      art: { type: 'string', enum: ['code', 'text'] },
      inhalt: text('Python-Code oder Markdown'),
      nach: text('Kennung der Zelle, hinter der die neue stehen soll. Ohne Angabe kommt sie ans Ende.')
    },
    ['art', 'inhalt']
  ),
  werkzeug(
    'zelle_aendern',
    'Ersetzt den gesamten Inhalt einer vorhandenen Zelle. Die Studierenden müssen zustimmen.',
    { id: text('Kennung der Zelle'), inhalt: text('Der vollständige neue Inhalt') },
    ['id', 'inhalt']
  ),
  werkzeug(
    'zelle_ausfuehren',
    'Führt eine Codezelle aus und liefert Ausgabe oder Fehlermeldung. Die Studierenden müssen zustimmen.',
    { id: text('Kennung der Zelle') },
    ['id']
  )
];

export class Gespraech {
  private verlauf: Nachricht[] = [];

  leeren(): void {
    this.verlauf = [];
  }

  async fragen(
    zugang: IZugang,
    panel: NotebookPanel,
    modus: Modus,
    frage: string,
    anzeige: IAnzeige,
    abbruch: AbortSignal
  ): Promise<void> {
    const anfang = this.verlauf.length;
    this.verlauf.push({ role: 'user', content: frage });
    try {
      for (let schritt = 0; schritt < MAX_SCHRITTE; schritt++) {
        const antwort = await this.anfragen(zugang, panel, modus, anzeige, abbruch);
        this.verlauf.push(antwort);
        if (!antwort.tool_calls) {
          return;
        }
        for (const aufruf of antwort.tool_calls) {
          abbruch.throwIfAborted();
          const content = await this.anwenden(panel, modus, aufruf, anzeige);
          this.verlauf.push({ role: 'tool', tool_call_id: aufruf.id, content });
        }
        abbruch.throwIfAborted();
      }
      anzeige.hinweis('Die KI macht hier eine Pause. Schreib „weiter“, wenn sie fortfahren soll.');
    } catch (fehler) {
      // Halbe Schritte würden die nächste Anfrage ungültig machen.
      this.verlauf.length = anfang;
      throw fehler;
    }
  }

  private async anwenden(panel: NotebookPanel, modus: Modus, aufruf: IAufruf, anzeige: IAnzeige): Promise<string> {
    if (modus !== 'bauen') {
      return 'Im Modus "Lernen" kannst du nichts ändern.';
    }
    if (panel.isDisposed) {
      return 'Das Notebook wurde geschlossen.';
    }
    try {
      const a = JSON.parse(aufruf.function.arguments || '{}');
      switch (aufruf.function.name) {
        case 'zelle_anlegen': {
          const id = anlegen(panel, a.art, String(a.inhalt ?? ''), a.nach || undefined);
          anzeige.hinweis(a.art === 'code' ? 'Neue Codezelle eingefügt' : 'Neue Textzelle eingefügt');
          return `Angelegt mit der Kennung ${id}.`;
        }
        case 'zelle_aendern':
          inhalt(panel, a.id);
          if (!(await anzeige.erlauben('Darf ich diese Zelle so ändern?', String(a.inhalt), 'Ändern'))) {
            return 'Abgelehnt. Frag nach, was stattdessen passieren soll.';
          }
          aendern(panel, a.id, String(a.inhalt));
          return 'Geändert.';
        case 'zelle_ausfuehren':
          if (!(await anzeige.erlauben('Lies den Code kurz durch. Soll ich ihn ausführen?', inhalt(panel, a.id), 'Ausführen'))) {
            return 'Abgelehnt. Frag nach, was unklar ist.';
          }
          return await ausfuehren(panel, a.id);
        default:
          return `Das Werkzeug ${aufruf.function.name} gibt es nicht.`;
      }
    } catch (fehler) {
      return `Hat nicht geklappt: ${(fehler as Error).message}`;
    }
  }

  private async anfragen(
    zugang: IZugang,
    panel: NotebookPanel,
    modus: Modus,
    anzeige: IAnzeige,
    signal: AbortSignal
  ): Promise<Nachricht & { role: 'assistant' }> {
    const system = `${ANWEISUNG[modus]}\n\n# Das Notebook „${panel.title.label}“ in diesem Moment\n\n${abschrift(panel)}`;
    let antwort: Response;
    try {
      antwort = await fetch(`${zugang.url}/chat/completions`, {
        method: 'POST',
        signal,
        headers: { Authorization: `Bearer ${zugang.schluessel}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: zugang.modell,
          stream: true,
          messages: [{ role: 'system', content: system }, ...this.verlauf],
          ...(modus === 'bauen' ? { tools: WERKZEUGE } : {})
        })
      });
    } catch (fehler) {
      signal.throwIfAborted();
      throw new Error('Die KI ist nicht erreichbar. Prüfe deine Internetverbindung.');
    }
    if (!antwort.ok || !antwort.body) {
      throw new Error(meldung(antwort.status, await antwort.text().catch(() => '')));
    }

    const ergebnis: Nachricht & { role: 'assistant' } = { role: 'assistant', content: '' };
    const aufrufe: IAufruf[] = [];
    let blase: ReturnType<IAnzeige['antwort']> | null = null;
    try {
      for await (const zeile of zeilen(antwort.body)) {
        if (!zeile.startsWith('data:') || zeile.includes('[DONE]')) {
          continue;
        }
        const teil = JSON.parse(zeile.slice(5));
        if (teil.error) {
          throw new Error(`Die KI meldet einen Fehler: ${teil.error.message ?? teil.error}`);
        }
        const delta = teil.choices?.[0]?.delta;
        if (delta?.content) {
          blase ??= anzeige.antwort();
          blase.mehr(delta.content);
          ergebnis.content += delta.content;
        }
        for (const t of delta?.tool_calls ?? []) {
          const nummer = t.index ?? aufrufe.length;
          const a = (aufrufe[nummer] ??= { id: '', type: 'function', function: { name: '', arguments: '' } });
          a.id ||= t.id ?? '';
          a.function.name ||= t.function?.name ?? '';
          a.function.arguments += t.function?.arguments ?? '';
        }
      }
    } finally {
      blase?.fertig();
    }
    const gueltig = aufrufe.filter(Boolean);
    if (gueltig.length) {
      gueltig.forEach((a, i) => (a.id ||= `aufruf${this.verlauf.length}x${i}`));
      ergebnis.tool_calls = gueltig;
    } else if (!ergebnis.content) {
      throw new Error('Die KI hat leer geantwortet. Versuch es noch einmal.');
    }
    return ergebnis;
  }
}

function meldung(status: number, inhalt: string): string {
  if (status === 401 || status === 403) {
    return 'Der Schlüssel gilt nicht mehr. Trenne die KI und verbinde sie neu.';
  }
  if (status === 429) {
    return 'Dein Kontingent ist gerade aufgebraucht. Warte etwas und versuch es dann noch einmal.';
  }
  return `Die KI meldet einen Fehler (${status}). ${inhalt.slice(0, 200)}`;
}

async function* zeilen(strom: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const leser = strom.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>).getReader();
  let rest = '';
  for (;;) {
    const { done, value } = await leser.read();
    const stuecke = (rest + (value ?? '')).split(/\r?\n/);
    rest = done ? '' : stuecke.pop()!;
    yield* stuecke;
    if (done) {
      return;
    }
  }
}
