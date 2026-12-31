/** Ob die Fehlersuche an ist. Die Wahl gilt für diesen Browser und bleibt gespeichert. Ohne Wahl ist sie an. */
const MERKER = 'binfbench-fehlersuche';
const horcher: (() => void)[] = [];
let stand = localStorage.getItem(MERKER) !== 'aus';

export const istAn = (): boolean => stand;

function setzen(neu: boolean): void {
  if (neu !== stand) {
    stand = neu;
    horcher.forEach(h => h());
  }
}

export function schalten(neu: boolean): void {
  localStorage.setItem(MERKER, neu ? 'an' : 'aus');
  setzen(neu);
}

export function beiWechsel(tun: () => void): void {
  horcher.push(tun);
}

// Andere offene Tabs ziehen mit.
window.addEventListener('storage', e => e.key === MERKER && setzen(e.newValue !== 'aus'));
