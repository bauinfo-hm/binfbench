/** Übungen zum Anfassen: Zeilen ordnen, Werte eintragen, Fehler finden. Alles geht mit Maus, Finger und Tastatur. */
import { bildknopf, el, knopf, satz, symbol } from './bau.ts';
import type { ITabelle } from './format.ts';

export const LEER = '–';

export const codezeilen = (code: string): string[] => code.split('\n').map(z => z.trimEnd()).filter(Boolean);

/** Bei jedem dieselbe Mischung, damit man sich darüber unterhalten kann. Nie schon richtig. */
export function mischen(zeilen: string[]): number[] {
  const folge = zeilen.map((_, i) => i);
  let zufall = zeilen.join().length + 7;
  for (let i = folge.length - 1; i > 0; i--) {
    zufall = (zufall * 1103515245 + 12345) % 2147483648;
    const j = zufall % (i + 1);
    [folge[i], folge[j]] = [folge[j], folge[i]];
  }
  return richtigeZeilen(zeilen, folge) < zeilen.length ? folge : [...folge.slice(1), folge[0]];
}

/** Wie viele Zeilen von oben an stimmen. Gleiche Zeilen darf man vertauschen. */
export function richtigeZeilen(zeilen: string[], folge: number[]): number {
  const falsch = folge.findIndex((nr, i) => zeilen[nr] !== zeilen[i]);
  return falsch < 0 ? zeilen.length : falsch;
}

/** 8 und 8.0 gelten gleich, bei Text sind die Anführungszeichen egal. */
export function gleich(eingabe: string, soll: string): boolean {
  const sauber = (t: string) => t.trim().replace(/^(['"])(.*)\1$/, '$2').replace(/\s+/g, '');
  const [a, b] = [sauber(eingabe), sauber(soll)];
  return a === b || (!!a && !!b && Math.abs(Number(a) - Number(b)) < 1e-9);
}

export interface IUebung {
  knoten: HTMLElement;
  pruefen?: () => void;
}

const rueckmeldung = () => {
  const p = el('p', 'binf-uebung-meldung');
  p.setAttribute('role', 'status');
  return p;
};

export function ordnen(code: string, stand: string[] | undefined, merken: (stand: string[]) => void, geschafft: () => void): IUebung {
  const zeilen = codezeilen(code);
  const gueltig = stand?.length === zeilen.length && new Set(stand).size === zeilen.length && stand.every(s => zeilen[Number(s)] !== undefined);
  const liste = el('ol', 'binf-uebung-zeilen');
  const meldung = rueckmeldung();
  const folge = () => [...liste.children].map(z => Number((z as HTMLElement).dataset.nr));
  const geaendert = () => {
    meldung.textContent = '';
    [...liste.children].forEach((z, i, alle) => {
      delete (z as HTMLElement).dataset.gut;
      const [hoch, runter] = z.querySelectorAll('button');
      hoch.setAttribute('aria-disabled', String(!i));
      runter.setAttribute('aria-disabled', String(i === alle.length - 1));
    });
  };
  const fertig = () => {
    geaendert();
    merken(folge().map(String));
  };
  for (const nr of gueltig ? stand!.map(Number) : mischen(zeilen)) {
    const text = zeilen[nr];
    const griff = el('span', 'binf-uebung-griff');
    griff.append(symbol('griff'));
    const z: HTMLLIElement = el('li', '', griff, el('code', '', text),
      // Bewegt wird die Nachbarzeile, so behält der Knopf den Fokus.
      bildknopf('hoch', `Nach oben: ${text.trim()}`, () => z.previousElementSibling && (z.after(z.previousElementSibling), fertig()), 'Nach oben'),
      bildknopf('runter', `Nach unten: ${text.trim()}`, () => z.nextElementSibling && (z.before(z.nextElementSibling), fertig()), 'Nach unten'));
    z.dataset.nr = String(nr);
    z.addEventListener('pointerdown', e => {
      // Mit dem Finger nur am Griff, sonst ließe sich die Liste nicht rollen.
      const ziel = e.target as Element;
      if (e.button || ziel.closest('button') || (e.pointerType === 'touch' && !ziel.closest('.binf-uebung-griff'))) {
        return;
      }
      e.preventDefault();
      z.classList.add('binf-gezogen');
      const ziehen = (b: PointerEvent) => {
        for (const n of liste.children) {
          const r = n.getBoundingClientRect();
          if (n !== z && b.clientY > r.top && b.clientY < r.bottom) {
            const davor = !!(n.compareDocumentPosition(z) & Node.DOCUMENT_POSITION_FOLLOWING);
            if (davor ? b.clientY < r.top + r.height * 0.6 : b.clientY > r.top + r.height * 0.4) {
              davor ? n.before(z) : n.after(z);
            }
            break;
          }
        }
      };
      const ende = () => {
        removeEventListener('pointermove', ziehen);
        removeEventListener('pointerup', ende);
        removeEventListener('pointercancel', ende);
        z.classList.remove('binf-gezogen');
        fertig();
      };
      addEventListener('pointermove', ziehen);
      addEventListener('pointerup', ende);
      addEventListener('pointercancel', ende);
    });
    liste.append(z);
  }
  geaendert();
  return {
    knoten: el('div', 'binf-uebung', liste, meldung),
    pruefen: () => {
      const gut = richtigeZeilen(zeilen, folge());
      [...liste.children].forEach((z, i) => (i <= gut && ((z as HTMLElement).dataset.gut = String(i < gut))));
      if (gut === zeilen.length) {
        geschafft();
      } else {
        meldung.textContent = gut ? `Bis Zeile ${gut} passt es. Was muss danach kommen?` : 'Womit muss das Programm anfangen? Die erste Zeile passt noch nicht.';
      }
    }
  };
}

/** offen: So viele Zeilen der Tabelle sind schon aufgelöst. */
export function werte(t: ITabelle, offen: number, stand: string[] | undefined, merken: (stand: string[]) => void, geschafft: () => void): IUebung {
  const meldung = rueckmeldung();
  const felder: { feld: HTMLInputElement; soll: string }[] = [];
  const eingabe = stand?.length === t.zeilen.length * t.namen.length ? [...stand] : Array<string>(t.zeilen.length * t.namen.length).fill('');
  const kopf = (text: string | Node, scope: string) => {
    const th = el('th', '', text);
    th.scope = scope;
    return th;
  };
  const tabelle = el('table', 'binf-uebung-werte',
    el('thead', '', el('tr', '', kopf('Nach', 'col'), ...t.namen.map(n => kopf(el('code', '', n), 'col')))),
    el('tbody', '', ...t.zeilen.map((z, i) => {
      const zeile = el('tr', i === offen - 1 ? 'binf-jetzt' : '', kopf(`Zeile ${z.zeile}`, 'row'), ...z.werte.map((soll, j) => {
        const nr = i * t.namen.length + j;
        if (soll === LEER) {
          const leer = el('td', 'binf-leer', LEER);
          leer.title = 'Diese Variable gibt es hier nicht.';
          return leer;
        }
        if (i < offen) {
          const zelle = el('td', '', el('code', '', soll));
          if (eingabe[nr]) {
            zelle.dataset.gut = String(gleich(eingabe[nr], soll));
          }
          return zelle;
        }
        const feld = el('input');
        feld.type = 'text';
        feld.autocomplete = 'off';
        feld.spellcheck = false;
        feld.autocapitalize = 'off';
        feld.setAttribute('aria-label', `${t.namen[j]} nach Zeile ${z.zeile}`);
        feld.value = eingabe[nr];
        feld.setAttribute('value', eingabe[nr]);
        feld.addEventListener('input', () => {
          eingabe[nr] = feld.value;
          // Das Attribut ändert sich mit, sonst merkt das Fenster auf dem Beamer nichts.
          feld.setAttribute('value', feld.value);
          delete feld.dataset.gut;
          meldung.textContent = '';
          merken([...eingabe]);
        });
        feld.addEventListener('keydown', e => {
          if (e.key === 'Enter') {
            (felder[felder.findIndex(f => f.feld === feld) + 1]?.feld ?? feld).focus();
          }
        });
        felder.push({ feld, soll });
        return el('td', '', feld);
      }));
      return zeile;
    })));
  return {
    knoten: el('div', 'binf-uebung', el('div', 'binf-uebung-rollen', tabelle), meldung),
    pruefen: offen >= t.zeilen.length ? undefined : () => {
      const gut = felder.filter(({ feld, soll }) => {
        const stimmt = gleich(feld.value, soll);
        feld.value.trim() ? (feld.dataset.gut = String(stimmt)) : delete feld.dataset.gut;
        return stimmt;
      }).length;
      const komma = felder.some(({ feld, soll }) => !gleich(feld.value, soll) && gleich(feld.value.replace(',', '.'), soll));
      meldung.textContent = gut === felder.length ? 'Geschafft. Alle Werte stimmen.'
        : komma ? 'Kommazahlen schreibt Python mit Punkt.' : `${gut} von ${felder.length} Werten stimmen.`;
      if (gut === felder.length) {
        geschafft();
      }
    }
  };
}

export function fehlerzeile(zeilen: string[], richtig: number, gewaehlt: number, aufgeloest: boolean, waehlen: (zeile: number) => void): IUebung {
  const meldung = rueckmeldung();
  const gruppe = el('div', 'binf-lektion-auswahl', ...zeilen.flatMap((text, i) => {
    if (!text.trim()) {
      return [];
    }
    const nr = i + 1;
    const k = knopf(`Zeile ${nr}`, () => waehlen(nr), '', text.trim());
    k.setAttribute('aria-pressed', String(gewaehlt === nr));
    k.disabled = aufgeloest;
    if (nr === richtig && (aufgeloest || gewaehlt === nr)) {
      k.dataset.richtig = 'true';
      k.append(' ✓');
    }
    return [k];
  }));
  gruppe.setAttribute('role', 'group');
  gruppe.setAttribute('aria-label', 'Zeilen');
  if (gewaehlt || aufgeloest) {
    meldung.append(...satz(aufgeloest || gewaehlt === richtig ? `${gewaehlt === richtig ? 'Genau, der' : 'Der'} Fehler steckt in **Zeile ${richtig}**.`
      : `In Zeile ${gewaehlt} steckt er nicht. Führ den Code aus und vergleich die Ausgabe mit dem, was herauskommen soll.`).childNodes);
  }
  return { knoten: el('div', 'binf-uebung', gruppe, meldung) };
}
