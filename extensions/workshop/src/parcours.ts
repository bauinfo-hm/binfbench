/** Das Fenster „Parcours“: Strecke, Rover, Messwerte und die Ausgaben des Programms, zum Abspielen und Zurückspulen. */
import { Widget } from '@lumino/widgets';

import { el, knopf, symbol } from './bau';
import { Bild } from './bild';
import { anhaengen, type Bilder, deutsch, type IErgebnis, type IFahrt, type IWelt, leereBilder, standBei } from './fahrt';
import type { Roboter } from './roboter';

const TEMPO = [1, 2, 4, 8];
const ZEILEN = 200;

export class Parcours extends Widget {
  private fahrten: IFahrt[] = [];
  private nr = 0;
  private bild: Bild | null = null;
  private stelle = 0;
  private tempo = 2;
  private laeuft = 0;
  private live: IFahrt | null = null;
  private zeilen = -1;

  private kopf = el('div', 'binf-p-kopf');
  private wahl = el('select');
  private name = el('strong');
  private stand = el('span', 'binf-p-stand');
  private nummer = el('form', 'binf-p-nummer');
  private aendern = knopf('notiz', 'Deine Strecke ändern', () => this.nummerFragen(true), 'Eine andere Matrikelnummer eintragen');
  private flaeche = el('div', 'binf-p-flaeche', el('p', 'binf-p-leer', 'Python startet, gleich siehst du hier deine Strecke.'));
  private los = knopf('ausfuehren', 'Abspielen', () => (this.laeuft ? this.halten() : this.abspielen()));
  private anfang = knopf('neustart', 'Von vorn', () => this.abspielen(0));
  private regler = el('input');
  private zeit = el('span', 'binf-p-zeit', '0,0 s');
  private schneller = knopf('schnell', '2-fach', () => this.tempoWeiter(), 'Wie schnell die Fahrt abgespielt wird');
  private werte = el('dl', 'binf-p-werte');
  private ausgaben = el('ol', 'binf-p-ausgaben');
  private bedienung: HTMLElement;

  /** Trägt die Matrikelnummer ein und zeigt danach die Strecke dazu. */
  constructor(private nummerMerken: (nummer: string) => Promise<void>, private roboter: Roboter) {
    super();
    this.id = 'binf-parcours';
    this.addClass('binf-parcours');
    this.title.label = 'Parcours';
    this.title.closable = true;
    this.wahl.setAttribute('aria-label', 'Welche Fahrt?');
    this.wahl.addEventListener('change', () => this.waehlen(Number(this.wahl.value), true));
    this.regler.type = 'range';
    this.regler.min = '0';
    this.regler.step = '0.1';
    this.regler.setAttribute('aria-label', 'Stelle der Fahrt');
    this.regler.addEventListener('input', () => {
      this.halten();
      this.setzen(Number(this.regler.value));
    });
    this.ausgaben.setAttribute('aria-label', 'Ausgaben deines Programms');
    this.ausgaben.addEventListener('click', e => {
      const ab = (e.target as HTMLElement).closest('button')?.dataset.ab;
      if (ab) {
        this.halten();
        this.setzen(Number(ab));
      }
    });
    this.kopf.append(this.name, this.wahl, this.stand, this.aendern);
    this.bedienung = el('div', 'binf-p-bedienung', this.los, this.anfang, this.regler, this.zeit, this.schneller);
    this.node.append(this.roboter.node, this.nummer, this.kopf, this.flaeche, this.bedienung, this.werte, this.ausgaben);
    this.wahl.hidden = this.bedienung.hidden = this.nummer.hidden = this.aendern.hidden = this.werte.hidden = this.ausgaben.hidden = true;
    this.formular();
  }

  get leer(): boolean {
    return !this.fahrten.length && !this.live;
  }

  /** Läuft gerade eine Rechnung im Notebook? */
  get rechnet(): boolean {
    return !!this.live;
  }

  hinweis(text: string): void {
    if (this.leer) {
      this.flaeche.replaceChildren(el('p', 'binf-p-leer', text));
    }
  }

  // ---- Matrikelnummer -----------------------------------------------------------------------
  private formular(): void {
    const feld = el('input');
    feld.id = 'binf-p-nummer';
    feld.inputMode = 'numeric';
    feld.autocomplete = 'off';
    feld.maxLength = 12;
    const beschriftung = el('label', '', 'Deine Matrikelnummer');
    beschriftung.htmlFor = feld.id;
    const ok = el('button', 'binf-haupt', 'Strecke holen');
    const spaeter = el('button', '', 'Später');
    spaeter.type = 'button';
    spaeter.addEventListener('click', () => (this.nummer.hidden = true));
    const text = el('p', '', 'Jede Nummer ergibt eine eigene Strecke mit eigenen Hindernissen und einem etwas anderen Rover. Sie bleibt auf diesem Gerät. Bis dahin fährst du auf Strecke 42.');
    this.nummer.append(beschriftung, el('div', '', feld, ok, spaeter), text);
    this.nummer.addEventListener('submit', async e => {
      e.preventDefault();
      const nummer = feld.value.replace(/\D/g, '');
      if (!nummer) {
        feld.focus();
        return;
      }
      feld.value = ''; // soll auf keinem Bildschirmfoto landen
      this.nummer.hidden = true;
      this.aendern.hidden = false;
      await this.nummerMerken(nummer);
    });
  }

  nummerFragen(fokus = false): void {
    this.nummer.hidden = false;
    if (fokus) {
      this.nummer.querySelector('input')!.focus();
    }
  }

  nummerBekannt(ja: boolean): void {
    this.aendern.hidden = !ja;
    this.nummer.hidden = ja;
  }

  // ---- Während der Rechnung -------------------------------------------------------------------
  start(name: string, welt: IWelt, nr: number, von: number): void {
    this.halten();
    this.live = { name, welt, bilder: leereBilder(), ausgaben: [], ende: '' };
    this.bild = null;
    this.name.textContent = von > 1 ? `${name} (${nr} von ${von})` : name;
    this.name.hidden = false;
    this.wahl.hidden = this.bedienung.hidden = this.ausgaben.hidden = true;
    this.stand.textContent = 'wird berechnet …';
  }

  dazu(bilder: Bilder): void {
    if (!this.live || !bilder.x.length) {
      return;
    }
    anhaengen(this.live.bilder, bilder);
    if (!this.bild) {
      this.bild = new Bild(this.live);
      this.flaeche.replaceChildren(this.bild.node as unknown as Node);
    }
    const ende = this.live.bilder.x.length - 1;
    this.bild.stelle(ende);
    this.messwerte(this.live, ende);
    this.stand.textContent = ende ? `wird berechnet … ${deutsch(ende * this.live.welt.takt, 0)} s` : '';
  }

  abgebrochen(): void {
    this.live = null;
    this.stand.textContent = '';
  }

  // ---- Ergebnis ---------------------------------------------------------------------------------
  zeigen(e: IErgebnis, nr: number, abspielen: boolean): void {
    this.live = null;
    this.halten();
    this.fahrten = e.fahrten;
    this.wahl.replaceChildren(...e.fahrten.map((f, i) => new Option(`${f.name}: ${f.bestanden ? 'bestanden' : `${f.weit} %`}`, String(i))));
    this.wahl.hidden = e.fahrten.length < 2;
    this.name.hidden = !this.wahl.hidden;
    this.waehlen(nr, abspielen);
  }

  private get fahrt(): IFahrt {
    return this.fahrten[this.nr];
  }

  private waehlen(nr: number, abspielen: boolean): void {
    this.halten();
    this.nr = nr;
    const f = this.fahrt;
    const gefahren = f.bilder.x.length > 1;
    this.wahl.value = String(nr);
    this.name.textContent = f.name;
    this.stand.textContent = f.bestanden ? 'Bestanden' : '';
    this.bild = new Bild(f);
    this.flaeche.replaceChildren(this.bild.node as unknown as Node);
    this.regler.max = String(f.bilder.x.length - 1);
    this.bedienung.hidden = !gefahren;
    this.ausgaben.hidden = !f.ausgaben.length;
    this.zeilen = -1;
    // Wer weniger Bewegung eingestellt hat, sieht gleich das Ende und spielt selbst ab.
    if (!gefahren || !abspielen || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.setzen(gefahren ? f.bilder.x.length - 1 : 0);
    } else {
      this.abspielen(0);
    }
  }

  private setzen(stelle: number): void {
    const f = this.fahrt;
    this.stelle = Math.max(0, Math.min(f.bilder.x.length - 1, stelle));
    this.bild!.stelle(this.stelle);
    this.regler.value = String(this.stelle);
    const zeit = `${deutsch(this.stelle * f.welt.takt)} s`;
    this.zeit.textContent = zeit;
    this.regler.setAttribute('aria-valuetext', zeit);
    this.messwerte(f, this.stelle);
    this.ausgabenBis(f, Math.floor(this.stelle));
  }

  private messwerte(f: IFahrt, stelle: number): void {
    const s = standBei(f.bilder, stelle);
    const sensoren = el('span', 'binf-p-linie');
    for (let i = 0; i < 4; i++) {
      sensoren.append(el('i', (s.ir >> i) & 1 ? '' : 'binf-an'));
    }
    const ir = [0, 1, 2, 3].map(i => (s.ir >> i) & 1).join(', ');
    sensoren.append(` ${ir}`);
    const paar = (name: string, wert: Node | string, klasse = '') => el('div', klasse, el('dt', '', name), el('dd', '', wert));
    this.werte.hidden = f.bilder.x.length < 2;
    this.werte.replaceChildren(
      paar('Linie', sensoren), paar('Abstand', s.us === null ? 'nicht gemessen' : `${s.us} mm`, (s.us ?? 9999) < 400 ? 'binf-nah' : ''),
      paar('Ton', s.ton ? 'an' : 'aus', s.ton ? 'binf-nah' : ''), paar('Runde', `${s.weit} %`)
    );
  }

  /** Nur was das Programm bis zu dieser Stelle ausgegeben hat. Ein Klick springt dorthin. */
  private ausgabenBis(f: IFahrt, stelle: number): void {
    let bis = f.ausgaben.findIndex(([ab]) => ab > stelle);
    bis = bis < 0 ? f.ausgaben.length : bis;
    if (bis === this.zeilen) {
      return;
    }
    this.zeilen = bis;
    this.ausgaben.replaceChildren(...f.ausgaben.slice(Math.max(0, bis - ZEILEN), bis).map(([ab, text]) => {
      const k = el('button', '', el('span', '', `${deutsch(ab * f.welt.takt)} s`), text);
      k.type = 'button';
      k.dataset.ab = String(ab);
      return el('li', '', k);
    }));
    this.ausgaben.scrollTop = this.ausgaben.scrollHeight;
  }

  // ---- Abspielen ----------------------------------------------------------------------------------
  private abspielen(ab = this.stelle): void {
    this.halten();
    const f = this.fahrt;
    const ende = f.bilder.x.length - 1;
    this.setzen(ab >= ende ? 0 : ab);
    this.beschriften(true);
    let vorher = performance.now();
    const weiter = (jetzt: number) => {
      this.setzen(this.stelle + ((jetzt - vorher) / 1000 / f.welt.takt) * this.tempo);
      vorher = jetzt;
      if (this.stelle >= ende) {
        this.halten();
      } else {
        this.laeuft = requestAnimationFrame(weiter);
      }
    };
    this.laeuft = requestAnimationFrame(weiter);
  }

  private halten(): void {
    cancelAnimationFrame(this.laeuft);
    this.laeuft = 0;
    this.beschriften(false);
  }

  private beschriften(laeuft: boolean): void {
    this.los.replaceChildren(symbol(laeuft ? 'pause' : 'ausfuehren'), el('span', '', laeuft ? 'Pause' : 'Abspielen'));
  }

  private tempoWeiter(): void {
    this.tempo = TEMPO[(TEMPO.indexOf(this.tempo) + 1) % TEMPO.length];
    this.schneller.lastElementChild!.textContent = this.tempo === 1 ? 'Echtzeit' : `${this.tempo}-fach`;
  }

  protected onBeforeHide(): void {
    this.laeuft && this.halten();
  }

  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this.roboter.dispose();
    this.halten();
    super.dispose();
  }
}
