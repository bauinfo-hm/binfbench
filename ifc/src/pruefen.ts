/** Linke Seite „Prüfen“: Anforderungen aus einer IDS-Datei und Kollisionen zwischen Bauteilen */
import type { IDSDocument, IDSEntityResult, IDSSpecificationResult, TranslationService } from '@ifc-lite/ids';

import type { Anmerkungen } from './anmerkungen.ts';
import { einzahl, menge } from './begriffe.ts';
import { Kollisionen } from './kollisionen.ts';
import type { Modell } from './lesen.ts';
import { dateiWaehlen, el, hinweis, knopf, portionsweise, reihe, satz, speichern, symbol, taste } from './oberflaeche.ts';
import type { ITeil } from './szene.ts';
import type { Umgebung } from './umgebung.ts';

interface IErgebnis {
  spez: IDSSpecificationResult['specification'];
  teile: { modell: Modell; e: IDSEntityResult }[];
  /** Zum Beispiel: Es muss eine geben, oder es darf keine geben */
  anzahl: string;
  lage: 'gut' | 'schlecht' | 'leer' | 'fehler';
}

/** ifc-lite schreibt englische Anführungszeichen. */
const schoen = (text: string) => text.replace(/"([^"]*)"/g, '„$1“');

export class Pruefen {
  readonly node = el('section', 'tafel');
  /** Was gerade geladen ist, für „Weiterarbeiten“ */
  datei: { name: string; text: string } | null = null;
  private doc: IDSDocument | null = null;
  private ergebnisse: IErgebnis[] = [];
  private lauf = 0;
  private ids = el('div');
  private wer!: TranslationService;
  private stand = el('p', 'stand');
  private veraltet = false;
  private kollisionen: Kollisionen;

  constructor(private u: Umgebung, private anmerkungen: Anmerkungen, technikLaden: () => void) {
    this.kollisionen = new Kollisionen(u, anmerkungen, technikLaden);
    this.kollisionen.node.hidden = true;
    this.stand.setAttribute('role', 'status');
    this.node.append(el('h2', '', 'Prüfen'), reihe<'ids' | 'kollision'>('Womit?', [['ids', 'Anforderungen (IDS)'], ['kollision', 'Kollisionen']], 'ids', w => {
      this.ids.hidden = w !== 'ids';
      this.kollisionen.node.hidden = w === 'ids';
    }), this.ids, this.kollisionen.node);
    u.bei(['modelle'], () => {
      // Das alte Ergebnis passt nicht mehr zu den offenen Modellen.
      this.ergebnisse = [];
      this.lauf++;
      this.veraltet = !!this.doc;
      this.bauen();
    });
    this.bauen();
  }

  async laden(text: string, name: string, gleich = true): Promise<void> {
    try {
      const { parseIDS } = await import('@ifc-lite/ids');
      this.doc = parseIDS(text);
      this.datei = { name, text };
      this.ergebnisse = [];
      this.veraltet = false;
      if (gleich) {
        await this.pruefen();
      } else {
        this.bauen();
      }
      this.u.melde('pruefung');
    } catch (e) {
      console.error(e);
      hinweis(`${name} lässt sich nicht als IDS lesen. Eine IDS-Datei endet auf .ids und enthält Anforderungen an ein Modell.`, 9000);
    }
  }
  leeren(): void {
    this.doc = this.datei = null;
    this.ergebnisse = [];
    this.bauen();
    this.kollisionen.leeren();
  }

  private async pruefen(): Promise<void> {
    const { doc, u } = this, lauf = ++this.lauf;
    if (!doc) {
      return;
    }
    const modelle = u.modelle.filter(m => m.an);
    const [{ validateIDS, createTranslationService }, { createDataAccessor }] = await Promise.all([import('@ifc-lite/ids'), import('@ifc-lite/ids/bridge')]);
    this.wer = createTranslationService('de');
    const je: IDSSpecificationResult[][] = [];
    this.stand.textContent = 'Wird geprüft …';
    for (const m of modelle) {
      const r = await validateIDS(doc, createDataAccessor(m.store), { modelId: m.summe, schemaVersion: m.store.schemaVersion, entityCount: m.store.entityCount }, {
        translator: this.wer, includePassingEntities: true, yieldEveryMs: 50, onProgress: f => lauf === this.lauf && (this.stand.textContent = `Wird geprüft … ${Math.round(f.percentage)} %`)
      });
      if (lauf !== this.lauf) {
        return;
      }
      je.push(r.specificationResults);
    }
    this.ergebnisse = doc.specifications.map((spez, i) => {
      const r = je.map(x => x[i]), teile = r.flatMap((x, j) => x.entityResults.map(e => ({ modell: modelle[j], e })));
      // Über mehrere Modelle zählt die Summe: Türen müssen nicht auch im Tragwerksmodell stehen.
      const zahl = r.reduce((n, x) => n + x.applicableCount, 0), min = spez.minOccurs ?? 0, max = spez.maxOccurs ?? 'unbounded';
      const anzahl = max !== 'unbounded' && zahl > max ? (max === 0 ? `Davon darf es keine geben, gefunden: ${zahl}.` : `Höchstens ${max} erlaubt, gefunden: ${zahl}.`) : zahl < min ? `Mindestens ${min} verlangt, gefunden: ${zahl}.` : '';
      const fehler = r.find(x => x.error)?.error;
      return { spez, teile, anzahl: fehler ?? anzahl, lage: fehler ? 'fehler' : anzahl || (max !== 0 && teile.some(t => !t.e.passed)) ? 'schlecht' : zahl || max === 0 ? 'gut' : 'leer' };
    });
    this.veraltet = false;
    this.bauen();
    this.stand.textContent = this.zusammenfassung();
  }

  private zusammenfassung(): string {
    const zaehlt = this.ergebnisse.filter(r => r.lage !== 'leer' && r.lage !== 'fehler'), gut = zaehlt.filter(r => r.lage === 'gut').length;
    return !zaehlt.length ? 'Keine Anforderung passt zu diesem Modell.' : gut === zaehlt.length ? `Alle ${zaehlt.length} Anforderungen sind erfüllt.` : `${gut} von ${zaehlt.length} Anforderungen erfüllt.`;
  }

  /** Mit Form gehört es ins Bild. Ein Projekt oder Geschoss hat keine. */
  private form = (t: { modell: Modell; e: IDSEntityResult }): ITeil | undefined => this.u.szene.teil(t.modell, t.e.expressId);
  private durchgefallen = (r: IErgebnis) => (r.spez.maxOccurs === 0 ? r.teile : r.teile.filter(t => !t.e.passed));
  private formen = (t: { modell: Modell; e: IDSEntityResult }[]): ITeil[] => t.map(this.form).filter(x => !!x);
  private gruende = (r: IErgebnis, e: IDSEntityResult): string => (r.spez.maxOccurs === 0 ? 'Davon darf es keine geben.' : e.requirementResults.filter(x => x.status === 'fail').map(x => `${schoen(this.wer.describeFailure(x))}.`).join(' '));

  private bauen(): void {
    const waehlen = taste('dateien', this.doc ? 'Andere IDS-Datei' : 'IDS-Datei öffnen', async () => {
      const [d] = await dateiWaehlen('.ids,.xml', false);
      if (d) {
        await this.laden(await d.text(), d.name);
      }
    }, '', this.doc ? '' : 'haupt');
    const { doc } = this;
    if (!doc) {
      this.stand.textContent = '';
      return this.ids.replaceChildren(satz('Eine IDS-Datei sagt, welche Angaben in einem Modell stehen müssen, zum Beispiel: Jede Wand braucht einen Feuerwiderstand. Hier siehst du, welche Bauteile das erfüllen.'), waehlen,
        taste('haus', 'Beispielprüfung ausprobieren', async () => this.laden(await (await fetch('beispielpruefung.ids')).text(), 'beispielpruefung.ids'), 'Sechs Anforderungen an das Beispielhaus. Drei davon sind nicht erfüllt.'),
        this.stand, el('small', '', 'IDS ist ein offenes Format von buildingSMART. Schreiben kannst du solche Dateien zum Beispiel mit dem IDS-Editor von buildingSMART oder mit einem Texteditor.'));
    }
    const kopf = [el('h3', '', doc.info.title || this.datei?.name || 'Prüfung'), ...(doc.info.description ? [el('p', '', doc.info.description)] : [])];
    if (!this.ergebnisse.length) {
      this.stand.textContent = this.veraltet ? 'Die offenen Modelle haben sich geändert.' : '';
      return this.ids.replaceChildren(...kopf, this.stand, taste('ausfuehren', this.veraltet ? 'Neu prüfen' : 'Prüfen', () => this.pruefen(), '', 'haupt'), waehlen);
    }
    const schlecht = new Set(this.ergebnisse.flatMap(r => this.formen(this.durchgefallen(r)))), gut = [...new Set(this.ergebnisse.flatMap(r => this.formen(r.teile)))].filter(t => !schlecht.has(t));
    this.ids.replaceChildren(...kopf, this.stand, el('div', 'leiste',
      taste('farbe', 'Ergebnis einfärben', () => this.u.ergebnisFaerben({ titel: `${doc.info.title}: alle Anforderungen`, gut, schlecht: [...schlecht] }), 'Blau: erfüllt alles. Orange: mindestens eine Anforderung nicht erfüllt. Zurück kommst du unter „Einfärben“.')),
      ...this.ergebnisse.map(r => this.eine(r)), el('div', 'leiste',
        taste('notiz', 'Fehler als Anmerkungen', () => this.uebernehmen(), 'Legt je nicht erfüllter Anforderung eine Anmerkung mit Blick und Bauteilen an. Du kannst sie als BCF weitergeben.'),
        taste('sichern', 'Ergebnis als CSV', () => this.csv(), 'Alle geprüften Bauteile als Tabelle'), waehlen));
  }

  private eine(r: IErgebnis): HTMLElement {
    const ab = this.durchgefallen(r), wort = { gut: 'erfüllt', schlecht: 'nicht erfüllt', leer: 'kommt nicht vor', fehler: 'nicht prüfbar' }[r.lage];
    const d = el('details', 'pruefung', el('summary', '', symbol(r.lage === 'gut' ? 'richtig' : r.lage === 'schlecht' ? 'beenden' : 'pause'),
      el('span', 'name', r.spez.name, el('small', '', r.teile.length && r.spez.maxOccurs !== 0 ? `${wort}, ${(r.teile.length - ab.length).toLocaleString('de-DE')} von ${menge(r.teile.length, 'Bauteil', 'Bauteilen')}` : wort))));
    d.dataset.lage = r.lage;
    d.addEventListener('toggle', () => {
      if (!d.open || d.childElementCount > 1) {
        return;
      }
      const inhalt = el('div', 'darunter', ...(r.spez.description ? [el('p', '', r.spez.description)] : []), ...(r.spez.instructions ? [el('p', '', r.spez.instructions)] : []), ...(r.anzahl ? [el('p', 'warnung', r.anzahl)] : []),
        el('p', '', el('strong', '', 'Gilt für: '), schoen(r.spez.applicability.facets.map(f => this.wer.describeFacet(f, 'applicability')).join(' und ')) || 'alles'),
        ...(r.spez.requirements.length ? [el('p', '', el('strong', '', 'Verlangt: '), schoen(r.spez.requirements.map(x => this.wer.describeRequirement(x)).join(', ')))] : []));
      const formen = this.formen(ab), alle = this.formen(r.teile);
      if (alle.length) {
        inhalt.append(el('div', 'leiste', ...(formen.length ? [taste('zeiger', `${menge(formen.length, 'Fehler', 'Fehler')} auswählen`, () => {
          this.u.hinsehen(formen);
        })] : []), taste('farbe', 'Nur diese einfärben', () => this.u.ergebnisFaerben({ titel: r.spez.name, gut: alle.filter(t => !formen.includes(t)), schlecht: formen }))));
      }
      if (ab.length) {
        const liste = el('ul');
        portionsweise(liste, ab.length, i => {
          const t = ab[i], k = knopf(t.modell.nameVon(t.e.expressId) || `${einzahl(t.modell.klasseVon(t.e.expressId))} ohne Namen`, () => {
            const f = this.form(t);
            if (f) {
              this.u.hinsehen([f]);
            } else {
              this.u.ansehen(t.modell, t.e.expressId);
            }
          }, '', 'Im Modell zeigen');
          return el('li', '', k, el('small', '', this.gruende(r, t.e)));
        }, 50);
        inhalt.append(liste);
      }
      d.append(inhalt);
    });
    return d;
  }

  private async uebernehmen(): Promise<void> {
    const schlecht = this.ergebnisse.filter(r => r.lage === 'schlecht');
    for (const r of schlecht) {
      const ab = this.durchgefallen(r), namen = ab.slice(0, 10).map(t => `${t.modell.nameVon(t.e.expressId)}: ${this.gruende(r, t.e)}`);
      await this.anmerkungen.neu({ titel: r.spez.name, text: [r.spez.description ?? '', r.anzahl, ...namen, ab.length > 10 ? `und ${ab.length - 10} weitere` : ''].filter(Boolean).join('\n'), art: 'Issue', teile: this.formen(ab).slice(0, 500) });
    }
    hinweis(schlecht.length ? `${schlecht.length === 1 ? 'Eine Anmerkung' : `${schlecht.length} Anmerkungen`} angelegt, zu finden unter „Anmerkungen“.` : 'Es gibt keine Fehler, also auch nichts anzumerken.');
  }

  private csv(): void {
    const feld = (x: string) => `"${x.replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
    const zeilen = [['Anforderung', 'erfüllt', 'Bauteil', 'Bauteilart', 'GlobalId', 'Modell', 'Grund'], ...this.ergebnisse.flatMap(r => r.teile.map(t => {
      const ab = this.durchgefallen(r).includes(t);
      return [r.spez.name, ab ? 'Nein' : 'Ja', t.modell.nameVon(t.e.expressId), t.modell.klasseVon(t.e.expressId), t.modell.guid(t.e.expressId), t.modell.name, ab ? this.gruende(r, t.e) : ''];
    }))];
    speichern('Prüfung.csv', new Blob([`\ufeff${zeilen.map(z => z.map(feld).join(';')).join('\r\n')}\r\n`], { type: 'text/csv' }));
  }
}
