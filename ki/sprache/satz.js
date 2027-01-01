/**
 * Ein Textsatz: Sätze, Lerntext, Fragen und Vergleiche für „Sprache“, als eine JSON-Datei.
 * Alles Inhaltliche steht hier, das Werkzeug selbst kennt keines.
 */
export const FORMAT = 'binf-ki-sprache';
export const FELDER = {
  raten: { name: 'Satzanfänge zum Raten', hilfe: 'Ein Satz je Zeile. Das letzte Wort fehlt.' },
  schreiben: { name: 'Anfänge zum Weiterschreiben', hilfe: 'Einer je Zeile.' },
  ziele: { name: 'Zielwörter zum Lenken', hilfe: 'Eines je Zeile. Die Studierenden bringen die KI dazu, es zu sagen.' },
  lerntext: { name: 'Text, aus dem die kleine KI lernt', hilfe: 'Kurze Sätze, in denen sich Wörter wiederholen.', frei: true },
  saetze: { name: 'Sätze zum Hineinschauen', hilfe: 'Einer je Zeile, am besten mit klarer Fortsetzung.' },
  woerter: { name: 'Wörter für „Was liegt nah beieinander?“', hilfe: 'Eines je Zeile.' },
  fragen: { name: 'Anfänge zum fünfmal Fragen', hilfe: 'Je Zeile: Satzanfang | was stimmt', paar: ['anfang', 'wahr'] },
  vergleiche: { name: 'Vergleiche', hilfe: 'Je Zeile zwei Anfänge: einer | anderer', paar: ['a', 'b'] }
};
const fehler = t => { throw new Error(t); };
const text = (w, n) => typeof w === 'string' && w.trim() && w.length <= n;

export function lesen(quelle) {
  let s;
  try { s = JSON.parse(quelle); } catch { fehler('Das ist kein Textsatz. Die Datei ist beschädigt oder etwas anderes.'); }
  if (s?.format !== FORMAT) fehler('Das ist kein Textsatz für „KI erleben“.');
  if (s.version !== 1) fehler('Dieser Textsatz braucht eine neuere Fassung der BINF Bench. Lade die Seite neu.');
  if (!text(s.titel, 80)) fehler('Dem Textsatz fehlt ein Titel.');
  for (const [k, f] of Object.entries(FELDER)) {
    if (f.frei) { if (!text(s[k], 20000)) fehler(`„${f.name}“ ist leer oder zu lang.`); continue; }
    const gut = f.paar ? x => f.paar.every(p => text(x?.[p], 300)) : x => text(x, 300);
    if (!Array.isArray(s[k]) || !s[k].length || s[k].length > 30 || !s[k].every(gut)) fehler(`„${f.name}“: Nötig sind 1 bis 30 Zeilen mit höchstens 300 Zeichen${f.paar ? ' und einem | in der Mitte' : ''}.`);
  }
  return s;
}
export const alsZeilen = (k, w) => (FELDER[k].frei ? w : w.map(x => (FELDER[k].paar ? FELDER[k].paar.map(p => x[p]).join(' | ') : x)).join('\n'));
export const ausZeilen = (k, t) => (FELDER[k].frei ? t : t.split('\n').map(z => z.trim()).filter(Boolean).map(z => { if (!FELDER[k].paar) return z; const [a, ...b] = z.split('|'); return { [FELDER[k].paar[0]]: a.trim(), [FELDER[k].paar[1]]: b.join('|').trim() }; }));
