/** Eigene Übungen zusammenstellen (nur Dozentenmodus). Aufgaben entstehen durch Vormachen: erst im Text ändern, dann übernehmen. */
import { bildknopf, dateiWaehlen, el, fragen, hinweis, knopf, satz as absatz, speichern, taste } from '../oberflaeche.ts';
import { type ISatz, type ISchritt, type IUebung, lesen, schreiben } from './satz.ts';
import { Datei, einfach, type IZiel, type Vergleich } from './step.ts';

interface IStand { nr: number; schritt: number; zeile: number | null; vorher: string; text: string }
const VERGLEICHE: [Vergleich, string][] = [['genau', 'ist genau'], ['mindestens', 'mindestens'], ['hoechstens', 'höchstens'], ['enthaelt', 'enthält'], ['ohne', 'enthält nicht'], ['fehlt', 'fehlt']];
let entwurf: ISatz | null = null;

/** Was jemand im Text geändert hat, als Lösung und als Ziele, an denen die Seite sie erkennt */
export function vorgemacht(vorher: string, nachher: string): { loesung: { zeile: number; text: string }[]; ziele: IZiel[] } {
  const a = new Datei(vorher), b = new Datei(nachher), loesung: { zeile: number; text: string }[] = [], ziele: IZiel[] = [];
  for (const z of b.alle) {
    const alt = a.zeilen.get(z.id), neu = nachher.slice(z.von, z.bis);
    if (alt && vorher.slice(alt.von, alt.bis) === neu) {
      continue;
    }
    loesung.push({ zeile: z.id, text: neu });
    b.attribute(z.klasse).forEach((x, i) => {
      const w = z.werte[i]?.text, v = alt?.werte[i]?.text;
      if (w === undefined || w === v || x.name === 'GlobalId' || (!alt && w === '$')) {
        return;
      }
      const dazu = [...w.matchAll(/#\d+/g)].map(m => m[0]).filter(r => !(v ?? '').split(/[(),\s]+/).includes(r)), weg = [...(v ?? '').matchAll(/#\d+/g)].map(m => m[0]).filter(r => !w.split(/[(),\s]+/).includes(r)), zahlen = w.match(/^\(([-\d.,\sE+]+)\)$/i)?.[1].split(',');
      if (/^\(.*#/.test(w)) {
        // Bei Listen zählt, was dazukommt und was wegfällt. Die Reihenfolge ist egal.
        dazu.forEach(r => ziele.push({ zeile: z.id, attribut: x.name, ist: 'enthaelt', wert: r }));
        weg.forEach(r => ziele.push({ zeile: z.id, attribut: x.name, ist: 'ohne', wert: r }));
      } else if (zahlen) {
        const alte = v?.replace(/[()]/g, '').split(',');
        zahlen.forEach((n, j) => Number(n) !== Number(alte?.[j]) && ziele.push({ zeile: z.id, attribut: x.name, stelle: j + 1, ist: 'genau', wert: Number(n) }));
      } else {
        const t = einfach(w);
        ziele.push({ zeile: z.id, attribut: x.name, ist: 'genau', wert: /^-?\d+\.?\d*(E[+-]?\d+)?$/i.test(t) && !w.includes("'") ? Number(t) : t });
      }
    });
  }
  for (const z of a.alle) {
    if (!b.zeilen.has(z.id)) {
      loesung.push({ zeile: z.id, text: '' });
      ziele.push({ zeile: z.id, ist: 'fehlt' });
    }
  }
  return { loesung, ziele: ziele.slice(0, 8) };
}

export function oeffnen(satz: ISatz, stand: IStand | null, modelltext: (name: string) => Promise<string>, einsetzen: (s: ISatz, nr?: number) => void): void {
  const e = entwurf?.titel === satz.titel ? entwurf : structuredClone(satz);
  entwurf = e;
  const alle = () => e.kapitel.flatMap(k => k.uebungen);
  let jetzt: IUebung | undefined = (stand && alle()[stand.nr]) ?? alle()[0], schritt = stand?.schritt ?? 0;
  const d = el('dialog', 'fenster erstellen'), links = el('div'), rechts = el('div'), meldung = el('p', 'warnung');
  meldung.setAttribute('role', 'alert');
  const feld = (name: string, wert: string | undefined, setzen: (v: string) => void, lang = 0, bis = 900) => {
    const f = lang ? el('textarea') : el('input');
    Object.assign(f, { value: wert ?? '', maxLength: bis, ...(lang ? { rows: lang } : {}) });
    f.addEventListener('input', () => setzen(f.value));
    return el('label', '', name, f);
  };
  const nummern = (t: string) => {
    const l = [...t.matchAll(/\d+/g)].map(m => Number(m[0]));
    return l.length ? l : undefined;
  };
  const ordnen = <T>(l: T[], i: number, was: string, danach: () => void, mindestens = 0) => {
    const k = (z: string, wort: string, tun: () => void, aus: boolean) => {
      const b = bildknopf(z, wort, () => (tun(), danach()));
      b.disabled = aus;
      return b;
    };
    return [k('hoch', `${was} nach oben`, () => l.splice(i - 1, 0, ...l.splice(i, 1)), !i), k('runter', `${was} nach unten`, () => l.splice(i + 1, 0, ...l.splice(i, 1)), i === l.length - 1), k('loeschen', `${was} löschen`, () => l.splice(i, 1), l.length <= mindestens)];
  };

  function malenLinks(): void {
    links.replaceChildren(...e.kapitel.flatMap((k, i) => [
      el('div', 'zeilenkopf', feld('Kapitel', k.titel, v => (k.titel = v), 0, 80), ...ordnen(e.kapitel, i, 'Kapitel', malen, 1)),
      el('ol', '', ...k.uebungen.map((u, j) => el('li', u === jetzt ? 'jetzt' : '', knopf(u.titel, () => {
        jetzt = u;
        schritt = 0;
        malen();
      }), ...ordnen(k.uebungen, j, 'Übung', malen)))),
      taste('plus', 'Übung dazu', () => {
        k.uebungen.push((jetzt = { titel: 'Neue Übung', modell: Object.keys(e.modelle)[0], schritte: [{ text: 'Was ist hier zu sehen?' }] }));
        schritt = 0;
        malen();
      })
    ]), taste('plus', 'Kapitel dazu', () => {
      e.kapitel.push({ titel: 'Neues Kapitel', uebungen: [] });
      malen();
    }));
  }

  function malenRechts(): void {
    const u = jetzt;
    if (!u || !alle().includes(u)) {
      return rechts.replaceChildren(absatz('Wähl links eine Übung oder füg eine hinzu.'));
    }
    schritt = Math.min(schritt, u.schritte.length - 1);
    const s = u.schritte[schritt], da = stand && alle()[stand.nr]?.modell === u.modell ? stand : null, wahl = el('select');
    wahl.append(...Object.entries(e.modelle).map(([k, m]) => new Option(m.name, k)));
    wahl.value = u.modell;
    wahl.addEventListener('change', () => (u.modell = wahl.value));
    const begriffe = (u.begriffe ??= []);
    rechts.replaceChildren(
      feld('Titel', u.titel, v => (u.titel = v), 0, 80), feld('Ein Satz für die Übersicht', u.kurz, v => (u.kurz = v), 0, 200),
      el('div', 'zeilenkopf', el('label', '', 'Modell', wahl), taste('dateien', 'Anderes Modell', async () => {
        const [f] = await dateiWaehlen('.ifc', false), text = f && f.size < 5e6 ? await f.text() : '';
        if (!text.includes('ISO-10303-21')) {
          f && hinweis('Das ist keine IFC-Datei bis 5 MB.');
          return;
        }
        const name = f.name.replace(/\.ifc$/i, '');
        e.modelle[name] = { name: f.name, text };
        u.modell = name;
        malen();
      }, 'Eine eigene IFC-Datei. Ihr Text kommt mit in die Datei der Übungen. Kleine Modelle lesen sich besser.')),
      el('h3', '', 'Schritte'),
      el('ol', '', ...u.schritte.map((x, i) => el('li', i === schritt ? 'jetzt' : '', knopf(`${i + 1}. ${x.text.slice(0, 70)}`, () => {
        schritt = i;
        malen();
      }), ...ordnen(u.schritte, i, 'Schritt', malen, 1)))),
      taste('plus', 'Schritt dazu', () => {
        u.schritte.splice(++schritt, 0, { text: 'Neuer Schritt' });
        malen();
      }),
      schrittfelder(s, da),
      el('h3', '', 'Zum Schluss'), feld('Das nimmst du mit', u.mitnehmen, v => (u.mitnehmen = v), 2),
      ...begriffe.map((b, i) => el('div', 'zeilenkopf', feld('Begriff', b.wort, v => (b.wort = v), 0, 80), feld('heißt', b.heisst, v => (b.heisst = v)), ...ordnen(begriffe, i, 'Begriff', malen))),
      taste('plus', 'Begriff dazu', () => (begriffe.push({ wort: 'Begriff', heisst: 'Erklärung' }), malen()))
    );
  }

  function schrittfelder(s: ISchritt, da: IStand | null): HTMLElement {
    const f = s.frage, liste = (l?: number[]) => l?.map(x => `#${x}`).join(', ');
    const uebernehmen = (wort: string, setzen: (z: number) => void) => {
      const k = knopf(wort, () => {
        da!.zeile && setzen(da!.zeile);
        malen();
      });
      k.disabled = !da?.zeile;
      return k;
    };
    return el('div', 'kasten2', el('strong', '', `Schritt ${schritt + 1}`),
      feld('Text. #12 wird zum Link auf diese Zeile, **fett** und `Code` gehen auch.', s.text, v => (s.text = v), 4, 1500),
      el('div', 'zeilenkopf', feld('Markierte Zeilen, die erste ist gewählt', liste(s.zeilen), v => (s.zeilen = nummern(v))), uebernehmen('Gewählte dazu', z => (s.zeilen = [...new Set([...(s.zeilen ?? []), z])]))),
      feld('Bild der Beziehungen: Spalten mit | trennen, leer zeigt die Nachbarn', s.netz?.map(x => liste(x)).join(' | '), v => (s.netz = v.trim() ? v.split('|').map(x => nummern(x) ?? []) : undefined)),
      feld('Diese Bauteile heranholen', liste(s.hin), v => (s.hin = nummern(v))),
      el('h3', '', 'Frage'),
      ...(f ? [feld('Frage', f.frage, v => (f.frage = v), 2, 400), ...f.antworten.map((a, i) => {
        const r = el('input'), weg = bildknopf('loeschen', 'Antwort löschen', () => {
          f.antworten.splice(i, 1);
          f.richtig = Math.min(f.richtig, f.antworten.length - 1);
          malen();
        });
        Object.assign(r, { type: 'radio', name: 'richtig', checked: f.richtig === i });
        r.setAttribute('aria-label', `Antwort ${i + 1} ist richtig`);
        r.dataset.tipp = 'Das ist die richtige Antwort';
        r.addEventListener('change', () => (f.richtig = i));
        weg.disabled = f.antworten.length < 3;
        return el('div', 'zeilenkopf', r, feld(`Antwort ${i + 1}`, a, v => (f.antworten[i] = v), 0, 200), weg);
      }), feld('Erklärung nach der richtigen Antwort', f.danach, v => (f.danach = v), 2), el('div', 'leiste', knopf('Antwort dazu', () => (f.antworten.length < 6 && f.antworten.push('Antwort'), malen())), knopf('Frage entfernen', () => (delete s.frage, malen())))]
        : [knopf('Frage dazu', () => ((s.frage = { frage: 'Was passiert, wenn …?', antworten: ['Antwort A', 'Antwort B'], richtig: 0 }), malen()))]),
      el('h3', '', 'Aufgabe'),
      absatz('**Finden:** Nenn die richtigen Zeilen. **Ändern:** Schließ dieses Fenster, mach die Änderung im Text selbst vor und komm zurück. Daraus entstehen Lösung und Prüfung.'),
      el('div', 'zeilenkopf', feld('Diese Zeile finden, mehrere heißt: eine davon', liste(s.finde), v => (s.finde = nummern(v))), uebernehmen('Gewählte dazu', z => (s.finde = [...new Set([...(s.finde ?? []), z])]))),
      (() => {
        const k = taste('stift', 'Meine Änderung ist die Lösung', () => {
          const v = vorgemacht(da!.vorher, da!.text);
          Object.assign(s, v);
          malen(`${v.ziele.length === 1 ? 'Ein Ziel' : `${v.ziele.length} Ziele`} übernommen. Sieh nach, ob du alle brauchst.`);
        });
        k.disabled = !da || da.vorher === da.text || new Datei(da.text).fehler.length > 0;
        return k;
      })(),
      ...(s.ziele ?? []).map((z, i) => {
        const vgl = el('select'), wert = el('input'), was = z.klasse ? `Anzahl ${z.klasse}` : z.bauteil !== undefined ? `#${z.bauteil} ${z.satz}${z.merkmal ? `.${z.merkmal}` : ', Anzahl'}` : `#${z.zeile} ${z.attribut ?? ''}${z.stelle ? `, ${z.stelle}. Wert` : ''}`;
        vgl.append(...VERGLEICHE.map(([v, wort]) => new Option(wort, v)));
        vgl.value = z.ist;
        vgl.setAttribute('aria-label', 'Vergleich');
        vgl.addEventListener('change', () => (z.ist = vgl.value as Vergleich));
        wert.value = String(z.wert ?? '');
        wert.setAttribute('aria-label', 'Wert');
        wert.addEventListener('input', () => (z.wert = typeof z.wert === 'number' && Number.isFinite(Number(wert.value)) && wert.value.trim() ? Number(wert.value) : wert.value));
        return el('div', 'ziel', el('span', '', was), vgl, wert, bildknopf('loeschen', 'Ziel löschen', () => (s.ziele!.splice(i, 1), malen())));
      }),
      feld('Tipp', s.tipp, v => (s.tipp = v), 2), feld('Text, wenn es geschafft ist', s.danach, v => (s.danach = v), 2));
  }

  function malen(t = ''): void {
    const y = rechts.scrollTop;
    malenLinks();
    malenRechts();
    rechts.scrollTop = y;
    meldung.className = '';
    meldung.textContent = t;
  }
  /** Dieselbe Prüfung wie beim Öffnen, dazu ein Blick, ob es alle genannten Zeilen gibt */
  async function geprueft(): Promise<ISatz | null> {
    try {
      const s = lesen(schreiben(e));
      for (const u of s.kapitel.flatMap(k => k.uebungen)) {
        const m = new Datei(e.modelle[u.modell].text ?? (await modelltext(u.modell))), neu = new Set(u.schritte.flatMap(x => x.loesung?.map(l => l.zeile) ?? []));
        for (const [i, x] of u.schritte.entries()) {
          const fehlt = [...(x.zeilen ?? []), ...(x.netz?.flat() ?? []), ...(x.finde ?? []), ...(x.hin ?? [])].find(n => !m.zeilen.has(n) && !neu.has(n));
          if (fehlt) {
            throw new Error(`„${u.titel}“, Schritt ${i + 1}: Die Zeile #${fehlt} gibt es in diesem Modell nicht.`);
          }
        }
      }
      // Modelle, die niemand benutzt, machen die Datei nur größer.
      const benutzt = new Set(s.kapitel.flatMap(k => k.uebungen.map(u => u.modell)));
      s.modelle = Object.fromEntries(Object.entries(s.modelle).filter(([k]) => benutzt.has(k)));
      return s;
    } catch (f) {
      meldung.className = 'warnung';
      meldung.textContent = (f as Error).message;
      return null;
    }
  }
  d.append(el('h2', '', 'Eigene Übungen'), el('div', 'zeilenkopf', feld('Name der Sammlung', e.titel, v => (e.titel = v), 0, 80), feld('Überschrift', e.ueberschrift, v => (e.ueberschrift = v), 0, 120), feld('Text darunter', e.text, v => (e.text = v))), el('div', 'spalten', links, rechts), meldung,
    el('div', 'leiste', taste('sichern', 'Datei speichern', async () => {
      const s = await geprueft();
      if (s) {
        speichern(`${s.titel.toLowerCase().replace(/[äöüß]/g, x => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[x]!).replace(/[^a-z0-9]+/g, '-')}.json`, new Blob([schreiben(s)], { type: 'application/json' }));
        meldung.textContent = '';
        hinweis('Gespeichert. Stell die Datei in Moodle. Studierende öffnen sie oben rechts.');
      }
    }, '', 'haupt'), taste('ausfuehren', 'Ausprobieren', async () => {
      const s = await geprueft();
      if (s) {
        const n = alle().indexOf(jetzt!);
        d.close();
        einsetzen(s, Math.max(0, n));
      }
    }), el('span', 'dehnen'), knopf('Entwurf verwerfen', async () => {
      if ((await fragen('Entwurf verwerfen?', ['Alles, was du hier geändert hast, geht verloren.'], 'Verwerfen')) !== null) {
        entwurf = null;
        d.close();
      }
    }), knopf('Schließen', () => d.close())));
  malen();
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}
