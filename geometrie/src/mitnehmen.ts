/** Knöpfe zum Mitnehmen: das Ergebnis als STL, OBJ und IFC, der Bauplan zum Weiterarbeiten */
import { el, laden } from './helfer.ts';
import { ifc } from './ifc.ts';
import { alsObj, alsStl, type INetz } from './kern.ts';
import { lesen, schreiben } from './satz.ts';
import { zustandLesen, type Halter, type IStation } from './station.ts';

export function mitnehmen<Z extends object>(h: Halter<Z>, letztes: () => INetz | null, oeffnen: (z: Z) => void): { still(): void } {
  const s = h.station as unknown as IStation, reihe = h.block('Mitnehmen', el('div.reihe')).querySelector<HTMLElement>('.reihe')!;
  const sichern = (n: string, art: string, titel: string, inhalt: (k: INetz) => BlobPart) => { h.knopf(n.split('.').pop()!.toUpperCase(), () => { const k = letztes(); if (k) laden(n, inhalt(k), art); }, '', reihe).title = titel; };
  sichern('koerper.stl', 'model/stl', 'Netz in Metern, für andere Programme. Zum Drucken gibt es unten eine eigene Datei.', alsStl);
  sichern('koerper.obj', 'text/plain', 'Netz als lesbarer Text', n => alsObj(n));
  sichern('koerper.ifc', 'application/x-step', 'Netz als IFC-Bauteil, zum Öffnen in der IFC-Modell-Umgebung', n => ifc(n));
  h.knopf('Bauplan speichern', () => laden('bauplan.json', schreiben({ format: 'binf-geometrie', version: 1, titel: 'Mein Bauplan', kapitel: [{ titel: s.titel, blaetter: [{ station: s.id, zustand: { ...h.z } as Record<string, unknown> }] }] }), 'application/json'), '', reihe);
  const hinweis = el('p.satz.warnung', { role: 'alert', hidden: true });
  const datei = el('input', { type: 'file', accept: '.json', onchange: async () => {
    const d = datei.files?.[0]; datei.value = '';
    if (!d) return;
    try {
      const b = lesen(await d.text()).kapitel.flatMap(k => k.blaetter).find(x => x.station === s.id);
      if (!b) throw new Error('In dieser Datei steckt kein Bauplan, der hierher passt.');
      oeffnen(zustandLesen(s, b.zustand) as Z);
    } catch (f) { hinweis.textContent = (f as Error).message; hinweis.hidden = false; }
  } });
  reihe.append(el('label.knopf.zweit', null, 'Bauplan öffnen', datei));
  h.eigenes(hinweis);
  return { still: () => { hinweis.hidden = true; } };
}
