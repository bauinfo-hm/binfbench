import type { IAnzeige, IArbeit } from './arbeit';
import { anweisung, Modus } from './funktionen';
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

export class Gespraech {
  private verlauf: Nachricht[] = [];

  leeren(): void {
    this.verlauf = [];
  }

  /** Liefert den Text der letzten Antwort. */
  async fragen(
    zugang: IZugang,
    arbeit: IArbeit,
    modus: Modus,
    frage: string,
    anzeige: IAnzeige,
    abbruch: AbortSignal
  ): Promise<string> {
    const anfang = this.verlauf.length;
    this.verlauf.push({ role: 'user', content: frage });
    try {
      for (let schritt = 0; schritt < MAX_SCHRITTE; schritt++) {
        const antwort = await this.anfragen(zugang, arbeit, modus, anzeige, abbruch);
        this.verlauf.push(antwort);
        if (!antwort.tool_calls) {
          return antwort.content;
        }
        for (const aufruf of antwort.tool_calls) {
          abbruch.throwIfAborted();
          const content = await this.anwenden(arbeit, modus, aufruf, anzeige);
          this.verlauf.push({ role: 'tool', tool_call_id: aufruf.id, content });
        }
        abbruch.throwIfAborted();
      }
      anzeige.hinweis('Die KI macht hier eine Pause. Schreib „weiter“, wenn sie fortfahren soll.');
      return '';
    } catch (fehler) {
      // Halbe Schritte würden die nächste Anfrage ungültig machen.
      this.verlauf.length = anfang;
      throw fehler;
    }
  }

  private async anwenden(arbeit: IArbeit, modus: Modus, aufruf: IAufruf, anzeige: IAnzeige): Promise<string> {
    if (modus !== 'bauen') {
      return 'Im Modus "Lernen" kannst du nichts ändern.';
    }
    if (arbeit.geschlossen) {
      return 'Das Dokument wurde geschlossen.';
    }
    try {
      return await arbeit.anwenden(aufruf.function.name, JSON.parse(aufruf.function.arguments || '{}'), anzeige);
    } catch (fehler) {
      return `Hat nicht geklappt: ${(fehler as Error).message}`;
    }
  }

  private async anfragen(
    zugang: IZugang,
    arbeit: IArbeit,
    modus: Modus,
    anzeige: IAnzeige,
    signal: AbortSignal
  ): Promise<Nachricht & { role: 'assistant' }> {
    const system = `${arbeit.anweisung ?? anweisung(arbeit.thema, modus)}\n\n${arbeit.abschrift()}`;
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
          ...(modus === 'bauen' && arbeit.werkzeuge.length ? { tools: arbeit.werkzeuge } : {})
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
