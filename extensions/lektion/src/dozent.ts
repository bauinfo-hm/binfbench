/**
 * Alles für Lehrende ist nur im Dozentenmodus zu sehen. Ohne ihn steht nur der Schalter selbst unter „Mehr“. Die Adresse mit
 * ?modus=dozent schaltet ihn auch ein. Er gilt für diesen Browser samt installierter App und ist ab Werk aus.
 */
const MERKER = 'binfbench-dozent';
const rufe = new Set<() => void>();

if (new URLSearchParams(location.search).get('modus') === 'dozent') {
  localStorage.setItem(MERKER, 'an');
}
// Der Link, in einem Tab geöffnet, wirkt auch in der offenen App.
window.addEventListener('storage', e => e.key === MERKER && rufe.forEach(r => r()));

export const istDozent = (): boolean => localStorage.getItem(MERKER) === 'an';
export function schalten(an: boolean): void {
  if (an) {
    localStorage.setItem(MERKER, 'an');
  } else {
    localStorage.removeItem(MERKER);
  }
  rufe.forEach(r => r());
}
export function beiWechsel(ruf: () => void): () => void {
  rufe.add(ruf);
  return () => rufe.delete(ruf);
}
