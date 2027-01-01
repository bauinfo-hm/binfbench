/** Referentenansicht neben dem Notebook: Uhrzeit, Notizen, was als Nächstes kommt, Lösung und Ablauf. */
import { Widget } from '@lumino/widgets';

import type { Ablauf } from './ablauf.ts';
import { bildknopf, el, herunterladen, knopf, satz, symbol, tooltips } from './bau.ts';
import { SYMBOLE } from './ablauf.ts';
import { artName, mitschrift } from './format.ts';
import { sqlAus } from './sql.ts';
import { Live } from './live.ts';
import type { Publikum } from './publikum.ts';
import { LEER } from './uebungen.ts';

/** Ohne die Einrückung, die alle Zeilen gemeinsam haben */
const buendig = (code: string) => {
  const weg = Math.min(...code.split('\n').filter(z => z.trim()).map(z => z.match(/^\s*/)![0].length));
  return code.split('\n').map(z => z.slice(weg)).join('\n');
};
const minuten = (n: number) => `${n} min`;

export class Regie extends Widget {
  private zuletzt = -1;
  private takt = 0;
  private zeit = el('div', 'binf-regie-zeit');
  private leiste = el('div', 'binf-regie-leiste');
  private inhalt = el('div', 'binf-regie-inhalt');
  private ort = el('div', 'binf-regie-ort');
  private tipp = tooltips(this.node);
  private live: Live;

  constructor(private ablauf: Ablauf, private publikum: Publikum, private tun: { zurueck(): void; publikum(): void; bildschirme: (() => void) | null; variablen: (() => void) | null; beenden(): void }) {
    super();
    ablauf.beginnen();
    this.live = new Live(ablauf, () => this.zeigen(), () => this.zahlen());
    publikum.zusatz = d => this.live.aufBeamer(d);
    this.id = 'binf-regie';
    this.addClass('binf-lektion-seite');
    this.addClass('binf-regie');
    this.title.label = 'Referentenansicht';
    this.title.closable = false;
    this.leiste.setAttribute('role', 'toolbar');
    this.leiste.setAttribute('aria-label', 'Vorführung');
    this.ort.setAttribute('role', 'status');
    this.node.append(this.zeit, this.leiste, this.ort, this.inhalt);
    this.ortZeigen();
    // Wer gerade programmiert, tippt nach einem Klick hier gleich weiter.
    this.node.addEventListener('mousedown', e => (e.target as Element).closest('button') && e.preventDefault());
    this.takt = window.setInterval(() => this.ticken(), 1000);
    this.zeigen();
  }

  dispose(): void {
    clearInterval(this.takt);
    this.live.schluss();
    this.tipp.weg();
    super.dispose();
  }

  /** Liegt ein anderer Tab über der Vorführung, steht hier, was auf dem Beamer ist, und der Weg zurück. */
  ortZeigen(): void {
    const verdeckt = !this.ablauf.panel.isVisible;
    if (verdeckt === !!this.ort.childElementCount) {
      return;
    }
    const zurueck = knopf('Zurück zur Vorführung', this.tun.zurueck, 'binf-lektion-haupt', 'Holt den Tab nach vorn, der auf dem Beamer zu sehen ist');
    this.ort.replaceChildren(...(verdeckt ? [symbol('bildschirme'), el('span', '', 'Du siehst gerade einen anderen Tab. Auf dem Beamer ist weiter die Lektion.'), zurueck] : []));
  }

  // ---- Zeit -----------------------------------------------------------------------------

  private zeitZeigen(): void {
    const { pause, schritte, schritt } = this.ablauf.lektion;
    const gesamt = this.geplant(schritte.length);
    const uhr = (tun: 'halten' | 'null') => {
      this.ablauf.uhr(tun);
      this.zeitZeigen();
    };
    const plan = el('div', 'binf-regie-plan', el('i'), el('b'));
    plan.dataset.tipp = `Geplant sind ${gesamt} min. Blau ist die vergangene Zeit, der Rahmen zeigt, wann dieser Schritt dran ist.`;
    plan.hidden = !gesamt;
    const anteil = (n: number) => `${Math.min(100, (100 * n) / (gesamt || 1))}%`;
    (plan.lastChild as HTMLElement).style.left = anteil(this.geplant(schritt));
    (plan.lastChild as HTMLElement).style.width = anteil(schritte[schritt]?.minuten ?? 0);
    this.zeit.replaceChildren(
      el('strong'),
      el('div', 'binf-regie-lauf', el('div', 'binf-regie-stand', el('span'), el('em'),
        bildknopf(pause ? 'ausfuehren' : 'pause', pause ? 'Weiterlaufen' : 'Anhalten', () => uhr('halten'), pause ? 'Zeit weiterlaufen lassen' : 'Zeit anhalten, zum Beispiel in der Pause'),
        bildknopf('neustart', 'Auf null', () => uhr('null'), 'Zeit von vorn beginnen')), plan));
    this.ticken();
  }

  private geplant(bis: number): number {
    return this.ablauf.lektion.schritte.slice(0, bis).reduce((n, x) => n + (x.minuten ?? 0), 0);
  }

  private ticken(): void {
    const { schritte, schritt, beginn = Date.now(), pause } = this.ablauf.lektion;
    const s = Math.floor(((pause ?? Date.now()) - beginn) / 1000);
    const gesamt = this.geplant(schritte.length);
    const setzen = (wo: string, text: string) => {
      const e = this.node.querySelector<HTMLElement>(wo);
      if (e && e.textContent !== text) {
        e.textContent = text;
      }
      return e;
    };
    setzen('.binf-regie-zeit > strong', new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }));
    setzen('.binf-regie-stand span', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}${gesamt ? ` / ${minuten(gesamt)}` : ''}`);
    const zuviel = Math.floor(s / 60 - this.geplant(schritt + 1));
    const voraus = Math.floor(this.geplant(schritt) - s / 60);
    const lage = setzen('.binf-regie-stand em', pause ? 'angehalten' : !gesamt ? '' : zuviel >= 1 ? `${zuviel} min zurück` : voraus >= 1 ? `${voraus} min voraus` : 'im Plan');
    if (lage) {
      lage.dataset.lage = pause ? 'pause' : zuviel >= 1 && gesamt ? 'spaet' : 'gut';
    }
    const balken = this.node.querySelector<HTMLElement>('.binf-regie-plan i');
    if (balken) {
      balken.style.width = `${Math.min(100, (100 * s) / 60 / (gesamt || 1))}%`;
    }
    const rest = setzen('.binf-regie-rest', this.ablauf.restzeit());
    rest?.toggleAttribute('data-um', this.ablauf.arbeitetBis <= Date.now());
  }

  // ---- Knöpfe -----------------------------------------------------------------------------

  private leisteZeigen(): void {
    const { publikum, ablauf } = this;
    const schalter = (k: HTMLButtonElement, an: boolean) => {
      k.setAttribute('aria-pressed', String(an));
      return k;
    };
    const gruppe = (...knoepfe: (HTMLElement | false | null)[]) => el('div', '', ...knoepfe.filter(k => !!k));
    const oeffnen = knopf('', this.tun.publikum, 'binf-lektion-haupt');
    oeffnen.append(symbol('bildschirme'), el('span', '', 'Publikumsfenster öffnen'));
    this.leiste.replaceChildren(
      ...(publikum.offen
        ? [gruppe(
          schalter(bildknopf('zeiger', 'Zeiger', () => { publikum.zeiger = !publikum.zeiger; this.zeigen(); }, 'Zeiger: deine Maus als roter Punkt auf dem Beamer'), publikum.zeiger),
          schalter(bildknopf('schwarz', 'Schwarz', () => { publikum.verdunkeln(); this.zeigen(); }, 'Beamer schwarz, alle schauen zu dir (Taste B)'), publikum.schwarz)),
        gruppe(
          bildknopf('kleiner', 'Schrift kleiner', () => publikum.groesse(-0.2), 'Schrift auf dem Beamer kleiner'),
          bildknopf('groesser', 'Schrift größer', () => publikum.groesse(0.2), 'Schrift auf dem Beamer größer'))]
        : [oeffnen]),
      gruppe(
        Live.moeglich && (this.live.laeuft
          ? schalter(bildknopf('abstimmung', 'Live-Ansicht', () => { this.live.ansicht = !this.live.ansicht; this.zeigen(); }, this.live.ansicht ? 'Zurück zu Notizen, Lösung und Ablauf' : 'Live-Ansicht: alle Ergebnisse und Rückmeldungen dieser Runde'), this.live.ansicht)
          : this.live.knopfStarten()),
        ...this.datenbankKnoepfe(),
        !ablauf.datenbank && this.tun.variablen && bildknopf('variablen', 'Variablen', this.tun.variablen, 'Variablen zeigen, auch auf dem Beamer'),
        this.tun.bildschirme && bildknopf('bildschirme', 'Bildschirme', this.tun.bildschirme, 'Bildschirme: wer sieht was?'),
        publikum.offen && !publikum.voll && bildknopf('vollbild', 'Vollbild', () => publikum.vollbild(true), 'Vollbild für die Studierenden')),
      gruppe(
        bildknopf('sichern', 'Mitschrift herunterladen', () => this.mitschrift(), 'Mitschrift für deine Studierenden: alles bis hierher, mit deinem Code, ohne deine Notizen'),
        bildknopf('beenden', 'Beenden', this.tun.beenden, 'Vorführung beenden'))
    );
  }

  /** In SQL statt der Variablen: was das Publikum von der Datenbank sieht. Ein zweiter Klick blendet sie aus. */
  private datenbankKnoepfe(): HTMLButtonElement[] {
    const bild = this.ablauf.datenbank;
    return bild ? ([['tabelle', 'Tabellen', 'tabellen'], ['varianten', 'Beziehungen', 'beziehungen']] as const).map(([zeichen, name, sicht]) => {
      const an = bild.sicht === sicht;
      const k = bildknopf(zeichen, name, () => bild.zeigen(an ? 'aus' : sicht), an ? `${name} ausblenden, auch auf dem Beamer` : `${name} der Datenbank zeigen, auch auf dem Beamer`);
      k.setAttribute('aria-pressed', String(an));
      return k;
    }) : [];
  }

  private mitschrift(): void {
    const { panel } = this.ablauf;
    if (this.ablauf.datenbank) {
      const fertig = mitschrift(panel.context.model.toJSON() as any);
      herunterladen(panel.context.path.split('/').pop()!.replace(/(_vorfuehrung)?\.ipynb$/, '_mitschrift.sql'), sqlAus(fertig));
      return;
    }
    herunterladen(
      panel.context.path.split('/').pop()!.replace(/(_vorfuehrung)?\.ipynb$/, '_mitschrift.ipynb'),
      JSON.stringify(mitschrift(panel.context.model.toJSON() as any), null, 1));
  }

  // ---- Inhalt ------------------------------------------------------------------------------

  /** Was das Publikum nach dem nächsten „Weiter“ sieht */
  private danach(): HTMLElement[] {
    const { lektion, schritt: s, naechste: n } = this.ablauf;
    if (!s) {
      return [el('p', '', 'Das war der letzte Schritt.')];
    }
    if (n) {
      switch (n.art) {
        case 'luecke': return [satz(`**Lücke ${n.nr + 1}:** ${s.luecken![n.nr].text ?? ''}`)];
        case 'gefuellt': return [el('p', '', `Musterlösung in Lücke ${n.nr + 1}, wenn ihr nicht selbst tippt`)];
        case 'arbeit': return [el('p', '', `${minuten(s.arbeitszeit!)} Eigenarbeit, die Uhr läuft auf dem Beamer`)];
        case 'aufloesung': return [s.fehlerzeile ? el('p', '', `Auflösung: Zeile ${s.fehlerzeile}`) : satz(s.richtig && s.antworten ? `Auflösung: ${s.antworten[s.richtig - 1] ?? ''}` : 'Auflösung: die gesuchten Bauteile im Modell')];
        case 'zeile': {
          const z = s.tabelle!.zeilen[n.nr];
          return [satz(`Zeile ${z.zeile}: ${s.tabelle!.namen.map((name, i) => `\`${name} = ${z.werte[i]}\``).filter((_, i) => z.werte[i] !== LEER).join(', ')}`)];
        }
        case 'ergebnis': return [el('p', '', 'Code läuft, Ausgabe erscheint')];
        case 'erklaerung': {
          const e = s.erklaerungen![n.nr];
          return [satz(`${e.zeile ? `Zeile ${e.zeile}: ` : ''}${e.text}`)];
        }
        case 'tipp': return [satz(`Tipp: ${s.tipps![n.nr]}`)];
        case 'loesung': return [el('p', '', 'Die Lösung')];
        default: return [satz(`Merke: ${s.merke}`)];
      }
    }
    const f = lektion.schritte[lektion.schritt + 1];
    if (!f) {
      return [el('p', '', 'Rückblick mit allen Merksätzen')];
    }
    const code = this.ablauf.codeVon(lektion.schritt + 1).split('\n').slice(0, 10).join('\n');
    const titel = el('p', '', symbol(SYMBOLE[f.art]), el('strong', '', f.titel));
    titel.dataset.tipp = `Nächster Schritt: ${artName(f)}`;
    return [titel, ...(f.frage ? [satz(f.frage)] : []), ...(code ? [el('pre', '', code)] : [])];
  }

  /** Eine Zeile mit Piktogramm links. Was es bedeutet, sagt der Tooltip, und der Screenreader liest es vor. */
  private teil(zeichen: string, name: string, hilfe: string, kinder: HTMLElement[], klasse = ''): HTMLElement {
    const marke = el('span', 'binf-regie-marke');
    marke.append(symbol(zeichen));
    marke.dataset.tipp = hilfe;
    const teil = el('section', klasse, marke, el('div', '', ...kinder));
    teil.setAttribute('aria-label', name);
    return teil;
  }

  private zahlen(): void {
    this.live.eintragen(this.inhalt);
    this.publikum.planen();
  }

  zeigen(): void {
    const { ablauf } = this;
    this.live.abgleichen();
    const { lektion, schritt: s } = ablauf;
    const { scrollTop } = this.inhalt;
    this.tipp.weg();
    this.zeitZeigen();
    this.leisteZeigen();

    const weiter = bildknopf('weiter', 'Nächstes zeigen', () => ablauf.weiter(), 'Das kommt als Nächstes. Klick oder Bild ab zeigt es.', 'binf-lektion-haupt');
    weiter.disabled = !s;
    const gleich = el('section', 'binf-regie-gleich', weiter, el('div', '', ...this.danach()));
    gleich.setAttribute('aria-label', 'Als Nächstes');

    const knoepfe = (...kinder: HTMLElement[]) => [el('div', 'binf-lektion-leiste', ...kinder)];
    const bis = ablauf.arbeitetBis;
    const uhr = bis
      ? [el('strong', 'binf-regie-rest'), bildknopf('plus', '+1 min', () => ablauf.arbeiten(Math.max(bis, Date.now()) + 60_000), 'Eine Minute mehr'), bildknopf('anhalten', 'Zeit beenden', () => ablauf.arbeiten(0), 'Eigenarbeit beenden')]
      : [2, 5, 10].map(n => {
        const k = knopf(minuten(n), () => ablauf.arbeiten(Date.now() + n * 60_000));
        k.dataset.tipp = `${n} Minuten Eigenarbeit starten`;
        return k;
      });

    const alle = knopf('', () => ablauf.alleFuellen());
    alle.append(symbol('einsetzen'), el('span', '', 'Alle füllen'));
    alle.dataset.tipp = 'Keine Zeit mehr? Setzt in alle leeren Lücken die Musterlösung ein.';

    const liste = el('ol', 'binf-regie-ablauf', ...lektion.schritte.map((x, i) => {
      const k = knopf('', () => ablauf.gehe(i));
      k.append(symbol(i < lektion.schritt ? 'richtig' : SYMBOLE[x.art]), el('span', '', `${i + 1}. ${x.titel}`), ...(x.minuten ? [el('small', '', minuten(x.minuten))] : []));
      k.dataset.tipp = `${artName(x)}${x.arbeitszeit ? `, davon ${minuten(x.arbeitszeit)} Eigenarbeit` : ''}`;
      if (i === lektion.schritt) {
        k.setAttribute('aria-current', 'step');
      }
      return el('li', i < lektion.schritt ? 'binf-fertig' : '', k);
    }));

    const antwort = s?.richtig && s.antworten?.[s.richtig - 1];
    const teile: (HTMLElement | false)[] = [
      !!s?.notiz && this.teil('notiz', 'Deine Notiz', 'Deine Notiz, nur hier zu sehen', [satz(s.notiz)], 'binf-regie-notiz'),
      gleich,
      this.live.laeuft && this.teil('live', 'Live-Runde', 'Live-Runde: Nur du siehst diese Zahlen', this.live.bedienung(), 'binf-live-regie'),
      this.live.laeuft && this.teil('begriff', 'Kommentare', 'Kommentare der Studierenden, anonym und nur hier zu sehen', this.live.kommentarfeld()),
      !!antwort && this.teil('richtig', 'Richtig ist', 'Die richtige Antwort, nur für dich', [satz(antwort)]),
      !!s?.luecken && this.teil('loesung', 'Das kommt in die Lücken', 'Das kommt in die Lücken, nur für dich', [...s.luecken.map((l, i) => {
        const k = bildknopf('einsetzen', `Lücke ${i + 1} füllen`, () => ablauf.lueckeFuellen(i, true), 'Musterlösung einsetzen. Sie ersetzt, was in der Lücke steht.');
        const teil = el('div', 'binf-regie-luecke', el('p', '', el('strong', '', `Lücke ${i + 1}`), ` ${l.text ?? ''}`), ...(l.notiz ? [satz(l.notiz, 'binf-regie-erklaerung')] : []), el('pre', '', buendig(l.code ?? '')), k);
        if (i === ablauf.lueckeJetzt) {
          teil.setAttribute('aria-current', 'step');
        }
        return teil;
      }), ...(ablauf.leereLuecken > 1 ? [el('div', 'binf-lektion-leiste', alle)] : [])]),
      !!s?.loesungCode && !s.luecken && this.teil('loesung', 'Lösung', 'Die Lösung, nur für dich', [el('pre', '', s.loesungCode)]),
      !!s?.varianten?.length && this.teil('varianten', 'Varianten', 'Was wäre, wenn: Ein Klick setzt diesen Code in die Zelle', knoepfe(...ablauf.varianten())),
      !!s?.hinweise?.length && this.teil('einblenden', 'Hinweise', 'Hinweise: Ein Klick blendet sie auf dem Beamer ein und wieder aus', s.hinweise.map((h, i) => {
        const k = knopf('', () => {
          ablauf.einwurf = ablauf.einwurf === i ? -1 : i;
          ablauf.zeigen();
        }, 'binf-regie-einwurf');
        k.append(...satz(h).childNodes);
        k.setAttribute('aria-pressed', String(ablauf.einwurf === i));
        return k;
      })),
      !!s && this.teil('uhr', 'Eigenarbeit', 'Eigenarbeit: Die Uhr läuft auf dem Beamer mit', knoepfe(...uhr), bis ? 'binf-regie-laeuft' : ''),
      this.teil('ablauf', 'Ablauf', 'Ablauf: Ein Klick springt zum Schritt', [liste])
    ];
    const live = this.live.ansicht && teile[2] ? [teile[2], ...(teile[3] ? [teile[3]] : []), gleich, ...this.live.auswertung().map(([zeichen, name, hilfe, kinder]) => this.teil(zeichen, name, hilfe, kinder))] : null;
    this.inhalt.replaceChildren(...(live ?? teile).filter(t => !!t));
    // Ein neuer Schritt beginnt oben bei der Notiz, sonst bleibt die Ansicht, wo sie ist.
    this.inhalt.scrollTop = this.zuletzt === lektion.schritt ? scrollTop : 0;
    this.zuletzt = lektion.schritt;
    this.inhalt.querySelector('.binf-regie-luecke[aria-current]')?.scrollIntoView({ block: 'nearest' });
    this.zahlen();
    this.ticken();
  }
}
