/** Das Netz als Bild: Sensoren, Gateway, Broker und wer mithört. Zeigt genau das, was eingestellt ist. */
import type { IBefund } from './deutung.ts';
import { de, svg, wenigBewegung } from './helfer.ts';
import { FUNK, fuer, leitung, passt, thema } from './netz.ts';
import { GROESSEN } from './welt.ts';

const SYMBOL = { gateway: 'M12 21V10M9 21h6M8.500 12.500a5 5 0 1 1 7 0M5.500 15.500a9 9 0 1 1 13 0', broker: 'M4 7h16v10H4zM8 7V4M12 7V4M16 7V4M8 17v3M12 17v3M16 17v3', zwilling: 'M3 17h18M5 17v-4h14v4M7 13V9M17 13V9M4 9h16', anzeige: 'M4 5h16v11H4zM9 20h6M12 16v4', du: 'M4 13v-2a8 8 0 0 1 16 0v2M4 13h3v6H4zM17 13h3v6h-3z' };
export function netzbild(b: IBefund, gewaehlt: number, waehlen: (id: number) => void): SVGElement {
  const st = b.stand, n = st.sensoren.length, zeile = Math.min(44, Math.max(23, 330 / Math.max(1, n))), H = Math.max(380, n * zeile + 62), B = 940, mitte = H / 2 + 22, ruhig = wenigBewegung();
  const bild = svg('svg', { viewBox: `0 0 ${B} ${H}`, class: 'netzbild', role: 'group', 'aria-label': 'Weg der Nachrichten' });
  const kopf = (x: number, t: string, y = 20) => svg('text', { x, y, class: 'kopf' }, t);
  const kasten = (x: number, y: number, name: string, zusatz: string, pfad: string, klasse = '') => svg('g', { class: `kasten ${klasse}`, transform: `translate(${x} ${y})` }, svg('rect', { x: -62, y: -34, width: 124, height: 68 }), svg('path', { d: pfad, transform: 'translate(-12 -30)' }), svg('text', { y: 12 }, name), svg('text', { y: 27, class: 'klein' }, zusatz));
  bild.append(kopf(8, 'Sensoren', mitte - n * zeile / 2 - 8), kopf(368, 'Eingang', mitte - 44), kopf(542, 'Broker', mitte - 44), kopf(738, 'Wer abonniert', mitte - 144));
  const funk = new Set(st.sensoren.map(s => fuer(st.netz, s).funk)), ausfall = st.ereignisse.some(e => e.art === 'gateway');
  const weg = (d: string, klasse: string, sekunden: number, warten: number, bis = 1): SVGElement[] => {
    const p = svg('path', { d, class: `weg ${klasse}` });
    if (ruhig) return [p];
    const k = svg('circle', { r: 4.5, class: `paket ${klasse}` }, svg('animateMotion', { path: d, dur: `${sekunden}s`, begin: `${-warten}s`, repeatCount: 'indefinite', keyPoints: `0;${bis};${bis}`, keyTimes: '0;0.5;1', calcMode: 'linear' }), svg('animate', { attributeName: 'opacity', values: '1;1;0;0', keyTimes: '0;0.5;0.58;1', dur: `${sekunden}s`, begin: `${-warten}s`, repeatCount: 'indefinite' }));
    return [p, k];
  };
  st.sensoren.forEach((s, i) => {
    const y = mitte + (i - (n - 1) / 2) * zeile, l = leitung(st, s), ein = fuer(st.netz, s), verlust = l.passt ? l.verlust : 1, klasse = verlust > 0.5 ? 'weg-tot' : verlust > 0.05 ? 'weg-schwach' : 'weg-gut', g = GROESSEN[s.groesse], hoert = passt(st.abo, thema(st, s));
    bild.append(...weg(`M310 ${y}C345 ${y} 335 ${mitte} 368 ${mitte}`, klasse, 4, i * 0.9 % 4, verlust > 0.5 ? 0.6 : 1));
    const e = svg('g', { class: `sensor${s.id === gewaehlt ? ' jetzt' : ''}${hoert ? ' hoert' : ''}`, tabindex: 0, role: 'button', transform: `translate(8 ${y - zeile / 2 + 1.5})`, 'aria-label': `${thema(st, s)}, ${FUNK[ein.funk].name}, ${Math.round(verlust * 100)} Prozent Verlust` },
      svg('rect', { width: 300, height: zeile - 3 }), svg('path', { d: g.pfad, transform: `translate(6 ${zeile / 2 - 10.5}) scale(.78)` }), svg('text', { x: 32, y: zeile / 2 + 3 }, thema(st, s)), svg('text', { x: 292, y: zeile / 2 + 3, class: 'rechts' }, l.passt ? verlust > 0.05 ? `−${Math.round(verlust * 100)} %` : '' : 'zu groß'));
    e.addEventListener('click', () => waehlen(s.id)); e.addEventListener('keydown', k => { if ((k as KeyboardEvent).key === 'Enter') waehlen(s.id); });
    bild.append(e);
  });
  bild.append(...weg(`M492 ${mitte}L542 ${mitte}`, st.netz.qos ? 'weg-gut' : 'weg-schwach', 2.5, 0.4), ...[-100, 0, 100].flatMap((d, i) => weg(`M666 ${mitte}C700 ${mitte} 690 ${mitte + d} 738 ${mitte + d}`, 'weg-gut', 3, i * 0.7)));
  const eingang = funk.size > 1 ? 'gemischt' : [...funk].map(f => ({ kabel: 'Schaltschrank', wlan: 'WLAN-Router', lora: `LoRaWAN, ${de(st.netz.abstand, 1)} km`, mobil: 'Mobilfunkmast' })[f])[0] ?? '';
  bild.append(kasten(430, mitte, 'Gateway', eingang, SYMBOL.gateway, ausfall && st.netz.funk !== 'mobil' ? 'gestoert' : ''), kasten(604, mitte, 'MQTT-Broker', st.netz.sicher ? 'mit Anmeldung, TLS' : 'offen für alle', SYMBOL.broker, st.netz.sicher ? '' : 'offen'),
    kasten(800, mitte - 100, 'Zwilling', `${st.bauwerk}/#`, SYMBOL.zwilling), kasten(800, mitte, 'Anzeige', `${st.bauwerk}/#`, SYMBOL.anzeige), kasten(800, mitte + 100, 'Du', st.abo.length > 17 ? `${st.abo.slice(0, 16)}…` : st.abo || 'nichts', SYMBOL.du, 'du'));
  return bild;
}
