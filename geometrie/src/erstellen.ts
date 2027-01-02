/** Eigene Inhalte zusammenstellen (nur Dozentenmodus). Startwerte kommen vom Bildschirm: erst einstellen, dann übernehmen. */
import { el, laden, zeichen } from './helfer.ts';
import { lesen, schreiben, type IBlatt, type ISatz, type Vergleich } from './satz.ts';
import { STATIONEN, WERTE } from './stationen/index.ts';

let entwurf: ISatz | null = null;
export function oeffnen(satz: ISatz, aktuell: { nr: number; zustand: Record<string, unknown> } | null, einsetzen: (s: ISatz, nr?: number) => void): void {
  // Nach dem Ausprobieren geht es mit demselben Entwurf weiter.
  const e = entwurf && entwurf.titel === satz.titel ? entwurf : structuredClone(satz);
  entwurf = e;
  const alle = () => e.kapitel.flatMap((k, i) => k.blaetter.map((b, j) => ({ b, i, j })));
  let jetzt: IBlatt | null = (aktuell && alle()[aktuell.nr]?.b) ?? alle()[0]?.b ?? null;
  const d = el('dialog.erstellen'), links = el('div.themen'), rechts = el('div.formular'), hinweis = el('p.warnung', { role: 'alert', hidden: true });
  const feld = (name: string, wert: string | undefined, setze: (v: string) => void, lang = false, bis = 600) => {
    const f = lang ? el('textarea', { rows: 2, maxLength: bis, value: wert ?? '', oninput: () => setze(f.value) }) : el('input', { type: 'text', maxLength: bis, value: wert ?? '', oninput: () => setze(f.value) });
    return el('label.feld', null, el('span', null, name), f);
  };
  const k = (name: string, pfad: string, tun: () => void, aus = false) => el('button.still', { type: 'button', title: name, 'aria-label': name, disabled: aus, onclick: tun }, zeichen(pfad));
  const HOCH = 'M6 14l6-6 6 6', RUNTER = 'M6 10l6 6 6-6', WEG = 'M6 6l12 12M18 6L6 18';

  function malenLinks(): void {
    links.replaceChildren(...e.kapitel.map((c, i) => el('section', null,
      el('div.kopf', null, feld('Kapitel', c.titel, v => { c.titel = v; }, false, 80), k('Kapitel löschen', WEG, () => { if (c.blaetter.length && !confirm(`„${c.titel}“ mit ${c.blaetter.length} Themen löschen?`)) return; e.kapitel.splice(i, 1); jetzt = alle()[0]?.b ?? null; malen(); }, e.kapitel.length < 2)),
      el('ol', null, ...c.blaetter.map((b, j) => el('li', { className: b === jetzt ? 'jetzt' : '' },
        el('button.teil', { type: 'button', 'aria-pressed': String(b === jetzt), onclick: () => { jetzt = b; malen(); } }, b.titel ?? STATIONEN.get(b.station)!.titel),
        k('Nach oben', HOCH, () => { if (j) [c.blaetter[j - 1], c.blaetter[j]] = [b, c.blaetter[j - 1]]; else { c.blaetter.shift(); e.kapitel[i - 1].blaetter.push(b); } malen(); }, !i && !j),
        k('Nach unten', RUNTER, () => { if (j < c.blaetter.length - 1) [c.blaetter[j + 1], c.blaetter[j]] = [b, c.blaetter[j + 1]]; else { c.blaetter.pop(); e.kapitel[i + 1].blaetter.unshift(b); } malen(); }, i === e.kapitel.length - 1 && j === c.blaetter.length - 1),
        k('Entfernen', WEG, () => { c.blaetter.splice(j, 1); if (b === jetzt) jetzt = alle()[0]?.b ?? null; malen(); })))),
      (() => { const s = el('select', { 'aria-label': `Thema zu „${c.titel}“ hinzufügen`, onchange: () => { if (!s.value) return; jetzt = { station: s.value }; c.blaetter.push(jetzt); malen(); } }, el('option', { value: '' }, 'Thema hinzufügen …'), ...[...STATIONEN.values()].map(x => el('option', { value: x.id }, x.titel))); return s; })())),
    el('button.knopf.zweit', { type: 'button', onclick: () => { e.kapitel.push({ titel: 'Neues Kapitel', blaetter: [] }); malen(); } }, 'Kapitel dazu'));
  }
  function malenRechts(): void {
    const b = jetzt;
    if (!b) { rechts.replaceChildren(el('p', null, 'Füg links ein Thema hinzu.')); return; }
    const s = STATIONEN.get(b.station)!, da = aktuell && alle()[aktuell.nr]?.b.station === b.station;
    const v = b.vermuten, aufgaben = b.aufgaben ??= [], varianten = b.varianten ??= [], begriffe = b.begriffe ??= [];
    rechts.replaceChildren(
      el('p.leise', null, `Werkzeug: ${s.titel}. ${s.kurz}.`),
      feld('Titel', b.titel, x => { b.titel = x; }, false, 80), feld('Ein Satz für die Karte', b.kurz, x => { b.kurz = x; }, false, 200), feld('Text im Bedienfeld', b.text, x => { b.text = x; }, true, 1200),
      el('h3', null, 'Startwerte'),
      el('p.leise', null, da ? 'Nimm, was gerade auf der Bühne eingestellt ist, als Anfang oder als Beispiel zum Umschalten.' : 'Öffne dieses Thema mit „Ausprobieren“, stell es ein und komm hierher zurück. Dann lässt sich der Stand übernehmen.'),
      el('div.reihe', null, el('button.knopf.zweit', { type: 'button', disabled: !da, onclick: () => { b.zustand = structuredClone(aktuell!.zustand); malen('Der Stand vom Bildschirm ist jetzt der Anfang.'); } }, 'Stand als Anfang'), el('button.knopf.zweit', { type: 'button', disabled: !da, onclick: () => { varianten.push({ name: `Beispiel ${varianten.length + 1}`, zustand: structuredClone(aktuell!.zustand) }); malen(); } }, 'Stand als Beispiel'),
        ...(b.station === 'werkstatt' ? [el('button.knopf.zweit', { type: 'button', disabled: !da, onclick: () => { b.zustand = { ...b.zustand, vorlage: structuredClone(aktuell!.zustand.schritte), schritte: undefined }; malen('Der Körper vom Bildschirm ist jetzt die Vorlage zum Nachbauen.'); } }, 'Stand als Vorlage')] : [])),
      ...varianten.map((x, i) => el('div.kopf', null, feld(`Beispiel ${i + 1}`, x.name, w => { x.name = w; }, false, 40), k('Beispiel entfernen', WEG, () => { varianten.splice(i, 1); malen(); }))),
      el('h3', null, 'Erst vermuten'),
      ...(v ? [feld('Frage', v.frage, x => { v.frage = x; }, true, 300), ...v.antworten.map((a, i) => el('div.kopf', null, el('input', { type: 'radio', name: 'richtig', checked: v.richtig === i, title: 'Das ist die richtige Antwort', 'aria-label': `Antwort ${i + 1} ist richtig`, onchange: () => { v.richtig = i; } }), feld(`Antwort ${i + 1}`, a, x => { v.antworten[i] = x; }, false, 120), k('Antwort entfernen', WEG, () => { v.antworten.splice(i, 1); v.richtig = Math.min(v.richtig, v.antworten.length - 1); malen(); }, v.antworten.length < 3))),
        feld('Erklärung nach dem Auflösen', v.danach, x => { v.danach = x; }, true), el('div.reihe', null, el('button.knopf.zweit', { type: 'button', disabled: v.antworten.length > 5, onclick: () => { v.antworten.push('Antwort'); malen(); } }, 'Antwort dazu'), el('button.still', { type: 'button', onclick: () => { b.vermuten = undefined; malen(); } }, 'Frage entfernen'))]
        : [el('button.knopf.zweit', { type: 'button', onclick: () => { b.vermuten = { frage: 'Was wird passieren?', antworten: ['Antwort A', 'Antwort B'], richtig: 0 }; malen(); } }, 'Frage dazu')]),
      el('h3', null, 'Aufgaben'),
      ...aufgaben.map((a, i) => el('fieldset', null, el('legend', null, `Aufgabe ${i + 1}`), feld('Aufgabe', a.text, x => { a.text = x; }, true, 400),
        el('p.leise', null, 'Geschafft, wenn das stimmt. Ohne Ziel geht es auf Klick weiter.'),
        ...a.ziele.map((z, n) => {
          const wert = el('select', { 'aria-label': 'Wert', onchange: () => { z.wert = wert.value; } }, ...Object.entries(s.werte).map(([w, x]) => el('option', { value: w, selected: w === z.wert }, `${x.name}${x.einheit ? ` (${x.einheit})` : ''}`)));
          const ist = el('select', { 'aria-label': 'Vergleich', onchange: () => { z.ist = ist.value as Vergleich; } }, ...([['hoechstens', 'höchstens'], ['mindestens', 'mindestens'], ['genau', 'genau']]).map(([w, t]) => el('option', { value: w, selected: w === z.ist }, t)));
          const zahl = el('input', { type: 'number', step: 'any', value: String(z.zahl), 'aria-label': 'Zahl', oninput: () => { z.zahl = +zahl.value; } });
          return el('div.ziel', null, wert, ist, zahl, k('Ziel entfernen', WEG, () => { a.ziele.splice(n, 1); malen(); }));
        }),
        el('button.still', { type: 'button', onclick: () => { a.ziele.push({ wert: Object.keys(s.werte)[0], ist: 'mindestens', zahl: 1 }); malen(); } }, zeichen('M12 5v14M5 12h14'), 'Ziel dazu'),
        feld('Tipp', a.tipp, x => { a.tipp = x; }, true), feld('Text danach', a.danach, x => { a.danach = x; }, true), el('button.still', { type: 'button', onclick: () => { aufgaben.splice(i, 1); malen(); } }, 'Aufgabe entfernen'))),
      el('button.knopf.zweit', { type: 'button', onclick: () => { aufgaben.push({ text: 'Neue Aufgabe', ziele: [] }); malen(); } }, 'Aufgabe dazu'),
      el('h3', null, 'Zum Schluss'), feld('Das nimmst du mit', b.mitnehmen, x => { b.mitnehmen = x; }, true),
      ...begriffe.map((x, i) => el('div.kopf', null, feld('Begriff', x.wort, w => { x.wort = w; }, false, 80), feld('heißt', x.heisst, w => { x.heisst = w; }), k('Begriff entfernen', WEG, () => { begriffe.splice(i, 1); malen(); }))),
      el('button.knopf.zweit', { type: 'button', onclick: () => { begriffe.push({ wort: 'Begriff', heisst: 'Erklärung' }); malen(); } }, 'Begriff dazu'));
  }
  function malen(t = ''): void { const y = rechts.scrollTop; malenLinks(); malenRechts(); rechts.scrollTop = y; hinweis.textContent = t; hinweis.hidden = !t; }
  /** Dieselbe Prüfung wie beim Öffnen, damit keine Datei entsteht, die niemand lesen kann */
  const geprueft = (): ISatz | null => { try { return lesen(schreiben(e), WERTE); } catch (f) { hinweis.textContent = (f as Error).message; hinweis.hidden = false; return null; } };
  d.append(el('h2', null, 'Eigene Inhalte'), el('div.kopf', null, feld('Name', e.titel, x => { e.titel = x; }, false, 80), feld('Überschrift der Auswahl', e.ueberschrift, x => { e.ueberschrift = x; }, false, 120)), el('div.spalten', null, links, rechts), hinweis,
    el('div.reihe.ende', null, el('button.still', { type: 'button', onclick: () => { entwurf = null; d.close(); } }, 'Entwurf verwerfen'), el('button.knopf.zweit', { type: 'button', onclick: () => { const s = geprueft(); if (s) { const n = alle().findIndex(x => x.b === jetzt); d.close(); einsetzen(s, Math.max(0, n)); } } }, 'Ausprobieren'),
      el('button.knopf', { type: 'button', onclick: () => { const s = geprueft(); if (s) { laden(`${s.titel.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.json`, schreiben(s), 'application/json'); hinweis.textContent = 'Gespeichert. Stell die Datei in Moodle, Studierende öffnen sie oben rechts mit „Datei öffnen“.'; hinweis.hidden = false; } } }, 'Datei speichern')));
  malen();
  d.onclose = () => d.remove();
  document.body.append(d); d.showModal();
}
