/**
 * Alles für Lehrende ist nur im Dozentenmodus zu sehen, auch der Schalter selbst. Eingeschaltet wird er über die Adresse
 * mit ?modus=dozent. Er gilt für diesen Browser samt installierter App und ist ab Werk aus.
 */
const MERKER = 'binfbench-dozent';
const rufe = new Set<() => void>();

if (new URLSearchParams(location.search).get('modus') === 'dozent') {
  localStorage.setItem(MERKER, 'an');
}
// Der Link, in einem Tab geöffnet, wirkt auch in der offenen App.
window.addEventListener('storage', e => e.key === MERKER && rufe.forEach(r => r()));

export const adresse = (): string => `${location.origin}${location.pathname}?modus=dozent`;
export const istDozent = (): boolean => localStorage.getItem(MERKER) === 'an';
export function ausschalten(): void {
  localStorage.removeItem(MERKER);
  rufe.forEach(r => r());
}
export function beiWechsel(ruf: () => void): () => void {
  rufe.add(ruf);
  return () => rufe.delete(ruf);
}
