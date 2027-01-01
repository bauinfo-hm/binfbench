import './stil.css';

import { einrichten, el, satz, tooltips } from './oberflaeche.ts';

einrichten();
tooltips(document.body);
const beamer = new URLSearchParams(location.search).get('beamer');
if (!document.createElement('canvas').getContext('webgl2')) {
  document.body.append(el('main', '', el('section', 'start', el('h2', '', 'Dein Browser zeigt gerade kein 3D'),
    satz('Die IFC-Modell-Umgebung braucht WebGL. Meist ist die Grafikbeschleunigung ausgeschaltet: Suche in den Einstellungen deines Browsers nach „Hardwarebeschleunigung“, schalte sie ein und starte ihn neu.'), satz('Hilft das nicht, nimm einen anderen Browser oder dein Handy.'))));
} else if (beamer) {
  void import('./beamer.ts').then(b => b.beamer(beamer));
} else {
  void import('./umgebungsseite.ts');
}
