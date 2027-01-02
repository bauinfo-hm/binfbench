/** Das Bedienfeld mit seinen vier Bereichen: messen, übertragen, verstehen, erproben */
import { JE_ART, KLASSEN, WERTE, leerePruefung, pruefen, pruefwerte, wirdUeberwacht, type IBefund, type IPruefung, type Urteil, type Was, type Werte } from './deutung.ts';
import { de, el, laden, zeichen } from './helfer.ts';
import { alarmText, mitEinheit, wann } from './kurven.ts';
import { AUSGANG, FUNK, INTERVALLE, LORA_HOECHSTENS, fuer, kam, leitung, mqtt, nutzdaten, passt, thema } from './netz.ts';
import { REITER, type Reiter } from './satz.ts';
import { SENSOREN_HOECHSTENS, rufname, type IDeutung, type INetz, type ISensor, type IStand } from './stand.ts';
import { ARTEN, GROESSEN, JAHRESZEITEN, JE_TAG, PLAETZE, artenFuer, platz, wirkung, zeitpunkt, type IEreignis } from './welt.ts';

export interface IHaus {
  readonly z: IStand; readonly befund: IBefund; readonly werte: Werte;
  gewaehlt: number; setzt: string; jetzt: number; besuche: number;
  /** Darf man sehen, was wirklich passiert? */
  readonly offen: boolean;
  aendern(neu: Partial<IStand>, nurWerte?: boolean): void;
  waehlen(id: number): void; springen(i: number): void; ansicht(a: 'bauwerk' | 'netz'): void; geprueft(w: Werte): void; malen(): void;
}
const WEG = 'M6 6l12 12M18 6L6 18';
let nr = 0;

export class Tafel {
  readonly el = el('div.tafel');
  private nach: (() => void)[] = [];
  private pruefung: IPruefung | null = null;
  private lauf = 0;
  private besucht: { ort: string; text: string } | null = null;
  constructor(private h: IHaus, readonly reiter: Reiter[], public offen: Reiter = reiter[0]) {}
  zu(): void { cancelAnimationFrame(this.lauf); }
  /** Eine andere Werkstatt hat andere Ergebnisse. */
  veraltet(): void { cancelAnimationFrame(this.lauf); this.pruefung = null; }
  aktualisieren(): void { this.nach.forEach(r => r()); }

  malen(): void {
    const k = (document.activeElement as HTMLElement | null)?.dataset?.k, drin = this.el.contains(document.activeElement), y = this.el.parentElement?.scrollTop ?? 0;
    this.nach = [];
    const teil = { messen: () => this.messen(), uebertragen: () => this.uebertragen(), verstehen: () => this.verstehen(), erproben: () => this.erproben() }[this.offen]();
    this.el.replaceChildren(...(this.reiter.length > 1 ? [el('div.reiter', { role: 'tablist', 'aria-label': 'Bereiche' }, ...this.reiter.map(r => el('button', { type: 'button', role: 'tab', 'aria-selected': String(r === this.offen), 'data-k': `reiter-${r}`, tabIndex: r === this.offen ? 0 : -1, onclick: () => this.oeffnen(r),
      onkeydown: (e: KeyboardEvent) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const z = this.reiter[(this.reiter.indexOf(r) + d + this.reiter.length) % this.reiter.length]; this.oeffnen(z); this.el.querySelector<HTMLElement>(`[data-k=reiter-${z}]`)?.focus(); } } }, REITER[r])))] : []), el('div.fach', { role: 'tabpanel', 'aria-label': REITER[this.offen] }, ...teil.filter(x => x !== null)));
    this.aktualisieren();
    if (k && drin) this.el.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
    if (this.el.parentElement) this.el.parentElement.scrollTop = y;
  }
  oeffnen(r: Reiter): void { this.offen = r; this.h.setzt = ''; this.h.ansicht(r === 'uebertragen' ? 'netz' : 'bauwerk'); this.h.malen(); }

  /* ---------- Bedienelemente ---------- */
  private regler(name: string, von: number, bis: number, schritt: number, lesen: () => number, text: (v: number) => string, setze: (v: number) => void): HTMLElement {
    const id = `r${++nr}`, e = el('input', { type: 'range', id, min: String(von), max: String(bis), step: String(schritt), 'data-k': name, oninput: () => setze(+e.value) }), a = el('output', { htmlFor: id });
    this.nach.push(() => { const v = lesen(); if (+e.value !== v) e.value = String(v); a.textContent = text(v); e.setAttribute('aria-valuetext', text(v)); });
    return el('div.regler', null, el('label', { htmlFor: id }, name), a, e);
  }
  private wahl<T extends string>(name: string, werte: Record<T, string>, jetzt: T, setze: (v: T) => void, pfade?: Partial<Record<T, string>>): HTMLElement {
    const gruppe = `w${++nr}`;
    return el('fieldset.wahl', null, el('legend', null, name), el('div', null, ...(Object.entries(werte) as [T, string][]).map(([w, t]) => el('label', null, el('input', { type: 'radio', name: gruppe, value: w, checked: w === jetzt, 'data-k': `${name}-${w}`, onchange: () => setze(w) }), pfade?.[w] ? zeichen(pfade[w]!) : null, t))));
  }
  private schalter(name: string, an: boolean, setze: (v: boolean) => void, erklaert = ''): HTMLElement {
    const e = el('input', { type: 'checkbox', checked: an, 'data-k': name, onchange: () => setze(e.checked) });
    return el('label.schalter', null, e, el('span', null, name, erklaert ? el('small', null, erklaert) : null));
  }
  private zahlen(...namen: string[]): HTMLElement {
    const l = namen.map(n => ({ n, dd: el('dd') }));
    this.nach.push(() => l.forEach(({ n, dd }) => { const v = this.h.werte[n], w = WERTE[n]; dd.textContent = v === null || v === undefined ? 'noch keine' : n === 'batterie' && v >= 10 ? 'über 10 Jahre' : `${de(v, w.stellen)}${w.einheit ? ` ${w.einheit}` : ''}`; dd.classList.toggle('leer', v === null); }));
    return el('dl.zahlen', null, ...l.map(({ n, dd }) => el('div', null, el('dt', null, WERTE[n].name), dd)));
  }
  private get sensor(): ISensor | undefined { return this.h.z.sensoren.find(s => s.id === this.h.gewaehlt); }
  private sensorAendern(neu: Partial<ISensor>): void { this.h.aendern({ sensoren: this.h.z.sensoren.map(s => s.id === this.h.gewaehlt ? { ...s, ...neu } : s) }); }

  /* ---------- 1. Messen ---------- */
  private messen(): (Node | null)[] {
    const { z, setzt } = this.h, moeglich = [...new Set(PLAETZE[z.bauwerk].flatMap(p => p.groessen))], s = this.sensor, voll = z.sensoren.length >= SENSOREN_HOECHSTENS;
    return [
      el('p', null, voll ? 'Mehr Sensoren passen nicht in diese Werkstatt.' : setzt ? el('b', null, `Klick oben am Bauwerk auf ein Plus, um „${GROESSEN[setzt].name}“ zu messen.`) : 'Was willst du wissen? Wähl einen Sensor und setz ihn oben ans Bauwerk.'),
      el('div.kasten', { role: 'group', 'aria-label': 'Sensoren zum Einbauen' }, ...moeglich.map(m => el('button', { type: 'button', 'aria-pressed': String(m === setzt), disabled: voll, title: GROESSEN[m].misst, 'data-k': `bau-${m}`, onclick: () => { this.h.setzt = m === setzt ? '' : m; this.h.ansicht('bauwerk'); this.h.malen(); } }, zeichen(GROESSEN[m].pfad), el('span', null, GROESSEN[m].name), el('small', null, `${GROESSEN[m].preis} €`)))),
      setzt ? el('p', null, GROESSEN[setzt].misst) : null,
      s ? el('section.auswahlkarte', null, el('h2', null, zeichen(GROESSEN[s.groesse].pfad), rufname(z, s)), el('p', null, GROESSEN[s.groesse].misst),
        s.groesse === 'frequenz' ? this.wahl('Was schickt er?', { nein: 'nur das Ergebnis', ja: 'alle Rohdaten' }, s.roh ? 'ja' : 'nein', v => this.sensorAendern({ roh: v === 'ja' })) : null,
        s.groesse === 'frequenz' ? el('p.leise', null, s.roh ? 'Zehn Minuten Schwingung sind 120.000 Byte je Nachricht. Gerechnet wird erst im Zwilling.' : 'Der Sensor rechnet selbst aus, wie schnell die Brücke schwingt, und schickt nur diese eine Zahl.') : null,
        el('button.knopf.zweit', { type: 'button', onclick: () => { this.h.gewaehlt = 0; this.h.aendern({ sensoren: z.sensoren.filter(x => x !== s), ereignisse: z.ereignisse.filter(e => e.sensor !== s.id) }); } }, zeichen(WEG), 'Sensor ausbauen')) : z.sensoren.length ? el('p.leise', null, 'Klick auf einen eingebauten Sensor, um mehr über ihn zu sehen.') : null,
      this.zahlen('sensoren', 'kosten'),
      el('p.leise', null, 'Kosten: kaufen, einbauen, fünf Jahre betreiben, mit Batteriewechseln. Alle Preise sind runde Beispielwerte.')
    ];
  }

  /* ---------- 2. Übertragen ---------- */
  private uebertragen(): (Node | null)[] {
    const { z } = this.h, n = z.netz, s = this.sensor, gilt = s ? fuer(n, s) : n;
    const setze = (neu: Partial<INetz>, nur = false) => this.h.aendern({ netz: { ...this.h.z.netz, ...neu } }, nur);
    const ziel = el('select', { 'data-k': 'gilt', onchange: () => this.h.waehlen(+ziel.value) }, el('option', { value: '0', selected: !s }, 'alle Sensoren'), ...z.sensoren.map(x => el('option', { value: String(x.id), selected: x === s }, rufname(z, x)))), eigen = !!s && (!!s.funk || !!s.intervall);
    const lage = el('div.pegel');
    this.nach.push(() => {
      const alle = (s ? [s] : z.sensoren).map(x => ({ x, l: leitung(z, x), f: fuer(z.netz, x) })), schlimm = alle.sort((a, b) => +a.l.passt - +b.l.passt || b.l.verlust - a.l.verlust)[0];
      if (!schlimm) { lage.replaceChildren(el('p', null, 'Bau zuerst einen Sensor ein.')); return; }
      const { l, f, x } = schlimm, wer = s || z.sensoren.length < 2 ? '' : `${rufname(z, x)}: `;
      lage.replaceChildren(...(!l.passt ? [el('p.warnung', null, `${wer}Die Nachricht hat ${de(l.nutz, 0)} Byte, hier passen nur ${l.grenze} hinein. Es kommt nichts an.`)]
        : l.verlust > 0.05 ? [el('p.warnung', null, `${wer}${f.funk === 'wlan' ? 'Das WLAN reicht nicht bis hierher.' : 'Das Signal ist zu schwach.'} ${Math.round(l.verlust * 100)} % der Nachrichten gehen im Funk verloren.`)] : []),
        ...(f.funk === 'lora' ? [el('p.leise', null, `Sendezeit je Nachricht ${de(l.zeit, 2)} s, das sind ${de(l.anteil * 100, 3)} % der Zeit. Erlaubt ist meist 1 %, damit alle Platz haben. Reserve beim Empfang: ${de(l.reserve, 0)} dB.`)] : []));
    });
    return [
      z.sensoren.length > 1 ? el('label.feld.gilt', null, el('span', null, 'Gilt für'), ziel) : null,
      this.wahl('Wie kommen die Werte weg?', Object.fromEntries(Object.entries(FUNK).map(([k, f]) => [k, f.name])) as Record<INetz['funk'], string>, gilt.funk, v => s ? this.sensorAendern({ funk: v === n.funk ? undefined : v }) : setze({ funk: v }), Object.fromEntries(Object.entries(FUNK).map(([k, f]) => [k, f.pfad]))),
      el('p.leise', null, FUNK[gilt.funk].kurz),
      gilt.funk === 'lora' ? this.wahl('Wie langsam sprechen?', { 7: 'schnell, SF7', 9: 'mittel, SF9', 12: 'langsam, SF12' } as Record<string, string>, String(n.sf), v => setze({ sf: +v as INetz['sf'] })) : null,
      gilt.funk === 'lora' ? el('p.leise', null, `Langsam kommt weiter, belegt aber länger den Funk. Platz ist für ${LORA_HOECHSTENS[n.sf]} Byte.`) : null,
      gilt.funk === 'lora' ? this.regler('Entfernung zum Gateway', 0.1, 10, 0.1, () => this.h.z.netz.abstand, v => `${de(v, 1)} km`, v => this.h.aendern({ netz: { ...this.h.z.netz, abstand: v } }, true)) : null,
      lage,
      this.wahl('Wie oft messen?', INTERVALLE, String(gilt.intervall), v => s ? this.sensorAendern({ intervall: +v === n.intervall ? undefined : +v }) : setze({ intervall: +v })),
      eigen ? el('button.still', { type: 'button', onclick: () => this.sensorAendern({ funk: undefined, intervall: undefined }) }, 'Wieder wie alle anderen') : null,
      this.zahlen('angekommen', 'luecke', 'batterie', 'bytes'),
      s ? null : el('section.block', null, el('h2', null, 'Für alle Nachrichten'),
        this.wahl('Schreibweise', { json: 'JSON, lesbar', kompakt: 'kompakt, 4 Byte' }, n.format, v => setze({ format: v })),
        this.wahl('MQTT-Zustellung', { 0: 'QoS 0', 1: 'QoS 1', 2: 'QoS 2' } as Record<string, string>, String(n.qos), v => setze({ qos: +v as 0 | 1 | 2 })),
        el('p.leise', null, ['QoS 0: abschicken und hoffen. Auf dem Weg zum Broker geht ab und zu etwas verloren.', 'QoS 1: so oft schicken, bis der Broker bestätigt. Manches kommt dann doppelt an.', 'QoS 2: vier Nachrichten hin und her, dafür genau einmal da.'][n.qos], ' Den Funk davor macht das nicht besser.'),
        this.schalter('Puffer im Sensor', n.puffer, v => setze({ puffer: v }), 'Hebt Werte auf, bis sie bestätigt sind. Kostet etwa ein Drittel mehr Strom.'),
        this.schalter('Anmeldung und Verschlüsselung', n.sicher, v => setze({ sicher: v }), 'Nur wer ein Passwort hat, darf Werte schicken. Mitlesen geht nicht mehr.')),
      this.auspacken(), this.mithoeren()
    ];
  }
  private auspacken(): HTMLElement | null {
    const s = this.sensor ?? this.h.z.sensoren[0];
    if (!s) return null;
    const liste = el('ol.schichten');
    this.nach.push(() => {
      const z = this.h.z, f = fuer(z.netz, s), m = this.h.befund.spuren.find(x => x.s.id === s.id)?.nachrichten.filter(x => !x.fremd && x.i <= this.h.jetzt).at(-1);
      if (!m) { liste.replaceChildren(el('li', null, 'Noch keine Nachricht.')); return; }
      const nutz = nutzdaten(z, s, m.i, m.wert, f.format), mq = nutzdaten(z, s, m.i, m.wert, f.funk === 'lora' ? 'json' : f.format), t = thema(z, s), p = mqtt(t, mq.daten, f.qos, 1 + m.i), hex = (d: Uint8Array): string => [...d].map(x => x.toString(16).padStart(2, '0')).join(' ');
      const a = p.length - mq.daten.length - t.length - (f.qos ? 2 : 0), ganz = p.length + 40 + (f.sicher ? 22 : 0);
      const teil = (d: Uint8Array, k: string, name: string) => d.length ? el('span', { className: k, title: name }, `${hex(d)} `) : null;
      const schicht = (titel: string, groesse: string, ...k: (Node | string | null)[]) => el('li', null, el('div.kopf', null, el('b', null, titel), el('span', null, groesse)), ...k.filter((x): x is Node | string => x !== null));
      liste.replaceChildren(...[
        schicht('Messwert', '', el('p', null, `${mitEinheit(m.wert, s.groesse)} am ${wann(this.h.befund, m.i)}`)),
        schicht('Nutzdaten', `${nutz.daten.length} Byte`, el('code', null, f.format === 'json' ? nutz.text : hex(nutz.daten)), f.format === 'json' ? null : el('p.leise', null, 'Eine ganze Zahl ohne Einheit und Zeit. Was sie bedeutet, muss der Empfänger wissen.')),
        f.funk === 'lora' ? schicht('LoRaWAN', `+ 13 Byte`, el('p.leise', null, 'Adresse des Sensors, Zähler und Prüfsumme. Das Gateway reicht es weiter, ein Übersetzer macht JSON und MQTT daraus.')) : null,
        schicht('MQTT', `${p.length} Byte`, el('code', null, t), el('code.hex', null, teil(p.subarray(0, a), 'h1', 'Art der Nachricht und Länge'), teil(p.subarray(a, a + t.length), 'h2', 'Thema'), f.qos ? teil(p.subarray(a + t.length, a + t.length + 2), 'h1', 'Nummer für die Bestätigung') : null, teil(mq.daten, 'h3', 'Nutzdaten')), el('p.legende', null, el('span.h1', null, 'Kopf'), el('span.h2', null, 'Thema'), el('span.h3', null, 'Nutzdaten'))),
        schicht(f.sicher ? 'TLS, TCP und IP' : 'TCP und IP', `+ ${ganz - p.length} Byte`, el('p.leise', null, `${f.sicher ? 'Verschlüsselt, ' : 'Unverschlüsselt, jeder unterwegs kann mitlesen. '}${f.sicher ? 'd' : 'D'}azu Absender, Empfänger und Reihenfolge. Zusammen gehen ${ganz} Byte ins Internet, damit 4 Byte Messwert ankommen.`))
      ].filter((x): x is HTMLLIElement => !!x));
      if (m.aus !== 'da') liste.prepend(el('li.warnung', null, `Diese Nachricht: ${AUSGANG[m.aus]}.`));
    });
    return el('details', { open: true }, el('summary', null, 'Eine Nachricht auspacken'), el('p.leise', null, rufname(this.h.z, s)), liste);
  }
  private mithoeren(): HTMLElement {
    const z = this.h.z, e = el('input', { type: 'text', value: z.abo, spellcheck: false, autocapitalize: 'off', autocomplete: 'off', maxLength: 80, 'data-k': 'abo', oninput: () => this.h.aendern({ abo: e.value.trim() }, true) }), liste = el('ul.post'), beispiele = ['#', `${z.bauwerk}/${z.sensoren[0]?.platz ?? PLAETZE[z.bauwerk][0].id}/#`, '+/+/temperatur/+'];
    this.nach.push(() => {
      if (e !== document.activeElement && e.value !== this.h.z.abo) e.value = this.h.z.abo;
      const da = this.h.befund.spuren.filter(x => passt(this.h.z.abo, thema(this.h.z, x.s))).flatMap(x => x.nachrichten.filter(m => kam(m) && m.an <= this.h.jetzt).slice(-4).map(m => ({ m, s: x.s }))).sort((a, b) => b.m.an - a.m.an).slice(0, 6);
      liste.replaceChildren(...(da.length ? da.map(({ m, s }) => el('li', { className: m.fremd ? 'fremd' : '' }, el('code', null, thema(this.h.z, s)), el('span', null, mitEinheit(m.wert, s.groesse)), el('small', null, `${wann(this.h.befund, m.i, true)}${m.aus === 'spaeter' ? ', nachgeliefert' : ''}`))) : [el('li', null, 'Darauf passt keine Nachricht.')]));
    });
    return el('details', { open: true }, el('summary', null, 'Mithören'), el('p.leise', null, 'Beim Broker abonniert man Themen. + steht für genau eine Ebene, # für alles, was folgt.'), el('label.feld', null, el('span', null, 'Dein Abonnement'), e), el('div.varianten', null, ...beispiele.map(b => el('button', { type: 'button', onclick: () => { e.value = b; this.h.aendern({ abo: b }, true); } }, b))), liste);
  }

  /* ---------- 3. Verstehen ---------- */
  private verstehen(): (Node | null)[] {
    const { z, befund } = this.h, d = z.deutung, setze = (neu: Partial<IDeutung>, nur = false) => this.h.aendern({ deutung: { ...this.h.z.deutung, ...neu } }, nur), liste = el('ul.meldungen'), ueberwacht = z.sensoren.filter(s => wirdUeberwacht(z, s)), ohne = d.art === 'zwilling' && befund.spuren.some(x => wirdUeberwacht(z, x.s) && !x.bezug && !['gewohnheit', 'umgebung'].includes(GROESSEN[x.s.groesse].gefuehl));
    this.nach.push(() => {
      const da = this.h.befund.alarme.filter(m => m.von <= this.h.jetzt);
      liste.replaceChildren(...(da.length ? da.slice(0, 40).map(m => { const s = z.sensoren.find(x => x.id === m.sensor)!; return el('li', null, el('button', { type: 'button', onclick: () => { this.h.waehlen(s.id); this.h.springen(Math.min(this.h.befund.welt.n - 1, m.von + 6)); } }, zeichen(GROESSEN[s.groesse].pfad), el('span', null, el('b', null, alarmText(m)), el('small', null, rufname(z, s))), el('small', null, wann(this.h.befund, m.von, true)), this.h.offen ? el('em', { className: m.echt ? 'echt' : 'falsch' }, m.echt ? 'zu Recht' : 'Fehlalarm') : null)); }) : [el('li.leise', null, 'Nichts gemeldet.')]));
    });
    return [
      this.wahl('Was gilt als normal?', { fest: 'feste Grenzen', zwilling: 'was der Zwilling erwartet' }, d.art, v => setze({ art: v })),
      el('p.leise', null, d.art === 'fest' ? 'Mittelwert aus der Lernzeit plus und minus ein fester Spielraum. Das Wetter kommt darin nicht vor.' : 'Der Zwilling lernt in der Lernzeit, wie jeder Wert von Temperatur und Uhrzeit abhängt. Danach sagt er voraus, was der Sensor zeigen müsste.'),
      ohne ? el('p.warnung', null, z.bauwerk === 'haus' ? 'Ohne Temperatur an der Außenwand weiß der Zwilling nichts vom Wetter.' : 'Ohne einen Temperatursensor weiß der Zwilling nichts vom Wetter.') : null,
      this.regler('Lernzeit', 3, 30, 1, () => this.h.z.deutung.lernen, v => `${v} Tage`, v => setze({ lernen: v }, true)),
      this.regler('Melden ab', 1.5, 8, 0.5, () => this.h.z.deutung.grenze, v => `${de(v, 1)} × üblicher Streuung`, v => setze({ grenze: v }, true)),
      this.regler('So oft hintereinander', 1, 12, 1, () => this.h.z.deutung.folge, v => `${v} ${v === 1 ? 'Messung' : 'Messungen'}`, v => setze({ folge: v }, true)),
      this.schalter('Sensoren miteinander vergleichen', d.quer, v => setze({ quer: v }), 'Bewegen sich verwandte Sensoren mit, ist es wohl das Bauwerk. Sonst eher der Sensor.'),
      this.schalter('Melden, wenn ein Sensor schweigt', d.stumm, v => setze({ stumm: v })),
      d.art === 'zwilling' ? this.schalter('Vorsicht bei Unbekanntem', d.vorsicht, v => setze({ vorsicht: v }), 'Bei Temperaturen, die er beim Lernen nie erlebt hat, erst bei dreifacher Abweichung melden.') : null,
      el('section.block', null, el('h2', null, 'Meldungen'), liste),
      this.h.offen ? this.zahlen('alarme', 'fehlalarme') : this.zahlen('alarme'),
      ueberwacht.length < z.sensoren.length ? el('p.leise', null, 'Temperatur und Wasserstand sind Umgebung. Der Zwilling benutzt sie, wundert sich aber nicht über sie.') : null
    ];
  }

  /* ---------- 4. Erproben ---------- */
  private erproben(): (Node | null)[] {
    const { z } = this.h;
    return [this.h.offen ? this.ereignisse() : el('p', null, el('b', null, 'Irgendetwas passiert hier.'), ' Was, erfährst du nach deiner Diagnose.'), this.nachsehen(), this.h.offen ? this.pruefstand() : null,
      el('button.knopf.zweit', { type: 'button', disabled: !z.sensoren.length, onclick: () => laden(`messwerte-${z.bauwerk}.csv`, this.csv(), 'text/csv') }, 'Messwerte als CSV mitnehmen'), el('p.leise', null, 'Zum Weiterrechnen im Notebook: genau die Werte, die angekommen sind.')];
  }
  private csv(): string {
    const b = this.h.befund;
    return ['zeit,sensor,ort,groesse,einheit,wert', ...b.spuren.flatMap(x => x.punkte.map(p => ({ p, s: x.s }))).sort((a, c) => a.p.i - c.p.i).map(({ p, s }) => `${zeitpunkt(b.stand.jahreszeit, p.i).toISOString().slice(0, 16)},${s.id},${s.platz},${s.groesse},${GROESSEN[s.groesse].einheit},${p.wert}`)].join('\n') + '\n';
  }
  private ereignisse(): HTMLElement {
    const { z } = this.h, setze = (l: IEreignis[], nur = false) => this.h.aendern({ ereignisse: l }, nur), B = z.bauwerk;
    const dazu = el('select', { 'aria-label': 'Ereignis dazu', 'data-k': 'dazu', onchange: () => {
      const a = ARTEN[dazu.value]; if (!a) return;
      setze([...z.ereignisse, { art: dazu.value, tag: Math.min(z.tage - 2, Math.max(z.deutung.lernen + 2, Math.floor(z.tage / 2))), dauer: a.dauer, staerke: 1, ...(a.plaetze ? { platz: a.plaetze[Math.min(1, a.plaetze.length - 1)] } : {}), ...(a.gruppe === 'sensor' || dazu.value === 'fremd' ? { sensor: (this.sensor ?? z.sensoren[0]).id } : {}) }]);
    } }, el('option', { value: '' }, 'Etwas passieren lassen …'), ...([['Wetter und Alltag', 'wetter'], ['Echte Schäden', 'schaden'], ['Kaputte Sensoren', 'sensor'], ['Netz', 'netz']] as const).map(([t, g]) => el('optgroup', { label: t }, ...artenFuer(B, g).map(a => el('option', { value: a, disabled: !z.sensoren.length && (g === 'sensor' || a === 'fremd') }, ARTEN[a].name)))));
    return el('section.block', null, el('h2', null, 'Was passiert?'),
      this.wahl('Beginn der Messung', Object.fromEntries(Object.entries(JAHRESZEITEN).map(([k, j]) => [k, j.name])) as Record<IStand['jahreszeit'], string>, z.jahreszeit, v => this.h.aendern({ jahreszeit: v })),
      ...z.ereignisse.map((e, i) => {
        const a = ARTEN[e.art], neu = (x: Partial<IEreignis>, nur = false) => setze(this.h.z.ereignisse.map((q, k) => k === i ? { ...q, ...x } : q), nur), wo = el('select', { 'aria-label': 'Wo', 'data-k': `wo${i}`, onchange: () => neu(a.plaetze ? { platz: wo.value } : { sensor: +wo.value }) }, ...(a.plaetze ? a.plaetze.map(p => el('option', { value: p, selected: p === e.platz }, platz(B, p).name)) : z.sensoren.map(s => el('option', { value: String(s.id), selected: s.id === e.sensor }, rufname(z, s)))));
        return el('div.ereignis', null, el('div.kopf', null, el('b', null, a.name), el('button.still', { type: 'button', title: 'Entfernen', 'aria-label': `${a.name} entfernen`, onclick: () => setze(z.ereignisse.filter(q => q !== e)) }, zeichen(WEG))), (a.plaetze?.length ?? 0) > 1 || e.sensor !== undefined ? wo : null,
          this.regler(`Beginn${i ? ` (${i + 1})` : ''}`, 0, z.tage - 1, 1, () => Math.floor(this.h.z.ereignisse[i]?.tag ?? 0), v => zeitpunkt(z.jahreszeit, v * JE_TAG).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', timeZone: 'UTC' }), v => neu({ tag: v }, true)),
          e.tag < z.deutung.lernen && a.gruppe !== 'wetter' ? el('p.warnung', null, 'Das beginnt in der Lernzeit. Der Zwilling hält es dann für normal.') : null);
      }), el('div.reihe', null, dazu, el('button.still', { type: 'button', onclick: () => this.h.aendern({ saat: (z.saat * 31 + 17) % 99991 }) }, 'Anderes Wetter würfeln')));
  }
  private nachsehen(): HTMLElement {
    const { z } = this.h, los = (ort: string, name: string) => () => {
      const i = this.h.jetzt, da = z.ereignisse.filter(e => wirkung(e, i) > 0.15 && ARTEN[e.art].vorort && (ort === 'gateway' ? e.art === 'gateway' : e.platz === ort || z.sensoren.some(s => s.id === e.sensor && s.platz === ort)));
      this.h.besuche++;
      this.besucht = { ort: `${name}, ${wann(this.h.befund, i, true)}`, text: da.length ? ort === 'gateway' ? 'Das Gateway hat keinen Strom. Alle Lämpchen sind aus.' : da.map(e => ARTEN[e.art].vorort).join(' ') : ort === 'gateway' ? 'Das Gateway läuft.' : 'Nichts Auffälliges. Bauwerk und Sensoren sehen aus wie immer.' };
      this.h.malen();
    };
    const zahl = el('p.leise');
    this.nach.push(() => { zahl.textContent = `Jemand fährt hin, zum Zeitpunkt der blauen Linie.${this.h.besuche ? ` Bisher ${this.h.besuche} ${this.h.besuche === 1 ? 'Ortstermin' : 'Ortstermine'}.` : ' Jeder Termin kostet Zeit und Geld.'}`; });
    return el('section.block', null, el('h2', null, 'Vor Ort nachsehen'), zahl, el('div.varianten', null, ...PLAETZE[z.bauwerk].map(p => el('button', { type: 'button', 'data-k': `ort-${p.id}`, onclick: los(p.id, p.name) }, p.name)), el('button', { type: 'button', 'data-k': 'ort-gateway', onclick: los('gateway', 'Gateway') }, 'Gateway')), this.besucht ? el('p.warnung.neutral', { role: 'status' }, el('b', null, `${this.besucht.ort}: `), this.besucht.text) : null);
  }
  private pruefstand(): HTMLElement {
    const { z } = this.h, p = this.pruefung, ziel = 3 * JE_ART, balken = el('progress', { max: ziel, value: p?.laeufe ?? 0, 'aria-label': 'Fortschritt' });
    const start = (): void => {
      const st = this.h.z, neu = leerePruefung();
      this.pruefung = neu; this.h.malen();
      const weiter = (): void => {
        if (this.pruefung !== neu) return;
        const t = performance.now();
        while (neu.laeufe < ziel && performance.now() - t < 30) pruefen(st, neu.laeufe, neu);
        const b = this.el.querySelector('progress'); if (b) b.value = neu.laeufe;
        if (neu.laeufe < ziel) this.lauf = requestAnimationFrame(weiter); else { this.h.geprueft(pruefwerte(neu)); this.h.malen(); }
      };
      this.lauf = requestAnimationFrame(weiter);
    };
    const s = el('section.block.pruefstand', null, el('h2', null, 'Prüfstand'), el('p', null, `Taugt deine Werkstatt? Hier durchlebt sie ${ziel} Mal zwei Monate: ${JE_ART}-mal mit einem echten Schaden, ${JE_ART}-mal mit einem kaputten Sensor, ${JE_ART}-mal nur mit Wetter.`), el('button.knopf', { type: 'button', 'data-k': 'pruefen', disabled: !z.sensoren.length || !!p && p.laeufe < ziel, onclick: start }, p?.laeufe === ziel ? 'Noch einmal prüfen' : 'Auf den Prüfstand'));
    if (p && p.laeufe < ziel) s.append(balken);
    if (p?.laeufe === ziel) s.append(...this.ergebnis(p));
    return s;
  }
  private ergebnis(p: IPruefung): HTMLElement[] {
    const { z } = this.h, W: [Was, string, Urteil][] = [['schaden', 'Echter Schaden', 'bauwerk'], ['sensor', 'Kaputter Sensor', 'sensor'], ['wetter', 'Nur Wetter', 'nichts']], U: [Urteil, string][] = [['bauwerk', KLASSEN.bauwerk], ['sensor', KLASSEN.sensor], ['unklar', KLASSEN.unklar], ['nichts', 'keine Meldung']];
    const w = pruefwerte(p), tage = p.dauer.length ? p.dauer.reduce((a, b) => a + b, 0) / p.dauer.length : 0, blind = PLAETZE[z.bauwerk].filter(o => !z.sensoren.some(s => s.platz === o.id)).map(o => o.name), fehl = w.prueffehl!, batterie = Math.min(...z.sensoren.map(s => leitung(z, s).jahre));
    return [
      el('div.breit', null, el('table.tafel4', null, el('thead', null, el('tr', null, el('td', null, 'Was wirklich war'), ...U.map(([, t]) => el('th', { scope: 'col' }, t)))), el('tbody', null, ...W.map(([k, t, gut]) => el('tr', null, el('th', { scope: 'row' }, t), ...U.map(([u]) => { const n = p.tafel[k][u]; return el('td', { className: n ? u === gut ? 'gut' : u === 'unklar' ? 'halb' : 'schlecht' : '' }, String(n)); })))))),
      el('p.leise', null, 'Grün umrandet ist richtig eingeordnet.'),
      el('h3', null, 'Was spricht für deinen Zwilling?'), el('ul', null,
        el('li', null, p.dauer.length ? `Er meldet ${p.dauer.length} von ${JE_ART} Schäden, im Mittel nach ${de(tage, 1)} Tagen.${z.bauwerk === 'bruecke' ? ' Zum Vergleich: Zwischen zwei Prüfungen nach DIN 1076 liegen drei Jahre.' : ''}` : 'Er hat keinen einzigen Schaden gemeldet.'),
        el('li', null, `${p.tafel.sensor.sensor} von ${JE_ART} kaputten Sensoren nennt er beim Namen.`)),
      el('h3', null, 'Was spricht dagegen?'), el('ul', null,
        el('li', null, `Etwa ${de(fehl, 0) === '1' ? '1 Fehlalarm' : `${de(fehl, 0)} Fehlalarme`} im Jahr. Jedes Mal muss jemand nachsehen${fehl > 12 ? ', und bald nimmt ihn keiner mehr ernst' : ''}.`),
        el('li', null, `${de(this.h.werte.kosten ?? 0, 0)} € in fünf Jahren${batterie < 5 ? `, mit Batteriewechsel nach ${de(batterie, 1)} Jahren` : ''}.`),
        p.verpasst.size ? el('li', null, `Übersehen: ${[...p.verpasst].map(([n, x]) => `„${n}“ (${x}-mal)`).join(', ')}.`) : null, blind.length ? el('li', null, `Dort sitzt kein Sensor: ${blind.join(', ')}.`) : null,
        el('li', null, 'Geprüft ist er nur an Fällen, die jemand vorher kannte. Alles andere hat hier keiner ausprobiert.'))
    ];
  }
}
