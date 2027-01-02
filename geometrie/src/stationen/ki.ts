/** Mit KI bauen: beschreiben, Rückfragen beantworten, ansehen, verfeinern. Gesprochen wird mit dem eigenen Schlüssel, direkt vom Browser aus und nur auf Klick. */
import { ANBIETER, empfaenger, lesen as zugang, merken, modelle, modellFinden, trennen, type IZugang } from '../../../extensions/ki-fragen/src/anbieter.ts';
import type { IAnzeige, IArbeit } from '../../../extensions/ki-fragen/src/arbeit.ts';
import { Gespraech } from '../../../extensions/ki-fragen/src/gespraech.ts';
import { MUSTER } from '../formung.ts';
import { el, zeichen } from '../helfer.ts';
import { alsPlan, antwortLesen, anweisung, ausPlan, maengel, type IKiPlan, type IRueckfrage } from '../kiplan.ts';
import type { Halter, IStation } from '../station.ts';
import { ANTEIL, bauen, saeubern, WERTE, type IBauplan } from './ziehen.ts';

interface Z extends IBauplan { zweck: string; titel: string; erklaerung: string; vorschlaege: string[]; gebaut: boolean }
const MODELL = 'binf-geometrie-ki-modell', STERN = 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 15l1 3 3 1-3 1-1 3-1-3-3-1 3-1z', HALT = 'M7 7h10v10H7z', STIFT = 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3';
const IDEEN: Record<string, [kurz: string, lang: string][]> = {
  mm: [['Handyhalter', 'Ein schlichter Handyhalter für den Schreibtisch. Das Telefon lehnt leicht nach hinten, vorn ist Platz für das Ladekabel.'], ['Bogenbrücke als Modell', 'Modell einer Steinbogenbrücke mit drei Bögen, 16 cm lang, mit Brüstung auf beiden Seiten.'], ['Stift- und Lineal-Box', 'Eine Box für Stifte mit drei verschieden hohen Fächern und einem schmalen Fach für ein Lineal.'], ['Wandhaken', 'Ein kräftiger Wandhaken mit zwei Löchern für Senkkopfschrauben 4 mm.'], ['Vase', 'Eine verdrehte sechseckige Vase, innen hohl, 15 cm hoch.']],
  m: [['Köcherfundament', 'Ein Köcherfundament für eine Fertigteilstütze 40 × 40 cm.'], ['Treppe', 'Eine gerade Betontreppe mit zehn Stufen, 1,20 m breit, mit Podest oben.'], ['Rahmen mit Voute', 'Ein Hallenrahmen aus Stahlbeton, 12 m Spannweite, mit Vouten an den Ecken.'], ['Widerlager', 'Ein Brückenwiderlager mit Auflagerbank, Kammerwand und zwei Flügelwänden.']]
};
/** Womit es losgeht, damit man gleich sieht, was herauskommt. */
const BEISPIEL = {
  titel: 'Handyhalter', erklaerung: 'So sieht ein Ergebnis aus: eine Seitenansicht, 70 mm breit gezogen, dazu eine Aussparung für das Ladekabel. Beschreib unten dein eigenes Modell oder lass dieses ändern.', vorschlaege: ['Mach ihn 20 mm breiter', 'Runde die Fußplatte vorn ab', 'Bau hinten ein Fach für Stifte an'],
  koerper: [
    { name: 'Halter', op: 'plus', art: 'extrusion', richtung: 'seite', x: -35, y: 0, z: 0, laenge: 70, profil: [{ form: 'vieleck', punkte: [[0, 0], [90, 0], [90, 6], [52, 6], [80, 84], [74, 86], [43.5, 6], [22, 6], [17, 20], [11, 20], [14, 6], [0, 6]] }] },
    { name: 'Platz für das Kabel', op: 'minus', art: 'extrusion', richtung: 'hoch', x: 0, y: 15, z: -1, laenge: 40, profil: [{ form: 'rechteck', b: 16, h: 24, r: 3 }] }
  ]
};
const anfang = ausPlan(BEISPIEL, 'mm');

export const ki: IStation<Z> = {
  id: 'ki', titel: 'Mit KI bauen', kurz: 'Beschreib, was du brauchst. Die KI baut es aus Skizzen, du verfeinerst und druckst es.', merkt: true,
  start: { ...anfang, jetzt: 0, anteil: 1, einheit: 'mm', zweck: 'druck', gebaut: false },
  muster: { koerper: [MUSTER], vorschlaege: [''] },
  felder: { anteil: ANTEIL, zweck: { art: 'wahl', name: 'Was soll entstehen?', werte: { druck: 'Etwas für den 3D-Drucker', bau: 'Ein Bauteil in echter Größe' } } },
  werte: WERTE, saeubern: z => saeubern(z) as Z,
  auf(h: Halter<Z>) {
    let abbruch: AbortController | null = null, rueck: IRueckfrage[] = [], wunsch = '', fehler = '';
    const fassungen: { name: string; z: Z }[] = [];
    h.platz.classList.add('mit-ki');
    const kopf = h.eigenes(el('section.kibau'));
    const feld = el('textarea', { id: 'kiwunsch', rows: 4, maxLength: 3000 }), frage = el('label', { htmlFor: 'kiwunsch' }), ideen = el('div.varianten', { role: 'group', 'aria-label': 'Ideen' });
    const los = el('button.knopf', { type: 'button' }), nachfragen = el('input', { type: 'checkbox', checked: true }), nachWrap = el('label.schalter', null, nachfragen, 'Frag erst nach, wenn etwas fehlt');
    const stand = el('div.kistand', { role: 'status' }), ergebnis = el('div.kiergebnis'), fuss = el('div.kifuss');
    kopf.append(ergebnis);
    h.wahlFrei({ name: 'Was soll entstehen?', werte: { druck: 'Für den 3D-Drucker', bau: 'Ein Bauteil am Bau' }, zeichen: { druck: 'M4 4h16v4H4zM12 8v4M9 12h6l-3 4zM5 20h14', bau: 'M4 20h16M6 20V9l6-5 6 5v11M10 20v-6h4v6' } }, z => z.zweck, zweck => { h.aendern({ zweck } as Partial<Z>); }, kopf);
    kopf.append(frage, feld, ideen, nachWrap, el('div.reihe', null, los), stand, fuss);
    const sagen = (...k: (Node | string)[]) => stand.replaceChildren(...k);
    const mm = () => h.z.zweck === 'bau' ? 'm' : 'mm';

    const malen = () => {
      const z = h.z, da = z.gebaut, laeuft = !!abbruch;
      // Ein fertiges Modell behält seine Einheit. Wer etwas anderes will, fängt neu an.
      kopf.querySelector<HTMLElement>('fieldset')!.hidden = da;
      frage.textContent = da ? (z.koerper.length > 1 && z.koerper[z.jetzt].name ? `Was soll anders werden? Gewählt ist „${z.koerper[z.jetzt].name}“.` : 'Was soll anders werden?') : 'Was möchtest du bauen?';
      feld.placeholder = da ? 'Zum Beispiel: Mach die Wände doppelt so dick.' : 'Wofür ist es, wie groß, was muss hineinpassen?';
      ideen.replaceChildren(...(da ? z.vorschlaege.map(v => [v, v] as [string, string]) : IDEEN[mm()]).map(([kurz, lang]) => el('button', { type: 'button', disabled: laeuft, onclick: () => { feld.value = lang; feld.focus(); } }, kurz)));
      nachWrap.hidden = da; feld.readOnly = laeuft;
      los.replaceChildren(zeichen(laeuft ? HALT : da ? STIFT : STERN), laeuft ? 'Anhalten' : da ? 'Ändern' : 'Modell bauen');
      ergebnis.hidden = !z.titel;
      ergebnis.replaceChildren(el('h2', null, z.titel), z.erklaerung ? el('p', null, z.erklaerung) : '',
        fassungen.length > 1 ? el('ol.fassungen', { 'aria-label': 'Fassungen' }, ...fassungen.map((f, i) => el('li', null, el('button', { type: 'button', disabled: laeuft, title: f.name, onclick: () => h.aendern({ ...structuredClone(f.z) }, true) }, `${i + 1}`)))) : '',
        da ? el('button.still', { type: 'button', disabled: laeuft, onclick: () => { rueck = []; sagen(); feld.value = ''; fassungen.length = 0; h.aendern({ gebaut: false, titel: '', erklaerung: '', vorschlaege: [] } as Partial<Z>); feld.focus(); } }, zeichen('M12 5v14M5 12h14'), 'Neues Modell beschreiben') : z.titel ? el('button.still', { type: 'button', onclick: () => { h.aendern({ gebaut: true } as Partial<Z>); feld.focus(); } }, zeichen(STIFT), 'Dieses Beispiel ändern') : '');
      const v = zugang();
      fuss.replaceChildren(...(v ? [el('p.leise', null, `Erst mit dem Klick gehen dein Text und der Bauplan an ${empfaenger(v)}. Schreib nichts Persönliches hinein.`), el('div.reihe', null, modellwahl, el('button.still', { type: 'button', onclick: () => { abbruch?.abort(); trennen(); malen(); } }, 'KI trennen'))]
        : [el('p.leise', null, 'Du brauchst einmal deinen eigenen Schlüssel, zum Beispiel von der GWDG. Hast du ihn schon in der Programmier- oder IFC-Umgebung eingetragen, gilt er auch hier.'), el('div.reihe', null, el('button.knopf.zweit', { type: 'button', onclick: () => void verbinden().then(malen) }, 'KI verbinden'), el('button.still', { type: 'button', onclick: () => ohne() }, 'Ohne Schlüssel'))]));
      if (v && !modellwahl.dataset.voll) { modellwahl.replaceChildren(el('option', { value: '' }, modell(v))); }
    };
    /** Andere Modelle stehen erst zur Wahl, wenn jemand die Liste aufklappt. Vorher fragt die Seite niemanden. */
    const modell = (v: IZugang): string => localStorage.getItem(MODELL) || v.modell;
    const modellwahl = el('select', { 'aria-label': 'Sprachmodell' });
    const fuellen = async () => { const v = zugang(); if (!v || modellwahl.dataset.voll) return; modellwahl.dataset.voll = 'ja'; try { const l = await modelle(v), jetzt = modell(v); modellwahl.replaceChildren(...[...new Set([jetzt, ...l])].map(m => el('option', { value: m, selected: m === jetzt }, m))); } catch { delete modellwahl.dataset.voll; } };
    modellwahl.addEventListener('pointerdown', () => void fuellen()); modellwahl.addEventListener('keydown', () => void fuellen());
    modellwahl.onchange = () => { if (modellwahl.value) localStorage.setItem(MODELL, modellwahl.value); };

    /* ---------- Schlüssel ---------- */
    const dialog = (titel: string, ...k: (Node | string)[]): HTMLDialogElement => { const d = el('dialog', null, el('h2', null, titel), ...k); d.onclose = () => d.remove(); document.body.append(d); d.showModal(); return d; };
    const verbinden = () => new Promise<boolean>(fertig => {
      const wahl = el('select', { id: 'kia' }), url = el('input', { type: 'url', placeholder: 'https://…/v1' }), schluessel = el('input', { type: 'password', autocomplete: 'off', spellcheck: false }), name = el('input', { type: 'text' }), nein = el('p.warnung', { role: 'alert', hidden: true }), hilfe = el('span'), link = el('a', { target: '_blank', rel: 'noopener' }, 'Schlüssel holen');
      Object.entries(ANBIETER).forEach(([id, a]) => wahl.add(new Option(a.name, id)));
      const f = (n: string, e: HTMLElement) => el('label.feld', null, el('span', null, n), e), nur = [f('Adresse', url), f('Modell (leer lassen für automatische Auswahl)', name)];
      const zeigen = () => { const a = ANBIETER[wahl.value]; hilfe.textContent = `${a.hinweis} `; link.href = a.schluessel; link.hidden = !a.schluessel; nur.forEach(x => { x.hidden = wahl.value !== 'andere'; }); };
      wahl.onchange = zeigen; zeigen();
      const ja = el('button.knopf', { type: 'submit' }, 'Verbinden'), form = el('form', null, f('Anbieter', wahl), el('p', null, hilfe, link), nur[0], f('Schlüssel', schluessel), nur[1], nein, el('p.leise', null, 'Der Schlüssel bleibt in diesem Browser, bis du auf „KI trennen“ klickst. Verbinde dich deshalb nicht an fremden Rechnern.'), el('div.reihe.ende', null, el('button.knopf.zweit', { type: 'button', onclick: () => d.close() }, 'Abbrechen'), ja));
      form.onsubmit = async e => {
        e.preventDefault();
        const eigen = wahl.value === 'andere', z: IZugang = { anbieter: wahl.value, url: (eigen ? url.value.trim() : ANBIETER[wahl.value].url).replace(/\/+$/, ''), schluessel: schluessel.value.trim(), modell: eigen ? name.value.trim() : '' };
        ja.disabled = true; nein.hidden = true;
        try { if (!z.schluessel || !z.url) throw new Error('Bitte fülle alle Felder aus.'); z.modell = await modellFinden(z); merken(z); localStorage.removeItem(MODELL); delete modellwahl.dataset.voll; gut = true; d.close(); } catch (x) { nein.textContent = (x as Error).message; nein.hidden = false; ja.disabled = false; }
      };
      let gut = false;
      const d = dialog('KI verbinden', form);
      d.addEventListener('close', () => fertig(gut));
      schluessel.focus();
    });
    /** Der Weg ohne Schlüssel: Auftrag kopieren, in der KI des Hochschulkontos fragen, Antwort zurückbringen. */
    const ohne = () => {
      if (!feld.value.trim()) { sagen(el('p', null, 'Schreib zuerst auf, was du bauen möchtest.')); feld.focus(); return; }
      const auftrag = el('textarea', { rows: 6, readOnly: true, value: `${anweisung(h.z.gebaut ? h.z.einheit : mm(), false)}\n\n${aufgabe(feld.value.trim())}`, 'aria-label': 'Auftrag an die KI' }), antwort = el('textarea', { rows: 6, 'aria-label': 'Antwort der KI', placeholder: '{"titel": …' }), nein = el('p.warnung', { role: 'alert', hidden: true }), kopiert = el('button.knopf.zweit', { type: 'button', onclick: async () => { auftrag.select(); await navigator.clipboard.writeText(auftrag.value).catch(() => document.execCommand('copy')); kopiert.textContent = 'Kopiert'; } }, 'Auftrag kopieren');
      const d = dialog('Ohne Schlüssel bauen', el('p', null, '1. Auftrag kopieren und in einer KI einfügen, zum Beispiel mit deinem Hochschulkonto.'), auftrag, el('div.reihe', null, kopiert, el('a', { href: 'https://gemini.google.com/app', target: '_blank', rel: 'noopener' }, 'Gemini öffnen'), el('a', { href: 'https://m365.cloud.microsoft/chat', target: '_blank', rel: 'noopener' }, 'Copilot öffnen')), el('p', null, '2. Ihre ganze Antwort hier einfügen.'), antwort, nein,
        el('div.reihe.ende', null, el('button.knopf.zweit', { type: 'button', onclick: () => d.close() }, 'Abbrechen'), el('button.knopf', { type: 'button', onclick: () => { try { const a = antwortLesen(antwort.value, h.z.gebaut ? h.z.einheit : mm()); if (!('plan' in a)) throw new Error('Das sind Fragen, noch kein Bauplan.'); wunsch = feld.value.trim(); uebernehmen(a.plan); d.close(); } catch (x) { nein.textContent = (x as Error).message; nein.hidden = false; } } }, 'Übernehmen')));
    };

    /* ---------- Bauen lassen ---------- */
    const aufgabe = (w: string): string => {
      const z = h.z;
      if (!z.gebaut) return `Auftrag: ${w}`;
      const k = z.koerper[z.jetzt];
      return `So sieht das Modell jetzt aus:\n${JSON.stringify({ titel: z.titel, koerper: alsPlan(z.koerper) })}\n\n${z.koerper.length > 1 && k.name ? `Angeklickt ist gerade: ${k.name}. Das ist nur wichtig, wenn sich der Auftrag auf „das“ oder „hier“ bezieht.\n\n` : ''}Auftrag: ${w}\n\nAntworte mit dem ganzen Modell. Ändere nur, was der Auftrag verlangt, alles andere bleibt Zahl für Zahl gleich.`;
    };
    const uebernehmen = (p: IKiPlan) => {
      const einheit = h.z.gebaut ? h.z.einheit : mm();
      if (!fassungen.length && h.z.gebaut) fassungen.push({ name: 'Vorher', z: structuredClone(h.z) });
      const z = { ...h.z, ...p, jetzt: 0, anteil: 1, einheit, gebaut: true };
      fassungen.push({ name: wunsch || p.titel, z: structuredClone(z) }); if (fassungen.length > 12) fassungen.shift();
      feld.value = ''; fehler = ''; rueck = [];
      h.aendern(z, true);
    };
    const bauenLassen = async (w: string, zusatz = ''): Promise<void> => {
      if (abbruch || !w.trim()) return;
      if (!zugang() && !await verbinden()) { malen(); return; }
      const v = zugang()!, a = abbruch = new AbortController(), einheit = h.z.gebaut ? h.z.einheit : mm(), g = new Gespraech(), darf = !h.z.gebaut && nachfragen.checked && !zusatz;
      wunsch = w.trim(); rueck = [];
      const teile = el('ul.kiteile'), was = el('p.denkt', null, 'Die KI denkt nach …');
      sagen(was, teile); malen();
      const anzeige: IAnzeige = { hinweis: () => undefined, erlauben: async () => false, antwort: () => { let t = ''; teile.replaceChildren(); return { fertig: () => undefined, mehr: x => { t += x; const namen = [...t.matchAll(/"name"\s*:\s*"([^"]{1,40})"/g)].map(m => m[1]); if (namen.length > teile.childElementCount) { was.textContent = 'Die KI baut …'; teile.replaceChildren(...namen.map(n => el('li', null, n))); } } }; } };
      const arbeit = { thema: 'sql', name: '', geschlossen: false, anweisung: anweisung(einheit, darf), vorbereiten: () => undefined, abschrift: () => '', zumKopieren: () => '', werkzeuge: [], anwenden: async () => '' } as unknown as IArbeit;
      const fragen = (t: string) => g.fragen({ ...v, modell: modell(v) }, arbeit, 'bauen', t, anzeige, a.signal);
      try {
        let t = await fragen(aufgabe(wunsch) + zusatz), bester: IKiPlan | null = null;
        // Was nicht aufgeht, sieht die KI nicht. Deshalb rechnet die Seite nach und gibt es höchstens zweimal zurück.
        for (let runde = 0; ; runde++) {
          let m: string[];
          try {
            const x = antwortLesen(t, einheit);
            if ('fragen' in x) { rueck = x.fragen; break; }
            bester = x.plan; m = maengel(x.plan.koerper, einheit === 'mm');
          } catch (e) { m = [(e as Error).message]; }
          if (!m.length || runde === 2) { fehler = m.join(' '); break; }
          was.textContent = 'Passt noch nicht ganz, die KI bessert nach …'; was.title = m.join('\n');
          t = await fragen(`Nachgerechnet, da stimmt etwas nicht:\n- ${m.join('\n- ')}\nAntworte mit dem ganzen, berichtigten Modell.`);
        }
        a.signal.throwIfAborted();
        const offen = fehler;
        abbruch = null;
        if (rueck.length) rueckfragen();
        else if (bester) { uebernehmen(bester); sagen(offen ? el('p.warnung', null, `Das ist noch nicht ganz fertig: ${offen}`) : el('p.gut', null, zeichen('M5 13l4 4L19 7'), ' Fertig. Dreh es und klick auf Teile, um sie auszuwählen.')); if (einheit === 'mm') lauf.drucken.open = true; }
        else sagen(el('p.warnung', null, 'Die KI hat keinen brauchbaren Bauplan geliefert. Beschreib es einfacher oder wähl unten ein anderes Modell.'));
      } catch (e) {
        sagen(a.signal.aborted ? 'Angehalten.' : el('p.warnung', { role: 'alert' }, (e as Error).message));
      } finally { if (abbruch === a) abbruch = null; if (kopf.isConnected) malen(); }
    };
    const rueckfragen = () => {
      const wahl = rueck.map(() => ''), f = rueck.map((r, i) => el('fieldset.rueck', null, el('legend', null, r.frage), el('div.antworten', null, ...[...r.antworten, 'Entscheide du'].map(t => { const b = el('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { wahl[i] = t; f[i].querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); } }, t); return b; }))));
      const w = wunsch, alle = rueck;
      sagen(el('p', null, el('b', null, 'Kurze Rückfrage:')), ...f, el('button.knopf', { type: 'button', onclick: () => void bauenLassen(w, `\n\nAntworten auf deine Fragen:\n${alle.map((r, i) => `${r.frage} ${wahl[i] || 'Entscheide du'}`).join('\n')}`) }, zeichen(STERN), 'So bauen'));
      f[0].querySelector('button')?.focus();
    };
    los.onclick = () => { if (abbruch) { abbruch.abort(); return; } if (!feld.value.trim()) { feld.focus(); return; } void bauenLassen(feld.value); };
    feld.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!abbruch) los.click(); } });

    // Skizze und Regler sind da, drängen sich aber nicht auf.
    const hand = el('details.vonhand', null, el('summary', null, 'Von Hand verfeinern: Skizzen, Maße, Körper')), vorher = new Set(h.seite.children), lauf = bauen(h, m => { if (!h.z.gebaut) h.aendern({ gebaut: true } as Partial<Z>); void bauenLassen(`Mach das Modell besser druckbar. Beim Prüfen ist aufgefallen:\n${m}`); }, () => !hand.open);
    const rest = [...h.seite.children].filter(x => !vorher.has(x) && x !== lauf.drucken);
    hand.append(...rest); h.seite.append(hand, lauf.drucken);
    hand.addEventListener('toggle', () => { h.platz.classList.toggle('offen', hand.open); h.aendern({}); });
    return { zeigen: (z, neu) => { const w = lauf.zeigen(z, neu); malen(); return w; }, zu: () => { abbruch?.abort(); lauf.zu?.(); } };
  }
};
