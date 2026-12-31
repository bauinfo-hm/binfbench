/** Referentenansicht neben dem Notebook: Uhrzeit, Notizen, was als Nächstes kommt, Lösung und Ablauf. */
import { Widget } from '@lumino/widgets';

import type { Ablauf } from './ablauf.ts';
import { el, herunterladen, knopf, satz } from './bau.ts';
import { ARTEN, mitschrift, stufen } from './format.ts';
import type { Publikum } from './publikum.ts';

export class Regie extends Widget {
  private zuletzt = -1;
  private uhr = 0;
  private zeit = el('div', 'binf-regie-zeit');
  private inhalt = el('div', 'binf-regie-inhalt');
  private stand = el('div', 'binf-regie-stand');

  constructor(private ablauf: Ablauf, private publikum: Publikum, private tun: { publikum(): void; bildschirme: (() => void) | null; variablen: (() => void) | null; beenden(): void }) {
    super();
    ablauf.beginnen();
    this.id = 'binf-regie';
    this.addClass('binf-lektion-seite');
    this.addClass('binf-regie');
    this.title.label = 'Referentenansicht';
    this.title.closable = false;
    const uhr = (tun: 'halten' | 'null') => {
      this.ablauf.uhr(tun);
      halten.textContent = this.ablauf.lektion.pause ? 'Weiterlaufen' : 'Anhalten';
      this.ticken();
    };
    const halten = knopf(ablauf.lektion.pause ? 'Weiterlaufen' : 'Anhalten', () => uhr('halten'), '', 'Hält die Zeit an, zum Beispiel in der Pause');
    this.zeit.append(this.stand, el('div', 'binf-lektion-leiste', halten, knopf('Auf null', () => uhr('null'), '', 'Die Zeit beginnt von vorn')));
    this.node.append(this.zeit, this.inhalt);
    // Wer gerade programmiert, tippt nach einem Klick hier gleich weiter.
    this.node.addEventListener('mousedown', e => (e.target as Element).closest('button') && e.preventDefault());
    this.uhr = window.setInterval(() => this.ticken(), 1000);
    this.zeigen();
  }

  dispose(): void {
    clearInterval(this.uhr);
    super.dispose();
  }

  private ticken(): void {
    this.publikum.ticken();
    const { schritte, schritt, beginn = Date.now(), pause } = this.ablauf.lektion;
    const s = Math.floor(((pause ?? Date.now()) - beginn) / 1000);
    const summe = (bis: number) => schritte.slice(0, bis).reduce((n, x) => n + (x.minuten ?? 0), 0);
    const gesamt = summe(schritte.length);
    let plan = '';
    if (gesamt) {
      const zuviel = Math.floor(s / 60 - summe(schritt + 1));
      const voraus = Math.floor(summe(schritt) - s / 60);
      plan = ` von geplant ${gesamt} min${zuviel >= 1 ? `, ${zuviel} min hinter dem Plan` : voraus >= 1 ? `, ${voraus} min voraus` : ', im Plan'}`;
    }
    this.stand.replaceChildren(
      el('strong', '', new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })),
      el('span', '', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}${pause ? ', angehalten' : ''}${plan}`),
      ...(this.publikum.offen && this.publikum.uhr ? [el('span', 'binf-lektion-ort', this.publikum.uhrzeit())] : []),
      ...(this.publikum.offen && this.publikum.schwarz ? [el('span', 'binf-lektion-ort', 'Der Beamer ist schwarz')] : [])
    );
  }

  /** Was das Publikum nach dem nächsten „Weiter“ sieht */
  private danach(): HTMLElement[] {
    const { lektion, schritt: s, stufeJetzt } = this.ablauf;
    if (!s) {
      return [el('p', '', 'Das war der letzte Schritt.')];
    }
    const n = stufen(s, true)[stufeJetzt + 1];
    if (n) {
      switch (n.art) {
        case 'ergebnis': return [el('p', '', 'Der Code läuft, und die Ausgabe erscheint.')];
        case 'erklaerung': {
          const e = s.erklaerungen![n.nr];
          return [satz(`${e.zeile ? `Zeile ${e.zeile}: ` : ''}${e.text}`)];
        }
        case 'tipp': return [satz(`Tipp: ${s.tipps![n.nr]}`)];
        case 'loesung': return [el('p', '', 'Die Lösung erscheint.')];
        default: return [satz(`Merke: ${s.merke}`)];
      }
    }
    const f = lektion.schritte[lektion.schritt + 1];
    const code = this.ablauf.codeVon(lektion.schritt + 1).split('\n').slice(0, 10).join('\n');
    return f ? [el('p', '', el('span', 'binf-lektion-art', `${ARTEN[f.art].name} `), el('strong', '', f.titel)), ...(f.frage ? [satz(f.frage)] : []), ...(code ? [el('pre', '', code)] : [])] : [el('p', '', 'Rückblick mit allen Merksätzen')];
  }

  private mitschrift(): HTMLElement {
    const { panel } = this.ablauf;
    return el('section', '', el('h2', '', 'Für deine Studierenden'),
      el('p', '', 'Alles, was bis hierher zu sehen war, mit deinem live geschriebenen Code und den Merksätzen. Deine Notizen sind nicht dabei.'),
      knopf('Mitschrift herunterladen', () => herunterladen(
        panel.context.path.split('/').pop()!.replace(/(_vorfuehrung)?\.ipynb$/, '_mitschrift.ipynb'),
        JSON.stringify(mitschrift(panel.context.model.toJSON() as any), null, 1))));
  }

  zeigen(): void {
    const { lektion, schritt: s } = this.ablauf;
    const { publikum } = this;
    const { scrollTop } = this.node;
    const an = (k: HTMLButtonElement, gedrueckt: boolean) => {
      k.setAttribute('aria-pressed', String(gedrueckt));
      return k;
    };
    const liste = el('ol', 'binf-regie-ablauf', ...lektion.schritte.map((x, i) => {
      const k = knopf(`${i + 1}. ${x.titel}`, () => this.ablauf.gehe(i));
      if (i === lektion.schritt) {
        k.setAttribute('aria-current', 'step');
      }
      if (x.minuten) {
        k.append(el('small', '', `${x.minuten} min`));
      }
      return el('li', '', k);
    }));
    const stellen = (bis: number) => {
      publikum.uhr = bis;
      this.zeigen();
    };
    const antwort = s?.richtig && s.antworten?.[s.richtig - 1];
    const teile = [
      el('div', 'binf-lektion-leiste',
        ...(publikum.offen
          ? [
            an(knopf('Zeiger', () => { publikum.zeiger = !publikum.zeiger; this.zeigen(); }, '', 'Zeigt deine Maus als roten Punkt auf dem Beamer'), publikum.zeiger),
            an(knopf('Schwarz', () => { publikum.verdunkeln(); this.zeigen(); }, '', 'Beamer schwarz schalten, damit alle zu dir schauen (Taste B)'), publikum.schwarz),
            knopf('A−', () => publikum.groesse(-0.2), '', 'Schrift auf dem Beamer kleiner'),
            knopf('A+', () => publikum.groesse(0.2), '', 'Schrift auf dem Beamer größer')
          ]
          : [knopf('Publikumsfenster öffnen', this.tun.publikum, 'binf-lektion-haupt', 'Zeigt die Lektion in einem eigenen Fenster für den Beamer')]),
        ...(this.tun.bildschirme ? [knopf('Bildschirme', this.tun.bildschirme, '', 'Auswählen, wer auf welchem Bildschirm was sieht')] : []),
        ...(publikum.offen && !publikum.voll ? [knopf('Vollbild', () => publikum.vollbild(true), '', 'Die Ansicht der Studierenden füllt den ganzen Bildschirm')] : []),
        ...(this.tun.variablen ? [knopf('Variablen', this.tun.variablen, '', 'Zeigt die Variablen, auch auf dem Beamer')] : []),
        knopf('Beenden', this.tun.beenden, '', 'Vorführung beenden')),
      ...(s?.notiz ? [el('section', 'binf-regie-notiz', el('h2', '', 'Deine Notiz'), satz(s.notiz))] : []),
      ...(s ? [] : [this.mitschrift()]),
      el('section', '', el('h2', '', 'Mit „Weiter“ kommt'), ...this.danach()),
      ...(s?.varianten?.length ? [el('section', '', el('h2', '', 'Varianten für die Zelle'), el('div', 'binf-lektion-leiste', ...this.ablauf.varianten()))] : []),
      ...(s?.hinweise?.length ? [el('section', '', el('h2', '', 'Hinweise zum Einblenden'), ...s.hinweise.map((h, i) => {
        const k = an(knopf('', () => {
          this.ablauf.einwurf = this.ablauf.einwurf === i ? -1 : i;
          this.ablauf.zeigen();
        }, 'binf-regie-einwurf', 'Beim Publikum zeigen oder wieder wegnehmen'), this.ablauf.einwurf === i);
        k.append(...satz(h).childNodes);
        return k;
      }))] : []),
      ...(antwort ? [el('section', '', el('h2', '', 'Richtig ist'), satz(antwort))] : []),
      ...(s?.loesungCode ? [el('section', '', el('h2', '', 'Lösung, nur für dich'), el('pre', '', s.loesungCode))] : []),
      ...(publikum.offen ? [el('section', '', el('h2', '', 'Zeit zum Arbeiten, läuft auf dem Beamer mit'), el('div', 'binf-lektion-leiste',
        ...(publikum.uhr
          ? [knopf('+1 min', () => stellen(Math.max(publikum.uhr, Date.now()) + 60_000)), knopf('Zeit beenden', () => stellen(0))]
          : [2, 5, 10].map(n => knopf(`${n} min`, () => stellen(Date.now() + n * 60_000))))))] : []),
      el('section', '', el('h2', '', 'Ablauf'), liste),
      ...(s ? [this.mitschrift()] : [])
    ];
    this.inhalt.replaceChildren(...teile);
    // Ein neuer Schritt beginnt oben bei der Notiz, sonst bleibt die Ansicht, wo sie ist.
    this.node.scrollTop = this.zuletzt === lektion.schritt ? scrollTop : 0;
    if (this.zuletzt !== lektion.schritt && publikum.uhr && publikum.uhr < Date.now()) {
      publikum.uhr = 0;
    }
    this.zuletzt = lektion.schritt;
    this.ticken();
  }
}
