/** Bausteine der Oberfläche. Was es in der Programmierumgebung schon gibt, kommt von dort. */
import { bildknopf, el, knopf, satz, symbol } from '../../extensions/lektion/src/bau.ts';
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
  grundriss: '<path d="M3 4h18v16H3zM3 12h7M14 12h7M12 4v4"/>',
  laengs: '<path d="M3 11l9-7 9 7v9H3z"/><path fill="currentColor" d="M3 17h18v3H3z"/>',
  quer: '<path d="M6 20V9l6-5 6 5v11zM6 14h12"/>',
  seitewechseln: '<path d="M12 3v18M8 8l-4 4 4 4M16 8l4 4-4 4"/>',
  zeichnung: '<path d="M5 3h10l4 4v14H5zM15 3v4h4M8 12h8v6H8zM12 12v6"/>',
  ziehen: '<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4"/>',
  spalten: '<path d="M4 4h16v16H4zM9.500 4v16M15 4v16"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  euro: '<path d="M18 6a7 7 0 1 0 0 12M3 10.500h10M3 14h9"/>',
  worte: '<path d="M4 7V5h10v2M9 5v12M7 17h4M14 12v-1.500h6V12M17 10.500V17M15.500 17h3"/>',
  auf: '<path d="M6 15l6-6 6 6"/>',
  ab: '<path d="M6 9l6 6 6-6"/>',
  senden: '<path d="M4 12L20 4l-5 16-3.500-6.500zM11.500 13.500L20 4"/>',
  stift: '<path d="M4 20l1-5L16 4l4 4L9 19zM13.500 6.500l4 4"/>',
  frage: '<circle cx="12" cy="12" r="9"/><path d="M9.300 9.500a2.700 2.700 0 1 1 3.800 2.500c-.8.400-1.100.9-1.100 1.700M12 16.500v.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.500v.01"/>',
  aufgabe: '<path d="M4 4h16v16H4zM8 12l3 3 5-6"/>',
  kreis: '<circle cx="12" cy="12" r="8"/>',
  halb: '<circle cx="12" cy="12" r="8"/><path fill="currentColor" d="M12 4a8 8 0 0 1 0 16z"/>',
  ids: '<path d="M5 3h10l4 4v14H5zM15 3v4h4M8 13l2 2 4-5M8 18h8"/>',
  vergleich: '<path d="M3 8h9v9H3z"/><path stroke-dasharray="3 2" d="M12 5h9v9h-6"/><path d="M15 21h6v-4M21 21l-5-4"/>',
  programm: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 4.500l-3 15"/>',
  link: '<path d="M10 14l4-4M9 8l3-3a4.200 4.200 0 0 1 6 6l-3 3M15 16l-3 3a4.200 4.200 0 0 1-6-6l3-3"/>',
  schluessel: '<circle cx="8" cy="15.500" r="4.500"/><path d="M11.500 12L20 3.500M16.500 7l3 3M13.500 10l2 2"/>',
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
/** Nur das Symbol. Das Wort bleibt für Screenreader da und steht im Tooltip. Mit „Beschriftungen“ wird es sichtbar. */
export function bildtaste(zeichen: string, wort: string, tun: () => unknown, hilfe = '', klasse = ''): HTMLButtonElement {
  const k = taste(zeichen, wort, tun, hilfe ? `${wort}\n${hilfe}` : wort, `nurbild ${klasse}`);
  return k;
}
/** Überschrift eines Bereichs: Erklärung hinter dem Fragezeichen, Aktionen als Symbole rechts */
export function kopfzeile(titel: string, hilfe: string, ...rechts: (Node | null)[]): HTMLElement {
  const text = satz(hilfe, 'hilfetext'), frage = hilfe ? bildknopf('frage', `Was ist ${titel}?`, () => {
    text.hidden = !text.hidden;
    frage!.setAttribute('aria-expanded', String(!text.hidden));
  }, hilfe.replaceAll('**', '')) : null;
  text.hidden = true;
  frage?.setAttribute('aria-expanded', 'false');
  return el('div', 'kopfzeile', el('h2', '', titel), ...(frage ? [frage] : []), el('span', 'dehnen'), ...rechts.filter(x => !!x), text);
}
/** Wie reihe(), aber mit Symbolen */
export function bildreihe<T extends string>(name: string, werte: [wert: T, zeichen: string, wort: string, hilfe?: string][], jetzt: T, tun: (wert: T) => void): HTMLElement {
  const r = el('div', 'reihe bilder', ...werte.map(([wert, zeichen, wort, hilfe]) => gedrueckt(bildtaste(zeichen, wort, () => {
    r.querySelectorAll('button').forEach((k, i) => gedrueckt(k, werte[i][0] === wert));
    tun(wert);
  }, hilfe), wert === jetzt)));
  r.setAttribute('role', 'group');
  r.setAttribute('aria-label', name);
  return r;
}

const BREITEN = 'binf-ifc-breiten';
const breiten = (() => {
  try {
    return JSON.parse(localStorage.getItem(BREITEN) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
})();
/**
 * Griff zwischen zwei Fenstern. Die Größe landet als CSS-Variable --<name> an der Seite und bleibt in diesem Browser gemerkt.
 * Mit der Tastatur gehen die Pfeiltasten, ein Doppelklick stellt die übliche Größe wieder her.
 */
export function griff(name: string, titel: string, quer: boolean, ueblich: number, grenzen: () => [number, number], /** 1: nach rechts oder unten wird es größer */ sinn: 1 | -1): HTMLElement {
  const g = el('div', `griff ${quer ? 'quer' : ''}`);
  g.dataset.fuer = name;
  const setzen = (x: number | null) => {
    const [von, bis] = grenzen(), w = Math.round(Math.max(von, Math.min(bis, x ?? ueblich)));
    document.documentElement.style.setProperty(`--${name}`, `${w}px`);
    g.setAttribute('aria-valuenow', String(w));
    g.setAttribute('aria-valuemin', String(von));
    g.setAttribute('aria-valuemax', String(Math.round(bis)));
    return w;
  };
  const merken = (w: number | null) => {
    w === null ? delete breiten[name] : (breiten[name] = w);
    localStorage.setItem(BREITEN, JSON.stringify(breiten));
  };
  let jetzt = setzen(breiten[name] ?? null);
  Object.assign(g, { tabIndex: 0 });
  g.setAttribute('role', 'separator');
  g.setAttribute('aria-orientation', quer ? 'horizontal' : 'vertical');
  g.setAttribute('aria-label', titel);
  g.dataset.tipp = 'Ziehen ändert die Größe\nDoppelklick stellt sie zurück';
  g.addEventListener('pointerdown', e => {
    if (e.button) {
      return;
    }
    e.preventDefault();
    g.setPointerCapture(e.pointerId);
    g.classList.add('zieht');
    const los = quer ? e.clientY : e.clientX, vorher = jetzt;
    const zug = (f: PointerEvent) => (jetzt = setzen(vorher + sinn * ((quer ? f.clientY : f.clientX) - los)));
    const ende = () => {
      g.classList.remove('zieht');
      g.removeEventListener('pointermove', zug);
      merken(jetzt);
    };
    g.addEventListener('pointermove', zug);
    g.addEventListener('lostpointercapture', ende, { once: true });
  });
  g.addEventListener('dblclick', () => {
    jetzt = setzen(null);
    merken(null);
  });
  g.addEventListener('keydown', e => {
    const weg = { [quer ? 'ArrowDown' : 'ArrowRight']: 24, [quer ? 'ArrowUp' : 'ArrowLeft']: -24 }[e.key];
    if (weg) {
      e.preventDefault();
      merken((jetzt = setzen(jetzt + sinn * weg)));
    }
  });
  // Ein kleineres Fenster darf nichts aus dem Bild schieben. Die gemerkte Größe bleibt.
  addEventListener('resize', () => (jetzt = setzen(breiten[name] ?? null)));
  return g;
}

/** Kleines Menü an einer Stelle des Bildschirms */
export function menue(x: number, y: number, eintraege: ([zeichen: string, wort: string, tun: () => unknown] | null)[]): void {
  document.querySelector('.menue')?.remove();
  const vorher = document.activeElement as HTMLElement | null, m = el('div', 'menue');
  const zu = () => {
    m.remove();
    removeEventListener('pointerdown', daneben, true);
    vorher?.focus({ preventScroll: true });
  }, daneben = (e: Event) => !m.contains(e.target as Node) && zu();
  m.setAttribute('role', 'menu');
  m.append(...eintraege.map(x => {
    if (!x) {
      return el('hr');
    }
    const k = taste(x[0], x[1], () => {
      zu();
      x[2]();
    });
    k.setAttribute('role', 'menuitem');
    return k;
  }));
  m.addEventListener('keydown', e => {
    const k = [...m.querySelectorAll('button')], i = k.indexOf(document.activeElement as HTMLButtonElement), n = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[e.key];
    if (n !== undefined) {
      e.preventDefault();
      k.at(n % k.length)!.focus();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      zu();
    }
  });
  document.body.append(m);
  m.style.left = `${Math.max(6, Math.min(x, innerWidth - m.offsetWidth - 6))}px`;
  m.style.top = `${Math.max(6, Math.min(y, innerHeight - m.offsetHeight - 6))}px`;
  m.querySelector('button')!.focus({ preventScroll: true });
  addEventListener('pointerdown', daneben, true);
}

/** Mit dem Finger gibt es kein Darüberfahren. Wer ein Symbol lange drückt, liest, was es tut, ohne es auszulösen. */
export function langdruck(): void {
  let uhr = 0, blase: HTMLElement | null = null;
  const weg = () => {
    clearTimeout(uhr);
    blase && setTimeout((b: HTMLElement) => b.remove(), 1200, blase);
    blase = null;
  };
  addEventListener('pointerdown', e => {
    const z = e.pointerType === 'touch' && (e.target as Element).closest?.<HTMLElement>('button[data-tipp]');
    if (!z) {
      return;
    }
    uhr = window.setTimeout(() => {
      blase = el('div', 'binf-tipp', z.dataset.tipp!);
      document.body.append(blase);
      const k = z.getBoundingClientRect(), b = blase.getBoundingClientRect();
      blase.style.left = `${Math.max(6, Math.min(innerWidth - b.width - 6, k.left + k.width / 2 - b.width / 2))}px`;
      blase.style.top = `${k.top > b.height + 12 ? k.top - b.height - 8 : k.bottom + 8}px`;
      const halt = (c: Event) => {
        c.preventDefault();
        c.stopPropagation();
      };
      addEventListener('click', halt, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', halt, { capture: true }), 2500);
    }, 450);
  });
  addEventListener('pointerup', weg);
  addEventListener('pointercancel', weg);
  addEventListener('contextmenu', e => blase && e.preventDefault());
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
