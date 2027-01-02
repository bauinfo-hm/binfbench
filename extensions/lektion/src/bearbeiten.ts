/** Die Lektionsdatei als Seite: starten, vorführen und in einem Formular bearbeiten. */
import type { INotebookContent } from '@jupyterlab/nbformat';
import type { DocumentRegistry } from '@jupyterlab/docregistry';
import type { Contents } from '@jupyterlab/services';
import { showErrorMessage } from '@jupyterlab/apputils';
import { PathExt } from '@jupyterlab/coreutils';
import { Widget } from '@lumino/widgets';

import { SYMBOLE } from './ablauf.ts';
import { el, herunterladen, knopf, satz, symbol, bildknopf } from './bau.ts';
import { beiWechsel, istDozent, schalten } from './dozent.ts';
import { ARTEN, type Art, artName, type ILektion, type ISchritt, type ITabelle, type IVerweis, einsetzen, fertigerCode, finden, type IKopie, leeresSkript, lesen, textAus, wiederholen, mitnehmen, MIT_LOESUNG, modelleVon, ohneNotizen, quelltext, schreiben, verloren, verweis, zusammenbauen } from './format.ts';
import { teilen, umschalten } from './luecken.ts';
import { ANWENDUNGEN, Anwendungsfenster } from './anwendung.ts';
import { einstellen } from './fenster.ts';
import { dateienIn, modellEinstellen, MODELLE, modellHolen, modelleBeilegen, VORGABE, WERKZEUGE } from './modell.ts';
import { DATENBANK, istSql, quelleZu, sqlAus } from './sql.ts';
import { LEER } from './uebungen.ts';

const tabelleText = (t?: ITabelle): string => (t ? [t.namen.join(' | '), ...t.zeilen.map(z => `${z.zeile}: ${z.werte.join(' | ')}`)].join('\n') : '');
/** Unfertige Zeilen bleiben beim Tippen außen vor, fehlende Werte werden zu „–“. */
function tabelleLesen(text: string): ITabelle | undefined {
  const [kopf = '', ...rest] = text.split('\n').filter(z => z.trim());
  const teilen = (z: string) => z.split('|').map(x => x.trim());
  const namen = teilen(kopf).filter(Boolean);
  const zeilen = rest.map(z => z.match(/^\s*(\d+)\s*:(.*)$/)).filter(m => !!m).map(m => {
    const werte = teilen(m[2]);
    return { zeile: Number(m[1]), werte: namen.map((_, i) => (!werte[i] || werte[i] === '-' ? LEER : werte[i])) };
  });
  return namen.length && zeilen.length ? { namen, zeilen } : undefined;
}

/** Alle Lektionen in der Ablage. Sehr große Ablagen werden nicht ganz durchsucht. */
async function lektionenFinden(contents: Contents.IManager): Promise<string[]> {
  const gefunden: string[] = [], offen = [''];
  for (let n = 0; offen.length && n < 200; n++) {
    const ordner = await contents.get(offen.shift()!, { content: true }).catch(() => null);
    for (const d of (ordner?.content ?? []) as Contents.IModel[]) {
      d.type === 'directory' ? offen.push(d.path) : d.path.endsWith('.lektion') && gefunden.push(d.path);
    }
  }
  return gefunden.sort((a, b) => a.localeCompare(b, 'de', { numeric: true }));
}

const KOPIE = 'binf-lektion-schritt';
function kopieLesen(): IKopie | null {
  try {
    const k = JSON.parse(localStorage.getItem(KOPIE) ?? '') as IKopie;
    return typeof k.schritt.titel === 'string' && typeof k.quelle === 'string' ? k : null;
  } catch {
    return null;
  }
}

export class LektionSeite extends Widget {
  private lektion: ILektion | null = null;
  private notebook: INotebookContent | null = null;
  /** Warum die Grundlage der Lektion fehlt */
  private grund = '';
  /** IFC-Dateien im selben Ordner */
  private ifc: string[] = [];
  private json: string[] = [];
  private offen = -1;
  private bearbeiten = false;
  /** Angaben, die im offenen Schritt dazugenommen, aber noch leer sind */
  private dazu = new Set<string>();
  private eigen = false;

  constructor(private context: DocumentRegistry.Context, private contents: Contents.IManager, private starten: (vorfuehren: false | 'eins' | 'zwei') => Promise<void>) {
    super();
    this.addClass('binf-lektion-seite');
    this.node.tabIndex = -1;
    this.disposed.connect(beiWechsel(() => this.lektion && this.malen()));
    void context.ready.then(() => {
      if (!this.isDisposed) {
        void this.laden();
        context.model.contentChanged.connect(() => this.eigen || void this.laden(), this);
      }
    });
  }

  private get sql(): boolean {
    return istSql(this.lektion!.notebook);
  }

  bearbeitenZeigen(): void {
    this.bearbeiten = true;
    if (this.lektion) {
      this.malen();
    }
  }

  private async laden(): Promise<void> {
    try {
      this.lektion = lesen(this.context.model.toString());
      this.grund = '';
      this.notebook = await quelleZu(this.contents, PathExt.dirname(this.context.path), this.lektion).catch(fehler => {
        this.grund = (fehler as Error).message;
        return null;
      });
      [this.ifc, this.json] = await Promise.all([/\.ifc$/i, /\.json$/i].map(e => dateienIn(this.contents, PathExt.dirname(this.context.path), e).catch(() => [])));
      if (!this.isDisposed) {
        this.malen();
      }
    } catch (fehler) {
      this.lektion = null;
      this.node.replaceChildren(el('h1', '', 'Lektion'), el('p', 'binf-lektion-meldung', (fehler as Error).message),
        el('p', '', 'Rechtsklick auf die Datei, „Öffnen mit“, „Editor“ zeigt den Text zum Ausbessern.'));
    }
  }

  /** Studierende bekommen nur ein Notebook. Es bringt Schritte und Zellen schon mit, die Lektion bleibt bei den Lehrenden. */
  private async weitergeben(loesungen: boolean): Promise<void> {
    const nackt = zusammenbauen(ohneNotizen(this.lektion!), this.notebook!, () => crypto.randomUUID().slice(0, 13));
    const fertig = await modelleBeilegen(nackt, this.lektion!, this.contents, PathExt.dirname(this.context.path)).catch(fehler => void showErrorMessage('Weitergeben', fehler as Error));
    if (!fertig) {
      return;
    }
    // Ein Modell lässt sich in einer SQL-Datei nicht mitgeben, dann ist auch das Skript ein Notebook.
    if (this.sql && !loesungen && !fertig.metadata[MODELLE]) {
      // Ein Skript in SQL ist eine gewöhnliche SQL-Datei. Beginnt die Lektion mit einer Datenbank, gehört sie dazu.
      const skript = leeresSkript(fertig);
      const { datenbank, vorlage } = skript.metadata[DATENBANK] as any as { datenbank: string; vorlage?: string };
      herunterladen(PathExt.basename(this.context.path).replace(/\.lektion$/, '_skript.sql'), sqlAus(skript));
      if (vorlage) {
        herunterladen(datenbank, Uint8Array.from(atob(vorlage), z => z.charCodeAt(0)));
      }
      return;
    }
    herunterladen(PathExt.basename(this.context.path).replace(/\.lektion$/, loesungen ? '_selbststudium.ipynb' : '_skript.ipynb'), JSON.stringify(loesungen ? fertig : leeresSkript(fertig), null, 1));
  }

  private speichern(): void {
    this.eigen = true;
    this.context.model.fromString(schreiben(this.lektion!));
    this.eigen = false;
  }

  private malen(): void {
    const { scrollTop } = this.node;
    const l = this.lektion!;
    if (!istDozent()) {
      this.node.replaceChildren(el('h1', '', l.titel || 'Lektion'), el('p', '', 'Diese Datei ist für Lehrende. Zum Mitarbeiten und Üben brauchst du nur das Notebook.'),
        el('div', 'binf-lektion-leiste', knopf('Dozentenmodus einschalten', () => schalten(true), '', 'Für Lehrende: diese Lektion vorführen und bearbeiten')));
      return;
    }
    const { bearbeiten } = this;
    const teile: HTMLElement[] = [el('h1', '', l.titel || 'Lektion')];
    if (!this.notebook) {
      teile.push(el('p', 'binf-lektion-meldung', this.sql && this.grund.startsWith('Die Datenbank') ? this.grund : `${this.sql ? 'Die SQL-Datei' : 'Das Notebook'} „${l.notebook}“ fehlt oder lässt sich nicht lesen. ${this.sql ? 'Sie' : 'Es'} gehört in denselben Ordner wie die Lektion.`));
    }
    if (l.ziele?.length && !bearbeiten) {
      teile.push(el('p', '', 'Das kannst du danach:'), el('ul', '', ...l.ziele.map(z => el('li', '', ...satz(z).childNodes))));
    }
    const los = async (vorfuehren: false | 'eins' | 'zwei') => {
      await this.context.save();
      await this.starten(vorfuehren);
    };
    const zwei = knopf('Vorführen', () => los('zwei'), 'binf-lektion-haupt', 'Referentenansicht hier, Publikumsfenster auf dem Beamer');
    const eins = knopf('Vorführen auf einem Bildschirm', () => los('eins'), '', 'Große Schrift, ohne Notizen, wenn der Beamer deinen Bildschirm spiegelt');
    const probe = knopf('Ausprobieren', () => los(false), '', 'Die Schritte selbst durchgehen, so wie Studierende es tun');
    const skript = knopf('Leeres Skript', () => this.weitergeben(false), '', this.sql ? 'Für die Vorlesung: eine SQL-Datei mit allen Schritten und Lücken, ohne Lösungen und Notizen' : 'Für die Vorlesung: ein Notebook mit allen Schritten und Lücken, ohne Lösungen und Notizen');
    const selbst = knopf('Fürs Selbststudium', () => this.weitergeben(true), '', (this.sql ? 'Zum Üben danach, mit der Datenbank daneben: mit' : 'Zum Üben danach: ein Notebook mit') + ' allen Schritten, Lösungen zum Aufdecken, ohne deine Notizen');
    [zwei, eins, probe, skript, selbst].forEach(k => (k.disabled = !this.notebook || !l.schritte.length));
    teile.push(el('div', 'binf-lektion-leiste', zwei, eins, probe, knopf(bearbeiten ? 'Fertig' : 'Bearbeiten', () => {
      this.bearbeiten = !bearbeiten;
      this.malen();
    })), el('div', 'binf-lektion-leiste', el('span', '', this.sql ? 'Für Studierende herunterladen:' : 'Notebook für Studierende herunterladen:'), skript, selbst));
    if (bearbeiten) {
      teile.push(...this.formular());
    } else {
      teile.push(el('p', '', `${l.schritte.length} Schritte. ${this.sql ? `„${l.notebook}“ und die Datenbank bleiben, wie sie sind.` : 'Das Original-Notebook bleibt, wie es ist.'}`));
      teile.push(el('ol', 'binf-lektion-schritte', ...l.schritte.map(s => el('li', '', this.art(s), ` ${s.titel}`))));
    }
    this.node.replaceChildren(...teile);
    this.node.scrollTop = scrollTop;
  }

  private art(s: ISchritt): HTMLElement {
    return el('span', 'binf-lektion-art', symbol(SYMBOLE[s.art]), el('span', '', artName(s)));
  }

  // ---- Formular -------------------------------------------------------------------------

  private feld(name: string, wert: string, setzen: (text: string) => void, zeilen = 1, hilfe = ''): HTMLElement {
    const f = zeilen > 1 ? el('textarea') : el('input');
    if (f instanceof HTMLTextAreaElement) {
      f.rows = Math.max(zeilen, wert.split('\n').length);
    }
    f.value = wert;
    f.addEventListener('input', () => {
      setzen(f.value);
      this.speichern();
    });
    return el('label', '', name, f, ...(hilfe ? [el('small', '', hilfe)] : []));
  }

  private formular(): HTMLElement[] {
    const l = this.lektion!;
    const zeilen = (text: string) => text.split('\n').map(z => z.trim()).filter(Boolean);
    const teile: HTMLElement[] = [
      this.feld('Titel', l.titel, t => (l.titel = t)),
      this.feld('Lernziele', (l.ziele ?? []).join('\n'), t => (l.ziele = zeilen(t)), 2, 'Eine Zeile je Ziel, zum Beispiel: eine Funktion mit Rückgabewert schreiben')
    ];
    if (this.notebook) {
      const weg = verloren(l, this.notebook);
      if (weg.length) {
        teile.push(el('div', 'binf-lektion-meldung', (this.sql ? 'Diese Teile gibt es in der SQL-Datei nicht mehr. Wähle' : 'Diese Zellen gibt es im Notebook nicht mehr. Wähle') + ' sie im Schritt neu aus:',
          el('ul', '', ...weg.map(w => el('li', '', `Schritt ${w.schritt}: Zelle ${w.verweis.zelle}, „${w.verweis.beginnt}“`)))));
      }
    }
    if (this.sql) {
      const wahl = el('select');
      wahl.append(new Option('Automatisch: leer, wenn die SQL-Datei ihre Tabellen selbst anlegt', ''), new Option('Leer', 'leer'), new Option('Mit dem Inhalt der Datenbank neben der SQL-Datei', 'datenbank'));
      wahl.value = l.beginnt ?? '';
      wahl.addEventListener('change', () => {
        l.beginnt = (wahl.value || undefined) as ILektion['beginnt'];
        this.speichern();
        void this.laden();
      });
      teile.push(el('label', '', 'Wie beginnt die Datenbank?', wahl));
    }
    const k = el('input');
    k.type = 'checkbox';
    k.checked = !!l.auswertung;
    k.addEventListener('change', () => {
      l.auswertung = k.checked || undefined;
      this.speichern();
    });
    teile.push(el('label', 'binf-lektion-schalter', k, el('span', '', 'Nach einer Live-Runde eine Auswertung anbieten', el('small', '', 'Nur Anzahlen, ohne Namen: wie die Fragen ausgingen und wo es gehakt hat. Du entscheidest danach, ob du sie speicherst.'))));
    teile.push(el('h2', '', 'Schritte'), this.wiederholung());
    l.schritte.forEach((s, i) => teile.push(this.schritt(s, i, zeilen)));
    const dazu = (s: ISchritt, wohin: number) => {
      l.schritte.splice(wohin, 0, s);
      this.offen = wohin;
      this.dazu.clear();
      this.speichern();
      this.malen();
    };
    const leiste = el('div', 'binf-lektion-leiste', knopf('Schritt hinzufügen', () => dazu({ art: 'erklaeren', titel: 'Neuer Schritt', zellen: [] }, l.schritte.length)));
    const kopie = kopieLesen();
    if (kopie) {
      const passt = istSql(kopie.quelle) === this.sql;
      const k = knopf(`„${kopie.schritt.titel}“ einfügen`, () => dazu(einsetzen(kopie, this.notebook), this.offen < 0 ? l.schritte.length : this.offen + 1), 'binf-lektion-einfuegen', passt ? 'Hinter den offenen Schritt, sonst ans Ende' : 'Der kopierte Schritt gehört zu einer anderen Sprache, hier geht er nicht.');
      k.disabled = !passt;
      leiste.append(k);
    }
    teile.push(leiste);
    return teile;
  }

  /** Fragen aus einer früheren Lektion an den Anfang holen */
  private wiederholung(): HTMLElement {
    const platz = el('div', 'binf-lektion-wiederholung');
    const zu = () => platz.replaceChildren(el('div', 'binf-lektion-leiste', knopf('Mit Wiederholung beginnen …', () => void auf(), '', 'Fragen aus einer früheren Lektion an den Anfang setzen')));
    const auf = async () => {
      platz.replaceChildren(el('p', '', 'Suche deine Lektionen …'));
      const dateien = (await lektionenFinden(this.contents)).filter(p => p !== this.context.path);
      const abbrechen = knopf('Abbrechen', zu);
      if (!dateien.length) {
        platz.replaceChildren(el('p', '', 'Hier liegt noch keine andere Lektion. Lade die frühere mit ihrem Notebook hoch, dann kannst du ihre Fragen wiederholen.'), el('div', 'binf-lektion-leiste', abbrechen));
        return;
      }
      const wahl = el('select');
      wahl.append(...dateien.map(d => new Option(d, d)));
      const liste = el('div', 'binf-lektion-zellen'), los = knopf('An den Anfang setzen', () => {
        this.lektion!.schritte.unshift(...fragen.filter((_, i) => liste.querySelectorAll('input')[i].checked));
        this.offen = -1;
        this.speichern();
        this.malen();
      }, 'binf-lektion-haupt');
      let fragen: ISchritt[] = [];
      const zeigen = async () => {
        const pfad = wahl.value;
        try {
          const l = lesen(textAus(await this.contents.get(pfad, { content: true, type: 'file', format: 'text' })));
          const quelle = await quelleZu(this.contents, PathExt.dirname(pfad), l).catch(() => null);
          if (wahl.value !== pfad) {
            return;
          }
          fragen = l.schritte.filter(s => s.antworten?.length && s.richtig && !s.titel.startsWith('Weißt du noch?')).map(s => wiederholen(s, quelle, l.notebook));
          liste.replaceChildren(...fragen.map((f, i) => {
            const kasten = el('input');
            kasten.type = 'checkbox';
            kasten.checked = i < 5;
            return el('label', '', kasten, el('span', '', `${f.titel.replace('Weißt du noch? ', '')}: ${f.frage}`, el('small', '', `Richtig: ${f.antworten![f.richtig! - 1] ?? ''}`)));
          }));
          if (!fragen.length) {
            liste.replaceChildren(el('p', '', 'In dieser Lektion gibt es keine Frage mit einer richtigen Antwort.'));
          }
        } catch (fehler) {
          fragen = [];
          liste.replaceChildren(el('p', '', (fehler as Error).message));
        }
        los.disabled = !fragen.length;
      };
      wahl.addEventListener('change', () => void zeigen());
      platz.replaceChildren(el('fieldset', '', el('legend', '', 'Wiederholung zum Start'), el('label', '', 'Fragen aus', wahl), liste,
        el('small', '', 'Die Fragen werden kopiert, du kannst sie danach wie jeden Schritt ändern.'), el('div', 'binf-lektion-leiste', los, abbrechen)));
      await zeigen();
      wahl.focus();
    };
    zu();
    return platz;
  }

  private schritt(s: ISchritt, i: number, zeilen: (text: string) => string[]): HTMLElement {
    const { schritte } = this.lektion!;
    const box = el('section', 'binf-lektion-schritt');
    const neuMalen = () => {
      this.speichern();
      this.malen();
    };
    const schieben = (um: number) => {
      schritte.splice(i + um, 0, ...schritte.splice(i, 1));
      this.offen = this.offen === i ? i + um : -1;
      neuMalen();
    };
    const kopf = knopf(`${i + 1}. ${s.titel}`, () => {
      this.offen = this.offen === i ? -1 : i;
      this.dazu.clear();
      this.malen();
    }, 'binf-lektion-titel');
    kopf.prepend(this.art(s));
    kopf.setAttribute('aria-expanded', String(this.offen === i));
    const hoch = knopf('↑', () => schieben(-1), '', 'Nach oben');
    const runter = knopf('↓', () => schieben(1), '', 'Nach unten');
    hoch.setAttribute('aria-label', 'Nach oben');
    runter.setAttribute('aria-label', 'Nach unten');
    hoch.disabled = !i;
    runter.disabled = i === schritte.length - 1;
    box.append(el('div', 'binf-lektion-zeile1', kopf, hoch, runter));
    if (this.offen !== i) {
      return box;
    }

    const art = el('select');
    for (const [id, { name, zweck }] of Object.entries(ARTEN)) {
      // Beides dreht sich um Variablen, die gibt es in SQL nicht.
      if (this.sql && ['nachvollziehen', 'werte'].includes(id) && s.art !== id) {
        continue;
      }
      art.append(new Option(`${name}: ${zweck}`, id));
    }
    art.value = s.art;
    art.addEventListener('change', () => {
      s.art = art.value as Art;
      this.dazu.clear();
      neuMalen();
    });
    const aufgabe = ['veraendern', 'loesen', 'fehler'].includes(s.art);
    const eigenerCode = MIT_LOESUNG.includes(s.art) && !aufgabe;
    const wo = this.sql ? 'in der SQL-Datei' : 'im Notebook';
    const teile: HTMLElement[] = [
      el('label', '', 'Was passiert in diesem Schritt?', art),
      this.feld('Titel', s.titel, t => (s.titel = t)),
      this.zellenWahl('Diese Zellen zeigen', s.zellen, v => (s.zellen = v))
    ];
    const dazu: HTMLElement[] = [];
    /** Was zur Art gehört oder schon ausgefüllt ist, steht da. Alles andere lässt sich dazunehmen. */
    const angabe = (name: string, da: unknown, bauen: () => HTMLElement[]) => {
      if (da || this.dazu.has(name)) {
        teile.push(...bauen());
        return;
      }
      const k = knopf(name, () => {
        this.dazu.add(name);
        this.malen();
        const felder = this.node.querySelector('.binf-lektion-felder')!;
        [...felder.children].find(x => x.textContent!.startsWith(name))?.querySelector<HTMLElement>('input, textarea, button')?.focus();
      });
      k.prepend(el('span', '', '+ '));
      dazu.push(k);
    };

    angabe('Frage', s.frage || s.art === 'vorhersagen', () => [
      this.feld('Frage', s.frage ?? '', t => (s.frage = t), 2, ['werte', 'ordnen', 'fehler'].includes(s.art) ? 'Leer heißt: Die BINF Bench stellt die passende Frage selbst.' : '')]);
    angabe('Antworten zur Auswahl', s.antworten?.length || s.art === 'vorhersagen', () => [
      this.feld('Antworten zur Auswahl', (s.antworten ?? []).join('\n'), t => (s.antworten = zeilen(t)), 3, `Eine Zeile je Antwort.${s.art === 'vorhersagen' ? ' Leer heißt: Studierende tippen ihre Vorhersage selbst.' : ''}`),
      this.feld('Nummer der richtigen Antwort', s.richtig ? String(s.richtig) : '', t => (s.richtig = Number(t) || undefined), 1, 'Leer heißt: eine Umfrage, bei der nichts falsch ist.')]);
    const text = aufgabe ? 'Auftrag' : 'Eigener Text';
    angabe(text, s.auftrag || aufgabe, () => [this.feld(text, s.auftrag ?? '', t => (s.auftrag = t), 3, `Nur wenn er nicht schon ${wo} steht.`)]);
    if (!eigenerCode || s.start) {
      const code = s.art === 'loesen' ? 'Code zum Anfangen' : 'Eigener Code';
      angabe(code, s.start || ['loesen', 'veraendern'].includes(s.art), () => [this.feld(code, s.start ?? '', t => (s.start = t), 3, s.art === 'loesen' ? '' : `Nur wenn er nicht schon ${wo} steht.`)]);
    }
    if (eigenerCode) {
      const wahl = this.lueckenWahl(s);
      teile.push(
        this.zellenWahl(this.sql ? 'Fertiger Code aus der SQL-Datei' : 'Fertiger Code aus dem Notebook', s.loesung ?? [], v => {
          s.loesung = v;
          wahl.malen();
        }, true),
        this.feld('Oder eigener Code', s.code ?? '', t => {
          s.code = t;
          wahl.malen();
        }, 4, s.art === 'ordnen' ? 'Studierende bekommen die Zeilen gemischt. Nimm Code, bei dem nur eine Reihenfolge stimmt.' : 'Gilt nur, wenn oben keine Zelle gewählt ist.'));
      if (s.art === 'gemeinsam') {
        teile.push(wahl.knoten);
      }
    }
    if (s.art === 'werte') {
      teile.push(this.feld('Tabelle', tabelleText(s.tabelle), t => (s.tabelle = tabelleLesen(t)), 5,
        'Oben die Variablen, darunter eine Zeile je ausgeführter Codezeile: „6: 12 | –“ heißt, nach Zeile 6 steht in der ersten Variablen 12 und die zweite gibt es nicht.'));
    }
    if (s.art === 'fehler') {
      teile.push(this.feld('Zeile mit dem Fehler', s.fehlerzeile ? String(s.fehlerzeile) : '', t => (s.fehlerzeile = parseInt(t, 10) || undefined)));
    }
    if (aufgabe) {
      teile.push(this.zellenWahl('Lösung, bis zum Aufdecken verborgen', s.loesung ?? [], v => (s.loesung = v), true));
      angabe('Eigene Lösung', s.code, () => [this.feld('Eigene Lösung', s.code ?? '', t => (s.code = t), 3, 'Gilt nur, wenn oben keine Zelle gewählt ist.')]);
    }
    angabe('Tipps', s.tipps?.length || aufgabe, () => [
      this.feld('Tipps', (s.tipps ?? []).join('\n'), t => (s.tipps = zeilen(t)), 2, 'Eine Zeile je Tipp oder Teilschritt. Sie erscheinen einzeln.')]);
    if (aufgabe || s.art === 'gemeinsam' || s.pruefungen?.length) {
      angabe('Prüfungen', s.pruefungen?.length || aufgabe, () => [
        this.feld('Prüfungen', (s.pruefungen ?? []).map(p => [p.ausdruck, p.erwartet, p.hinweis].filter(Boolean).join(' => ')).join('\n'),
          t => (s.pruefungen = zeilen(t).map(z => z.split('=>').map(x => x.trim())).filter(z => z[0] && z[1]).map(([ausdruck, erwartet, hinweis]) => ({ ausdruck, erwartet, ...(hinweis ? { hinweis } : {}) }))),
          3, this.sql ? 'Meist reicht es, oben die Lösung zu wählen: Dann vergleicht „Prüfen“ von selbst. Eigene Prüfung, eine je Zeile: SELECT COUNT(*) FROM material => 4. Dahinter geht mit => noch ein eigener Hinweis.' : 'Eine Zeile je Prüfung: beton(2) => (0.6, 1.0, 0.4). Dahinter geht mit => noch ein eigener Hinweis.')]);
    }
    if (s.erklaerungen?.length || !['veraendern', 'loesen', 'ordnen', 'gemeinsam'].includes(s.art)) {
      angabe('Erklärungen', s.erklaerungen?.length || ['erklaeren', 'nachvollziehen'].includes(s.art), () => [
        this.feld('Erklärungen', (s.erklaerungen ?? []).map(e => (e.zeile ? `${e.zeile}: ` : '') + e.text).join('\n'),
          t => (s.erklaerungen = zeilen(t).map(z => {
            const m = z.match(/^(\d+)\s*:\s*(.+)$/);
            return m ? { zeile: Number(m[1]), text: m[2] } : { text: z };
          })), 4, 'Eine Zeile je Erklärung, sie erscheinen einzeln. Mit „3: Text“ wird dabei Zeile 3 des Codes hervorgehoben.')]);
    }
    if (!s.modell || s.anwendung) {
      angabe('KI: Bilder erkennen', s.anwendung, () => [this.anwendung(s, neuMalen)]);
    }
    if ((this.ifc.length && !s.anwendung) || s.modell) {
      angabe('IFC-Modell', s.modell, () => [this.modell(s, neuMalen)]);
    }
    angabe('Varianten', s.varianten?.length, () => [this.varianten(s)]);
    angabe('Hinweise zum Einblenden', s.hinweise?.length, () => [
      this.feld('Hinweise zum Einblenden', (s.hinweise ?? []).join('\n'), t => (s.hinweise = zeilen(t)), 2, 'Eine Zeile je Hinweis. Beim Vorführen blendest du sie nur ein, wenn du sie brauchst.')]);
    angabe('Eigenarbeit', s.arbeitszeit, () => [
      this.feld('Eigenarbeit in Minuten', s.arbeitszeit ? String(s.arbeitszeit) : '', t => (s.arbeitszeit = Number(t.replace(',', '.')) || undefined), 1, 'Beim Vorführen startet die Uhr mit „Weiter“ und läuft auf dem Beamer. Im Selbststudium steht die Zeit als Richtwert da.')]);
    teile.push(
      this.feld('Merke', s.merke ?? '', t => (s.merke = t), 2, 'Ein Satz, der hängen bleiben soll. Er steht auch im Rückblick.'),
      this.feld('Notiz für dich', s.notiz ?? '', t => (s.notiz = t), 2, 'Beim Vorführen steht sie nur in deiner Referentenansicht. Geheim ist sie nicht, sie liegt lesbar in der Datei.'),
      this.feld('Geplante Minuten', s.minuten ? String(s.minuten) : '', t => (s.minuten = Number(t.replace(',', '.')) || undefined), 1, 'Dann siehst du beim Vorführen, ob du im Plan liegst.'),
      ...(dazu.length ? [el('fieldset', 'binf-lektion-dazu', el('legend', '', 'Dazunehmen'), ...dazu)] : []),
      el('div', 'binf-lektion-leiste', knopf('Schritt kopieren', () => {
        localStorage.setItem(KOPIE, JSON.stringify(mitnehmen(s, this.notebook, this.lektion!.notebook)));
        neuMalen();
        this.node.querySelector<HTMLElement>('.binf-lektion-einfuegen')?.focus();
      }, '', 'Zum Einfügen hier oder in einer anderen Lektion'), knopf('Schritt löschen', () => {
        schritte.splice(i, 1);
        this.offen = -1;
        neuMalen();
      }))
    );
    box.append(el('div', 'binf-lektion-felder', ...teile));
    return box;
  }

  /** Der fertige Code Zeile für Zeile. Ein Klick macht eine Zeile zur Lücke. */
  private lueckenWahl(s: ISchritt): { knoten: HTMLElement; malen: () => void } {
    const liste = el('div', 'binf-lektion-zeilenwahl');
    const namen = el('div', 'binf-luecken-namen');
    const malen = () => {
      const zeilen = fertigerCode(s, this.notebook?.cells ?? []).split('\n');
      const luecken = s.luecken ?? [];
      const setzen = (neu: typeof luecken) => {
        s.luecken = neu.map(l => ({ ...l, beginnt: zeilen[l.von - 1].trim() }));
        this.speichern();
        malen();
      };
      liste.replaceChildren(...(zeilen.join('') ? zeilen : []).map((text, i) => {
        const nr = luecken.findIndex(l => i + 1 >= l.von && i + 1 <= l.bis);
        const beginnt = luecken[nr]?.von === i + 1;
        const k = knopf(text || ' ', () => {
          setzen(umschalten(luecken, i + 1));
          (liste.children[i]?.firstElementChild as HTMLElement | null)?.focus();
        }, '', nr < 0 ? 'Zur Lücke machen' : 'Doch zeigen');
        k.setAttribute('aria-pressed', String(nr >= 0));
        if (beginnt) {
          k.append(el('small', '', `Lücke ${nr + 1}`));
        }
        return el('div', beginnt ? 'binf-anfang' : '', k, ...(nr >= 0 && !beginnt ? [bildknopf('trennen', `Ab Zeile ${i + 1} eigene Lücke`, () => setzen(teilen(luecken, i + 1)))] : []));
      }));
      liste.querySelectorAll<HTMLElement>('[data-tipp]').forEach(k => (k.title = k.dataset.tipp!));
      namen.replaceChildren(...luecken.flatMap((l, i) => [
        this.feld(`Lücke ${i + 1}: Was kommt hier hinein?`, l.text ?? '', t => (l.text = t.replace(/\s+/g, ' ')), 1, 'Das sehen alle.'),
        this.feld(`Lücke ${i + 1}: Was willst du dazu erklären?`, l.notiz ?? '', t => (l.notiz = t), 2, 'Das siehst nur du in der Referentenansicht.')]));
    };
    malen();
    return {
      malen,
      knoten: el('fieldset', '', el('legend', '', 'Lücken'), el('small', '', 'Klick auf die Zeilen, die ihr erst in der Vorlesung schreibt. Nur du siehst dann, was hineinkommt.'), liste, namen)
    };
  }

  private anwendung(s: ISchritt, neuMalen: () => void): HTMLElement {
    if (!s.anwendung) {
      s.anwendung = { name: 'ki-bilder' };
      this.speichern();
    }
    const a = s.anwendung;
    const { beispielName } = ANWENDUNGEN[a.name];
    const wahl = el('select');
    wahl.append(new Option(beispielName, ''), ...[...new Set([...this.json, ...(a.datei ? [a.datei] : [])])].map(n => new Option(this.json.includes(n) ? n : `${n} (fehlt im Ordner)`, n)));
    wahl.value = a.datei ?? '';
    wahl.addEventListener('change', () => {
      a.datei = wahl.value || undefined;
      delete a.start; // Was die KI gelernt hat, gehört zum bisherigen Fotosatz.
      neuMalen();
    });
    const stellen = async () => {
      let f: Anwendungsfenster;
      const start = await einstellen(k => {
        f = new Anwendungsfenster(a.name, modellHolen(this.contents, PathExt.dirname(this.context.path), null), k);
        void f.zeigen(a);
        return f;
      }, 'Geh so weit, wie der Schritt beginnen soll. Was die KI bis dahin gelernt hat, ist dann schon da.', 'So beginnt der Schritt', () => f.lesen());
      if (start) {
        a.start = start;
        neuMalen();
      }
    };
    return el('fieldset', 'binf-lektion-modellwahl', el('legend', '', 'KI: Bilder erkennen'),
      el('label', '', 'Fotosatz', wahl, el('small', '', 'Einen eigenen erstellst du unter „KI erleben“, „Bilder erkennen“. Leg die Datei neben die Lektion.')),
      el('div', 'binf-lektion-leiste', knopf(a.start ? 'Anfang ändern …' : 'Anfang einstellen …', stellen), el('span', '', a.start ? 'Gespeichert: So beginnt der Schritt.' : 'Noch keiner: Es geht dort weiter, wo der Schritt davor aufgehört hat.'),
        ...(a.start ? [knopf('Entfernen', () => {
          delete a.start;
          neuMalen();
        }, '', 'Der Schritt macht dort weiter, wo der davor aufgehört hat')] : [])),
      el('div', 'binf-lektion-leiste', knopf('Anwendung aus dem Schritt nehmen', () => {
        delete s.anwendung;
        this.dazu.delete('KI: Bilder erkennen');
        neuMalen();
      })));
  }

  private modell(s: ISchritt, neuMalen: () => void): HTMLElement {
    const gewaehlt = modelleVon(s);
    const haken = (text: string, an: boolean, setzen: (an: boolean) => void, hilfe = '') => {
      const k = el('input');
      k.type = 'checkbox';
      k.checked = an;
      k.addEventListener('change', () => setzen(k.checked));
      return el('label', '', k, el('span', '', text, ...(hilfe ? [el('small', '', hilfe)] : [])));
    };
    const namen = [...new Set([...this.ifc, ...gewaehlt])];
    const teile: HTMLElement[] = [el('div', 'binf-lektion-zellen', ...namen.map(n => haken(n, gewaehlt.includes(n), an => {
      const neu = namen.filter(x => (x === n ? an : gewaehlt.includes(x)));
      s.modell = neu.length > 1 ? neu : neu[0];
      // Blick und Bauteile gehören zum bisherigen Modell.
      if (!neu.length || !neu.some(x => gewaehlt.includes(x))) {
        delete s.ansicht;
        delete s.gesucht;
      }
      this.dazu.add('IFC-Modell');
      neuMalen();
    }, this.ifc.includes(n) ? '' : 'Diese Datei fehlt im Ordner der Lektion.')))];
    if (gewaehlt.length) {
      const oeffnen = async (suchen: boolean) => {
        const ergebnis = await modellEinstellen(modellHolen(this.contents, PathExt.dirname(this.context.path), null),
          { modelle: gewaehlt, ansicht: suchen ? { ...(s.ansicht ?? { ifcAnsicht: 1 }), auswahl: s.gesucht } : s.ansicht, werkzeuge: [] }, suchen);
        if (ergebnis) {
          suchen ? (s.gesucht = ergebnis.auswahl) : (s.ansicht = ergebnis.ansicht);
          neuMalen();
        }
      };
      const an = s.werkzeuge ?? VORGABE;
      teile.push(
        el('div', 'binf-lektion-leiste', knopf(s.ansicht ? 'Ansicht ändern …' : 'Ansicht einstellen …', () => oeffnen(false)), el('span', '', s.ansicht ? 'Gespeichert: So beginnt der Schritt.' : 'Noch keine: Zu sehen ist das ganze Modell.'),
          ...(s.ansicht ? [knopf('Entfernen', () => {
            delete s.ansicht;
            neuMalen();
          }, '', 'Zeigt wieder das ganze Modell')] : [])),
        el('div', 'binf-lektion-leiste', knopf(s.gesucht?.length ? 'Gesuchte Bauteile ändern …' : 'Bauteile suchen lassen …', () => oeffnen(true)), el('span', '', s.gesucht?.length ? `${s.gesucht.length} ${s.gesucht.length === 1 ? 'Bauteil ist' : 'Bauteile sind'} zu finden.` : 'Studierende wählen Bauteile im Modell, du legst fest, welche richtig sind.'),
          ...(s.gesucht?.length ? [knopf('Entfernen', () => {
            delete s.gesucht;
            neuMalen();
          }, '', 'Lässt nichts mehr suchen')] : [])),
        el('fieldset', 'binf-lektion-dazu', el('legend', '', 'Das dürfen Studierende am Modell'), ...Object.entries(WERKZEUGE).map(([id, text]) => haken(text, an.includes(id), ja => {
          const neu = Object.keys(WERKZEUGE).filter(x => (x === id ? ja : (s.werkzeuge ?? VORGABE).includes(x)));
          s.werkzeuge = neu.length ? neu : ['uebersicht'];
          this.speichern();
        }))));
    }
    return el('fieldset', 'binf-lektion-modellwahl', el('legend', '', 'IFC-Modell'), ...teile);
  }

  private varianten(s: ISchritt): HTMLElement {
    const liste = s.varianten ?? [];
    const setzen = (neu: typeof liste) => {
      s.varianten = neu;
      this.speichern();
      this.malen();
    };
    return el('fieldset', '', el('legend', '', 'Varianten: Was wäre, wenn …'),
      ...liste.map((v, i) => el('div', 'binf-lektion-variante',
        this.feld('Name', v.name, t => (v.name = t)), this.feld('Code', v.code, t => (v.code = t), 3),
        knopf('Variante löschen', () => setzen(liste.filter((_, j) => j !== i))))),
      knopf('Variante hinzufügen', () => {
        // Meist ändert man nur eine Stelle, deshalb steht der Code des Schritts schon da.
        const code = s.start || s.zellen.map(z => this.notebook?.cells[finden(this.notebook.cells, z)]).filter(z => z?.cell_type === 'code').map(z => quelltext(z!)).at(-1) || '';
        setzen([...liste, { name: `Variante ${liste.length + 1}`, code }]);
      }),
      el('small', 'binf-lektion-darunter', 'Beim Vorführen setzt ein Klick den Code in die Zelle. „Zurück zum Ausgang“ holt den alten wieder.'));
  }

  private zellenWahl(name: string, gewaehlt: IVerweis[], setzen: (v: IVerweis[]) => void, nurCode = false): HTMLElement {
    const gruppe = el('fieldset', '', el('legend', '', name));
    const zellen = this.notebook?.cells ?? [];
    const an = new Set(gewaehlt.map(v => finden(zellen, v)));
    const liste = el('div', 'binf-lektion-zellen');
    zellen.forEach((z, i) => {
      const text = quelltext(z).trim();
      if (!text || (nurCode && z.cell_type !== 'code')) {
        return;
      }
      const kasten = el('input');
      kasten.type = 'checkbox';
      kasten.checked = an.has(i);
      kasten.addEventListener('change', () => {
        kasten.checked ? an.add(i) : an.delete(i);
        setzen([...an].filter(x => x >= 0).sort((a, b) => a - b).map(x => verweis(zellen, x)));
        this.speichern();
      });
      const zeile = el('label', '', kasten, el('span', '', `${i + 1}`), el(z.cell_type === 'code' ? 'code' : 'span', '', text.split('\n').slice(0, 2).join(' ⏎ ').slice(0, 110)));
      zeile.title = text.slice(0, 1500);
      liste.append(zeile);
    });
    gruppe.append(liste);
    return gruppe;
  }
}
