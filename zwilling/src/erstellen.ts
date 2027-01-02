/** Eigene Anwendungsfälle zusammenstellen (nur Dozentenmodus). Der Anfang kommt vom Bildschirm: erst einstellen, dann übernehmen. */
import { WERTE } from './deutung.ts';
import { el, laden, zeichen } from './helfer.ts';
import { REITER, lesen, schreiben, type IBlatt, type ISatz, type IVermuten, type Reiter, type Vergleich } from './satz.ts';
import { standLesen, type IStand } from './stand.ts';
import { ARTEN } from './welt.ts';

let entwurf: ISatz | null = null;
const neuesBlatt = (): IBlatt => ({ titel: 'Neuer Fall', stand: standLesen({}), reiter: Object.keys(REITER) as Reiter[], ansicht: 'bauwerk', verdeckt: false, zufall: false, aufgaben: [], begriffe: [] });
export function oeffnen(satz: ISatz, aktuell: { nr: number; stand: IStand } | null, einsetzen: (s: ISatz, nr: number) => void): void {
  // Nach dem Ausprobieren geht es mit demselben Entwurf weiter.
  const e = entwurf && entwurf.titel === satz.titel ? entwurf : structuredClone(satz);
  entwurf = e;
  const alle = () => e.kapitel.flatMap(k => k.blaetter), offen = aktuell ? alle()[aktuell.nr] : null;
  let jetzt: IBlatt | null = offen ?? alle()[0] ?? null;
  const d = el('dialog.erstellen'), links = el('div.themen'), rechts = el('div.formular'), hinweis = el('p.warnung', { role: 'alert', hidden: true });
  const feld = (name: string, wert: string | undefined, setze: (v: string) => void, lang = false, bis = 600) => {
    const f = lang ? el('textarea', { rows: 2, maxLength: bis, value: wert ?? '', oninput: () => setze(f.value) }) : el('input', { type: 'text', maxLength: bis, value: wert ?? '', oninput: () => setze(f.value) });
    return el('label.feld', null, el('span', null, name), f);
  };
  const k = (name: string, pfad: string, tun: () => void, aus = false) => el('button.still', { type: 'button', title: name, 'aria-label': name, disabled: aus, onclick: tun }, zeichen(pfad)), knopf = (t: string, tun: () => void, aus = false) => el('button.knopf.zweit', { type: 'button', disabled: aus, onclick: tun }, t);
  const haken = (t: string, an: boolean, setze: (v: boolean) => void) => { const c = el('input', { type: 'checkbox', checked: an, onchange: () => setze(c.checked) }); return el('label.schalter', null, c, t); };
  const HOCH = 'M6 14l6-6 6 6', RUNTER = 'M6 10l6 6 6-6', WEG = 'M6 6l12 12M18 6L6 18';
  function malenLinks(): void {
    links.replaceChildren(...e.kapitel.map((c, i) => el('section', null,
      el('div.kopf', null, feld('Kapitel', c.titel, v => { c.titel = v; }, false, 80), k('Kapitel löschen', WEG, () => { if (c.blaetter.length && !confirm(`„${c.titel}“ mit ${c.blaetter.length} Fällen löschen?`)) return; e.kapitel.splice(i, 1); jetzt = alle()[0] ?? null; malen(); }, e.kapitel.length < 2)),
      el('ol', null, ...c.blaetter.map((b, j) => el('li', { className: b === jetzt ? 'jetzt' : '' }, el('button.teil', { type: 'button', 'aria-pressed': String(b === jetzt), onclick: () => { jetzt = b; malen(); } }, b.titel),
        k('Nach oben', HOCH, () => { c.blaetter.splice(j, 1); if (j) c.blaetter.splice(j - 1, 0, b); else e.kapitel[i - 1].blaetter.push(b); malen(); }, !i && !j), k('Nach unten', RUNTER, () => { c.blaetter.splice(j, 1); if (j < c.blaetter.length) c.blaetter.splice(j + 1, 0, b); else e.kapitel[i + 1].blaetter.unshift(b); malen(); }, i === e.kapitel.length - 1 && j === c.blaetter.length - 1),
        k('Entfernen', WEG, () => { c.blaetter.splice(j, 1); if (b === jetzt) jetzt = alle()[0] ?? null; malen(); })))), knopf('Fall dazu', () => { jetzt = neuesBlatt(); if (aktuell) jetzt.stand = structuredClone(aktuell.stand); c.blaetter.push(jetzt); malen(aktuell ? 'Der neue Fall beginnt mit dem, was gerade eingestellt ist.' : ''); }))), knopf('Kapitel dazu', () => { e.kapitel.push({ titel: 'Neues Kapitel', blaetter: [] }); malen(); }));
  }
  function frage(b: IBlatt, was: 'vermuten' | 'diagnose', titel: string, vorgabe: IVermuten): HTMLElement[] {
    const v = b[was];
    return [el('h3', null, titel), ...(v ? [feld('Frage', v.frage, x => { v.frage = x; }, true, 300), ...v.antworten.map((a, i) => el('div.kopf', null, el('input', { type: 'radio', name: `richtig-${was}`, checked: v.richtig === i, title: 'Das ist die richtige Antwort', 'aria-label': `Antwort ${i + 1} ist richtig`, onchange: () => { v.richtig = i; } }), feld(`Antwort ${i + 1}`, a, x => { v.antworten[i] = x; }, false, 140), k('Antwort entfernen', WEG, () => { v.antworten.splice(i, 1); v.richtig = Math.min(v.richtig, v.antworten.length - 1); malen(); }, v.antworten.length < 3))), feld('Erklärung nach dem Auflösen', v.danach, x => { v.danach = x; }, true, 700), el('div.reihe', null, knopf('Antwort dazu', () => { v.antworten.push('Antwort'); malen(); }, v.antworten.length > 5), el('button.still', { type: 'button', onclick: () => { b[was] = undefined; malen(); } }, 'Frage entfernen'))] : [knopf('Frage dazu', () => { b[was] = structuredClone(vorgabe); malen(); })])];
  }
  function malenRechts(): void {
    const b = jetzt;
    if (!b) { rechts.replaceChildren(el('p', null, 'Füg links einen Fall hinzu.')); return; }
    const da = !!aktuell && b === offen, s = b.stand;
    rechts.replaceChildren(
      feld('Titel', b.titel, x => { b.titel = x; }, false, 80), feld('Ein Satz für die Karte', b.kurz, x => { b.kurz = x; }, false, 200), feld('Text im Bedienfeld', b.text, x => { b.text = x; }, true, 1200),
      el('h3', null, 'Womit es losgeht'), el('p', null, `${s.bauwerk === 'haus' ? 'Haus' : 'Brücke'}, ${s.sensoren.length} Sensoren. Es passiert: ${s.ereignisse.map(x => ARTEN[x.art].name).join(', ') || 'nichts'}.`),
      el('p.leise', null, da ? 'Nimm, was gerade auf dem Bildschirm eingestellt ist, als Anfang.' : 'Öffne diesen Fall mit „Ausprobieren“, stell Sensoren, Netz und Ereignisse ein und komm hierher zurück.'),
      el('div.reihe', null, knopf('Stand als Anfang', () => { b.stand = structuredClone(aktuell!.stand); malen('Der Stand vom Bildschirm ist jetzt der Anfang.'); }, !da), ...(s.sensoren.length || s.ereignisse.length ? [] : [knopf(s.bauwerk === 'haus' ? 'Brücke nehmen' : 'Haus nehmen', () => { b.stand = standLesen({ bauwerk: s.bauwerk === 'haus' ? 'bruecke' : 'haus' }); malen(); })])),
      el('h3', null, 'Was zu sehen ist'), el('div.reihe', null, ...(Object.keys(REITER) as Reiter[]).map(r => haken(REITER[r], b.reiter.includes(r), an => { b.reiter = an ? [...b.reiter, r] : b.reiter.filter(x => x !== r); }))),
      haken('Geheim halten, was passiert, bis die Diagnose steht', b.verdeckt, v => { b.verdeckt = v; }), haken('Jedes Mal einen anderen Fall würfeln', b.zufall, v => { b.zufall = v; }),
      ...(b.verdeckt ? [el('p.leise', null, 'Zum Einstellen kurz ausschalten: Solange geheim ist, was passiert, zeigt die Werkstatt auch dir die Ereignisse nicht.')] : []),
      ...frage(b, 'vermuten', 'Erst vermuten', { frage: 'Was wird passieren?', antworten: ['Antwort A', 'Antwort B'], richtig: 0 }),
      el('h3', null, 'Aufgaben'),
      ...b.aufgaben.map((a, i) => el('fieldset', null, el('legend', null, `Aufgabe ${i + 1}`), feld('Aufgabe', a.text, x => { a.text = x; }, true, 500), el('p.leise', null, 'Geschafft, wenn das stimmt. Ohne Ziel geht es auf Klick weiter.'),
        ...a.ziele.map((z, n) => {
          const wert = el('select', { 'aria-label': 'Wert', onchange: () => { z.wert = wert.value; } }, ...Object.entries(WERTE).map(([w, x]) => el('option', { value: w, selected: w === z.wert }, `${x.name}${x.einheit ? ` (${x.einheit})` : ''}`))), ist = el('select', { 'aria-label': 'Vergleich', onchange: () => { z.ist = ist.value as Vergleich; } }, ...([['hoechstens', 'höchstens'], ['mindestens', 'mindestens'], ['genau', 'genau']]).map(([w, t]) => el('option', { value: w, selected: w === z.ist }, t))), zahl = el('input', { type: 'number', step: 'any', value: String(z.zahl), 'aria-label': 'Zahl', oninput: () => { z.zahl = +zahl.value; } });
          return el('div.ziel', null, wert, ist, zahl, k('Ziel entfernen', WEG, () => { a.ziele.splice(n, 1); malen(); }));
        }),
        el('button.still', { type: 'button', onclick: () => { a.ziele.push({ wert: 'schaden', ist: 'mindestens', zahl: 1 }); malen(); } }, zeichen('M12 5v14M5 12h14'), 'Ziel dazu'), feld('Tipp', a.tipp, x => { a.tipp = x; }, true), feld('Text danach', a.danach, x => { a.danach = x; }, true), el('button.still', { type: 'button', onclick: () => { b.aufgaben.splice(i, 1); malen(); } }, 'Aufgabe entfernen'))),
      knopf('Aufgabe dazu', () => { b.aufgaben.push({ text: 'Neue Aufgabe', ziele: [] }); malen(); }),
      ...frage(b, 'diagnose', 'Diagnose', { frage: 'Was ist hier los?', antworten: ['Nur das Wetter oder der Alltag', 'Ein Sensor ist kaputt', 'Am Bauwerk ist wirklich etwas'], richtig: 0 }),
      el('h3', null, 'Zum Schluss'), feld('Das nimmst du mit', b.mitnehmen, x => { b.mitnehmen = x; }, true),
      ...b.begriffe.map((x, i) => el('div.kopf', null, feld('Begriff', x.wort, w => { x.wort = w; }, false, 80), feld('heißt', x.heisst, w => { x.heisst = w; }), k('Begriff entfernen', WEG, () => { b.begriffe.splice(i, 1); malen(); }))), knopf('Begriff dazu', () => { b.begriffe.push({ wort: 'Begriff', heisst: 'Erklärung' }); malen(); }));
  }
  function malen(t = ''): void { const y = rechts.scrollTop; malenLinks(); malenRechts(); rechts.scrollTop = y; hinweis.textContent = t; hinweis.hidden = !t; }
  /** Dieselbe Prüfung wie beim Öffnen, damit keine Datei entsteht, die niemand lesen kann */
  const geprueft = (): ISatz | null => { try { return lesen(schreiben(e)); } catch (f) { hinweis.textContent = (f as Error).message; hinweis.hidden = false; return null; } };
  d.append(el('h2', null, 'Eigene Inhalte'), el('div.kopf', null, feld('Name', e.titel, x => { e.titel = x; }, false, 80), feld('Überschrift der Auswahl', e.ueberschrift, x => { e.ueberschrift = x; }, false, 120)), el('div.spalten', null, links, rechts), hinweis,
    el('div.reihe.ende', null, el('button.still', { type: 'button', onclick: () => { entwurf = null; d.close(); } }, 'Entwurf verwerfen'), knopf('Ausprobieren', () => { const s = geprueft(); if (s) { const n = e.kapitel.filter(c => c.blaetter.length).flatMap(c => c.blaetter).indexOf(jetzt!); d.close(); einsetzen(s, Math.max(0, n)); } }),
      el('button.knopf', { type: 'button', onclick: () => { const s = geprueft(); if (s) { laden(`${s.titel.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.json`, schreiben(s), 'application/json'); hinweis.textContent = 'Gespeichert. Stell die Datei in Moodle, Studierende öffnen sie oben rechts mit „Datei öffnen“.'; hinweis.hidden = false; } } }, 'Datei speichern')));
  malen();
  d.onclose = () => d.remove();
  document.body.append(d); d.showModal();
}
