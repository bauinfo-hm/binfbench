/**
 * Das Format einer Lektion (.lektion): eine JSON-Datei neben dem Notebook. Sie legt fest, in welchen Schritten
 * man durch das Notebook geht, was gefragt, erklärt und geprüft wird. Der Inhalt selbst bleibt im Notebook.
 */
import type { ICell, INotebookContent } from '@jupyterlab/nbformat';

import { type ILuecke, type IOffen, leeren } from './luecken.ts';

export const FORMAT = 'binf-lektion';
export const MERKMAL = 'binf_lektion';

export const ARTEN = {
  erklaeren: { name: 'Erklären', zweck: 'Text und Code zeigen und Zeile für Zeile erklären' },
  vorhersagen: { name: 'Vorhersagen', zweck: 'Erst überlegen, was herauskommt, dann ausführen und vergleichen' },
  nachvollziehen: { name: 'Nachvollziehen', zweck: 'Zusehen, wie sich die Variablen Schritt für Schritt ändern' },
  werte: { name: 'Werte eintragen', zweck: 'In einer Tabelle festhalten, was nach jeder Zeile in den Variablen steht' },
  ordnen: { name: 'Zeilen ordnen', zweck: 'Durcheinandergewürfelte Zeilen in die richtige Reihenfolge bringen' },
  fehler: { name: 'Fehler finden', zweck: 'Die fehlerhafte Zeile suchen, dann verbessern und prüfen' },
  gemeinsam: { name: 'Gemeinsam programmieren', zweck: 'Code mit Lücken, die ihr zusammen füllt. Was hineinkommt, siehst beim Vorführen nur du' },
  veraendern: { name: 'Verändern', zweck: 'Vorhandenen Code an eine neue Aufgabe anpassen' },
  loesen: { name: 'Selbst lösen', zweck: 'Aufgabe zerlegen, selbst programmieren, prüfen. Die Lösung bleibt verdeckt' }
} as const;
export type Art = keyof typeof ARTEN;
/** Wer nur etwas fragt, sagt nichts voraus. */
export const artName = (s: { art: Art; antworten?: string[]; ohneCode?: boolean }): string => ((s.art === 'erklaeren' && s.antworten?.length) || (s.art === 'vorhersagen' && s.ohneCode) ? 'Frage' : ARTEN[s.art].name);

/** Verweis auf eine Zelle: ihre Nummer, von 1 an, und ihr Anfang, damit sie nach Änderungen im Notebook wiedergefunden wird. */
export interface IVerweis {
  zelle: number;
  beginnt: string;
}
export interface IErklaerung {
  /** Zeile im Code dieses Schritts. Ohne Zeile gilt der Satz dem ganzen Code. */
  zeile?: number;
  text: string;
}
export interface IPruefung {
  /** Zum Beispiel beton(2) */
  ausdruck: string;
  /** Zum Beispiel (0.6, 1.0, 0.4) */
  erwartet: string;
  hinweis?: string;
}
export interface IVariante {
  name: string;
  code: string;
}
export interface ITabelle {
  /** Namen der Variablen, je eine Spalte */
  namen: string[];
  /** In der Reihenfolge, in der Python die Zeilen ausführt. „–“ heißt: Die Variable gibt es hier nicht. */
  zeilen: { zeile: number; werte: string[] }[];
}
/** Blick, Schnitt, Farben und Auswahl im Modell. Alle Felder beschreibt docs/entwickeln.md, sie gehören der IFC-Modell-Umgebung. */
export interface IAnsicht {
  ifcAnsicht: 1;
  auswahl?: string[];
  [feld: string]: unknown;
}
export interface IAnwendung {
  name: string;
  /** Datei aus demselben Ordner. Ohne sie das mitgelieferte Beispiel */
  datei?: string;
  /** Womit der Schritt beginnt. Das Format gehört der Anwendung. */
  start?: object;
}
export interface ISchritt {
  art: Art;
  titel: string;
  zellen: IVerweis[];
  frage?: string;
  /** Antworten zur Auswahl. Ohne sie tippen Studierende ihre Vorhersage frei ein. */
  antworten?: string[];
  /** Nummer der richtigen Antwort, von 1 an */
  richtig?: number;
  erklaerungen?: IErklaerung[];
  /** Auftrag, der nicht schon im Notebook steht */
  auftrag?: string;
  /** Teilschritte oder Tipps, einzeln aufdeckbar */
  tipps?: string[];
  /** Code, mit dem man beginnt */
  start?: string;
  /** Der fertige Code oder die Lösung, wenn sie nicht im Notebook steht */
  code?: string;
  luecken?: ILuecke[];
  /** Werte eintragen */
  tabelle?: ITabelle;
  /** Fehler finden: die Zeile, in der er steckt */
  fehlerzeile?: number;
  /** Eigenarbeit in Minuten. Beim Vorführen läuft sie auf dem Beamer ab, im Selbststudium ist sie ein Richtwert. */
  arbeitszeit?: number;
  /** IFC-Modell neben dem Schritt: eine oder mehrere Dateien aus demselben Ordner */
  modell?: string | string[];
  ansicht?: IAnsicht;
  /** Was man am Modell tun darf. Ohne Angabe: Bauteile wählen und ihre Eigenschaften lesen. */
  werkzeuge?: string[];
  /** GlobalIds der Bauteile, die man finden soll */
  gesucht?: string[];
  /** Anwendung neben dem Schritt, statt eines IFC-Modells */
  anwendung?: IAnwendung;
  /** Bis zum Aufdecken unsichtbar */
  loesung?: IVerweis[];
  pruefungen?: IPruefung[];
  /** Was hängen bleiben soll */
  merke?: string;
  /** Nur in der Referentenansicht */
  notiz?: string;
  /** Andere Fassungen des Codes, zum Beispiel ohne return. Sie kommen auf Klick in die Zelle, und wieder zurück. */
  varianten?: IVariante[];
  /** Kommentare, die die Lehrperson bei Bedarf einblendet */
  hinweise?: string[];
  /** Geplante Dauer */
  minuten?: number;
}
export interface ILektion {
  format: typeof FORMAT;
  version: 1;
  titel: string;
  /** Name des Notebooks oder der SQL-Datei */
  notebook: string;
  /** Nur bei SQL: womit die Datenbank beginnt. Ohne Angabe leer, wenn die SQL-Datei ihre Tabellen selbst anlegt. */
  beginnt?: 'leer' | 'datenbank';
  ziele?: string[];
  /** Nach einer Live-Runde anbieten, Anzahlen und Anteile zu speichern */
  auswertung?: boolean;
  schritte: ISchritt[];
}

/** So steht die Lektion im Arbeits-Notebook. Die Lösung ist schon eingesetzt, damit es ohne die anderen Dateien läuft. */
export interface IArbeitsschritt extends Omit<ISchritt, 'zellen' | 'loesung' | 'luecken'> {
  loesungCode?: string;
  luecken?: IOffen[];
  /** Hat Code, der nach dem Erklären laufen soll */
  laeuft?: boolean;
  /** Eine Frage ohne Code. Statt auszuführen wird aufgelöst. */
  ohneCode?: boolean;
}
export interface IArbeit {
  /** Beginn der Vorführung, damit die Zeit nach dem Neuladen weiterläuft */
  beginn?: number;
  /** Seit wann die Uhr angehalten ist */
  pause?: number;
  /** Der letzte Schritt, der schon zu sehen war */
  weiteste?: number;
  titel: string;
  ziele: string[];
  auswertung?: boolean;
  quelle: string;
  fassung: string;
  schritte: IArbeitsschritt[];
  schritt: number;
  vorhersagen: Record<string, string>;
  geschafft: number[];
  /** Was in den Übungen eingetragen ist: Reihenfolge der Zeilen, Werte der Tabelle oder gewählte Zeile */
  eingaben?: Record<string, string[]>;
  aus?: boolean;
  /** Nur bei SQL: Was schon in der Datenbank steht, in dieser Reihenfolge. Die Datei bleibt ja liegen. */
  gelaufen?: string[];
}

/** Muss zu ANWENDUNGEN in anwendung.ts passen */
export const APPS = ['ki-bilder'];
export const modelleVon = (s: { modell?: string | string[] }): string[] => [s.modell ?? []].flat();
/** Alle Dateien, die ein Schritt außer dem Notebook braucht */
export const dateienVon = (s: Pick<ISchritt, 'modell' | 'anwendung'>): string[] => [...modelleVon(s), ...(s.anwendung?.datei ? [s.anwendung.datei] : [])];
export const quelltext = (zelle: Pick<ICell, 'source'>): string => [zelle.source].flat().join('');
const anfang = (text: string): string => text.trim().split('\n')[0].trim().slice(0, 80);
export const verweis = (zellen: ICell[], i: number): IVerweis => ({ zelle: i + 1, beginnt: anfang(quelltext(zellen[i])) });

/** Die Stelle der gemeinten Zelle. Wurde das Notebook geändert, zählt der Anfang der Zelle mehr als ihre Nummer. */
export function finden(zellen: ICell[], v: IVerweis): number {
  const passt = (i: number) => !!zellen[i] && anfang(quelltext(zellen[i])) === v.beginnt;
  if (passt(v.zelle - 1)) {
    return v.zelle - 1;
  }
  const alle = zellen.map((_, i) => i).filter(passt);
  return alle.length ? alle.reduce((a, b) => (Math.abs(b - v.zelle + 1) < Math.abs(a - v.zelle + 1) ? b : a)) : -1;
}

/** Liest eine Lektion und meldet in verständlichen Worten, was daran nicht stimmt. */
export function lesen(text: string): ILektion {
  let roh: any;
  try {
    roh = JSON.parse(text);
  } catch (fehler) {
    throw new Error(`Die Lektion ist keine gültige JSON-Datei. Oft fehlt ein Komma oder eine Klammer. (${(fehler as Error).message})`);
  }
  if (roh?.format !== FORMAT || !Array.isArray(roh.schritte)) {
    throw new Error('Das ist keine Lektion der BINF Bench.');
  }
  if (roh.version !== 1) {
    throw new Error('Diese Lektion braucht eine neuere Fassung der BINF Bench. Lade die Seite neu.');
  }
  if (typeof roh.notebook !== 'string' || !/\.(ipynb|sql)$/i.test(roh.notebook)) {
    throw new Error('In der Lektion fehlt unter „notebook“ der Name des Notebooks oder der SQL-Datei.');
  }
  const verweise = (liste: unknown) => Array.isArray(liste) && liste.every(v => Number.isInteger(v?.zelle) && typeof v.beginnt === 'string');
  const texte = (liste: unknown) => Array.isArray(liste) && liste.every(t => typeof t === 'string');
  roh.schritte.forEach((s: any, i: number) => {
    const falsch = (was: string) => {
      throw new Error(`Schritt ${i + 1} der Lektion: ${was}`);
    };
    if (!Object.hasOwn(ARTEN, s?.art)) falsch(`Die Art „${s?.art}“ gibt es nicht. Möglich sind ${Object.keys(ARTEN).join(', ')}.`);
    if (typeof s.titel !== 'string') falsch('Der Titel fehlt.');
    if (!verweise(s.zellen ??= []) || !verweise(s.loesung ?? [])) falsch('Zu jeder Zelle gehören „zelle“ und „beginnt“.');
    if (!texte(s.tipps ?? []) || !texte(s.antworten ?? [])) falsch('„tipps“ und „antworten“ sind Listen von Texten.');
    if (!(s.erklaerungen ?? []).every?.((e: any) => typeof e?.text === 'string')) falsch('Zu jeder Erklärung gehört „text“.');
    if (!(s.varianten ?? []).every?.((v: any) => typeof v?.name === 'string' && typeof v.code === 'string')) falsch('Zu jeder Variante gehören „name“ und „code“.');
    if (!texte([s.modell ?? []].flat()) || ![s.modell ?? []].flat().every((m: string) => /^[^/\\]+\.ifc$/i.test(m))) falsch('„modell“ ist der Name einer IFC-Datei aus demselben Ordner oder eine Liste davon.');
    if (s.anwendung !== undefined) {
      const a = s.anwendung;
      if (!APPS.includes(a?.name)) falsch(`Die Anwendung „${a?.name}“ kennt diese BINF Bench nicht. Möglich: ${APPS.join(', ')}.`);
      if (a.datei !== undefined && !/^[^/\\]+\.json$/i.test(a.datei)) falsch('„datei“ ist der Name einer JSON-Datei aus demselben Ordner.');
      if (a.start !== undefined && (!a.start || typeof a.start !== 'object')) falsch('„start“ ist ein gespeicherter Anfang aus der Anwendung.');
      if (s.modell) falsch('Ein Schritt zeigt ein IFC-Modell oder eine Anwendung, nicht beides.');
    }
    if (!texte(s.werkzeuge ?? []) || !texte(s.gesucht ?? [])) falsch('„werkzeuge“ und „gesucht“ sind Listen von Texten.');
    if (s.ansicht && typeof s.ansicht !== 'object') falsch('„ansicht“ ist eine gespeicherte Ansicht aus dem Modellfenster.');
    if (!texte(s.hinweise ?? [])) falsch('„hinweise“ ist eine Liste von Texten.');
    if (!(s.pruefungen ?? []).every?.((p: any) => typeof p?.ausdruck === 'string' && typeof p.erwartet === 'string')) falsch('Zu jeder Prüfung gehören „ausdruck“ und „erwartet“ als Text.');
    if (typeof (s.code ?? '') !== 'string') falsch('„code“ ist ein Text.');
    if (!Number.isInteger(s.fehlerzeile ?? 1)) falsch('„fehlerzeile“ ist die Nummer einer Zeile.');
    if (typeof (s.arbeitszeit ?? 1) !== 'number') falsch('„arbeitszeit“ ist eine Zahl in Minuten.');
    if (!(s.luecken ?? []).every?.((x: any) => Number.isInteger(x?.von) && Number.isInteger(x.bis) && typeof (x.text ?? '') === 'string')) falsch('Zu jeder Lücke gehören „von“ und „bis“, die Nummern ihrer ersten und letzten Zeile.');
    const t = s.tabelle;
    if (t && !(texte(t.namen) && Array.isArray(t.zeilen) && t.zeilen.every((z: any) => Number.isInteger(z?.zeile) && texte(z.werte) && z.werte.length === t.namen.length))) {
      falsch('In der Tabelle braucht jede Zeile „zeile“ und für jede Variable einen Wert.');
    }
  });
  return { ...roh, titel: String(roh.titel ?? ''), ziele: texte(roh.ziele) ? roh.ziele : [] };
}

export function schreiben(lektion: ILektion): string {
  // Leere Felder stören nur beim Lesen der Datei.
  return JSON.stringify(lektion, (_, w) => (w === '' || (Array.isArray(w) && !w.length) ? undefined : w), 2) + '\n';
}

/** Verweise, deren Zelle es im Notebook nicht mehr gibt */
export function verloren(lektion: ILektion, notebook: INotebookContent): { schritt: number; verweis: IVerweis }[] {
  return lektion.schritte.flatMap((s, i) =>
    [...s.zellen, ...(s.loesung ?? [])].filter(v => finden(notebook.cells, v) < 0).map(v => ({ schritt: i + 1, verweis: v })));
}

function pruefsumme(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) {
    h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  }
  return h.toString(36);
}

/** Schritte, in denen etwas zu lösen ist */
export const MIT_LOESUNG: Art[] = ['veraendern', 'loesen', 'fehler', 'ordnen', 'gemeinsam'];

/** Der fertige Code zu einem Schritt, aus dem Notebook oder aus der Lektion selbst */
export function fertigerCode(s: ISchritt, zellen: ICell[]): string {
  const code = (s.loesung ?? []).map(v => zellen[finden(zellen, v)]).filter(z => z?.cell_type === 'code').map(z => quelltext(z)).join('\n\n');
  return (code || (MIT_LOESUNG.includes(s.art) && s.code) || '').trimEnd();
}

/** Ein kopierter Schritt mit dem Inhalt seiner Zellen, damit er auch in einer anderen Lektion vollständig ist */
export interface IKopie {
  quelle: string;
  schritt: ISchritt;
  text: string;
  code: string;
  loesung: string;
}
export function mitnehmen(s: ISchritt, notebook: INotebookContent | null, quelle: string): IKopie {
  const zellen = s.zellen.map(v => notebook?.cells[finden(notebook.cells, v)]).filter(z => !!z);
  const holen = (code: boolean) => zellen.filter(z => (z.cell_type === 'code') === code).map(z => quelltext(z)).join('\n\n').trim();
  return { quelle, schritt: structuredClone(s), text: holen(false), code: holen(true), loesung: fertigerCode(s, notebook?.cells ?? []) };
}
/** Gibt es seine Zellen hier auch, verweist der Schritt wieder auf sie. Sonst bringt er ihren Inhalt selbst mit. */
export function einsetzen({ schritt, text, code, loesung, quelle }: IKopie, notebook: INotebookContent | null): ISchritt {
  const s = structuredClone(schritt);
  if ([...s.zellen, ...(s.loesung ?? [])].every(v => notebook && finden(notebook.cells, v) >= 0)) {
    return s;
  }
  // Beim Ordnen und gemeinsamen Programmieren gibt es nur eine Zelle zum Schreiben, gezeigter Code steht dort im Text.
  const alsText = ['ordnen', 'gemeinsam'].includes(s.art) && !!code;
  s.auftrag = [text, alsText ? `\`\`\`${/\.sql$/i.test(quelle) ? 'sql' : 'python'}\n${code}\n\`\`\`` : '', s.auftrag].filter(Boolean).join('\n\n');
  s.start = s.start || (alsText ? '' : code);
  s.zellen = [];
  delete s.loesung;
  if (loesung) {
    s.code = loesung;
  }
  return s;
}

/** Eine Frage aus einer früheren Lektion zum Wiederholen. Ihr Code steht dabei als Text, denn allein liefe er oft nicht. */
export function wiederholen(s: ISchritt, notebook: INotebookContent | null, quelle: string): ISchritt {
  const { text, code } = mitnehmen(s, notebook, quelle);
  const gezeigt = [code, s.start].filter(Boolean).join('\n\n');
  return {
    art: 'erklaeren', titel: `Weißt du noch? ${s.titel}`, zellen: [],
    auftrag: [`## Weißt du noch?`, text.replace(/^#{1,6} +(.+)$/gm, '**$1**'), s.auftrag, gezeigt && `\`\`\`${/\.sql$/i.test(quelle) ? 'sql' : 'python'}\n${gezeigt}\n\`\`\``].filter(Boolean).join('\n\n'),
    frage: s.frage || 'Was kommt heraus?', antworten: s.antworten, richtig: s.richtig, ...(s.merke ? { merke: s.merke } : {}), minuten: 1
  };
}

/** Baut aus Lektion und Notebook das Arbeits-Notebook. Das Original bleibt, wie es ist. */
export function zusammenbauen(lektion: ILektion, notebook: INotebookContent, kennung: () => string): INotebookContent {
  const sql = !!notebook.metadata.binf_sql;
  const zellen: ICell[] = [];
  const neu = (schritt: number, art: string, source: string, rolle: string, metadata = {}) => {
    const z: any = { cell_type: art, id: kennung(), metadata: { ...metadata, [MERKMAL]: { schritt, rolle } }, source };
    if (art === 'code') {
      Object.assign(z, { execution_count: null, outputs: [] });
    }
    zellen.push(z);
  };
  const holen = (v: IVerweis) => notebook.cells[finden(notebook.cells, v)] as ICell | undefined;
  const schritte = lektion.schritte.map((s, i): IArbeitsschritt => {
    const { zellen: gezeigt, loesung: _, code: __, luecken: geplant, ...rest } = s;
    for (const v of gezeigt) {
      const z = holen(v);
      if (z) {
        neu(i, z.cell_type, quelltext(z), 'zelle', z.metadata);
      }
    }
    if (s.auftrag) {
      neu(i, 'markdown', s.auftrag, 'zelle');
    }
    const loesungCode = fertigerCode(s, notebook.cells);
    let luecken: IOffen[] | undefined;
    if (s.art === 'gemeinsam' && loesungCode) {
      const { leer, offen } = leeren(loesungCode, geplant ?? [], sql);
      luecken = offen;
      neu(i, 'code', leer, 'aufgabe');
    }
    // Wer im Modell sucht, braucht keine leere Zelle dazu.
    const selbst = !!s.start || (s.art === 'loesen' && (!(s.modell || s.anwendung) || !!loesungCode));
    if (selbst) {
      neu(i, 'code', s.start || (sql ? '-- Dein SQL\n' : '# Dein Code\n'), 'aufgabe');
    }
    if (!zellen.some(z => (z.metadata as any)[MERKMAL].schritt === i)) {
      neu(i, 'markdown', `## ${s.titel}`, 'zelle'); // Ein Schritt ohne Zelle wäre eine leere Seite.
    }
    const code = zellen.some(z => z.cell_type === 'code' && (z.metadata as any)[MERKMAL].schritt === i);
    const laeuft = code && ['erklaeren', 'nachvollziehen', 'werte'].includes(s.art);
    return { ...rest, ...(!code && (s.art === 'vorhersagen' || s.antworten?.length) ? { ohneCode: true } : {}), ...(loesungCode ? { loesungCode } : {}), ...(luecken?.length ? { luecken } : {}), ...(laeuft ? { laeuft } : {}) };
  });
  const arbeit: IArbeit = {
    titel: lektion.titel, ziele: lektion.ziele ?? [], quelle: lektion.notebook, ...(lektion.auswertung ? { auswertung: true } : {}),
    fassung: pruefsumme(JSON.stringify([schritte, zellen.map(z => z.source)])),
    schritte, schritt: 0, vorhersagen: {}, geschafft: []
  };
  return { cells: zellen, metadata: { ...notebook.metadata, [MERKMAL]: arbeit as any }, nbformat: 4, nbformat_minor: 5 };
}

/** Nur Definitionen, also keine Ausgabe, die man vorhersagen könnte */
function gibtAus(code: string): boolean {
  if (/\binput\s*\(/.test(code)) {
    return false;
  }
  const zeilen = code.split('\n').filter(z => z.trim() && !z.trim().startsWith('#'));
  const letzte = zeilen.at(-1) ?? '';
  return zeilen.some(z => /^\S/.test(z) && /\bprint\s*\(/.test(z)) || zeilen.some(z => /^(for|while|if|try|with)\b/.test(z)) && /\bprint\s*\(/.test(code)
    || /^[\w.[\]'"]+(\(.*\))?$/.test(letzte) || (/^\S/.test(letzte) && !/^(def|class|import|from|return|%|!|\))|[^=!<>]=[^=]/.test(letzte));
}

/** Was eine Anweisung tut, als Titel für ihren Schritt */
function sqlTitel(sql: string): string | null {
  const text = sql.replace(/--.*|\/\*[^]*?\*\//g, ' ');
  const name = text.match(/\b(?:table(?:\s+if\s+(?:not\s+)?exists)?|into|update|from)\s+"?([\p{L}\d_]+)/iu)?.[1];
  const tut = { create: 'anlegen', insert: 'füllen', update: 'ändern', delete: 'löschen', select: 'abfragen' }[text.trim().split(/\s/)[0].toLowerCase()];
  return name && tut ? (tut === 'löschen' ? `Zeilen aus ${name} löschen` : `Tabelle ${name} ${tut}`) : null;
}

/** Ein erster Vorschlag, der dem Aufbau des Notebooks folgt. Fragen und Erklärungen ergänzt die Lehrperson. */
export function entwurf(notebook: INotebookContent, pfad: string): ILektion {
  const { cells } = notebook;
  const sql = !!notebook.metadata.binf_sql;
  const gruppen: { text: number[]; code: number[] }[] = [];
  cells.forEach((z, i) => {
    if (!quelltext(z).trim() || z.cell_type === 'raw') {
      return;
    }
    let g = gruppen.at(-1);
    if (z.cell_type === 'code') {
      // In SQL ist jede Anweisung schon ein Schritt für sich.
      if (!g || (sql && g.code.length)) gruppen.push((g = { text: [], code: [] }));
      g.code.push(i);
    } else {
      if (!g || g.code.length) gruppen.push((g = { text: [], code: [] }));
      g.text.push(i);
    }
  });
  let kapitel = '';
  let erste = '';
  const schritte = gruppen.map(({ text, code }): ISchritt => {
    const alles = text.map(i => quelltext(cells[i])).join('\n');
    const ueberschrift = alles.match(/^#{1,4}\s+(.+)$/m)?.[1].replace(/[*`_]/g, '').trim();
    kapitel = ueberschrift ?? kapitel;
    erste ||= kapitel;
    const quelle = code.map(i => quelltext(cells[i])).join('\n');
    const name = quelle.match(/^\s*(?:def|class)\s+(\w+)/m)?.[1];
    const titel = ueberschrift ?? (sql ? sqlTitel(quelle) : null) ?? (name ? `${kapitel || 'Beispiel'}: ${name}` : kapitel || 'Beispiel');
    const zeigen = (liste: number[]) => liste.map(i => verweis(cells, i));
    if (code.length && /\b(Aufgabe|Übung|Lösung)\b/.test(alles)) {
      return { art: 'loesen', titel, zellen: zeigen(text), loesung: zeigen(code) };
    }
    return code.length && (sql ? /^\s*(select|with)\b/im.test(quelle) && !/^\s*(create|insert|update|delete|drop|alter)\b/im.test(quelle) : gibtAus(quelle))
      ? { art: 'vorhersagen', titel, zellen: zeigen([...text, ...code]), frage: sql ? 'Was kommt bei dieser Abfrage heraus?' : 'Was gibt dieser Code aus?' }
      : { art: 'erklaeren', titel, zellen: zeigen([...text, ...code]) };
  });
  const datei = pfad.split('/').pop()!;
  return { format: FORMAT, version: 1, titel: erste || datei.replace(/\.(ipynb|sql)$/i, ''), notebook: datei, ziele: [], schritte };
}

export type Stufe = { art: 'anfang' | 'arbeit' | 'aufloesung' | 'ergebnis' | 'loesung' | 'merke' } | { art: 'luecke' | 'gefuellt' | 'zeile' | 'erklaerung' | 'tipp'; nr: number };

/** Was „Weiter“ innerhalb eines Schritts nacheinander zeigt */
export function stufen(s: IArbeitsschritt, vorfuehren: boolean): Stufe[] {
  const liste: Stufe[] = [{ art: 'anfang' }];
  if (vorfuehren && s.arbeitszeit) {
    liste.push({ art: 'arbeit' });
  }
  if (s.art === 'vorhersagen' && !s.ohneCode) {
    liste.push({ art: 'ergebnis' });
  } else if (s.antworten?.length && s.richtig && !s.laeuft && !s.tabelle && !s.fehlerzeile && !(vorfuehren && (s.loesungCode || s.art === 'gemeinsam'))) {
    // Läuft in diesem Schritt kein Code, käme die richtige Antwort sonst nie.
    liste.push({ art: 'aufloesung' });
  }
  if (vorfuehren && s.gesucht?.length && !liste.some(x => x.art === 'aufloesung')) {
    liste.push({ art: 'aufloesung' });
  }
  if (s.art === 'werte' && s.tabelle) {
    // Am Beamer geht es Zeile für Zeile durch das Programm.
    liste.push(...(vorfuehren ? s.tabelle.zeilen.map((_, nr): Stufe => ({ art: 'zeile', nr })) : [{ art: 'aufloesung' } as const]));
  }
  if (s.art === 'fehler' && s.fehlerzeile) {
    liste.push({ art: 'aufloesung' });
  }
  if (s.art === 'gemeinsam' && vorfuehren) {
    s.luecken?.forEach((_, nr) => liste.push({ art: 'luecke', nr }, { art: 'gefuellt', nr }));
    liste.push({ art: 'ergebnis' });
  }
  s.erklaerungen?.forEach((_, nr) => liste.push({ art: 'erklaerung', nr }));
  if (s.laeuft) {
    liste.push({ art: 'ergebnis' });
  }
  // Im Selbststudium holt man Tipps und Lösung mit eigenen Knöpfen, damit niemand sie beim Weiterklicken sieht.
  if (vorfuehren) {
    s.tipps?.forEach((_, nr) => liste.push({ art: 'tipp', nr }));
    if (s.loesungCode && s.art !== 'gemeinsam') {
      liste.push({ art: 'loesung' }, { art: 'ergebnis' });
    }
  }
  if (s.merke) {
    liste.push({ art: 'merke' });
  }
  return liste;
}

/** Fassung zum Weitergeben. Was nur der Lehrperson hilft, bleibt draußen. */
export function ohneNotizen(lektion: ILektion): ILektion {
  return { ...lektion, schritte: lektion.schritte.map(({ notiz, hinweise, minuten, ...rest }) => ({ ...rest, ...(rest.luecken ? { luecken: rest.luecken.map(({ notiz, ...l }) => l) } : {}) })) };
}

/**
 * Das leere Skript für die Vorlesung: ein Notebook mit denselben Schritten und Lücken wie auf dem Beamer.
 * Was hineinkommt, Lösungen und Notizen stehen auch im Text der Datei nicht. Nur beim Ordnen braucht die Prüfung die Zeilen.
 */
export function leeresSkript(notebook: INotebookContent): INotebookContent {
  const arbeit = (notebook.metadata as any)[MERKMAL] as IArbeit;
  const schritte = arbeit.schritte.map(({ notiz, hinweise, minuten, loesungCode, luecken, varianten, gesucht, ...rest }): IArbeitsschritt => ({
    ...rest,
    ...(rest.art === 'ordnen' ? { loesungCode } : {}),
    ...(varianten && !['gemeinsam', 'loesen'].includes(rest.art) ? { varianten } : {}),
    ...(luecken ? { luecken: luecken.map(({ code, notiz, ...l }) => l) } : {})
  }));
  return { ...notebook, metadata: { ...notebook.metadata, [MERKMAL]: { ...arbeit, schritte } as any } };
}

/** Was in der Vorführung zu sehen war, als gewöhnliches Notebook: mit dem live geschriebenen Code und den Merksätzen */
export function mitschrift(notebook: INotebookContent): INotebookContent {
  const { [MERKMAL]: arbeit, ...metadata } = notebook.metadata as any as { [MERKMAL]: IArbeit };
  const bis = arbeit.weiteste ?? arbeit.schritt;
  const cells: any[] = [];
  let schritt = 0;
  const merken = () => {
    const merke = arbeit.schritte[schritt]?.merke;
    if (merke) {
      cells.push({ cell_type: 'markdown', id: `merke-${schritt + 1}`, metadata: {}, source: `**Merke:** ${merke}` });
    }
  };
  for (const zelle of notebook.cells) {
    const { [MERKMAL]: m, ...rest } = zelle.metadata as any;
    const nr = m?.schritt ?? schritt;
    if (nr > bis) {
      break;
    }
    if (nr !== schritt) {
      merken();
      schritt = nr;
    }
    if (quelltext(zelle as any).trim()) {
      cells.push({ ...zelle, metadata: rest });
    }
  }
  merken();
  return { ...notebook, metadata: metadata as any, cells };
}

type IDatei = { content?: any; format?: string | null };
/** Hochgeladene Dateien liegen als Base64 oder Text im Speicher, bis sie jemand in der BINF Bench speichert. */
export function textAus({ content, format }: IDatei): string {
  return format === 'base64' ? new TextDecoder().decode(Uint8Array.from(atob(content), z => z.charCodeAt(0))) : String(content);
}
export function notebookAus(datei: IDatei): INotebookContent {
  let notebook = datei.content;
  if (typeof notebook === 'string') {
    try {
      notebook = JSON.parse(textAus(datei));
    } catch {
      notebook = null;
    }
  }
  if (!Array.isArray(notebook?.cells)) {
    throw new Error('Das Notebook zu dieser Lektion lässt sich nicht lesen. Lade es noch einmal hoch.');
  }
  return notebook;
}
