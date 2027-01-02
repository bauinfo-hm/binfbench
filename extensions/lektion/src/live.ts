/**
 * Live-Runde zu einer Vorführung: QR-Code und ID auf dem Beamer, die Frage eines Schritts zur Abstimmung stellen, Summen
 * sehen. Alles ist freiwillig. Fällt der Dienst aus, läuft die Vorführung ohne ihn weiter.
 */
import { Dialog, InputDialog, Notification, showDialog, showErrorMessage } from '@jupyterlab/apputils';
import { PathExt } from '@jupyterlab/coreutils';
import type { INotebookContent } from '@jupyterlab/nbformat';

import { type Ablauf, FRAGEN } from './ablauf.ts';
import { bildknopf, el, knopf, satz, symbol } from './bau.ts';
import { type IArbeitsschritt, MERKMAL, stufen } from './format.ts';
import { auswaehlen, daneben, packen, skriptZu } from './material.ts';
import { standVon, verpacken } from './stand.ts';
import { DIENST, ENDE, Leitung, pruefen, SIGNALE, type Zustand } from './leitung.ts';
import { auswerten, buchstabe, frageZu, type IErgebnis, type ILage, inWorten, rueckblick, type Stimmen } from './umfrage.ts';

const SCHLUESSEL = 'binfbench-live-schluessel';
const RUNDE = 'binfbench-live-runde';
const SEITE = 'binfbench-live-ecke';

interface IRunde {
  id: string;
  zutritt: string;
  qr: { n: number; d: string };
}
interface IStand {
  da: number;
  stimmen: Record<string, number>;
  signale: Record<string, number>;
  /** Hat der Dienst gerade eine Frage? */
  frage?: boolean;
}
/** Eine gestellte Frage mit ihrem letzten Stand */
interface IGestellt {
  /** Schritt der Lektion, von 0 an */
  schritt: number;
  lage: ILage;
  richtig?: string;
  stimmen: Stimmen;
  da: number;
}
const ZUSTAND: Record<Zustand, [kurz: string, lang: string]> = {
  prueft: ['wird geprüft', 'Der Live-Dienst wird gerade geprüft.'],
  bereit: ['bereit', 'Der Live-Dienst läuft und ist von hier aus erreichbar.'],
  netz: ['vom Netz blockiert', 'Der Live-Dienst läuft, aber dieses Netz lässt die Live-Verbindung nicht durch. Versuch es mit einem anderen WLAN oder dem Hotspot am Handy.'],
  alt: ['veraltet', 'Der Live-Dienst läuft, ist aber älter als diese BINF Bench. Auf dem Server fehlt noch die neue Fassung (deploy.sh).'],
  seite: ['neuer als diese Seite', 'Der Live-Dienst ist neuer als diese geöffnete BINF Bench. Lade die Seite neu.'],
  weg: ['nicht erreichbar', 'Der Live-Dienst antwortet nicht. Die Vorführung läuft ohne ihn ganz normal.']
};
const LEER: IStand = { da: 0, stimmen: {}, signale: {} };

async function holen(schluessel: string, alt: object | null): Promise<IRunde> {
  const antwort = await fetch(`${DIENST}/neu`, { method: 'POST', body: JSON.stringify({ schluessel, ...alt }), signal: AbortSignal.timeout(10_000) });
  if (!antwort.ok) {
    throw Object.assign(new Error(), { status: antwort.status });
  }
  return antwort.json();
}

export class Live {
  static readonly moeglich = !!DIENST;
  private runde: IRunde | null = null;
  private leitung: Leitung | null = null;
  private stand = LEER;
  private lage: ILage | null = null;
  private richtig: string | undefined;
  /** Alle Fragen dieser Runde, die jüngste zuletzt */
  private verlauf: IGestellt[] = [];
  /** Wie viele Rückmeldungen bei welchem Schritt kamen */
  private gemeldet = new Map<number, Record<string, number>>();
  /** Ist die Live-Ansicht statt des Ablaufs zu sehen? */
  ansicht = false;
  private zustand: Zustand = 'prueft';
  private probe = 0;
  /** Zu welchem Schritt die Frage gehört */
  private fuer = -1;
  private gross = true;
  private gesperrt = false;
  private verbunden = false;
  /** Was die Studierenden bekommen. `namen` null heißt: nichts */
  private material: { name: string; skript: INotebookContent; namen: string[] | null; text: string } | null = null;
  private verteilt: 'laeuft' | 'ja' | 'nein' | 'fehler' = 'nein';
  private materialHinweis = '';
  /** Schritte, die in dieser Runde zu sehen waren. Nur ihr Code geht an die Studierenden. */
  private gezeigt = new Set<number>();
  private gesendet = '';
  private standUhr = 0;
  private ort = '';
  private ortUhr = 0;
  private kommentare: { text: string; zeit: string }[] = [];
  private kommentareAn = true;
  private vorbei = false;

  /** zeigen: Ansicht neu aufbauen. zahlen: nur Zahlen erneuern, damit kein Klick verloren geht, während Stimmen eintreffen. */
  constructor(private ablauf: Ablauf, private zeigen: () => void, private zahlen: () => void) {
    if (Live.moeglich) {
      void this.proben();
      this.probe = window.setInterval(() => !document.hidden && !this.runde && void this.proben(), 60_000);
    }
  }

  private async proben(): Promise<void> {
    const z = await pruefen();
    if (!this.vorbei && z !== this.zustand) {
      this.zustand = z;
      this.zeigen();
    }
  }

  /** Punkt am Piktogramm: Läuft der Dienst? Auch ohne Farbe zu unterscheiden. */
  knopfStarten(): HTMLButtonElement {
    const [kurz, lang] = ZUSTAND[this.zustand];
    const k = bildknopf('live', `Live-Runde starten, Dienst ${kurz}`, () => this.starten(), `Live-Runde starten: Die Studierenden machen am Laptop oder Handy mit. Freiwillig und ohne Namen. ${lang}`);
    k.append(this.punkt(this.zustand === 'bereit' ? 'gut' : this.zustand === 'prueft' ? 'wartet' : 'schlecht'));
    return k;
  }

  private punkt(lage: 'gut' | 'wartet' | 'schlecht'): HTMLElement {
    const p = el('i', 'binf-live-punkt', lage === 'schlecht' ? '!' : '');
    p.dataset.lage = lage;
    p.setAttribute('aria-hidden', 'true');
    return p;
  }

  get laeuft(): boolean {
    return !!this.runde;
  }

  async starten(): Promise<void> {
    // Mit einem zu alten Dienst käme man zwar hinein, aber keine Frage käme an.
    this.zustand = await pruefen();
    if (this.vorbei || this.runde) {
      return;
    }
    if (this.zustand !== 'bereit') {
      this.zeigen();
      Notification.warning(ZUSTAND[this.zustand][1], { autoClose: 15_000 });
      return;
    }
    let schluessel = localStorage.getItem(SCHLUESSEL);
    let titel = 'Live-Runde starten';
    for (;;) {
      if (!schluessel) {
        schluessel = (await InputDialog.getPassword({ title: titel, label: 'Dein Dozentenschlüssel. Er bleibt in diesem Browser gespeichert.', okLabel: 'Starten', cancelLabel: 'Abbrechen' })).value;
        if (!schluessel || this.vorbei) {
          return;
        }
      }
      try {
        // Nach dem Neuladen der Seite geht es mit derselben ID weiter.
        const { id, zutritt } = JSON.parse(sessionStorage.getItem(RUNDE) ?? '{}');
        const runde = await holen(schluessel, id ? { id, zutritt } : null);
        if (this.vorbei || this.runde) {
          return;
        }
        localStorage.setItem(SCHLUESSEL, schluessel);
        return this.verbinden(runde, schluessel);
      } catch (fehler) {
        if ((fehler as { status?: number }).status !== 401) {
          Notification.warning((fehler as { status?: number }).status === 503 ? 'Es laufen gerade zu viele Live-Runden.' : ZUSTAND.weg[1], { autoClose: 8000 });
          void this.proben();
          return;
        }
        localStorage.removeItem(SCHLUESSEL);
        schluessel = null;
        titel = 'Dieser Schlüssel stimmt nicht oder ist gesperrt';
      }
    }
  }

  private verbinden(runde: IRunde, schluessel: string): void {
    const { id, zutritt } = (this.runde = runde);
    this.gross = true;
    this.gesperrt = false;
    this.lage = null;
    this.stand = LEER;
    this.verlauf = [];
    this.gemeldet.clear();
    const vorher = JSON.parse(sessionStorage.getItem(RUNDE) ?? 'null');
    this.gezeigt = new Set(vorher?.id === id ? vorher.gezeigt : []);
    this.material = null;
    this.materialHinweis = this.gesendet = '';
    this.schrittMerken();
    this.ablauf.panel.content.model?.contentChanged.connect(this.standPlanen, this);
    this.kommentare = [];
    this.kommentareAn = true;
    clearInterval(this.ortUhr);
    this.ortUhr = window.setInterval(() => this.ortSenden(), 500);
    void this.vorbereiten();
    this.leitung = new Leitung(id, `D${zutritt}`, {
      nachricht: m => {
        const neu = !this.verbunden;
        this.verbunden = true;
        if (m.art === 'stand') {
          const vorher = this.stand.signale;
          this.stand = m;
          this.mitschreiben(vorher);
          return neu ? this.zeigen() : this.zahlen();
        }
        if (m.art === 'kommentar') {
          this.kommentare.unshift({ text: String(m.text), zeit: new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) });
          this.kommentare.length = Math.min(this.kommentare.length, 100);
          return this.zeigen();
        }
        // Was vorn gilt, weiß diese Ansicht. Der Dienst hat es nach einem Neustart vergessen.
        this.leitung!.senden({ art: 'tuer', zu: this.gesperrt });
        this.leitung!.senden({ art: 'lage', lage: this.lage });
        this.leitung!.senden({ art: 'kommentare', an: this.kommentareAn });
        this.gesendet = this.ort = '';
        this.standSenden();
        if (!m.material && this.material?.namen && this.verteilt !== 'laeuft') {
          void this.verteilen();
        }
        this.zeigen();
      },
      getrennt: () => {
        this.verbunden = false;
        this.zeigen();
      },
      ende: code => {
        this.aufraeumen();
        if (code !== ENDE.runde) {
          Notification.warning(code === ENDE.ersetzt ? 'Die Live-Runde läuft in einem anderen Fenster weiter.' : 'Die Live-Runde ist beendet.', { autoClose: 8000 });
        }
        if (code !== ENDE.ersetzt) {
          this.auswertungAnbieten();
        }
      },
      vorher: () => holen(schluessel, { id, zutritt })
    });
    this.zeigen();
  }

  private aufraeumen(): void {
    this.leitung?.beenden();
    clearTimeout(this.standUhr);
    clearInterval(this.ortUhr);
    this.standUhr = 0;
    this.ablauf.panel.content.model?.contentChanged.disconnect(this.standPlanen, this);
    this.leitung = this.runde = null;
    this.verbunden = this.ansicht = false;
    sessionStorage.removeItem(RUNDE);
    if (!this.vorbei) {
      this.zeigen();
    }
  }

  /** Alle trennen. Beim Dienst ist danach nichts mehr da. */
  beenden(): void {
    const warAn = !!this.runde;
    this.leitung?.senden({ art: 'ende' });
    this.aufraeumen();
    if (warAn) {
      this.auswertungAnbieten();
    }
  }

  /** Nur wenn die Lektion es will. Gespeichert wird erst nach einem Klick, und nur in den eigenen Dateien. */
  private auswertungAnbieten(): void {
    void this.auswertungSpeichern().catch(fehler => void showErrorMessage('Auswertung', fehler));
  }
  private async auswertungSpeichern(): Promise<void> {
    const { contents, panel, lektion } = this.ablauf;
    const titel = (i: number) => `${i + 1}. ${lektion.schritte[i]?.titel ?? 'Rückblick'}`;
    const fragen = this.verlauf.filter(f => Object.keys(f.stimmen).length).map(f => ({ ...f, schritt: titel(f.schritt) }));
    const gemeldet = [...this.gemeldet].sort(([a], [b]) => a - b).map(([i, s]) => ({ schritt: titel(i), zeichen: SIGNALE.filter(([id]) => s[id]).map(([id, text]): [string, number] => [text, s[id]]) })).filter(g => g.zeichen.length);
    this.verlauf = [];
    this.gemeldet.clear();
    if (!lektion.auswertung || (!fragen.length && !gemeldet.length)) {
      return;
    }
    const jetzt = new Date();
    const text = rueckblick({ titel: lektion.titel, datum: jetzt.toLocaleDateString('de-DE'), fragen, gemeldet });
    const ordner = PathExt.dirname(panel.context.path);
    const stamm = `${PathExt.basename(lektion.quelle).replace(/\.(ipynb|sql)$/, '')}_auswertung_${jetzt.getFullYear()}-${String(jetzt.getMonth() + 1).padStart(2, '0')}-${String(jetzt.getDate()).padStart(2, '0')}`;
    const { button } = await showDialog({
      title: 'Auswertung der Live-Runde speichern?',
      body: 'Darin stehen nur Anzahlen: wie die Fragen ausgingen und wo Rückmeldungen kamen. Keine Namen, keine Kommentare. Die Datei liegt nur bei deinen Dateien.',
      buttons: [Dialog.cancelButton({ label: 'Nicht speichern' }), Dialog.okButton({ label: 'Speichern und ansehen' })]
    });
    if (!button.accept) {
      return;
    }
    const da = new Set(((await contents.get(ordner, { content: true })).content as { name: string }[]).map(d => d.name));
    let name = `${stamm}.md`;
    for (let i = 2; da.has(name); i++) {
      name = `${stamm}_${i}.md`;
    }
    const path = PathExt.join(ordner, name);
    await contents.save(path, { type: 'file', format: 'text', content: text });
    this.ablauf.ansehen(path);
  }
  /** Die Vorführung ist zu Ende. */
  schluss(): void {
    this.vorbei = true;
    clearInterval(this.probe);
    this.beenden();
  }

  // ---- Notebook und Stand ------------------------------------------------------------------

  private schrittMerken(): void {
    const { schritt } = this.ablauf.lektion;
    if (!this.gezeigt.has(schritt) || !sessionStorage.getItem(RUNDE)) {
      this.gezeigt.add(schritt);
      sessionStorage.setItem(RUNDE, JSON.stringify({ id: this.runde!.id, zutritt: this.runde!.zutritt, gezeigt: [...this.gezeigt] }));
    }
  }

  private async vorbereiten(): Promise<void> {
    const { runde } = this;
    const { contents, panel, lektion } = this.ablauf;
    this.verteilt = 'laeuft';
    try {
      const { name, skript } = await skriptZu(contents, panel.context.path);
      const namen = (await daneben(contents, panel.context.path, skript)).filter(d => d.gebraucht).map(d => d.name);
      if (this.runde !== runde) {
        return;
      }
      this.material = { name, skript, namen, text: '' };
      if ((skript.metadata as any)[MERKMAL].fassung !== lektion.fassung) {
        this.materialHinweis = 'Die Lektion wurde nach Beginn dieser Vorführung geändert. Damit Studierende deinen Code übernehmen können, beginne die Vorführung neu.';
      }
    } catch (fehler) {
      console.error(fehler);
      this.verteilt = 'nein';
      this.materialHinweis = 'Zu dieser Vorführung ist keine Lektion zu finden, deshalb geht kein Notebook mit.';
      return this.zeigen();
    }
    await this.verteilen();
    this.standSenden();
  }

  /** Schickt das Material an den Dienst. Er hält es nur, solange die Runde läuft. */
  private async verteilen(): Promise<void> {
    const { runde, material } = this;
    if (!runde || !material?.namen) {
      return;
    }
    this.verteilt = 'laeuft';
    this.zeigen();
    try {
      material.text ||= await packen(this.ablauf.contents, this.ablauf.panel.context.path, material.name, material.skript, material.namen);
      const a = await fetch(`${DIENST}/material/${runde.id}`, { method: 'POST', headers: { Authorization: `D${runde.zutritt}` }, body: material.text, signal: AbortSignal.timeout(60_000) });
      if (!a.ok) {
        throw new Error(a.status === 503 ? 'Der Live-Dienst hat gerade keinen Platz für das Notebook.' : 'Das Notebook ist nicht beim Live-Dienst angekommen.');
      }
      this.verteilt = 'ja';
    } catch (fehler) {
      if (this.runde === runde) {
        this.verteilt = 'fehler';
        this.materialHinweis = fehler instanceof TypeError || (fehler as Error).name === 'TimeoutError' ? 'Das Notebook ist nicht beim Live-Dienst angekommen.' : (fehler as Error).message;
      }
    }
    if (this.runde === runde) {
      this.zeigen();
    }
  }

  private async aendern(): Promise<void> {
    const { material, runde } = this;
    if (!material) {
      return;
    }
    const wahl = await auswaehlen(material.name, await daneben(this.ablauf.contents, this.ablauf.panel.context.path, material.skript), material.namen);
    if (wahl === undefined || this.runde !== runde) {
      return;
    }
    material.namen = wahl;
    material.text = '';
    this.materialHinweis = '';
    if (wahl) {
      await this.verteilen();
    } else {
      this.verteilt = 'nein';
      this.leitung?.senden({ art: 'material-weg' });
      this.zeigen();
    }
    this.standSenden();
  }

  /** Kommentare stehen nur hier, nie auf dem Beamer. Mit dem Ende der Runde sind sie weg. */
  kommentarfeld(): HTMLElement[] {
    const { kommentare, kommentareAn: an } = this;
    const schalter = knopf('', () => {
      this.kommentareAn = !an;
      this.leitung?.senden({ art: 'kommentare', an: !an });
      this.zeigen();
    });
    schalter.append(symbol(an ? 'offen' : 'gesperrt'), el('span', '', an ? 'Ausschalten' : 'Einschalten'));
    schalter.setAttribute('aria-label', an ? 'Kommentare ausschalten' : 'Kommentare einschalten');
    schalter.dataset.tipp = an ? 'Klick schaltet Kommentare für alle aus. Abstimmen und Rückmeldungen laufen weiter.' : 'Klick lässt Kommentare wieder zu.';
    return [el('div', 'binf-lektion-leiste binf-live-verteilt', el('span', '', an ? 'Kommentare sind erlaubt' : 'Kommentare sind aus'), schalter), ...(kommentare.length
      ? kommentare.map(k => el('div', 'binf-live-kommentar', el('small', '', k.zeit), el('span', '', k.text), bildknopf('richtig', 'Erledigt', () => { this.kommentare = this.kommentare.filter(x => x !== k); this.zeigen(); }, 'Erledigt, nicht mehr zeigen')))
      : [el('p', '', an ? 'Noch keine Kommentare.' : 'Niemand kann gerade schreiben.')])];
  }

  private materialZeile(): HTMLElement[] {
    const { material, verteilt } = this;
    const mehr = material?.namen?.length ?? 0;
    const text = { laeuft: 'Notebook wird verteilt …', ja: `Notebook verteilt${mehr ? `, dazu ${mehr === 1 ? 'eine Datei' : `${mehr} Dateien`}` : ''}`, nein: 'Kein Notebook verteilt', fehler: 'Notebook nicht verteilt' }[verteilt];
    const zeile = el('div', 'binf-lektion-leiste binf-live-verteilt', symbol('notebook'), el('span', '', text));
    zeile.dataset.tipp = verteilt === 'ja' ? 'Wer beitritt, bekommt das Notebook ohne Lösungen und Notizen und kann deinen Code bis hierher übernehmen. Offene Lücken bleiben dort offen.' : 'Studierende bekommen das Notebook beim Beitritt, ohne Lösungen und Notizen.';
    if (material && verteilt !== 'laeuft') {
      zeile.append(...(verteilt === 'fehler' ? [knopf('Noch einmal', () => this.verteilen())] : []), knopf('Ändern', () => this.aendern()));
    }
    const teile: HTMLElement[] = [zeile];
    if (verteilt === 'ja') {
      teile.push(el('small', '', 'Was du vorn programmierst, können alle mitnehmen.'));
    }
    if (this.materialHinweis && verteilt !== 'laeuft') {
      teile.push(el('p', 'binf-live-warnung', this.materialHinweis));
    }
    return teile;
  }

  /** Höchstens einmal in der Sekunde, auch wenn jemand ohne Pause tippt */
  private standPlanen(): void {
    this.standUhr ||= window.setTimeout(() => this.standSenden(), 1000);
  }
  private ortSenden(): void {
    const { cursor } = this.ablauf;
    const ort = JSON.stringify(cursor);
    if (cursor && this.material?.namen && ort !== this.ort && this.gezeigt.has(cursor[0]) && this.leitung?.senden({ art: 'ort', ort: cursor })) {
      this.ort = ort;
    }
  }
  /** Der Code, der vorn steht. Studierende übernehmen ihn nur, wenn sie es wollen. */
  private standSenden(): void {
    const { runde, material, ablauf } = this;
    clearTimeout(this.standUhr);
    this.standUhr = 0;
    if (!runde || !material || ablauf.panel.isDisposed) {
      return;
    }
    const { schritt, fassung } = ablauf.lektion;
    const stand = standVon(ablauf.codeStand(), material.skript, schritt, this.gezeigt);
    const { text, gekuerzt } = material.namen && stand.fassung === fassung ? verpacken(stand) : { text: '', gekuerzt: false };
    if (text !== this.gesendet && this.leitung?.senden({ art: 'vorn', vorn: text })) {
      this.gesendet = text;
    }
    if (gekuerzt && !this.materialHinweis) {
      this.materialHinweis = 'Dein Code ist zu lang, um ganz mitzugehen. Studierende können nur die späteren Schritte übernehmen.';
      this.zeigen();
    }
  }

  // ---- Frage ------------------------------------------------------------------------------

  private stellen(lage: ILage | null, neu = false): void {
    this.lage = lage;
    this.leitung?.senden({ art: 'lage', neu, lage });
    if (neu) {
      this.stand = { ...this.stand, stimmen: {}, frage: undefined };
    }
  }

  private mitschreiben(vorher: Record<string, number>): void {
    const { schritt } = this.ablauf.lektion;
    const frage = this.verlauf[this.verlauf.length - 1];
    if (frage && this.lage && this.fuer === frage.schritt) {
      // Nach einem Neustart des Dienstes fängt er bei null an. Was schon ausgewertet ist, bleibt stehen.
      if (this.lage.offen || this.stimmen) {
        Object.assign(frage, { stimmen: this.stand.stimmen, da: this.stand.da });
      }
    }
    const bisher = this.gemeldet.get(schritt) ?? {};
    for (const [id, n] of Object.entries(this.stand.signale)) {
      // Eine Rückmeldung gilt zwei Minuten, zählt hier aber nur bei dem Schritt, bei dem sie kam.
      bisher[id] = Math.min(this.stand.da, (bisher[id] ?? 0) + Math.max(0, n - (vorher[id] ?? 0)));
    }
    this.gemeldet.set(schritt, bisher);
  }

  private get stufe() {
    const s = this.ablauf.schritt;
    return s ? stufen(s, true)[this.ablauf.stufeJetzt] : undefined;
  }
  private get aufgeloest(): boolean {
    return !['anfang', 'arbeit', 'tipp', 'luecke', 'gefuellt', undefined].includes(this.stufe?.art);
  }

  /** Folgt der Vorführung: Ein anderer Schritt nimmt die Frage weg, die Auflösung schließt sie. */
  abgleichen(): void {
    if (!this.runde) {
      return;
    }
    this.schrittMerken();
    this.standPlanen();
    if (!this.lage) {
      return;
    }
    const { lektion, schritt } = this.ablauf;
    const { stufe } = this;
    if (this.fuer !== lektion.schritt) {
      this.stellen(null);
    } else if (this.aufgeloest) {
      // Die Wertetabelle löst sich vorn Zeile für Zeile auf. Ganz zu sehen ist sie erst am Ende.
      const ganz = stufe?.art !== 'zeile' || stufe.nr === schritt!.tabelle!.zeilen.length - 1;
      const richtig = ganz ? this.richtig : undefined;
      if (this.lage.offen || this.lage.richtig !== richtig) {
        this.stellen({ ...this.lage, offen: false, richtig });
      }
    }
  }

  /** Was es in diesem Schritt zum Mitmachen gibt */
  private frage() {
    const s = this.ablauf.schritt;
    return s ? this.frageVon(s, s.art === 'fehler' ? this.ablauf.codezeilen : []) : null;
  }
  private frageVon(s: IArbeitsschritt, code: string[] = []) {
    return frageZu(s, code, s.frage || FRAGEN[s.art] || s.titel);
  }

  private get stimmen(): number {
    return Object.values(this.stand.stimmen).reduce((a, b) => a + b, 0);
  }

  // ---- Referentenansicht ---------------------------------------------------------------------

  /** Der Abschnitt in der Referentenansicht */
  bedienung(): HTMLElement[] {
    const schalter = (zeichen: string, name: string, an: boolean, tun: () => void, hilfe: string) => {
      const k = bildknopf(zeichen, name, () => { tun(); this.zeigen(); }, hilfe);
      k.setAttribute('aria-pressed', String(an));
      return k;
    };
    const links = localStorage.getItem(SEITE) === 'links';
    const { lektion } = this.ablauf;
    const meine = this.lage && this.fuer === lektion.schritt ? this.lage : null;
    const haupt = (zeichen: string, text: string, tun: () => void) => {
      const k = knopf('', () => { tun(); this.zeigen(); }, 'binf-lektion-haupt binf-live-tun');
      k.append(symbol(zeichen), el('span', '', text));
      return k;
    };
    const kopf = el('div', 'binf-lektion-leiste',
      el('strong', 'binf-live-id', `${this.runde!.id.slice(0, 3)} ${this.runde!.id.slice(3)}`),
      el('span', 'binf-live-da'),
      schalter('qr', 'QR-Code groß', this.gross, () => (this.gross = !this.gross), this.gross ? 'QR-Code verkleinern und in die Ecke stellen' : 'QR-Code groß auf dem Beamer zeigen'),
      ...(this.gross ? [] : [bildknopf(links ? 'eckerechts' : 'eckelinks', links ? 'QR-Code nach rechts' : 'QR-Code nach links', () => { localStorage.setItem(SEITE, links ? 'rechts' : 'links'); this.zeigen(); }, links ? 'QR-Code in die rechte Ecke' : 'QR-Code in die linke Ecke')]),
      schalter(this.gesperrt ? 'gesperrt' : 'offen', 'Beitritt sperren', this.gesperrt, () => { this.gesperrt = !this.gesperrt; this.leitung?.senden({ art: 'tuer', zu: this.gesperrt }); }, this.gesperrt ? 'Wieder alle hereinlassen' : 'Niemanden mehr hereinlassen. Wer dabei ist, bleibt dabei.'),
      bildknopf('beenden', 'Live-Runde beenden', () => this.beenden(), 'Live-Runde beenden und alles löschen'));
    const teile: HTMLElement[] = [kopf];
    if (!this.verbunden) {
      teile.push(el('div', '', 'Verbindet … Die Vorführung läuft normal weiter.'));
    }
    const neu = meine ? null : this.frage();
    if (meine || (neu && !this.aufgeloest)) {
      const art = (meine ?? neu!.lage).art;
      teile.push(el('div', 'binf-live-balken'), el('div', 'binf-lektion-leiste', !meine
        ? haupt('abstimmung', art === 'wahl' ? 'Abstimmen lassen' : art === 'fertig' ? 'Fragen, wer fertig ist' : 'Alle mitmachen lassen', () => {
          this.fuer = lektion.schritt;
          this.gross = false;
          this.richtig = neu!.richtig;
          this.verlauf.push({ schritt: this.fuer, lage: neu!.lage, richtig: neu!.richtig, stimmen: {}, da: this.stand.da });
          this.stellen(neu!.lage, true);
        })
        : meine.offen ? haupt('richtig', art === 'fertig' ? 'Schließen' : 'Schließen und Ergebnis zeigen', () => this.stellen({ ...meine, offen: false }))
          : !this.aufgeloest && haupt('abstimmung', art === 'wahl' ? 'Noch einmal abstimmen' : 'Noch einmal', () => {
            this.verlauf.push({ ...this.verlauf[this.verlauf.length - 1], stimmen: {} });
            this.stellen({ ...meine, offen: true }, true);
          }) || ''));
    }
    if (meine) {
      const warnung = el('p', 'binf-live-warnung', 'Diese Frage ist nicht beim Live-Dienst angekommen, die Studierenden sehen sie nicht. Starte die Live-Runde neu.');
      warnung.setAttribute('role', 'alert');
      warnung.hidden = true;
      teile.push(warnung);
    } else if (!neu) {
      const naechste = lektion.schritte.findIndex((s, i) => i > lektion.schritt && this.frageVon(s));
      teile.push(el('div', '', `Hier gibt es nichts zum Mitmachen.${naechste < 0 ? '' : ` Die nächste Frage kommt in Schritt ${naechste + 1}.`}`));
    }
    teile.push(el('div', 'binf-live-zeichen'), ...this.materialZeile());
    return teile;
  }

  private balken(f: Pick<IGestellt, 'lage' | 'richtig' | 'stimmen' | 'da'>): HTMLElement[] {
    return auswerten(f.lage, f.stimmen, f.richtig, f.da).map((e: IErgebnis, i) => {
      const name = el('span', '', ...(f.lage.art === 'wahl' ? [el('b', '', buchstabe(i)), ' '] : []), ...satz(e.name).childNodes, ...(e.richtig ? [' ✓'] : []));
      const balken = el('div', '', name, el('strong', '', String(e.anzahl)), el('small', '', `${Math.round(100 * e.anteil)} %`));
      balken.style.setProperty('--anteil', `${100 * e.anteil}%`);
      return balken;
    });
  }

  /** Live-Ansicht: Rückmeldungen und alle Fragen dieser Runde mit Ergebnis */
  auswertung(): [zeichen: string, name: string, hilfe: string, kinder: HTMLElement[]][] {
    const titel = (i: number) => `${i + 1}. ${this.ablauf.lektion.schritte[i]?.titel ?? ''}`;
    // Die laufende Frage steht schon oben
    const laeuft = this.lage && this.fuer === this.ablauf.lektion.schritt;
    const fragen = (laeuft ? this.verlauf.slice(0, -1) : [...this.verlauf]).reverse();
    const gemeldet = [...this.gemeldet].filter(([, s]) => Object.values(s).some(Boolean)).sort(([a], [b]) => a - b);
    return [
      ['warnung', 'Rückmeldungen je Schritt', 'Rückmeldungen: wie viele bei welchem Schritt kamen', gemeldet.length
        ? gemeldet.map(([i, s]) => el('div', 'binf-live-schritt', el('strong', '', titel(i)), el('div', 'binf-live-zeichen', ...this.zeichen(s))))
        : [el('p', '', 'Noch keine Rückmeldungen. Hier siehst du später, bei welchem Schritt es gehakt hat.')]],
      ['abstimmung', 'Bisherige Fragen', 'Bisherige Fragen mit Ergebnis, die jüngste oben', fragen.length
        ? fragen.map(f => {
          const n = Object.values(f.stimmen).reduce((a, b) => a + b, 0);
          return el('div', 'binf-live-schritt', el('strong', '', titel(f.schritt)), satz(f.lage.frage), el('div', 'binf-live-balken', ...this.balken(f)), el('small', '', `${n} von ${f.da} haben geantwortet`));
        })
        : [el('p', '', 'Sobald eine Frage vorbei ist, steht ihr Ergebnis hier.')]]
    ];
  }

  private zeichen(signale: Record<string, number>): HTMLElement[] {
    return SIGNALE.filter(([id]) => signale[id]).map(([id, text, zeichen]) => el('span', '', symbol(zeichen), `${text}: `, el('strong', '', String(signale[id]))));
  }

  /** Zahlen in der Referentenansicht eintragen */
  eintragen(node: HTMLElement): void {
    const da = node.querySelector<HTMLElement>('.binf-live-da');
    if (!da) {
      return;
    }
    da.replaceChildren(this.punkt(this.verbunden ? 'gut' : 'schlecht'), symbol('gemeinsam'), String(this.stand.da));
    da.dataset.tipp = this.verbunden ? 'Verbunden. So viele Geräte machen mit.' : 'Keine Verbindung zum Dienst. Sie baut sich von selbst wieder auf.';
    const meine = this.lage && this.fuer === this.ablauf.lektion.schritt ? this.lage : null;
    node.querySelector('.binf-live-balken')?.replaceChildren(...(meine ? this.balken({ lage: meine, richtig: this.richtig, stimmen: this.stand.stimmen, da: this.stand.da }) : []));
    const warnung = node.querySelector<HTMLElement>('.binf-live-warnung');
    if (warnung) {
      warnung.hidden = !this.verbunden || this.stand.frage !== false;
    }
    node.querySelector('.binf-live-regie .binf-live-zeichen')!.replaceChildren(...this.zeichen(this.stand.signale).map(z => {
      z.dataset.tipp = 'In den letzten zwei Minuten';
      return z;
    }));
  }

  // ---- Beamer -----------------------------------------------------------------------------------

  /** QR-Code und Ergebnis im Fenster für den Beamer. Läuft nach jedem Abgleich. */
  aufBeamer(d: Document): void {
    const alt = d.querySelector('.binf-live');
    const links = localStorage.getItem(SEITE) === 'links';
    const klein = !!this.runde && !this.gross;
    d.body.classList.toggle('binf-live-links', klein && links);
    d.body.classList.toggle('binf-live-rechts', klein && !links);
    if (!this.runde) {
      alt?.remove();
      return;
    }
    const { id, qr } = this.runde;
    const text = `${id.slice(0, 3)} ${id.slice(3)}`;
    const offen = this.lage?.offen && this.fuer === this.ablauf.lektion.schritt;
    const merkmal = `${id} ${this.gross}`;
    let ebene = alt as HTMLElement | null;
    if (ebene?.dataset.stand !== merkmal) {
      const bild = d.createElement('div');
      bild.className = 'binf-live-qr';
      const svg = d.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', `-2 -2 ${qr.n + 4} ${qr.n + 4}`);
      const form = d.createElementNS('http://www.w3.org/2000/svg', 'path');
      form.setAttribute('d', qr.d);
      svg.append(form);
      bild.append(svg);
      ebene = el('div', `binf-live ${this.gross ? 'binf-live-gross' : ''}`, bild, el('div', '',
        ...(this.gross ? [el('p', '', 'Mach mit, am Handy oder in der BINF Bench'), el('p', 'binf-live-adresse', DIENST.replace(/^https?:\/\//, ''))] : []),
        el('strong', '', text), el('p', 'binf-live-anzahl')));
      ebene.dataset.stand = merkmal;
      alt?.remove();
      d.querySelector('.binf-publikum-schwarz')!.before(ebene);
    }
    const fertig = this.lage && this.fuer === this.ablauf.lektion.schritt ? this.lage : null;
    const anzahl = offen ? `${this.stimmen} von ${this.stand.da}${fertig!.art === 'fertig' ? ' fertig' : ''}` : fertig && !this.gross ? inWorten(fertig, this.stand.stimmen, this.richtig) : this.gross ? `${this.stand.da} dabei` : '';
    const feld = ebene.querySelector('.binf-live-anzahl')!;
    if (feld.textContent !== anzahl) {
      feld.textContent = anzahl;
    }
    // Ergebnis erst nach dem Schließen, sonst stimmen alle mit der Mehrheit.
    if (fertig && !fertig.offen && this.stimmen && (fertig.art === 'wahl' || fertig.art === 'zeile')) {
      const kennung = fertig.art === 'wahl' ? fertig.antworten!.map((_, i) => buchstabe(i)) : fertig.zeilen!.flatMap((z, i) => (z.trim() ? [String(i + 1)] : []));
      d.querySelectorAll<HTMLElement>('footer .binf-lektion-auswahl button').forEach((k, i) => {
        const anteil = `${Math.round((100 * (this.stand.stimmen[kennung[i]] ?? 0)) / this.stimmen)}`;
        k.classList.add('binf-live-ergebnis');
        k.style.setProperty('--anteil', `${anteil}%`);
        k.append(el('strong', '', `${anteil} %`));
      });
    }
  }
}
