/** Liest Themen aus Notebooks. Ohne Browser prüfbar, siehe tests/ki.mjs. */

export interface IBereich {
  titel: string;
  ebene: number;
  text: string;
  /** Steht so in der Überschrift, zum Beispiel „(nicht prüfungsrelevant)“ */
  nichtRelevant: boolean;
}

const MAX = 24_000;
export const quelle = (wert: unknown): string => (Array.isArray(wert) ? wert.join('') : String(wert ?? ''));
const kuerzen = (text: string) => (text.length > MAX ? `${text.slice(0, MAX)}\n[gekürzt]` : text);

/** Hochgeladene Notebooks liegen als Base64 oder Text im Speicher, bis sie jemand speichert. */
export function notebookAus({ content, format }: { content?: any; format?: string | null }): any {
  if (typeof content !== 'string') {
    return content;
  }
  return JSON.parse(format === 'base64' ? new TextDecoder().decode(Uint8Array.from(atob(content), z => z.charCodeAt(0))) : content);
}

/** Überschrift ohne Auszeichnung */
const glatt = (text: string) =>
  text
    .replace(/!\[[^\]]*\]\([^)]*\)|<[^>]*>/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*]+|\s#+\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Bilder stecken oft als sehr langer Text in der Zelle. */
const ohneBilder = (text: string) => text.replace(/!\[[^\]]*\]\([^)]*\)|<img[^>]*>/g, '[Bild]');

/** Zerlegt ein Notebook an seinen Überschriften. Ausgaben bleiben draußen. Der erste Eintrag ist das ganze Notebook. */
export function bereiche(notebook: { cells?: { cell_type: string; source: unknown }[] }): IBereich[] {
  const zeilen: { text: string; titel?: string; ebene?: number }[] = [];
  for (const zelle of notebook.cells ?? []) {
    const text = quelle(zelle.source).trim();
    if (!text) {
      continue;
    }
    if (zelle.cell_type === 'code') {
      zeilen.push({ text: `\n\`\`\`python\n${text}\n\`\`\`\n` });
      continue;
    }
    let zaun = false;
    for (const zeile of ohneBilder(text).split('\n')) {
      if (/^\s*(```|~~~)/.test(zeile)) {
        zaun = !zaun;
      }
      const kopf = zaun ? null : /^ {0,3}(#{1,6})\s+(.*)$/.exec(zeile);
      const titel = kopf && glatt(kopf[2]);
      zeilen.push(titel ? { text: zeile, titel, ebene: kopf[1].length } : { text: zeile });
    }
    zeilen.push({ text: '' });
  }

  const raus = (titel: string) => /nicht\s+(prüfungs|klausur)relevant/i.test(titel);
  const teile: IBereich[] = [];
  let sperre = 0; // Ebene einer Überschrift, unter der nichts zur Prüfung gehört
  const relevant: string[] = [];
  zeilen.forEach((z, i) => {
    if (z.ebene) {
      if (sperre && z.ebene <= sperre) {
        sperre = 0;
      }
      if (!sperre && raus(z.titel!)) {
        sperre = z.ebene;
      }
      if (z.ebene <= 3) {
        let bis = zeilen.findIndex((n, j) => j > i && !!n.ebene && n.ebene <= z.ebene!);
        bis = bis < 0 ? zeilen.length : bis;
        const inhalt = zeilen.slice(i, bis).map(n => n.text).join('\n').trim();
        if (inhalt.length > z.text.trim().length) {
          teile.push({ titel: z.titel!, ebene: z.ebene, text: kuerzen(inhalt), nichtRelevant: sperre > 0 });
        }
      }
    }
    if (!sperre) {
      relevant.push(z.text);
    }
  });
  const alles = relevant.join('\n').trim();
  const voll = zeilen.map(z => z.text).join('\n').trim();
  return [
    {
      titel: 'Ganzes Notebook',
      ebene: 0,
      text: kuerzen(alles || voll),
      nichtRelevant: !alles && zeilen.length > 0
    },
    // Der Titel ganz oben umfasst meist alles und wäre doppelt.
    ...teile.filter(t => t.text !== kuerzen(voll))
  ];
}

/** Der Titel aus der ersten Zeile der Antwort, damit sich Aufgaben nicht wiederholen */
export function aufgabenTitel(antwort: string): string {
  const zeile = antwort.split('\n').find(z => z.trim()) ?? '';
  return glatt(zeile.replace(/^\s*#+\s*/, '')).replace(/^Aufgabe\s*\d*\s*:\s*/i, '').slice(0, 100);
}
