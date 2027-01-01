/** Das Fenster für den Beamer: nur das Modell, groß genug für die letzte Reihe. Es bekommt alles vom Hauptfenster, nichts aus dem Netz. */
import qrcode from 'qrcode-generator';

import { buchstabe } from '../../extensions/lektion/src/umfrage.ts';
import { einzahl } from './begriffe.ts';
import { el, satz } from './oberflaeche.ts';
import { anwenden, type IStand, standLesen } from './stand.ts';
import { Umgebung } from './umgebung.ts';

export interface IBeamer {
  stand?: IStand;
  modelle?: { name: string; daten: Blob; quelle: string }[];
  runde: { id: string; adresse: string; gross: boolean; da: number } | null;
  frage: { text: string; antworten: string[]; stand: string; ergebnis: { anteil: number; anzahl: number; richtig: boolean }[] | null } | null;
}

function qr(text: string): HTMLElement {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      d += q.isDark(y, x) ? `M${x} ${y}h1v1h-1z` : '';
    }
  }
  const halter = el('div', 'qr');
  halter.innerHTML = `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" role="img" aria-label="QR-Code zur Live-Runde"><path d="${d}"/></svg>`;
  return halter;
}

export function beamer(name: string): void {
  document.title = 'Beamer · IFC-Modell-Umgebung';
  document.body.classList.add('beamer');
  const buehne = el('div', 'buehne'), text = el('div', 'tafeltext'), runde = el('div', 'runde'), frage = el('div', 'grossfrage'), voll = el('p', 'vollbild', 'Zieh dieses Fenster auf den Beamer. Ein Doppelklick macht es bildschirmfüllend.');
  document.body.replaceChildren(buehne, text, runde, frage, voll);
  const u = new Umgebung(buehne, t => (voll.textContent = t));
  // Gezeigt wird nur, was im Hauptfenster passiert.
  buehne.inert = true;
  document.addEventListener('dblclick', () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()));
  document.addEventListener('fullscreenchange', () => (voll.hidden = !!document.fullscreenElement));

  let letzter: IStand | null = null, alt: IStand | undefined, arbeit = Promise.resolve(), zuletzt = 0, qrStand = '';
  const zeigen = () => {
    if (letzter && u.modelle.length) {
      const dicht = performance.now() - zuletzt < 600;
      zuletzt = performance.now();
      anwenden(u, letzter, dicht ? 240 : true, alt);
      alt = letzter;
    }
    const t = u.auswahl, a = letzter?.a;
    text.replaceChildren(...(a ? [el('strong', '', a.titel), ...(a.text ? [el('p', 'freitext', a.text)] : [])] : t.length === 1 ? [el('strong', '', t[0].modell.nameVon(t[0].id) || einzahl(t[0].klasse)), el('p', '', `${einzahl(t[0].klasse)}, ${t[0].klasse}`)] : []),
      ...(u.legende.length ? [el('ul', '', ...u.legende.slice(0, 12).map(l => {
        const p = el('i');
        p.style.background = l.farbe;
        return el('li', '', p, `${l.name} (${l.teile.length.toLocaleString('de-DE')})`);
      }))] : []));
  };
  const kanal = new BroadcastChannel(`binf-ifc-${name}`);
  kanal.onmessage = ({ data }: MessageEvent<IBeamer>) => {
    if (data.modelle) {
      const soll = data.modelle;
      arbeit = arbeit.then(async () => {
        await u.oeffnen(soll);
        alt = undefined;
        zeigen();
      });
    }
    if (data.stand) {
      letzter = standLesen(JSON.stringify(data.stand));
      zeigen();
    }
    const r = data.runde, merk = r ? `${r.id} ${r.gross}` : '';
    if (merk !== qrStand) {
      qrStand = merk;
      runde.replaceChildren(...(r ? [qr(r.adresse), el('div', '', ...(r.gross ? [el('p', '', 'Mach mit, am Laptop oder Handy'), el('p', 'adresse', r.adresse.replace(/^https?:\/\/|\?.*$/g, ''))] : []), el('strong', '', `${r.id.slice(0, 3)} ${r.id.slice(3)}`), el('p', 'da'))] : []));
      runde.classList.toggle('gross', !!r?.gross);
    }
    const da = runde.querySelector('.da');
    if (da && r) {
      da.textContent = `${r.da} dabei`;
    }
    const f = data.frage;
    frage.replaceChildren(...(f ? [satz(f.text), ...f.antworten.map((x, i) => {
      const e = f.ergebnis?.[i], z = el('div', e?.richtig ? 'stimmt' : '', el('b', '', buchstabe(i)), el('span', 'name', x), ...(e ? [el('strong', '', `${Math.round(100 * e.anteil)} %${e.richtig ? ' ✓' : ''}`)] : []));
      z.style.setProperty('--anteil', `${100 * (e?.anteil ?? 0)}%`);
      return z;
    }), ...(f.stand ? [el('small', '', f.stand)] : [])] : []));
  };
  addEventListener('pagehide', () => kanal.postMessage('zu'));
  kanal.postMessage('bereit');
}
