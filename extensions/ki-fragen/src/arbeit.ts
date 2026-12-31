import type { Modus, Thema } from './funktionen';

/** Was die Seitenleiste während einer Antwort anzeigen soll. */
export interface IAnzeige {
  /** Beginnt eine Antwort und liefert Funktionen, die Text anhängen und abschließen. */
  antwort(): { mehr(text: string): void; fertig(): void };
  hinweis(text: string): void;
  /** Fragt nach, bevor die KI etwas ausführt, ändert oder zu sehen bekommt. */
  erlauben(frage: string, inhalt: string, ja: string): Promise<boolean>;
}

/** Das Dokument, um das es im Gespräch geht: ein Notebook, ein SQL-Dokument oder eine Datenbank. */
export interface IArbeit {
  thema: Thema;
  name: string;
  readonly geschlossen: boolean;
  /** Eigene Anweisung an die KI statt der für Thema und Modus */
  anweisung?: string;
  /** Was beim Weg ohne Schlüssel in der Zwischenablage landet */
  kopiert?: string;
  /** Vor jeder Frage: das auswählen, was vermutlich gemeint ist */
  vorbereiten(): void;
  /** Das Dokument als Text für die KI */
  abschrift(): string;
  /** Der Text zum Kopieren, wenn kein Schlüssel eingetragen ist */
  zumKopieren(modus: Modus, frage: string): string;
  /** Werkzeuge für den Modus „Bauen“ */
  werkzeuge: object[];
  anwenden(werkzeug: string, angaben: any, anzeige: IAnzeige): Promise<string>;
}

export const text = (description: string) => ({ type: 'string', description });
export const nummer = (description: string) => ({ type: 'integer', description });
export const werkzeug = (name: string, description: string, properties: Record<string, object>, required: string[]) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required } }
});
