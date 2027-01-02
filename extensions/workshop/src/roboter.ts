/** Die Zeile „Echter Roboter“ im Fenster „Parcours“: verbunden oder nicht, Messwerte, Fahren und Stopp. */
import { el, knopf } from './bau';
import { deutsch } from './fahrt';
import { adresseLesen, internet, type IStand, kannDirekt, Leitung, Stoerung } from './leitung';

const ADRESSE = 'binfbench-roboter'; // die Adresse bleibt, der Zugangscode nur bis zum Schließen der App
const CODE = 'binfbench-roboter-code';
const ZEILEN = 200;

type Zustand = 'getrennt' | 'sucht' | 'bereit' | 'faehrt' | 'weg';

export class Roboter {
  readonly node = el('section', 'binf-r');
  private leitung: Leitung | null = null;
  private zustand: Zustand = 'getrennt';
  private letzter: IStand | null = null;
  private uhr = 0;
  private netzUhr = 0;
  private lauf = 0;
  private zahl = 0;
  private sendet = false;

  private anzeige = el('span', 'binf-r-stand');
  private netz = el('span', 'binf-r-netz');
  private verbinden = knopf('strecke', 'Verbinden', () => this.formularZeigen());
  private trennen = knopf('trennen', 'Trennen', () => this.beenden());
  private fahren = knopf('ausfuehren', 'Auf dem Roboter fahren', () => this.los(), 'Schickt das Programm, das du zuletzt virtuell gefahren hast, an den Roboter');
  private stopp = knopf('anhalten', 'Stopp', () => this.halt(), 'Hält den Roboter sofort an');
  private meldung = el('p', 'binf-r-meldung');
  private formular = el('form', 'binf-p-nummer');
  private werte = el('dl', 'binf-p-werte');
  private ausgaben = el('ol', 'binf-p-ausgaben');
  private offline = el('p');

  /** holen: Name und Code des zuletzt virtuell gefahrenen Programms. bereit: Läuft die Umgebung ohne Internet? */
  constructor(private holen: () => Promise<{ name: string; code: string }>, private bereit: () => Promise<string>) {
    this.node.setAttribute('aria-label', 'Echter Roboter');
    this.anzeige.setAttribute('role', 'status');
    this.meldung.setAttribute('role', 'status');
    this.ausgaben.setAttribute('aria-label', 'Ausgaben vom Roboter');
    this.fahren.classList.add('binf-haupt');
    this.stopp.classList.add('binf-r-stopp');
    this.node.append(el('div', 'binf-r-kopf', this.anzeige, this.netz, this.verbinden, this.fahren, this.stopp, this.trennen), this.meldung, this.formular, this.werte, this.ausgaben);
    this.formularBauen();
    this.formular.hidden = true;
    this.malen();
    window.addEventListener('online', this.netzPruefen);
    window.addEventListener('offline', this.netzPruefen);
    // Nach dem Neuladen gleich wieder da, sofern es ohne Klick geht.
    const adresse = localStorage.getItem(ADRESSE);
    const code = sessionStorage.getItem(CODE);
    if (adresse && code && kannDirekt()) {
      this.aufbauen(adresse, code, false);
    }
  }

  dispose(): void {
    window.removeEventListener('online', this.netzPruefen);
    window.removeEventListener('offline', this.netzPruefen);
    if (this.zustand === 'faehrt') {
      void this.leitung?.stopp().catch(() => undefined);
    }
    this.beenden(false);
  }

  // ---- Verbinden ------------------------------------------------------------------------------
  private formularBauen(): void {
    const feld = (id: string, text: string, platz: string) => {
      const f = el('input');
      f.id = id;
      f.placeholder = platz;
      f.autocomplete = 'off';
      f.spellcheck = false;
      const b = el('label', '', text);
      b.htmlFor = id;
      return [f, el('div', 'binf-r-feld', b, f)] as const;
    };
    const [adresse, a] = feld('binf-r-adresse', 'Adresse des Roboters', '192.168.1.11');
    const [code, c] = feld('binf-r-code', 'Zugangscode', '6 Ziffern');
    code.inputMode = 'numeric';
    adresse.value = (localStorage.getItem(ADRESSE) ?? '').replace(/^http:\/\/|:8765$/g, '');
    const ok = el('button', 'binf-haupt', 'Verbinden');
    const zu = el('button', '', 'Abbrechen');
    zu.type = 'button';
    zu.addEventListener('click', () => (this.formular.hidden = true));
    const hilfe = el('p', '', kannDirekt()
      ? 'Verbinde deinen Rechner zuerst mit dem WLAN des Roboters. Fragt der Browser nach Geräten im lokalen Netzwerk, wähle „Zulassen“.'
      : 'Verbinde deinen Rechner zuerst mit dem WLAN des Roboters. Es öffnet sich ein kleines Fenster, lass es offen: Die Bench spricht darüber mit dem Roboter.');
    this.formular.append(el('div', 'binf-r-felder', a, c, ok, zu), hilfe, this.offline);
    this.formular.addEventListener('submit', e => {
      e.preventDefault();
      const ziel = adresseLesen(adresse.value);
      if (!ziel) {
        this.sagen('Das ist keine Adresse. Sie sieht zum Beispiel so aus: 192.168.1.11', true);
        return adresse.focus();
      }
      if (!/^\d{6}$/.test(code.value.trim())) {
        this.sagen('Der Zugangscode hat 6 Ziffern.', true);
        return code.focus();
      }
      this.aufbauen(ziel, code.value.trim(), !kannDirekt());
    });
  }

  private formularZeigen(): void {
    this.formular.hidden = !this.formular.hidden;
    if (!this.formular.hidden) {
      this.formular.querySelector('input')!.focus();
      void this.offlineZeigen();
    }
  }

  private async offlineZeigen(): Promise<void> {
    const stand = await this.bereit();
    this.offline.textContent = stand === 'bereit' ? 'Alles geladen. Diese Umgebung startet auch ohne Internet.'
      : stand === 'laedt' ? 'Die App lädt noch, was sie ohne Internet braucht. Bleib so lange im Internet.'
      : 'Im WLAN des Roboters gibt es oft kein Internet. Diese Seite arbeitet weiter, solange du sie nicht neu lädst. Mit der installierten App geht auch das.';
    if (stand === 'laedt' && !this.formular.hidden) {
      setTimeout(() => !this.formular.hidden && this.offlineZeigen(), 3000);
    }
  }

  private aufbauen(adresse: string, code: string, ueberFenster: boolean): void {
    this.beenden();
    this.leitung = new Leitung(adresse, code, ueberFenster);
    if (this.leitung.fensterZu) {
      this.beenden();
      return this.sagen('Der Browser hat das Fenster des Roboters blockiert. Erlaube Pop-ups für diese Seite und verbinde noch einmal.', true);
    }
    localStorage.setItem(ADRESSE, adresse);
    sessionStorage.setItem(CODE, code);
    this.sagen('');
    this.setzen('sucht');
    this.netzPruefen();
    this.netzUhr = window.setInterval(this.netzPruefen, 10_000);
    void this.fragen(this.leitung);
  }

  private beenden(merken = true): void {
    clearTimeout(this.uhr);
    clearInterval(this.netzUhr);
    if (this.zustand === 'faehrt') {
      void this.leitung?.stopp().catch(() => undefined);
    }
    const alt = this.leitung;
    this.leitung = null;
    alt && setTimeout(() => alt.schliessen(), 300); // der Stopp soll noch ankommen
    this.letzter = null;
    this.lauf = this.zahl = 0;
    if (merken) {
      sessionStorage.removeItem(CODE);
    }
    this.ausgaben.replaceChildren();
    this.netz.textContent = '';
    this.setzen('getrennt');
  }

  // ---- Lebenszeichen ----------------------------------------------------------------------------
  /** Fragt laufend nach dem Stand. Bleibt das aus, hält der Roboter von selbst an. */
  private async fragen(leitung: Leitung): Promise<void> {
    let pause = 300;
    try {
      const s = await leitung.stand(this.lauf, this.zahl);
      if (leitung !== this.leitung) {
        return;
      }
      this.letzter = s;
      this.uebernehmen(s);
    } catch (fehler) {
      if (leitung !== this.leitung) {
        return;
      }
      const f = fehler as Stoerung;
      if (!f.weg) {
        this.beenden();
        this.formular.hidden = false;
        return this.sagen(f.message, true);
      }
      if (leitung.fensterZu) {
        this.beenden();
        return this.sagen('Das Fenster des Roboters ist zu. Verbinde noch einmal und lass es offen.', true);
      }
      if (this.zustand !== 'sucht') {
        this.sagen('Der Roboter hält von selbst an, wenn er nichts mehr von dir hört. Bist du noch im richtigen WLAN? Die Bench versucht es weiter.', true);
        this.setzen('weg');
      } else {
        this.sagen('Noch keine Antwort. Ist der Roboter an, und bist du in seinem WLAN? Die Bench versucht es weiter.', true);
      }
      pause = 1500;
    }
    this.uhr = window.setTimeout(() => this.fragen(leitung), pause);
  }

  private uebernehmen(s: IStand): void {
    const vorher = this.zustand;
    if (vorher === 'sucht' || vorher === 'weg') {
      this.formular.hidden = true;
      this.sagen('');
    }
    const neuerLauf = s.lauf !== this.lauf;
    if (neuerLauf) {
      this.ausgaben.replaceChildren();
      this.lauf = s.lauf;
    }
    if (s.ausgaben.length) {
      const unten = this.ausgaben.scrollHeight - this.ausgaben.scrollTop - this.ausgaben.clientHeight < 30;
      this.ausgaben.append(...s.ausgaben.slice(-ZEILEN).map(([sek, text]) => el('li', '', el('span', '', `${deutsch(sek)} s`), text)));
      while (this.ausgaben.childElementCount > ZEILEN) {
        this.ausgaben.firstElementChild!.remove();
      }
      unten && (this.ausgaben.scrollTop = this.ausgaben.scrollHeight);
    }
    this.zahl = s.ab + s.ausgaben.length;
    if (!s.laeuft && vorher === 'faehrt') {
      this.sagen(s.ende || 'Das Programm ist zu Ende, der Roboter steht.', s.ende !== '' && s.ende !== 'Angehalten.');
    }
    this.setzen(s.laeuft ? 'faehrt' : 'bereit');
  }

  private netzPruefen = async (): Promise<void> => {
    if (this.leitung) {
      const da = await internet();
      this.netz.textContent = this.leitung ? (da ? 'Internet: ja' : 'Internet: nein') : '';
      this.netz.title = da ? '' : 'Im WLAN des Roboters ist das normal. Zum Fahren brauchst du kein Internet.';
    }
  };

  // ---- Fahren -------------------------------------------------------------------------------------
  private async los(): Promise<void> {
    if (!this.leitung || this.sendet) {
      return;
    }
    this.sendet = true;
    this.fahren.disabled = true;
    this.sagen('Dein Programm wird übertragen …');
    try {
      const { name, code } = await this.holen();
      await this.leitung?.start(name, code);
      this.sagen(`Der Roboter fährt „${name}“. Bleib in seiner Nähe.`);
      this.setzen('faehrt'); // Stopp sofort anbieten, nicht erst mit der nächsten Meldung
    } catch (fehler) {
      this.sagen((fehler as Error).message, true);
    }
    this.sendet = false;
    this.fahren.disabled = false;
  }

  private async halt(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      try {
        return await this.leitung?.stopp();
      } catch {
        // gleich noch einmal
      }
    }
    this.sagen('Der Stopp kam nicht an. Der Roboter hält nach drei Sekunden ohne Verbindung von selbst an. Sonst schalte ihn aus.', true);
  }

  // ---- Anzeige --------------------------------------------------------------------------------------
  private sagen(text: string, wichtig = false): void {
    this.meldung.textContent = text;
    this.meldung.hidden = !text;
    this.meldung.classList.toggle('binf-r-wichtig', wichtig);
  }

  private setzen(z: Zustand): void {
    this.zustand = z;
    this.malen();
  }

  private malen(): void {
    const z = this.zustand;
    const name = this.letzter?.name ?? 'Roboter';
    const text = { getrennt: 'Kein Roboter verbunden', sucht: 'Suche den Roboter …', bereit: `Mit ${name} verbunden`, faehrt: `${name} fährt`, weg: `${name} nicht erreichbar` }[z];
    if (this.anzeige.textContent !== text) {
      this.anzeige.textContent = text;
    }
    this.node.dataset.stand = z;
    const da = z === 'bereit' || z === 'faehrt';
    this.verbinden.hidden = z !== 'getrennt';
    this.trennen.hidden = z === 'getrennt' || z === 'faehrt';
    this.fahren.hidden = z !== 'bereit';
    this.stopp.hidden = z !== 'faehrt';
    this.ausgaben.hidden = !da || !this.ausgaben.childElementCount;
    const w = da ? this.letzter?.werte : undefined;
    this.werte.hidden = !w?.ir && w?.us === undefined;
    if (!this.werte.hidden) {
      const sensoren = el('span', 'binf-p-linie', ...(w!.ir ?? []).map(i => el('i', i ? '' : 'binf-an')), ` ${(w!.ir ?? []).join(', ')}`);
      const paar = (titel: string, wert: Node | string, nah = false) => el('div', nah ? 'binf-nah' : '', el('dt', '', titel), el('dd', '', wert));
      this.werte.replaceChildren(
        paar('Linie, echt', w!.ir ? sensoren : 'nicht gemessen'), paar('Abstand, echt', w!.us === undefined ? 'nicht gemessen' : `${w!.us} mm`, (w!.us ?? 9999) < 400),
        paar('Ton', w!.ton ? 'an' : 'aus', !!w!.ton)
      );
    }
  }
}
