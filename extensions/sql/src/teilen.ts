/** Zerlegt SQL in einzelne Anweisungen. */

export interface IAnweisung {
  sql: string;
  von: number;
  bis: number;
}

const WORT = /[\p{L}_][\p{L}\p{N}_$]*/uy;

export function teilen(text: string): IAnweisung[] {
  const liste: IAnweisung[] = [];
  let von = -1;
  let ende = 0; // hinter dem letzten Zeichen, das kein Leerraum und kein Kommentar ist
  let kopf: string[] = [];
  let vorher = ['', '']; // die letzten zwei Bausteine, um das Ende eines Triggers zu erkennen
  const fertig = () => {
    if (von >= 0) {
      liste.push({ sql: text.slice(von, ende), von, bis: ende });
    }
    von = -1;
    kopf = [];
    vorher = ['', ''];
  };
  const bis = (zeichen: string, ab: number): number => {
    const stelle = text.indexOf(zeichen, ab);
    return stelle < 0 ? text.length : stelle + zeichen.length;
  };

  for (let i = 0; i < text.length; ) {
    const z = text[i];
    if (/\s/.test(z)) {
      i++;
      continue;
    }
    if (text.startsWith('--', i)) {
      i = bis('\n', i);
      continue;
    }
    if (text.startsWith('/*', i)) {
      i = bis('*/', i + 2);
      continue;
    }
    if (z === ';') {
      const trigger = /^CREATE (TEMP |TEMPORARY )?TRIGGER/.test(kopf.join(' '));
      if (von >= 0) {
        ende = i + 1;
      }
      if (!trigger || (vorher[0] === ';' && vorher[1] === 'END')) {
        fertig();
      }
      vorher = [vorher[1], ';'];
      i++;
      continue;
    }
    if (von < 0) {
      von = i;
    }
    let baustein = z;
    WORT.lastIndex = i;
    const wort = WORT.exec(text)?.[0];
    if (wort) {
      baustein = wort.toUpperCase();
      if (kopf.length < 3) {
        kopf.push(baustein);
      }
      i += wort.length;
    } else if (z === "'" || z === '"' || z === '`' || z === '[') {
      // Verdoppelte Anführungszeichen ergeben zwei Texte hintereinander, das stört hier nicht.
      i = bis(z === '[' ? ']' : z, i + 1);
    } else {
      i++;
    }
    vorher = [vorher[1], baustein];
    ende = i;
  }
  fertig();
  return liste;
}

/** Die Anweisung, in der der Cursor steht. Zwischen zwei Anweisungen zählt die nächste, am Ende die letzte. */
export function anweisungBei(liste: IAnweisung[], stelle: number): IAnweisung | undefined {
  return liste.find(a => a.bis >= stelle) ?? liste.at(-1);
}
