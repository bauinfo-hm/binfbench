// Hell oder dunkel für Startseite und Linkgenerator. Die Umgebung (extension/src/design.ts) nutzt dieselbe Ablage.
// Im <head> vor stil.css einbinden, damit die Seite nicht erst hell aufblitzt.
(() => {
  const ablage = 'binfbench-design';
  const geraet = matchMedia('(prefers-color-scheme: dark)');
  const lesen = () => { try { return localStorage.getItem(ablage); } catch { return null; } };
  const setzen = wahl => (document.documentElement.dataset.design = wahl ?? lesen() ?? (geraet.matches ? 'dunkel' : 'hell'));
  setzen();
  document.addEventListener('DOMContentLoaded', () => {
    const kopf = document.querySelector('header');
    if (!kopf) return;
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'design';
    const zeigen = wahl => {
      const dunkel = setzen(wahl) === 'dunkel';
      knopf.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${dunkel
        ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>'
        : '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>'}</svg>${dunkel ? 'Hell' : 'Dunkel'}`;
      knopf.title = (dunkel ? 'Zum hellen Design wechseln' : 'Zum dunklen Design wechseln');
    };
    knopf.onclick = () => {
      const neu = document.documentElement.dataset.design === 'dunkel' ? 'hell' : 'dunkel';
      try { localStorage.setItem(ablage, neu); } catch { /* gesperrter Speicher: gilt nur für diese Seite */ }
      zeigen(neu);
    };
    zeigen();
    geraet.addEventListener('change', () => zeigen());
    addEventListener('storage', () => zeigen()); // in einem anderen Tab umgeschaltet
    kopf.append(knopf);
  });
})();
