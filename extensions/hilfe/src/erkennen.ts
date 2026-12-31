/** Ordnet eine Meldung dem Thema der Fehlersuche zu. Die erste passende Regel gilt. */
const REGELN: [RegExp, string][] = [
  [/quota|speicher(platz)?\b.*\bvoll|kein (speicher)?platz/i, 'speicher'],
  [/onedrive|hm-konto|microsoft/i, 'onedrive'],
  [/(^|\W)(der )?ordner .*(nicht mehr erreichbar|verbinden)/i, 'dateien'],
  [/anmeld|angemeldet|pop-?up/i, 'anmeldung'],
  [/kurs|\brepos?\b|gitlab|github|jsdelivr|vpn/i, 'kurs'],
  [/\bKI\b|schlüssel|kontingent|anbieter/i, 'ki'],
  [/datenbank|sqlite|\bsql\b|tabelle/i, 'sql'],
  [/rechnet seit/i, 'haengt'],
  [/kernel|python/i, 'python'],
  [/dynamically imported|loading (css )?chunk|failed to fetch|networkerror|load failed|internet|offline|timeout/i, 'internet'],
  [/speichern|gespeichert|file save|sicherung/i, 'dateien']
];

export const erkennen = (meldung: string): string | null => REGELN.find(([muster]) => muster.test(meldung))?.[1] ?? null;

/** Der Server, um den es in einer Meldung geht */
export const server = (meldung: string): string | null =>
  meldung.match(/\b((?:[a-z0-9-]+\.)+(?:de|com|org|net|eu|edu|io))\b/i)?.[1].toLowerCase() ?? null;
