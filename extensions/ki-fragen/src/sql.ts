import type { Widget } from '@lumino/widgets';

import { IAnzeige, IArbeit, nummer, text, werkzeug } from './arbeit';
import { promptSQL } from './text';

/** Dieselbe Schnittstelle steht in extensions/sql/src/ki.ts. */
interface IFuerKI {
  readonly schreibbar: boolean;
  abschrift(): string;
  sqlOeffnen(): Promise<void>;
  anweisung(nummer: number): string;
  einfuegen(sql: string, nach?: number): number;
  aendern(nummer: number, alt: string, neu: string): void;
  ausfuehren(nummer: number, alt: string): Promise<string>;
  ergebnisZeilen(): string;
}

const WERKZEUGE = [
  werkzeug(
    'anweisung_einfuegen',
    'Fügt eine SQL-Anweisung ins SQL-Dokument ein und liefert ihre Nummer. Die Nummern dahinter verschieben sich.',
    {
      sql: text('Genau eine SQL-Anweisung für SQLite mit Semikolon, davor eine kurze Zeile Kommentar mit --'),
      nach: nummer('Nummer der Anweisung, hinter der die neue stehen soll. Ohne Angabe kommt sie ans Ende.')
    },
    ['sql']
  ),
  werkzeug(
    'anweisung_aendern',
    'Ersetzt eine vorhandene Anweisung. Die Studierenden müssen zustimmen.',
    { nummer: nummer('Nummer der Anweisung'), sql: text('Die vollständige neue Anweisung') },
    ['nummer', 'sql']
  ),
  werkzeug(
    'anweisung_ausfuehren',
    'Führt eine Anweisung aus. Liefert Spalten und Zeilenzahl oder die Fehlermeldung, aber keine Zeilen. Die Studierenden müssen zustimmen.',
    { nummer: nummer('Nummer der Anweisung') },
    ['nummer']
  ),
  werkzeug(
    'ergebnis_zeilen_lesen',
    'Bittet die Studierenden, dir die ersten Zeilen des letzten Ergebnisses zu zeigen. Nur benutzen, wenn du die Werte wirklich brauchst.',
    {},
    []
  )
];

export function sqlArbeit(widget: Widget | null | undefined): (IArbeit & { sqlOeffnen(): Promise<void> }) | null {
  const inhalt = (widget as { content?: Widget & { fuerKI?: IFuerKI } } | null | undefined)?.content;
  const sql = inhalt?.fuerKI;
  if (!widget || !inhalt || !sql) {
    return null;
  }
  const name = widget.title.label;
  const abschrift = () => `# ${sql.schreibbar ? 'Das SQL-Dokument' : 'Die geöffnete Datenbank'} „${name}“ in diesem Moment\n\n${sql.abschrift()}`;
  return {
    thema: sql.schreibbar ? 'sql' : 'datenbank',
    name,
    get geschlossen() {
      return inhalt.isDisposed;
    },
    vorbereiten: () => undefined,
    abschrift,
    zumKopieren: (modus, frage) => promptSQL(abschrift(), modus, frage),
    sqlOeffnen: () => sql.sqlOeffnen(),
    werkzeuge: sql.schreibbar ? WERKZEUGE : [],
    anwenden: async (werkzeug: string, a: any, anzeige: IAnzeige) => {
      switch (werkzeug) {
        case 'anweisung_einfuegen': {
          const n = sql.einfuegen(String(a.sql ?? ''), a.nach || undefined);
          anzeige.hinweis('Neue Anweisung eingefügt');
          return `Eingefügt als Anweisung ${n}.`;
        }
        case 'anweisung_aendern': {
          const alt = sql.anweisung(a.nummer);
          if (!(await anzeige.erlauben('Darf ich diese Anweisung so ändern?', String(a.sql), 'Ändern'))) {
            return 'Abgelehnt. Frag nach, was stattdessen passieren soll.';
          }
          sql.aendern(a.nummer, alt, String(a.sql));
          return 'Geändert.';
        }
        case 'anweisung_ausfuehren': {
          const alt = sql.anweisung(a.nummer);
          const liest = /^\s*(SELECT|VALUES|EXPLAIN|WITH(?![\s\S]*\b(INSERT|UPDATE|DELETE|REPLACE\s+INTO)\b))\b/i.test(alt);
          const frage = liest
            ? 'Lies die Abfrage kurz durch. Soll ich sie ausführen?'
            : 'Diese Anweisung kann deine Datenbank verändern. Soll ich sie ausführen?';
          if (!(await anzeige.erlauben(frage, alt, 'Ausführen'))) {
            return 'Abgelehnt. Frag nach, was unklar ist.';
          }
          return sql.ausfuehren(a.nummer, alt);
        }
        case 'ergebnis_zeilen_lesen': {
          const zeilen = sql.ergebnisZeilen();
          return (await anzeige.erlauben('Darf die KI diese Zeilen aus deiner Datenbank sehen?', zeilen, 'Zeilen senden'))
            ? zeilen
            : 'Abgelehnt. Arbeite ohne die Zeilen weiter.';
        }
        default:
          return `Das Werkzeug ${werkzeug} gibt es nicht.`;
      }
    }
  };
}
