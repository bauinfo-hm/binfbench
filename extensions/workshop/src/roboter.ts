/** Das Fenster „Roboter“: alles, was der echte Roboter sieht, misst und kann. Der virtuelle Parcours bleibt davon getrennt. */
import { type ISignal, Signal } from '@lumino/signaling';
import { Widget } from '@lumino/widgets';

import { el, knopf } from './bau';
import { deutsch } from './fahrt';
import { einrichtungLaden } from './einrichtung';
import { adresseLesen, internet, type IStand, JUPYTER, kannDirekt, Leitung, Stoerung } from './leitung';

const ADRESSE = 'binfbench-roboter'; // die Adresse bleibt, der Zugangscode nur bis zum Schließen der App
const CODE = 'binfbench-roboter-code';
const STANDARD = '192.168.1.11'; // so heißt jeder Raspbot in seinem eigenen WLAN
const ZEILEN = 200;

export type Zustand = 'getrennt' | 'sucht' | 'bereit' | 'faehrt' | 'weg';
const FARBEN = ['Rot', 'Grün', 'Blau', 'Gelb', 'Lila', 'Türkis', 'Weiß'];
/** Richtung, Zeichen und Vorzeichen der Räder: vorne links, hinten links, vorne rechts, hinten rechts */
const WEGE: [name: string, zeichen: string, raeder: number[]][] = [
  ['Links drehen', '↺', [-1, -1, 1, 1]], ['Vorwärts', '↑', [1, 1, 1, 1]], ['Rechts drehen', '↻', [1, 1, -1, -1]],
  ['Nach links', '←', [-1, 1, 1, -1]], ['Rückwärts', '↓', [-1, -1, -1, -1]], ['Nach rechts', '→', [1, -1, -1, 1]]
];

/** Auch was eine frühere Fassung sich gemerkt hat, wird noch einmal gelesen. */
const gemerkt = (): string | null => adresseLesen(localStorage.getItem(ADRESSE) ?? '');
const kurz = (adresse: string): string => adresse.replace(/^http:\/\/|:8765$/g, '');

export class Roboter extends Widget {
  private leitung: Leitung | null = null;
  private zustand: Zustand = 'getrennt';
  private letzter: IStand | null = null;
  private uhr = 0;
  private netzUhr = 0;
  private handUhr = 0;
  private lauf = 0;
  private zahl = 0;
  private sendet = false;
  private filmt = false;

  private anzeige = el('span', 'binf-r-stand');
  private netz = el('span', 'binf-r-netz');
  private verbinden = knopf('strecke', 'Verbinden', () => this.gleichVerbinden());
  private trennen = knopf('trennen', 'Trennen', () => this.beenden());
  private zuletzt: { name: string; code: string } | null = null;
  private nochmal = knopf('ausfuehren', 'Noch einmal fahren', () => this.zuletzt && this.fahren(this.zuletzt.name, this.zuletzt.code));
  private wie = el('p');
  private stopp = knopf('anhalten', 'Stopp', () => this.halt(), 'Hält den Roboter sofort an');
  private meldung = el('p', 'binf-r-meldung');
  private formular = el('form', 'binf-p-nummer');
  private tafel = el('div', 'binf-r-tafel');
  private sensoren = el('dl', 'binf-p-werte');
  private zustaende = el('dl', 'binf-p-werte');
  private ausgaben = el('ol', 'binf-p-ausgaben');
  private offline = el('p');
  /** Die Seite des Roboters als Fenster braucht keine Freigabe für das lokale Netz. */
  private umweg = el('div', 'binf-r-umweg',
    el('p', '', 'Klappt es nicht? Die Bench kann auch über ein kleines Fenster mit dem Roboter sprechen. Erscheint darin ein roter Stopp-Knopf, ist der Roboter bereit. Lass es dann offen.'),
    knopf('strecke', 'Über ein Fenster verbinden', () => this.leitung && this.aufbauen(this.leitung.adresse, sessionStorage.getItem(CODE) ?? '', true)));
  private umkehren = knopf('neustart', 'Umkehren', () => this.leitung?.umkehren().catch(f => this.sagen(f.message, true)));
  private bild = el('img');
  private bildText = el('p', 'binf-p-leer', 'Die Kamera startet …');
  private tempo = el('input');
  private schwenk = el('input');
  private neigung = el('input');
  private hand = el('fieldset');

  /** bereit: Läuft die Umgebung ohne Internet? */
  constructor(private bereit: () => Promise<string>) {
    super();
    this.id = 'binf-roboter';
    this.addClass('binf-parcours');
    this.addClass('binf-r');
    this.title.label = 'Roboter';
    this.title.caption = 'Der echte Roboter';
    this.anzeige.setAttribute('role', 'status');
    this.meldung.setAttribute('role', 'status');
    this.ausgaben.setAttribute('aria-label', 'Ausgaben vom Roboter');
    this.verbinden.classList.add('binf-haupt');
    this.stopp.classList.add('binf-r-stopp');
    this.tafelBauen();
    this.node.append(el('div', 'binf-r-kopf', this.anzeige, this.netz, this.verbinden, this.trennen, this.stopp), this.meldung, this.formular, this.tafel);
    this.formularBauen();
    this.formular.hidden = true;
    this.sagen('');
    this.malen();
    window.addEventListener('online', this.netzPruefen);
    window.addEventListener('offline', this.netzPruefen);
    window.addEventListener('blur', this.loslassen);
    // Nach dem Neuladen gleich wieder da, sofern es ohne Klick geht.
    const adresse = gemerkt();
    const code = sessionStorage.getItem(CODE);
    if (adresse && code !== null && kannDirekt()) {
      this.aufbauen(adresse, code, false);
    }
  }

  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    window.removeEventListener('online', this.netzPruefen);
    window.removeEventListener('offline', this.netzPruefen);
    window.removeEventListener('blur', this.loslassen);
    this.beenden(false);
    super.dispose();
  }

  protected onAfterShow(): void {
    void this.filmen();
  }

  protected onBeforeHide(): void {
    this.loslassen();
  }

  // ---- Tafel: alles, was der Roboter hat ---------------------------------------------------------
  private tafelBauen(): void {
    const teil = (titel: string, ...inhalt: Node[]) => el('section', '', el('h2', '', titel), ...inhalt);
    const regler = (r: HTMLInputElement, text: string, von: number, bis: number, wert: number, tun?: (w: number) => void) => {
      r.type = 'range';
      r.min = String(von);
      r.max = String(bis);
      r.value = String(wert);
      tun && r.addEventListener('input', () => tun(Number(r.value)));
      return el('label', 'binf-r-regler', el('span', '', text), r);
    };
    const senden = (was: Parameters<Leitung['steuern']>[0], wert: unknown) => this.leitung?.steuern(was, wert).catch(f => this.sagen((f as Error).message, true));
    /** Nur der letzte Wert zählt, solange die vorige Anfrage noch läuft. */
    const gebremst = (was: 'schwenk' | 'neigung') => {
      let offen: number | null = null;
      let laeuft = false;
      return async (wert: number) => {
        offen = wert;
        while (!laeuft && offen !== null) {
          laeuft = true;
          const w: number = offen;
          offen = null;
          await senden(was, w);
          laeuft = false;
        }
      };
    };
    this.bild.alt = 'Bild der Kamera';
    this.bild.hidden = true;
    const mitte = knopf('loesen', 'Geradeaus', () => {
      this.schwenk.value = '90';
      this.neigung.value = '25';
      void senden('schwenk', 90);
      void senden('neigung', 25);
    });
    const kamera = teil('Kamera', el('div', 'binf-r-bild', this.bild, this.bildText));
    // Nach rechts ziehen heißt nach rechts schauen: Der Servo zählt andersherum.
    this.schwenk.style.direction = 'rtl';

    const feld = el('div', 'binf-r-feldkreuz');
    for (const [name, zeichen, raeder] of WEGE) {
      const k = el('button', '', zeichen);
      k.type = 'button';
      k.title = name;
      k.setAttribute('aria-label', name);
      const an = () => this.handfahren(raeder);
      k.addEventListener('pointerdown', e => {
        k.setPointerCapture(e.pointerId);
        an();
      });
      for (const ende of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur', 'keyup']) {
        k.addEventListener(ende, this.loslassen);
      }
      k.addEventListener('keydown', e => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          an();
        }
      });
      k.addEventListener('contextmenu', e => e.preventDefault());
      feld.append(k);
    }
    const farben = el('div', 'binf-r-farben');
    [...FARBEN, 'Aus'].forEach((name, i) => {
      const k = el('button', '', name);
      k.type = 'button';
      k.addEventListener('click', () => senden('licht', i < FARBEN.length ? i : -1));
      farben.append(k);
    });
    const hupe = knopf('live', 'Hupen', async () => {
      await senden('ton', true);
      setTimeout(() => void senden('ton', false), 300);
    });
    this.hand.append(
      teil('Von Hand fahren', el('p', '', 'Gedrückt halten. Beim Loslassen bleibt er stehen.'), feld, regler(this.tempo, 'Tempo', 40, 200, 80)),
      teil('Kamera drehen', regler(this.schwenk, 'Seite', 0, 180, 90, gebremst('schwenk')), regler(this.neigung, 'Höhe', 0, 110, 25, gebremst('neigung')), mitte),
      teil('Licht und Ton', farben, hupe)
    );
    const linie = el('details', '', el('summary', '', 'Stimmt die Linie?'), el('p', '', 'Schieb den Roboter von Hand über das schwarze Band. Über dem Band muss 0 stehen und der Punkt ausgefüllt sein. Ist es andersherum, kehre die Werte um. Der Roboter merkt es sich.'), this.umkehren);
    this.tafel.append(
      teil('Dein Programm', this.wie, this.nochmal, this.ausgaben), kamera, teil('Sensoren', this.sensoren, linie), this.hand, teil('Zustand', this.zustaende)
    );
  }

  /** Schickt die Räder immer wieder, solange die Taste gedrückt ist. Bleibt der Nachschub aus, hält der Roboter selbst an. */
  private handfahren(raeder: number[]): void {
    this.loslassen();
    const senden = () => {
      const tempo = Number(this.tempo.value);
      void this.leitung?.steuern('raeder', raeder.map(r => r * tempo)).catch(f => {
        this.loslassen();
        this.sagen((f as Error).message, true);
      });
    };
    senden();
    this.handUhr = window.setInterval(senden, 200);
  }

  private loslassen = (): void => {
    if (this.handUhr) {
      clearInterval(this.handUhr);
      this.handUhr = 0;
      void this.leitung?.steuern('raeder', [0, 0, 0, 0]).catch(() => undefined);
    }
  };

  /** Ein Bild nach dem anderen, und nur, solange das Fenster zu sehen ist. */
  private async filmen(): Promise<void> {
    if (this.filmt) {
      return;
    }
    this.filmt = true;
    while (this.leitung && this.isVisible && !document.hidden && (this.zustand === 'bereit' || this.zustand === 'faehrt')) {
      let pause = 60;
      try {
        const { art, bild, grund } = await this.leitung.bild();
        const gut = !!bild && ['image/jpeg', 'image/svg+xml'].includes(art);
        if (gut) {
          this.bild.src = `data:${art};base64,${bild}`;
        } else {
          pause = 700;
        }
        this.bild.hidden = !gut;
        this.bildText.hidden = gut;
        this.bildText.textContent = grund || 'Die Kamera startet …';
      } catch {
        pause = 1000;
      }
      await new Promise(r => setTimeout(r, pause));
    }
    this.filmt = false;
  }

  // ---- Verbinden ------------------------------------------------------------------------------
  private formularBauen(): void {
    const feld = (id: string, text: string, wert: string) => {
      const f = el('input');
      f.id = id;
      f.value = wert;
      f.autocomplete = 'off';
      f.spellcheck = false;
      const b = el('label', '', text);
      b.htmlFor = id;
      return [f, el('div', 'binf-r-feld', b, f)] as const;
    };
    const auf = (titel: string, ...inhalt: Node[]) => el('details', '', el('summary', '', titel), ...inhalt);
    const [adresse, a] = feld('binf-r-adresse', 'Adresse', kurz(gemerkt() ?? STANDARD));
    const [code, c] = feld('binf-r-code', 'Zugangscode, falls nötig', '');
    code.inputMode = 'numeric';
    const ok = el('button', '', 'Verbinden');
    const laden = knopf('sichern', 'Einrichtung herunterladen', async () => {
      try {
        await einrichtungLaden();
      } catch {
        this.sagen('Die Einrichtung ließ sich nicht laden. Hol sie, solange du noch Internet hast.', true);
      }
    });
    const jupyter = knopf('dateien', 'Jupyter des Roboters öffnen', () => window.open(`http://${new URL(adresseLesen(adresse.value) ?? `http://${STANDARD}`).hostname}:${JUPYTER}/`, '_blank', 'noopener'));
    this.formular.append(
      el('ol', 'binf-r-schritte',
        el('li', '', 'Schalte den Roboter ein und warte auf den Signalton.'),
        el('li', '', 'Wähle auf deinem Rechner sein WLAN, es heißt „Raspbot-“ und seine Nummer. Das Passwort steht in den Kursunterlagen.'),
        el('li', '', kannDirekt() ? 'Die Bench findet ihn dann von selbst. Fragt der Browser nach Geräten im lokalen Netzwerk, wähle „Zulassen“.' : 'Die Bench findet ihn dann über das kleine Fenster, das sich geöffnet hat. Lass es offen.')),
      this.umweg,
      this.offline,
      auf('Roboter zum ersten Mal einrichten',
        el('p', '', 'Das ist je Roboter nur einmal nötig. Danach ist er nach jedem Einschalten bereit.'),
        el('ol', 'binf-r-schritte',
          el('li', '', 'Lade die Einrichtung herunter, das geht auch ohne Internet.', el('div', '', laden)),
          el('li', '', 'Öffne im WLAN des Roboters sein Jupyter. Es sieht der Bench ähnlich, läuft aber auf dem Roboter. Das Kennwort steht in den Kursunterlagen.', el('div', '', jupyter)),
          el('li', '', 'Zieh die Datei „Roboter-einrichten.ipynb“ dort links in die Dateiliste, nicht hier in der Bench. Öffne sie mit einem Doppelklick.'),
          el('li', '', 'Klick im Menü auf „Run“ und dann auf „Run All Cells“. Nach ein paar Sekunden steht dort „Fertig“, und die Bench verbindet sich.'))),
      auf('Andere Adresse oder Zugangscode', el('div', 'binf-r-felder', a, c, ok))
    );
    this.formular.addEventListener('submit', e => {
      e.preventDefault();
      const ziel = adresseLesen(adresse.value);
      if (!ziel) {
        this.sagen(`Das ist keine Adresse. Sie sieht zum Beispiel so aus: ${STANDARD}`, true);
        return adresse.focus();
      }
      this.aufbauen(ziel, code.value.trim(), !kannDirekt());
    });
  }

  /** Ein Klick genügt: Die Bench sucht sofort und zeigt daneben, was dafür nötig ist. */
  gleichVerbinden(): void {
    this.aufbauen(gemerkt() ?? adresseLesen(STANDARD)!, sessionStorage.getItem(CODE) ?? '', !kannDirekt());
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
    sessionStorage.setItem(CODE, code);
    this.sagen('');
    this.formular.hidden = false;
    this.umweg.hidden = true;
    void this.offlineZeigen();
    this.setzen('sucht');
    this.netzPruefen();
    this.netzUhr = window.setInterval(this.netzPruefen, 10_000);
    void this.fragen(this.leitung);
  }

  private beenden(merken = true): void {
    this.loslassen();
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
    this.formular.hidden = true;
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
        this.formular.querySelector<HTMLDetailsElement>('details:last-of-type')!.open = true;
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
        const grund = await leitung.ursache();
        if (leitung !== this.leitung) {
          return;
        }
        this.umweg.hidden = leitung.ueberFenster;
        if (grund === 'leer' || grund === 'stumm') {
          this.formular.querySelector('details')!.open = true;
        }
        const wo = kurz(leitung.adresse);
        this.sagen(grund === 'stumm' ? 'Das Programm auf dem Roboter läuft, aber die Verbindung zur Bench klappt nicht. Verbinde unten über ein Fenster. Hilft das nicht, richte den Roboter neu ein.'
          : grund === 'leer' ? 'Dein WLAN stimmt und der Roboter ist da, aber sein Programm für die Bench antwortet nicht. Richte ihn unten in vier Schritten ein. Die Bench verbindet sich danach von selbst.'
          : grund === 'gesperrt' ? 'Dein Browser lässt die Bench nicht ins lokale Netz. Klick neben der Adresse auf das Symbol für die Website-Einstellungen, erlaube „Lokales Netzwerk“ und lade neu. Oder verbinde unten über ein Fenster.'
          : leitung.ueberFenster ? 'Noch keine Antwort. Steht im kleinen Fenster keine Seite mit rotem Stopp-Knopf, bist du nicht im WLAN des Roboters oder er ist noch nicht eingerichtet.'
          : `Unter ${wo} antwortet kein Roboter. Bist du im WLAN „Raspbot-“ mit seiner Nummer? Die Bench sucht weiter.`, grund !== '');
      }
      pause = 1500;
    }
    this.uhr = window.setTimeout(() => this.fragen(leitung), pause);
  }

  private uebernehmen(s: IStand): void {
    const vorher = this.zustand;
    if (vorher === 'sucht' || vorher === 'weg') {
      localStorage.setItem(ADRESSE, this.leitung!.adresse); // erst jetzt: Eine falsche soll sich niemand merken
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
  /** Aus der Zelle, oder noch einmal von hier. */
  async fahren(name: string, code: string): Promise<void> {
    if (!this.leitung || this.sendet || this.zustand !== 'bereit') {
      return this.sagen(this.zustand === 'faehrt' ? 'Der Roboter fährt noch. Warte, bis er steht, oder drück „Stopp“.' : 'Dein Programm ist nicht losgefahren. Verbinde zuerst den Roboter und starte die Zelle dann noch einmal.', true);
    }
    this.sendet = true;
    this.malen();
    this.sagen('Dein Programm wird übertragen …');
    try {
      await this.leitung.start(name, code);
      this.zuletzt = { name, code };
      this.sagen(`Der Roboter fährt „${name}“. Bleib in seiner Nähe.`);
      this.setzen('faehrt'); // Stopp sofort anbieten, nicht erst mit der nächsten Meldung
    } catch (fehler) {
      this.sagen((fehler as Error).message, true);
    }
    this.sendet = false;
    this.malen();
  }

  async halt(): Promise<void> {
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
    const neu = z !== this.zustand;
    this.zustand = z;
    this.malen();
    neu && this._gewechselt.emit(z);
  }

  /** Für die Knöpfe an den Zellen. */
  get stand(): { zustand: Zustand; name: string } {
    return { zustand: this.zustand, name: this.letzter?.name ?? 'Roboter' };
  }
  get gewechselt(): ISignal<this, Zustand> {
    return this._gewechselt;
  }
  private _gewechselt = new Signal<this, Zustand>(this);

  private malen(): void {
    const z = this.zustand;
    const name = this.letzter?.name ?? 'Roboter';
    const text = { getrennt: 'Kein Roboter verbunden', sucht: 'Suche den Roboter …', bereit: `Mit ${name} verbunden`, faehrt: `${name} fährt`, weg: `${name} nicht erreichbar` }[z];
    if (this.anzeige.textContent !== text) {
      this.anzeige.textContent = text;
    }
    this.node.dataset.stand = z;
    const da = z === 'bereit' || z === 'faehrt';
    // Der Punkt im Reiter sagt auch neben dem Parcours, ob ein Roboter verbunden ist.
    this.title.iconClass = `binf-r-punkt binf-r-${da ? 'da' : z}`;
    this.title.caption = text;
    this.verbinden.hidden = z !== 'getrennt';
    this.trennen.hidden = z === 'getrennt' || z === 'faehrt';
    this.stopp.hidden = !da;
    this.nochmal.hidden = !this.zuletzt;
    this.nochmal.disabled = z !== 'bereit' || this.sendet;
    this.wie.textContent = this.zuletzt ? `Zuletzt gefahren: „${this.zuletzt.name}“` : 'Starte es im Notebook: Unter jeder Zelle, die fahren kann, steht der Knopf „Auf dem Roboter“.';
    this.hand.disabled = this.umkehren.disabled = z !== 'bereit';
    this.tafel.hidden = !da && z !== 'weg';
    this.ausgaben.hidden = !this.ausgaben.childElementCount;
    if (this.letzter && da) {
      this.messwerte(this.letzter);
      void this.filmen();
    }
  }

  private messwerte({ werte: w, rechner: r, stellung }: IStand): void {
    const paar = (titel: string, wert: Node | string, nah = false) => el('div', nah ? 'binf-nah' : '', el('dt', '', titel), el('dd', '', wert));
    const ir = w.ir && el('span', 'binf-p-linie', ...w.ir.map(i => el('i', i ? '' : 'binf-an')), ` ${w.ir.join(', ')}`);
    const raeder = this.zustand === 'faehrt' ? w.raeder : stellung.raeder;
    this.sensoren.replaceChildren(
      paar('Linie', ir ?? 'nicht gemessen'),
      paar('Abstand', w.us === undefined ? 'nicht gemessen' : w.us >= 4000 ? 'frei' : `${w.us} mm`, (w.us ?? 9999) < 400),
      paar('Räder', raeder?.some(x => x) ? raeder.join(', ') : 'stehen'),
      paar('Ton', w.ton ? 'an' : 'aus', !!w.ton),
      paar('Taste am Roboter', w.taste === undefined ? 'nicht gemessen' : w.taste ? 'gedrückt' : 'nicht gedrückt'),
      paar('Fernbedienung', w.fern === undefined ? 'nicht gemessen' : w.fern && w.fern !== 255 ? `Code ${w.fern}` : 'kein Signal')
    );
    const s = r.laufzeit ?? 0;
    const zeilen: [string, string | undefined, boolean?][] = [
      ['Temperatur', r.temperatur === undefined ? undefined : `${r.temperatur} °C`, (r.temperatur ?? 0) >= 80],
      ['Auslastung', r.cpu === undefined ? undefined : `${r.cpu} %`], ['Speicher', r.speicher === undefined ? undefined : `${r.speicher} % belegt`],
      ['WLAN', r.wlan === undefined ? undefined : `${r.wlan} dBm`], ['Eingeschaltet seit', r.laufzeit === undefined ? undefined : s < 3600 ? `${Math.round(s / 60)} min` : `${deutsch(s / 3600)} h`],
      ['Adresse', this.leitung!.adresse.replace(/^http:\/\/|:8765$/g, '')]
    ];
    this.zustaende.replaceChildren(...zeilen.flatMap(([titel, wert, nah]) => (wert === undefined ? [] : [paar(titel, wert, nah)])));
  }
}
