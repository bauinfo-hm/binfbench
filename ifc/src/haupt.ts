import './stil.css';

import { einrichten, el, satz, tooltips } from './oberflaeche.ts';

einrichten();
tooltips(document.body);
const zusatz = new URLSearchParams(location.search), beamer = zusatz.get('beamer'), innen = zusatz.has('eingebettet'), verstehen = zusatz.get('verstehen');
document.body.classList.toggle('eingebettet', innen);
if (!document.createElement('canvas').getContext('webgl2')) {
  document.body.append(el('main', '', el('section', 'start', el('h2', '', 'Dein Browser zeigt gerade kein 3D'),
    satz('Die IFC-Modell-Umgebung braucht WebGL. Meist ist die Grafikbeschleunigung ausgeschaltet: Suche in den Einstellungen deines Browsers nach „Hardwarebeschleunigung“, schalte sie ein und starte ihn neu.'), satz('Hilft das nicht, nimm einen anderen Browser oder dein Handy.'))));
  innen && parent !== window && parent.postMessage({ binfIfc: 1, art: 'ohne3d' }, location.origin);
} else if (innen) {
  void import('./eingebettet.ts').then(e => e.eingebettet());
} else if (beamer) {
  void import('./beamer.ts').then(b => b.beamer(beamer));
} else if (verstehen !== null) {
  void import('./verstehen/verstehen.ts').then(v => v.verstehen(verstehen));
} else {
  void import('./umgebungsseite.ts');
}
