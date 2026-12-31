/** Vorführen und Bearbeiten sind nur im Dozentenmodus zu sehen. Er gilt für diesen Browser und ist ab Werk aus. */
const MERKER = 'binfbench-dozent';
const rufe = new Set<() => void>();

if (new URLSearchParams(location.search).get('modus') === 'dozent') {
  localStorage.setItem(MERKER, 'an');
}
export const istDozent = (): boolean => localStorage.getItem(MERKER) === 'an';
export function schalten(): void {
  istDozent() ? localStorage.removeItem(MERKER) : localStorage.setItem(MERKER, 'an');
  rufe.forEach(r => r());
}
export function beiWechsel(ruf: () => void): () => void {
  rufe.add(ruf);
  return () => rufe.delete(ruf);
}
