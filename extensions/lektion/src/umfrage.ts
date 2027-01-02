/** Was in einer Live-Runde gefragt wird und was die Antworten bedeuten. Ohne Oberfläche, geprüft in tests/umfrage.mjs. */
import type { IArbeitsschritt, ITabelle } from './format.ts';
import { codezeilen, gleich, LEER, mischen } from './uebungen.ts';

/**
 * Antworten sind immer kurze feste Zeichen, nie eigener Text:
 * wahl: A bis F · zeile: Nummer · ordnen: Reihenfolge als Buchstaben · werte: je Feld 1 oder 0, ob es stimmt · fertig: J
 */
export interface ILage {
  art: 'wahl' | 'zeile' | 'ordnen' | 'werte' | 'fertig';
  frage: string;
  offen: boolean;
  antworten?: string[];
  /** Bei „ordnen“ schon gemischt */
  zeilen?: string[];
  tabelle?: ITabelle;
  /** Kommt erst mit der Auflösung */
  richtig?: string;
}
export type Stimmen = Record<string, number>;
export interface IErgebnis {
  name: string;
  anzahl: number;
  /** Von 0 bis 1 */
  anteil: number;
  richtig?: boolean;
}

export const buchstabe = (i: number): string => String.fromCharCode(65 + i);
const kurz = (t: string, n = 200) => t.slice(0, n);
const summe = (s: Stimmen) => Object.values(s).reduce((a, b) => a + b, 0);

/** Die Frage zu einem Schritt samt Lösung, oder null, wenn es dort nichts zu tun gibt. */
export function frageZu(s: IArbeitsschritt, code: string[], frage: string): { lage: ILage; richtig?: string } | null {
  const kopf = { frage: kurz(frage || s.titel, 400), offen: true };
  if (s.antworten && s.antworten.length > 1) {
    return { lage: { art: 'wahl', ...kopf, antworten: s.antworten.slice(0, 6).map(a => kurz(a)) }, richtig: s.richtig ? buchstabe(s.richtig - 1) : undefined };
  }
  if (s.art === 'fehler' && s.fehlerzeile && code.length && code.length < 100) {
    return { lage: { art: 'zeile', ...kopf, zeilen: code.map(z => kurz(z)) }, richtig: String(s.fehlerzeile) };
  }
  if (s.art === 'ordnen' && s.loesungCode) {
    const zeilen = codezeilen(s.loesungCode);
    if (zeilen.length > 1 && zeilen.length <= 26) {
      const folge = mischen(zeilen);
      return { lage: { art: 'ordnen', ...kopf, zeilen: folge.map(i => kurz(zeilen[i])) }, richtig: zeilen.map((_, i) => buchstabe(folge.indexOf(i))).join('') };
    }
  }
  if (s.art === 'werte' && s.tabelle && s.tabelle.namen.every(n => n.length <= 60) && s.tabelle.zeilen.every(z => z.werte.every(w => w.length <= 100)) && s.tabelle.namen.length <= 8 && s.tabelle.zeilen.length <= 40 && felder(s.tabelle).length <= 120) {
    return { lage: { art: 'werte', ...kopf, tabelle: s.tabelle }, richtig: '1'.repeat(felder(s.tabelle).length) };
  }
  return s.gesucht?.length || ['loesen', 'veraendern', 'gemeinsam', 'vorhersagen', 'fehler', 'ordnen', 'werte'].includes(s.art) || s.arbeitszeit
    ? { lage: { art: 'fertig', ...kopf, frage: kurz(s.titel, 400) } } : null;
}

/** Alle Felder der Tabelle, in die etwas gehört */
export const felder = (t: ITabelle): { name: string; soll: string; nr: number }[] =>
  t.zeilen.flatMap((z, i) => z.werte.map((soll, j) => ({ name: `\`${t.namen[j]}\` nach Zeile ${z.zeile}`, soll, nr: i * t.namen.length + j }))).filter(f => f.soll !== LEER);

/** Aus den Eingaben wird nur, welche Felder stimmen. Was jemand getippt hat, bleibt im Browser. */
export const werteAls01 = (t: ITabelle, eingaben: string[]): string => felder(t).map(f => (gleich(eingaben[f.nr] ?? '', f.soll) ? '1' : '0')).join('');

/** Wie viele Zeilen von oben an stimmen. Gleiche Zeilen darf man vertauschen. */
export function stimmtBis(lage: ILage, folge: string, richtig: string): number {
  const zeile = (b: string) => lage.zeilen![b.charCodeAt(0) - 65];
  const falsch = [...folge].findIndex((b, i) => zeile(b) !== zeile(richtig[i]));
  return falsch < 0 ? folge.length : falsch;
}

export function auswerten(lage: ILage, stimmen: Stimmen, richtig?: string, dabei = 0): IErgebnis[] {
  const alle = summe(stimmen);
  const teil = (name: string, anzahl: number, gut?: boolean, von = alle): IErgebnis => ({ name, anzahl, anteil: von ? Math.min(1, anzahl / von) : 0, ...(gut === undefined ? {} : { richtig: gut }) });
  switch (lage.art) {
    case 'wahl':
      return lage.antworten!.map((a, i) => teil(a, stimmen[buchstabe(i)] ?? 0, richtig ? richtig === buchstabe(i) : undefined));
    case 'zeile':
      return lage.zeilen!.map((z, i) => ({ z, nr: String(i + 1) })).filter(({ nr }) => stimmen[nr] || nr === richtig)
        .map(({ z, nr }) => teil(`Zeile ${nr}: \`${z.trim().replaceAll('`', '')}\``, stimmen[nr] ?? 0, richtig === nr));
    case 'ordnen': {
      const bis = new Map<number, number>();
      for (const [folge, n] of Object.entries(stimmen)) {
        const k = stimmtBis(lage, folge, richtig!);
        bis.set(k, (bis.get(k) ?? 0) + n);
      }
      const ganz = lage.zeilen!.length;
      return [teil('Alles richtig', bis.get(ganz) ?? 0, true), ...[...bis].filter(([k]) => k < ganz).sort((a, b) => b[1] - a[1]).map(([k, n]) => teil(`Ab Zeile ${k + 1} anders`, n))];
    }
    case 'werte':
      return felder(lage.tabelle!).map((f, i) => teil(`${f.name} ist \`${f.soll.replaceAll('`', '')}\``, Object.entries(stimmen).reduce((n, [x, k]) => n + (x[i] === '1' ? k : 0), 0)));
    default:
      return [teil('Fertig', stimmen.J ?? 0, undefined, dabei)];
  }
}

/** Ein Satz für den Beamer. Bei „wahl“ stehen die Anteile schon an den Antworten. */
export function inWorten(lage: ILage, stimmen: Stimmen, richtig?: string): string {
  const alle = summe(stimmen);
  if (!alle || lage.art === 'wahl' || lage.art === 'fertig') {
    return '';
  }
  const gut = lage.art === 'zeile' ? stimmen[richtig!] ?? 0
    : lage.art === 'ordnen' ? auswerten(lage, stimmen, richtig)[0].anzahl
      : Object.entries(stimmen).reduce((n, [x, k]) => n + (x.includes('0') ? 0 : k), 0);
  return `${gut} von ${alle} ${lage.art === 'zeile' ? 'haben die Zeile gefunden' : lage.art === 'ordnen' ? 'haben alles richtig sortiert' : 'haben alle Werte richtig'}.`;
}

/** Darunter ließe sich aus einer Zahl auf Einzelne schließen. */
const MINDESTENS = 5;
export interface IRueckblick {
  titel: string;
  datum: string;
  fragen: { schritt: string; lage: ILage; richtig?: string; stimmen: Stimmen; da: number }[];
  /** Rückmeldungen je Schritt: Text und Anzahl */
  gemeldet: { schritt: string; zeichen: [text: string, anzahl: number][] }[];
}
/** Die Auswertung nach der Live-Runde als Text. Nur Summen, Kommentare stehen nie darin. */
export function rueckblick({ titel, datum, fragen, gemeldet }: IRueckblick): string {
  const alle = fragen.map((f, i) => {
    const mal = fragen.slice(0, i).filter(x => x.schritt === f.schritt).length;
    const oft = fragen.filter(x => x.schritt === f.schritt).length > 1;
    const n = summe(f.stimmen);
    const wert = auswerten(f.lage, f.stimmen, f.richtig, f.da);
    const gut = !f.richtig || f.lage.art === 'fertig' ? null
      : f.lage.art === 'werte' ? Object.entries(f.stimmen).reduce((s, [x, k]) => s + (x.includes('0') ? 0 : k), 0) / (n || 1) : wert.find(e => e.richtig)?.anteil ?? 0;
    return { ...f, name: `${f.schritt}${oft ? `, ${mal + 1}. Mal` : ''}`, n, wert, gut };
  });
  const prozent = (x: number) => `${Math.round(100 * x)} %`;
  // Bei mehreren Abstimmungen zählt die letzte.
  const schwer = alle.filter((f, i) => f.n >= MINDESTENS && f.gut !== null && f.gut < 0.6 && !alle.slice(i + 1).some(x => x.schritt === f.schritt && x.n >= MINDESTENS)).sort((a, b) => a.gut! - b.gut!);
  const zeile = (t: string) => t.replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
  return [
    `# Auswertung: ${titel}`, `Live-Runde vom ${datum}. Nur Anzahlen, ohne Namen. Für Noten oder Anwesenheit taugt sie nicht.`,
    '## Das lohnt eine Wiederholung', schwer.length ? schwer.map(f => `- **${f.name}**: ${prozent(f.gut!)} richtig`).join('\n') : 'Nichts Auffälliges: Bei keiner ausgewerteten Frage lagen weniger als 60 % richtig.',
    ...(alle.length ? ['## Fragen', ...alle.flatMap(f => [`### ${f.name}`, f.lage.frage, f.n < MINDESTENS && f.n ? `Weniger als ${MINDESTENS} Antworten, deshalb ohne Ergebnis.` : !f.n ? 'Keine Antworten.'
      : `${f.n} von ${Math.max(f.da, f.n)} haben geantwortet.\n\n| Antwort | Anzahl | Anteil |\n|---|---|---|\n${f.wert.map(e => `| ${zeile(e.name)}${e.richtig ? ' ✓' : ''} | ${e.anzahl} | ${prozent(e.anteil)} |`).join('\n')}`])] : []),
    ...(gemeldet.length ? ['## Rückmeldungen', gemeldet.map(g => `- **${g.schritt}**: ${g.zeichen.map(([t, n]) => `${t} (${n})`).join(', ')}`).join('\n')] : [])
  ].join('\n\n') + '\n';
}

/** Nachrichten des Dienstes prüfen, bevor sie auf den Bildschirm kommen. */
export function lageLesen(l: any): ILage | null {
  const texte = (t: unknown) => Array.isArray(t) && t.length > 0 && t.every(x => typeof x === 'string');
  const pruefen = new Map<unknown, () => boolean>(Object.entries({
    wahl: () => texte(l.antworten), zeile: () => texte(l.zeilen), ordnen: () => texte(l.zeilen) && l.zeilen.length <= 26, fertig: () => true,
    werte: () => texte(l.tabelle?.namen) && Array.isArray(l.tabelle.zeilen) && l.tabelle.zeilen.every((z: any) => Number.isInteger(z?.zeile) && texte(z.werte) && z.werte.length === l.tabelle.namen.length)
  }));
  return typeof l?.frage === 'string' && pruefen.get(l.art)?.() ? l : null;
}
