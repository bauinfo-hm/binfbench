/** Bausteine der Oberfläche. Was es in der Programmierumgebung schon gibt, kommt von dort. */
import { el, knopf, symbol } from '../../extensions/lektion/src/bau.ts';
import { symboleBereitstellen } from '../../extension/src/symbole.ts';

export { bildknopf, el, knopf, satz, symbol, tooltips } from '../../extensions/lektion/src/bau.ts';

/** Piktogramme, die nur hier vorkommen. Die übrigen stehen in extension/src/symbole.ts. */
const FORMEN = {
  links: '<path d="M20 12H5M11 6l-6 6 6 6"/>',
  durchsicht: '<path stroke-dasharray="3 2.500" d="M3 3h18v18H3z"/><circle cx="12" cy="12" r="4" fill="currentColor"/>',
  aufbau: '<path d="M4 3h7v5H4zM13 10h7v5h-7zM13 17h7v4h-7zM7 8v11h6M7 12.500h6"/>',
  pruefen: '<path d="M4 6l2 2 3-4M4 13l2 2 3-4M4 20l2 2 3-4M12 6h9M12 13h9M12 20h9"/>',
  auge: '<path d="M2 12q4.500-7 10-7t10 7q-4.500 7-10 7T2 12z"/><circle cx="12" cy="12" r="3"/>',
  augezu: '<path d="M2 12q4.500-7 10-7t10 7q-4.500 7-10 7T2 12zM4 21L20 3"/>',
  nurdas: '<path fill="currentColor" d="M8 8h8v8H8z"/><path stroke-dasharray="3 2.500" d="M3 3h18v18H3z"/>',
  ganz: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>',
  lupe: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="M15.500 15.500L21 21M7.500 10.500h6M10.500 7.500v6"/>',
  suche: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="M15.500 15.500L21 21"/>',
  schnitt: '<path d="M4 9l8-5 8 5v10H4z"/><path stroke-dasharray="3 2" d="M1 14h22"/>',
  messen: '<path d="M2 16L16 2l6 6L8 22zM6 12l2.500 2.500M10 8l2.500 2.500M14 4l2.500 2.500"/>',
  farbe: '<path d="M12 3a9 9 0 1 0 0 18c2 0 2-1.500 1.300-2.500-.8-1.300 0-3 1.700-3h2.500A3.500 3.500 0 0 0 21 12c0-5-4-9-9-9z"/><path stroke-width="3" stroke-linecap="round" d="M7.500 12h.01M10 7.500h.01M15 7.500h.01"/>',
  kopieren: '<path d="M8 8h12v12H8zM16 8V4H4v12h4"/>',
  kollision: '<path d="M3 3h11v11H3z"/><path d="M10 10h11v11H10z"/>',
  link: '<path d="M10 14l4-4M9 8l3-3a4.200 4.200 0 0 1 6 6l-3 3M15 16l-3 3a4.200 4.200 0 0 1-6-6l3-3"/>',
  haus: '<path d="M3 12l9-8 9 8M6 10v10h12V10M10 20v-6h4v6"/>',
  kamera: '<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/>'
};

export function einrichten(): void {
  symboleBereitstellen();
  const halter = el('div');
  halter.hidden = true;
  halter.innerHTML = `<svg>${Object.entries(FORMEN).map(([name, form]) => `<symbol id="binf-symbol-${name}" viewBox="0 0 24 24">${form}</symbol>`).join('')}</svg>`;
  document.body.append(halter);
}

/** Knopf mit Symbol und Wort */
export function taste(zeichen: string, wort: string, tun: () => unknown, hilfe = '', klasse = ''): HTMLButtonElement {
  const k = knopf('', tun, `taste ${klasse}`);
  k.append(symbol(zeichen), el('span', '', wort));
  k.removeAttribute('title');
  if (hilfe) {
    k.dataset.tipp = hilfe;
  }
  return k;
}
/** Schalter: Der Zustand steht auch für Screenreader dran. */
export const gedrueckt = <T extends HTMLElement>(k: T, an: boolean): T => {
  k.setAttribute('aria-pressed', String(an));
  return k;
};

/** Auswahl aus wenigen Möglichkeiten nebeneinander */
export function reihe<T extends string>(name: string, werte: [T, string][], jetzt: T, tun: (wert: T) => void): HTMLElement {
  const r = el('div', 'reihe', ...werte.map(([wert, wort]) => gedrueckt(knopf(wort, () => {
    r.querySelectorAll('button').forEach((k, i) => gedrueckt(k, werte[i][0] === wert));
    tun(wert);
  }), wert === jetzt)));
  r.setAttribute('role', 'group');
  r.setAttribute('aria-label', name);
  return r;
}

export function dateiWaehlen(endungen: string, mehrere: boolean): Promise<File[]> {
  return new Promise(fertig => {
    const e = el('input');
    Object.assign(e, { type: 'file', accept: endungen, multiple: mehrere });
    e.onchange = () => fertig([...(e.files ?? [])]);
    e.oncancel = () => fertig([]);
    e.click();
  });
}

export function speichern(name: string, daten: Blob): void {
  const a = el('a');
  a.href = URL.createObjectURL(daten);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20_000);
}

const meldungen = el('div', 'meldungen');
meldungen.setAttribute('role', 'status');
/** Kurze Meldung unten, geht von selbst wieder weg */
export function hinweis(text: string, dauer = 6000): void {
  if (!meldungen.isConnected) {
    document.body.append(meldungen);
  }
  const m: HTMLElement = el('div', '', text, knopf('Schließen', () => m.remove()));
  meldungen.replaceChildren(...[...meldungen.children].slice(-1), m);
  setTimeout(() => m.remove(), dauer);
}

/** Fenster mit einer Frage. Gibt den Text des Felds zurück, ohne Feld einen leeren Text, beim Abbrechen null. */
export function fragen(titel: string, inhalt: (Node | string)[], ja: string, feld?: HTMLInputElement | HTMLTextAreaElement, nein = 'Abbrechen'): Promise<string | null> {
  return new Promise(fertig => {
    const d = el('dialog', 'fenster');
    const ok = el('button', 'haupt', ja);
    const form = el('form', '', el('h2', '', titel), ...inhalt.map(x => (typeof x === 'string' ? el('p', '', x) : x)), el('div', 'leiste', ok, ...(nein ? [knopf(nein, () => d.close())] : [])));
    let antwort: string | null = null;
    form.addEventListener('submit', e => {
      e.preventDefault();
      antwort = feld?.value ?? '';
      d.close();
    });
    d.append(form);
    d.addEventListener('close', () => {
      d.remove();
      fertig(antwort);
    });
    document.body.append(d);
    d.showModal();
    (feld ?? ok).focus();
  });
}

/** Alles an einem Stück für Listen mit sehr vielen Einträgen: erst einige, der Rest auf Wunsch */
export function portionsweise(halter: HTMLElement, anzahl: number, bauen: (i: number) => HTMLElement, portion = 200): void {
  let da = 0;
  const mehr = () => {
    const bis = Math.min(anzahl, da + portion);
    const teil = document.createDocumentFragment();
    while (da < bis) {
      teil.append(bauen(da++));
    }
    if (da < anzahl) {
      const k = knopf(`Weitere anzeigen (noch ${(anzahl - da).toLocaleString('de-DE')})`, () => {
        k.remove();
        mehr();
      }, 'mehr');
      teil.append(k);
    }
    halter.append(teil);
  };
  mehr();
}
