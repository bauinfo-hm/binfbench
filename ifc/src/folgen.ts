/** An einer Live-Runde teilnehmen: dasselbe Modell, derselbe Blick, Fragen beantworten, Rückmeldung geben */
import { DIENST, ENDE, Leitung, SIGNALE } from '../../extensions/lektion/src/leitung.ts';
import { buchstabe, type ILage, lageLesen } from '../../extensions/lektion/src/umfrage.ts';
import { groesse } from './begriffe.ts';
import { pruefsumme } from './lesen.ts';
import { type IWerkzeug, MERKER } from './live.ts';
import { bildknopf, dateiWaehlen, el, gedrueckt, hinweis, knopf, reihe, satz, symbol, taste } from './oberflaeche.ts';
import { auspacken } from './paket.ts';
import { anwenden, fehlende, type IStand, standLesen } from './stand.ts';
import type { Umgebung } from './umgebung.ts';

const SCHLUSS: Record<number, string> = {
  [ENDE.runde]: 'Die Live-Runde ist beendet. Die Modelle bleiben hier offen.', [ENDE.gesperrt]: 'Die Live-Runde nimmt gerade niemanden mehr auf. Frag kurz vorn nach.',
  [ENDE.keineRunde]: 'Diese ID gibt es gerade nicht. Vergleiche sie mit der ID auf dem Beamer.', [ENDE.ersetzt]: 'Du nimmst jetzt in einem anderen Fenster an der Live-Runde teil.', [ENDE.voll]: 'Die Live-Runde ist voll.'
};
const KLINGT_AB = 120_000;
interface IMaterial {
  nr: number;
  karte: string;
  groesse: number;
}

export class Folgen {
  readonly node = el('div', 'live');
  private leitung: Leitung;
  private stand: IStand | null = null;
  /** Der Stand, der hier schon angewendet ist. undefined: Seitdem hat jemand selbst etwas verstellt. */
  private alt: IStand | undefined;
  private fremd = false;
  private mit = true;
  private material: IMaterial | null = null;
  /** Dieses Paket half nicht, es passt nicht zu dem, was vorn offen ist. */
  private umsonst = 0;
  private laedt = '';
  private lage: ILage | null = null;
  private wahl: string | null = null;
  private signale = new Map<string, number>();
  private knoepfe = new Map<string, HTMLButtonElement>();
  /** Bis dahin bewegt sich die Kamera noch von selbst. */
  private fliegt = 0;
  private anwendend = false;
  private ab: (() => void)[];
  private frage = el('div', 'frage');
  private modell = el('div', 'holen');
  private zurueck = taste('live', 'Zurück zur Ansicht von vorn', () => this.folgen(true), '', 'haupt zurueck');
  private verbindung = el('p', 'stand', 'Verbindet …');
  private kommentar = el('form');
  private antwort = el('p', 'stand');

  constructor(private u: Umgebung, private id: string, private w: IWerkzeug, private fertig: (meldung: string) => void) {
    this.verbindung.setAttribute('role', 'status');
    this.frage.setAttribute('aria-live', 'polite');
    this.antwort.setAttribute('role', 'status');
    this.zurueck.hidden = true;
    const buehne = document.querySelector('.buehne')!, groesse = new ResizeObserver(() => this.alt && this.anwenden());
    buehne.append(this.zurueck);
    groesse.observe(buehne);
    const signale = el('div', 'signale');
    for (const [s, text, zeichen] of SIGNALE) {
      const k = gedrueckt(taste(zeichen, text, () => {
        const an = !this.signale.has(s);
        if (this.leitung.senden(an ? s : `${s}-aus`)) {
          this.signalSetzen(s, an);
        }
      }, 'Vorn kommt nur die Anzahl an.'), false);
      this.knoepfe.set(s, k);
      signale.append(k);
    }
    const text = el('textarea');
    Object.assign(text, { rows: 2, maxLength: 200, placeholder: 'Frage oder Kommentar' });
    text.setAttribute('aria-label', 'Frage oder Kommentar');
    this.kommentar.append(text, el('button', '', 'Senden'), this.antwort, el('small', '', 'Anonym. Bitte keine Namen oder anderen persönlichen Angaben.'));
    this.kommentar.addEventListener('submit', e => {
      e.preventDefault();
      if (text.value.trim() && !this.leitung.senden(`K:${text.value.trim().slice(0, 200)}`)) {
        this.antwort.textContent = 'Gerade keine Verbindung.';
      }
    });
    this.node.append(el('div', 'leiste', symbol('live'), el('h2', 'name', `Live ${id.slice(0, 3)} ${id.slice(3)}`), bildknopf('beenden', 'Live-Runde verlassen', () => {
      this.beenden();
      this.fertig('');
    })), this.verbindung, this.modell, this.frage, el('h3', '', 'Rückmeldung nach vorn'), signale, this.kommentar);

    this.ab = [
      u.bei(['blick'], () => this.selbst()), u.bei(['auswahl', 'sicht'], () => this.selbst()),
      // Ein Modell, das auf anderem Weg dazukam, kann genau das fehlende sein.
      () => groesse.disconnect(), u.bei(['modelle'], () => !this.anwendend && (this.alt = undefined, this.anwenden(), this.zeigen()))
    ];
    sessionStorage.setItem(MERKER, JSON.stringify({ folgen: id }));
    const nummer = (sessionStorage['binf-ifc-nummer'] ??= Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('')) as string;
    this.leitung = new Leitung(id, `G${nummer}`, {
      nachricht: m => this.nachricht(m),
      getrennt: (versuch, warOffen) => {
        this.verbindung.textContent = !warOffen && versuch > 2 ? 'Keine Verbindung. Dein Netz lässt sie offenbar nicht durch, am Handy geht es auch über mobile Daten.' : 'Verbindet …';
        this.w.geaendert(false);
      },
      ende: code => {
        this.beenden();
        this.fertig(SCHLUSS[code] ?? 'Die Verbindung zur Live-Runde wurde getrennt. Tritt einfach noch einmal bei.');
      }
    });
    this.zeigen();
  }

  beenden(): void {
    this.leitung.beenden();
    this.ab.forEach(f => f());
    this.signale.forEach(x => clearTimeout(x));
    this.zurueck.remove();
    document.body.classList.remove('folgt');
    sessionStorage.removeItem(MERKER);
    this.w.geaendert(false);
  }

  private nachricht(m: any): void {
    this.verbindung.textContent = '';
    this.w.geaendert(true);
    if (m.art === 'da') {
      this.kommentar.hidden = !m.kommentare;
      this.wahl = m.wahl;
      SIGNALE.forEach(([s]) => this.signalSetzen(s, m.signale?.includes(s)));
      this.material = m.material;
      this.vorn(m.vorn);
      this.lage = lageLesen(m.lage);
    } else if (m.art === 'vorn') {
      return this.vorn(m.vorn);
    } else if (m.art === 'material') {
      this.material = m.material;
    } else if (m.art === 'kommentare') {
      this.kommentar.hidden = !m.an;
    } else if (m.art === 'kommentar') {
      this.antwort.textContent = m.ok ? 'Ist vorn angekommen.' : String(m.grund);
      if (m.ok) {
        this.kommentar.querySelector('textarea')!.value = '';
      }
      return;
    } else if (m.art === 'lage') {
      if (m.neu) {
        this.wahl = null;
      }
      this.lage = lageLesen(m.lage);
      if (this.lage?.offen && m.neu) {
        this.w.zeigen();
      }
    }
    this.zeigen();
  }

  // ---- Dem Blick von vorn folgen

  private vorn(text: unknown): void {
    const neu = standLesen(text), anders = JSON.stringify(neu?.m.map(m => [m.s, m.o])) !== JSON.stringify(this.stand?.m.map(m => [m.s, m.o])) || neu?.a?.titel !== this.stand?.a?.titel;
    this.fremd = !neu && !!text;
    this.stand = neu;
    this.anwenden();
    if (anders || this.fremd) {
      this.zeigen();
    }
  }
  private anwenden(): void {
    const { stand, u } = this;
    if (!this.mit || !stand || !u.modelle.some(m => stand.m.some(x => x.s === m.summe))) {
      return;
    }
    const vorher = u.gefuehrt;
    this.anwendend = u.gefuehrt = true;
    // Kommen Nachrichten dicht hintereinander, gleitet die Kamera von einer zur nächsten.
    const dicht = performance.now() < this.fliegt + 300;
    this.fliegt = performance.now() + 700;
    try {
      anwenden(u, stand, dicht ? 280 : true, this.alt);
      this.alt = stand;
    } finally {
      this.anwendend = false;
      u.gefuehrt = vorher;
    }
  }
  /** Wer selbst dreht oder klickt, will selbst schauen. Die Ansicht von vorn wartet so lange. */
  private selbst(): void {
    if (!this.u.gefuehrt && this.mit && this.stand && this.alt) {
      this.folgen(false);
    }
  }
  private folgen(an: boolean): void {
    this.mit = an;
    this.alt = undefined;
    if (an) {
      this.anwenden();
    }
    this.zeigen();
  }

  // ---- Modelle holen

  private async holen(): Promise<void> {
    const { material, stand } = this;
    const fehlt = stand ? fehlende(this.u, stand) : [];
    try {
      // Was ohnehin öffentlich im Netz liegt, kommt von dort und belastet den Dienst nicht.
      for (const m of fehlt.filter(x => x.u)) {
        this.laden(`${m.n} wird geladen …`);
        await this.w.ausNetz(m.u!, m.n);
      }
      if (material && fehlt.some(x => !x.u)) {
        this.laden(`Modelle werden geladen (${groesse(material.groesse)}) …`);
        let a = await fetch(`${DIENST}/material/${this.id}/${material.karte}`);
        for (let i = 0; a.status === 503 && i < 8; i++) {
          // Alle holen zugleich. Der Dienst lässt sie nacheinander heran.
          await new Promise(w => setTimeout(w, 800 + Math.random() * 1500));
          a = await fetch(`${DIENST}/material/${this.id}/${material.karte}`);
        }
        if (!a.ok) {
          throw new Error(String(a.status));
        }
        const dateien = auspacken(new Uint8Array(await a.arrayBuffer()));
        if (dateien) {
          await this.w.oeffnen(dateien);
        }
        if (!stand || fehlende(this.u, stand).some(x => !x.u)) {
          this.umsonst = material.nr;
        }
      }
    } catch (e) {
      console.warn(e);
      hinweis('Das Modell ist nicht angekommen. Versuch es gleich noch einmal.');
    }
    this.laden('');
  }
  private laden(text: string): void {
    this.laedt = text;
    this.zeigen();
  }
  private async eigene(): Promise<void> {
    const dateien = await dateiWaehlen('.ifc,.ifczip', true), fehlt = this.stand ? fehlende(this.u, this.stand) : [];
    for (const d of dateien) {
      const summe = await pruefsumme(await d.arrayBuffer());
      if (fehlt.some(m => m.s === summe)) {
        await this.w.oeffnen([{ name: d.name, daten: d }]);
      } else {
        hinweis(`${d.name} ist nicht dieselbe Datei wie vorn. Vielleicht ist es eine andere Fassung.`, 8000);
      }
    }
  }

  private holenZeigen(): HTMLElement[] {
    const { stand, material, fremd } = this;
    if (fremd) {
      const a = el('a', 'knopf', 'In der Programmierumgebung öffnen');
      a.href = `../lab/index.html?live=${this.id}`;
      return [satz('In dieser Runde geht es um ein Notebook, nicht um ein Modell. Abstimmen kannst du auch hier.'), a];
    }
    if (!stand?.m.some(m => m.o)) {
      return [satz('Du bist dabei. Sobald vorn ein Modell offen ist, erscheint es hier.')];
    }
    const fehlt = fehlende(this.u, stand);
    if (this.laedt) {
      return [satz(this.laedt)];
    }
    if (fehlt.length) {
      const adressen = [...new Set(fehlt.flatMap(m => (m.u && !m.u.startsWith(location.origin) ? [new URL(m.u).hostname] : [])))];
      const geht = fehlt.every(m => m.u) || (material && material.nr !== this.umsonst) || fehlt.some(m => m.u);
      return [satz(`Vorn ist offen: **${fehlt.map(m => `${m.n.replaceAll('*', '')} (${groesse(m.g)})`).join(', ')}**`),
        ...(geht ? [taste('einlesen', fehlt.length === 1 ? 'Modell holen' : 'Modelle holen', () => this.holen(), adressen.length ? `Kommt von ${adressen.join(', ')}` : '', 'haupt')]
          : [satz('Vorn ist das Modell noch nicht verteilt. Hast du die Datei schon, zum Beispiel aus Moodle?')]),
        taste('dateien', 'Eigene Datei öffnen', () => this.eigene(), 'Wenn du genau diese Datei schon auf deinem Gerät hast'), ...(adressen.length ? [el('small', '', `Das Modell kommt von ${adressen.join(', ')}.`)] : [])];
    }
    return [reihe<'mit' | 'selbst'>('Ansicht', [['mit', 'Folgen'], ['selbst', 'Selbst erkunden']], this.mit ? 'mit' : 'selbst', w => this.folgen(w === 'mit')),
      el('small', '', this.mit ? 'Du siehst, was vorn zu sehen ist. Drehst du selbst, schaust du allein weiter.' : 'Vorn geht es weiter, du schaust dich selbst um.'),
      ...(stand.a ? [el('div', 'antwort', el('strong', '', stand.a.titel), el('p', 'freitext', stand.a.text))] : [])];
  }

  // ---- Fragen und Rückmeldung

  private signalSetzen(s: string, an: boolean): void {
    clearTimeout(this.signale.get(s));
    this.signale.delete(s);
    if (an) {
      this.signale.set(s, window.setTimeout(() => this.signalSetzen(s, false), KLINGT_AB));
    }
    gedrueckt(this.knoepfe.get(s)!, an);
  }

  private zeigen(): void {
    const { stand, lage } = this;
    document.body.classList.toggle('folgt', this.mit && !!stand);
    this.zurueck.hidden = this.mit || !stand || !this.u.modelle.length;
    const merk = (document.activeElement as HTMLElement | null)?.textContent, innen = this.node.contains(document.activeElement);
    this.modell.replaceChildren(...this.holenZeigen());
    this.frage.hidden = !lage;
    this.frage.replaceChildren(...(lage ? this.antworten(lage) : []));
    if (innen && !this.node.contains(document.activeElement)) {
      [...this.node.querySelectorAll('button')].find(k => k.textContent === merk)?.focus();
    }
  }

  private antworten(lage: ILage): HTMLElement[] {
    const geben = (x: string | null) => {
      if (this.leitung.senden(x ?? '-')) {
        this.wahl = x;
        this.zeigen();
      }
    };
    const titel = satz(lage.frage, 'titel');
    if (lage.art === 'fertig') {
      const k = gedrueckt(taste('richtig', 'Ich bin fertig', () => geben(this.wahl ? null : 'J')), !!this.wahl);
      k.disabled = !lage.offen;
      return [titel, k, el('small', '', !lage.offen ? 'Weiter geht es vorn.' : this.wahl ? 'Gemeldet. Ein zweiter Klick nimmt es zurück.' : 'Melde dich hier, wenn du so weit bist.')];
    }
    if (lage.art !== 'wahl') {
      return [titel, satz('Diese Übung geht nur in der Programmierumgebung.')];
    }
    const { wahl } = this;
    return [titel, ...lage.antworten!.map((a, i) => {
      const b = buchstabe(i), k = gedrueckt(knopf('', () => geben(b), 'antwortknopf'), wahl === b);
      k.append(el('b', '', b), el('span', '', a), ...(lage.richtig === b ? [el('span', '', '✓')] : []));
      k.disabled = !lage.offen;
      k.classList.toggle('stimmt', lage.richtig === b);
      return k;
    }), el('small', '', lage.offen ? (wahl ? 'Gezählt. Du kannst dich noch umentscheiden.' : 'Vorn kommt nur die Anzahl an.') : lage.richtig && wahl ? (wahl === lage.richtig ? 'Richtig.' : 'Das kam anders heraus.') : 'Die Abstimmung ist geschlossen.')];
  }
}
