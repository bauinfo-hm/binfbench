/** Ergebnis einer Fahrt unter der Zelle. Es bleibt mit dem Notebook gespeichert und lässt sich jederzeit noch einmal ansehen. */
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import { Widget } from '@lumino/widgets';

import { el, knopf, symbol } from './bau';
import { Bild } from './bild';
import { deutsch, type IErgebnis, type IFahrt, istErgebnis, MIME } from './fahrt';

export interface IZuschauer {
  /** frisch: gerade gerechnet und nicht nur beim Öffnen des Notebooks wieder angezeigt */
  gerechnet(ergebnis: IErgebnis): void;
  ansehen(ergebnis: IErgebnis, nr: number): void;
}

const urteil = (f: IFahrt, ja = 'Bestanden', nein = 'Noch nicht bestanden') => el('strong', `binf-f-urteil ${f.bestanden ? 'binf-ja' : 'binf-nein'}`, symbol(f.bestanden ? 'richtig' : 'weiter'), f.bestanden ? ja : nein);

function liste(f: IFahrt): HTMLElement {
  const ul = el('ul', 'binf-f-punkte');
  for (const [text, ok] of f.punkte ?? []) {
    ul.append(el('li', ok ? 'binf-ja' : ok === false ? 'binf-nein' : 'binf-offen', symbol(ok ? 'richtig' : ok === false ? 'beenden' : 'uhr'),
      el('span', '', el('span', 'binf-f-vorlesen', ok ? 'Erfüllt: ' : ok === false ? 'Nicht erfüllt: ' : 'Offen: '), text)));
  }
  return ul;
}

function herunterladen(name: string, inhalt: string): void {
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([inhalt], { type: 'text/x-python' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

function karte(e: IErgebnis, zuschauer: IZuschauer): HTMLElement {
  const [f] = e.fahrten;
  const node = el('div', 'binf-fahrt');
  if (e.art === 'strecke') {
    node.append(el('p', '', e.text ?? f.name), knopf('strecke', 'Im Parcours ansehen', () => zuschauer.ansehen(e, 0)));
    return node;
  }
  if (e.art === 'test') {
    const gut = e.fahrten.filter(x => x.bestanden).length;
    const tabelle = el('table', '', el('thead', '', el('tr', '', ...['Strecke', 'Ergebnis', 'Runde', 'Was noch fehlt', ''].map(t => el('th', '', t)))));
    const inhalt = el('tbody');
    e.fahrten.forEach((x, nr) => {
      const grund = x.bestanden ? '' : (x.punkte ?? []).filter(([, ok]) => ok === false).map(([t]) => t).join('. ') || x.ende;
      inhalt.append(el('tr', '', el('td', '', x.name), el('td', '', urteil(x, 'Geschafft', 'Noch offen')), el('td', '', `${x.weit} %`), el('td', '', grund),
        el('td', '', knopf('ausfuehren', 'Ansehen', () => zuschauer.ansehen(e, nr), `${x.name} im Parcours abspielen`))));
    });
    tabelle.append(inhalt);
    node.append(el('p', 'binf-f-kopf', el('strong', '', `${gut} von ${e.fahrten.length} Strecken geschafft`)), el('div', 'binf-f-rollen', tabelle),
      el('p', '', gut < e.fahrten.length ? 'Jede geschaffte Strecke zählt. Versuch, so viele wie möglich zu schaffen, alle müssen es nicht sein.' : 'Dein Programm schafft alle diese Strecken.'));
    return node;
  }
  const bild = new Bild(f);
  bild.stelle(f.bilder.x.length - 1);
  const rechts = el('div', '', el('p', 'binf-f-kopf', el('span', '', `${f.name}, ${deutsch(f.sekunden ?? 0)} s Fahrzeit`), f.punkte?.length ? urteil(f) : ''), f.punkte?.length ? liste(f) : '');
  if (f.ende) {
    rechts.append(el('p', 'binf-f-ende', f.ende));
  }
  const knoepfe = el('p', 'binf-f-knoepfe', knopf('ausfuehren', 'Fahrt ansehen', () => zuschauer.ansehen(e, 0), 'Spielt die Fahrt im Fenster „Parcours“ ab'));
  if (e.art === 'abgabe' && e.code) {
    const { datei = 'controller.py', code } = e;
    knoepfe.prepend(knopf('sichern', `${datei} herunterladen`, () => herunterladen(datei, code)));
    rechts.prepend(el('p', '', el('strong', '', `${datei} ist fertig. `), 'Genau diese Datei ist gerade gefahren. Lade sie herunter und gib sie in Moodle ab.'));
  }
  rechts.append(knoepfe);
  node.append(el('div', 'binf-f-bild', bild.node as unknown as Node), rechts);
  return node;
}

class Karte extends Widget implements IRenderMime.IRenderer {
  constructor(private zuschauer: IZuschauer) {
    super();
  }
  async renderModel(model: IRenderMime.IMimeModel): Promise<void> {
    const daten = model.data[MIME] as unknown;
    if (!istErgebnis(daten)) {
      this.node.textContent = String(model.data['text/plain'] ?? 'Diese Fahrt lässt sich nicht anzeigen.');
      return;
    }
    this.node.replaceChildren(karte(daten, this.zuschauer));
    this.zuschauer.gerechnet(daten);
  }
}

export const karten = (zuschauer: IZuschauer): IRenderMime.IRendererFactory => ({
  safe: true,
  mimeTypes: [MIME],
  defaultRank: 1,
  createRenderer: () => new Karte(zuschauer)
});
