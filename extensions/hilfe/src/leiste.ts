import type { JupyterFrontEnd } from '@jupyterlab/application';
import type { INotebookTracker } from '@jupyterlab/notebook';
import { LabIcon } from '@jupyterlab/ui-components';
import { Widget } from '@lumino/widgets';

import { el, knopf } from './bau';
import { bereinigen, geraet } from './bericht';
import { type IBefund, type ISchritt, PRUEFUNGEN } from './pruefungen';
import { THEMEN } from './themen';

export const symbol = new LabIcon({
  name: 'binfbench:hilfe',
  svgstr:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" viewBox="0 0 24 24"><g class="jp-icon3" fill="#616161"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16z"/><path d="M12 6.500a3.700 3.700 0 0 0-3.700 3.500h2a1.700 1.700 0 1 1 2.500 1.500c-1.100.6-1.800 1.300-1.800 2.700h2c0-.6.300-.8.900-1.200A3.600 3.600 0 0 0 12 6.500zM11 15.500h2v2h-2z"/></g></svg>'
});

const ZEICHEN: Record<IBefund['stand'], [string, string]> = {
  gut: ['✓', 'In Ordnung: '], problem: ['!', 'Problem: '], hinweis: ['i', 'Hinweis: ']
};

/** Seitenleiste, die nach dem Problem fragt, selbst prüft und dann einen Schritt nach dem anderen zeigt. */
export class Leiste extends Widget {
  /** Zählt mit, damit eine verlassene Prüfung nichts mehr in die Anzeige schreibt. */
  private lauf = 0;

  constructor(private app: JupyterFrontEnd, private notebooks: INotebookTracker) {
    super();
    this.id = 'binf-hilfe';
    this.title.icon = symbol;
    this.title.caption = 'Hilfe bei Problemen';
    this.auswahl();
  }

  auswahl(meldung = ''): void {
    this.lauf++;
    const liste = el('ul', 'binf-hilfe-themen');
    for (const [id, { frage, braucht }] of Object.entries(THEMEN)) {
      if (!braucht || this.app.commands.hasCommand(braucht)) {
        liste.append(el('li', '', '', knopf(frage, () => this.thema(id, meldung))));
      }
    }
    this.node.replaceChildren(
      this.kopf('Was klappt gerade nicht?'),
      ...this.zitat(meldung),
      el('p', '', 'Wähl aus, was am besten passt. Die BINF Bench prüft dann selbst, woran es liegen kann, und führt dich Schritt für Schritt.'),
      liste,
      el('p', 'binf-hilfe-klein', 'Bei Fehlern in deinem Python-Code steht die Erklärung direkt unter der Zelle.'),
      knopf('Fehlersuche ausschalten', () => this.app.commands.execute('binfbench:fehlersuche-schalter'), 'binf-hilfe-leise')
    );
  }

  async thema(id: string, meldung = ''): Promise<void> {
    const thema = THEMEN[id];
    if (!thema) {
      return this.auswahl(meldung);
    }
    const lauf = ++this.lauf;
    const pruefliste = el('ul', 'binf-hilfe-befunde');
    const weiter = el('section', 'binf-hilfe-weiter');
    weiter.setAttribute('aria-live', 'polite');
    this.node.replaceChildren(
      this.kopf(thema.frage, () => this.auswahl()),
      ...this.zitat(meldung),
      el('h3', '', 'Das habe ich geprüft'),
      pruefliste,
      weiter
    );
    const umfeld = { app: this.app, notebooks: this.notebooks, meldung };
    const befunde = await Promise.all(
      thema.pruefungen.map(async p => {
        const { name, laufen } = PRUEFUNGEN[p];
        const zeile = el('li', '', `${name} wird geprüft …`);
        pruefliste.append(zeile);
        const befund = await laufen(umfeld).catch((fehler): IBefund => {
          console.warn(name, fehler);
          return { stand: 'hinweis', text: `${name}: Das ließ sich nicht prüfen.` };
        });
        const [zeichen, wort] = ZEICHEN[befund.stand];
        const bild = el('span', 'binf-hilfe-zeichen', zeichen);
        bild.setAttribute('aria-hidden', 'true');
        zeile.dataset.stand = befund.stand;
        zeile.replaceChildren(bild, el('span', '', '', el('span', 'binf-hilfe-stumm', wort), befund.text));
        return { name, ...befund };
      })
    );
    if (lauf !== this.lauf) {
      return;
    }
    // Ohne Internet ist jeder andere Server auch weg. Dann zählt nur das.
    const offline = befunde.find(b => b.name === PRUEFUNGEN.netz.name && b.stand === 'problem');
    const quellen = offline ? [offline] : [...befunde].sort((a, b) => Number(b.stand === 'problem') - Number(a.stand === 'problem'));
    const schritte = [...quellen.flatMap(b => b.schritte ?? []), ...(offline ? [] : thema.schritte)].filter(
      (s, i, alle) => alle.findIndex(t => t.text === s.text) === i && (!s.knopf || this.geht(s.knopf.befehl))
    );
    const bericht = [
      `Problem: ${thema.frage}`,
      meldung && `Meldung: ${bereinigen(meldung)}`,
      ...befunde.map(b => `${b.name}: ${b.text}`),
      `Gerät: ${geraet(navigator.userAgent)}`,
      `Zeit: ${new Date().toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}`
    ].filter(Boolean).join('\n');
    const nochmal = () => this.thema(id, meldung);
    this.schritt(weiter, schritte, 0, befunde.some(b => b.stand === 'problem'), nochmal, bericht);
  }

  private geht(befehl: string): boolean {
    return this.app.commands.hasCommand(befehl) && this.app.commands.isVisible(befehl);
  }

  private schritt(ort: HTMLElement, schritte: ISchritt[], nr: number, gefunden: boolean, nochmal: () => unknown, bericht: string): void {
    if (nr >= schritte.length) {
      return this.weitergeben(ort, bericht, nochmal);
    }
    const { text, liste = [], knopf: tun, links = [] } = schritte[nr];
    const kasten = el('div', 'binf-hilfe-schritt', '', el('strong', '', `Schritt ${nr + 1} von ${schritte.length}`), el('p', '', text));
    if (liste.length) {
      kasten.append(el('ol', '', '', ...liste.map(zeile => el('li', '', zeile))));
    }
    if (tun) {
      kasten.append(knopf(tun.text, () => this.app.commands.execute(tun.befehl), 'binf-hilfe-haupt'));
    }
    for (const { text: wort, url } of links) {
      const a = el('a', '', wort);
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener';
      kasten.append(a);
    }
    const weiter = knopf(nr + 1 < schritte.length ? 'Hilft nicht, nächster Schritt' : 'Hilft auch nicht', () => {
      this.schritt(ort, schritte, nr + 1, gefunden, nochmal, bericht);
      ort.querySelector<HTMLElement>('h3')?.focus();
    });
    const titel = el('h3', '', nr ? 'Weiter geht es so' : gefunden ? 'Das kannst du tun' : 'Kein Fehler gefunden. Geh das der Reihe nach durch');
    titel.tabIndex = -1;
    ort.replaceChildren(
      titel, kasten,
      el('div', 'binf-hilfe-antwort', '', knopf('Es klappt wieder', () => this.geschafft(ort)), weiter),
      knopf('Noch einmal prüfen', nochmal, 'binf-hilfe-leise')
    );
  }

  private geschafft(ort: HTMLElement): void {
    const titel = el('h3', '', 'Gut, dann kann es weitergehen.');
    titel.tabIndex = -1;
    ort.replaceChildren(titel, knopf('Hilfe schließen', () => this.schliessen(), 'binf-hilfe-haupt'));
    titel.focus();
  }

  private weitergeben(ort: HTMLElement, bericht: string, nochmal: () => unknown): void {
    const titel = el('h3', '', 'Hol dir Hilfe im Kurs');
    titel.tabIndex = -1;
    const feld = el('textarea');
    feld.rows = 9;
    feld.value = bericht;
    feld.setAttribute('aria-label', 'Angaben zum Problem');
    const stand = el('span', 'binf-hilfe-klein');
    stand.setAttribute('role', 'status');
    ort.replaceChildren(
      titel,
      el('p', '', 'Diese Angaben helfen anderen, dein Problem zu verstehen. Lies sie durch, ergänze, was du gerade tun wolltest, und schick sie selbst, zum Beispiel ins Forum in Moodle.'),
      feld,
      knopf('Angaben kopieren', async () => {
        try {
          await navigator.clipboard.writeText(feld.value);
          stand.textContent = 'Kopiert.';
        } catch {
          feld.select();
          stand.textContent = 'Markiert. Kopiere mit Strg+C oder Cmd+C.';
        }
      }, 'binf-hilfe-haupt'),
      stand,
      el('p', 'binf-hilfe-klein', 'Hier wird nichts von selbst verschickt. Schlüssel, Kennungen und Dateinamen, die in der Meldung standen, sind so weit wie möglich entfernt.'),
      knopf('Noch einmal prüfen', nochmal, 'binf-hilfe-leise')
    );
  }

  private schliessen(): void {
    (this.app.shell as unknown as { collapseRight?(): void }).collapseRight?.();
  }

  private kopf(text: string, zurueck?: () => void): HTMLElement {
    const zu = knopf('Schließen', () => this.schliessen(), 'binf-hilfe-leise');
    return el('header', '', '', el('div', '', '', ...(zurueck ? [knopf('Zurück', zurueck, 'binf-hilfe-leise')] : [el('span', 'binf-hilfe-klein', 'Hilfe')]), zu), el('h2', '', text));
  }

  private zitat(meldung: string): HTMLElement[] {
    return meldung ? [el('blockquote', '', meldung.length > 300 ? `${meldung.slice(0, 300)} …` : meldung)] : [];
  }
}
