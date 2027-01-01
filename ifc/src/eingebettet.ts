/**
 * Die IFC-Modell-Umgebung als Fenster in einer anderen Seite von uns, etwa neben einem Schritt einer Lektion: ifc/?eingebettet
 * Zeigt nur, was die Seite darum herum schickt, und merkt sich nichts. Die Nachrichten stehen in docs/entwickeln.md.
 */
import { type IAnsicht, ansichtVon, ansichtZeigen } from './ansicht.ts';
import { formen } from './befund.ts';
import { Details } from './details.ts';
import { geprueft } from './farben.ts';
import { auswerten, durchgefallen, gruende } from './idslauf.ts';
import { pruefsumme } from './lesen.ts';
import { el, langdruck } from './oberflaeche.ts';
import { Umgebung } from './umgebung.ts';
import { Werkzeuge } from './werkzeuge.ts';

type Auftrag = { tun: 'modelle'; modelle: { name: string; daten: Blob }[] } | { tun: 'ansicht'; ansicht: IAnsicht; weich?: boolean } | { tun: 'ansichtLesen' } | { tun: 'werkzeuge'; werkzeuge: string[] }
  | { tun: 'design'; design: 'hell' | 'dunkel' } | { tun: 'pruefen'; ids: string; einfaerben?: boolean } | { tun: 'neuZeichnen' };
const WERKZEUGE = ['waehlen', 'eigenschaften', 'uebersicht', 'schnitt', 'messen', 'farben', 'ausblenden'];
/** So viel bleibt für andere Schritte geöffnet. Darüber schließen Modelle, die gerade nicht gebraucht werden. */
const VORRAT = 60e6;

export function eingebettet(): void {
  const oben = window.parent;
  document.body.classList.add('eingebettet');
  const buehne = el('div', 'buehne'), stand = el('div', 'fortschritt', oben === window ? 'Diese Ansicht gehört in eine Lektion.' : 'Hier erscheint das Modell.');
  stand.setAttribute('role', 'status');
  const u = new Umgebung(buehne, text => {
    stand.hidden = !text;
    stand.textContent = text;
  });
  const werkzeuge = new Werkzeuge(u, () => undefined), details = new Details(u, () => null);
  let erlaubt = new Set<string>();
  const begrenzen = (liste: string[]) => {
    erlaubt = new Set(liste);
    werkzeuge.begrenzen(liste);
    details.node.hidden = !erlaubt.has('eigenschaften');
  };
  begrenzen([]);
  document.body.append(el('main', '', el('div', 'mitte', buehne, werkzeuge.wuerfel, werkzeuge.karten, stand, werkzeuge.leiste), details.node));
  langdruck();
  if (oben === window) {
    return;
  }
  const senden = (nachricht: object) => oben.postMessage({ binfIfc: 1, ...nachricht }, location.origin);

  // ---- Maus und Finger

  const { flaeche } = u.szene;
  let runter: [number, number, number] | null = null;
  flaeche.addEventListener('contextmenu', e => e.preventDefault());
  flaeche.addEventListener('pointerdown', e => (runter = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY, e.timeStamp] : null));
  flaeche.addEventListener('pointerup', e => {
    if (!runter || Math.hypot(e.clientX - runter[0], e.clientY - runter[1]) > 5 || e.timeStamp - runter[2] > 700) {
      return;
    }
    if (werkzeuge.misst) {
      return werkzeuge.messpunkt(u.szene.punkt(e.clientX, e.clientY));
    }
    if (erlaubt.has('waehlen')) {
      const t = u.szene.treffen(e.clientX, e.clientY), dazu = e.ctrlKey || e.metaKey || e.shiftKey;
      (t || !dazu) && u.waehlen(t ? [t] : [], dazu);
    }
  });
  flaeche.addEventListener('dblclick', e => {
    const t = !werkzeuge.misst && u.szene.treffen(e.clientX, e.clientY);
    t && u.szene.auf([t]);
  });
  addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      werkzeuge.misst ? werkzeuge.karte(null) : u.auswahl.length && erlaubt.has('waehlen') ? u.waehlen([]) : werkzeuge.letztesAus();
    }
  });

  // ---- Was die Seite darum herum erfährt

  /** Was die Lektion selbst gerade einstellt, meldet sie sich nicht zurück. */
  let still = false, uhr = 0, auswahlAlt = '';
  const auswahl = () => u.auswahl.map(t => ({ guid: t.modell.guid(t.id), name: t.modell.nameVon(t.id), klasse: t.klasse, modell: t.modell.name }));
  u.bei(['auswahl'], () => {
    const jetzt = auswahl(), merk = jetzt.map(t => t.guid).join();
    if (merk !== auswahlAlt) {
      auswahlAlt = merk;
      still || senden({ art: 'auswahl', auswahl: jetzt });
    }
  });
  u.bei(['auswahl', 'sicht', 'blick'], () => {
    if (!still && !u.gefuehrt && !uhr && u.modelle.length) {
      uhr = window.setTimeout(() => {
        uhr = 0;
        senden({ art: 'geaendert' });
      }, 250);
    }
  });

  // ---- Aufträge

  const zuletzt = new Map<string, number>();
  let zaehler = 0, pruefung = 0;
  async function modelle(liste: { name: string; daten: Blob }[]): Promise<object> {
    if (!Array.isArray(liste) || liste.some(m => typeof m?.name !== 'string' || !(m.daten instanceof Blob))) {
      throw new Error('Zu jedem Modell gehören ein Name und die Datei.');
    }
    const soll = await Promise.all(liste.map(async m => pruefsumme(await m.daten.arrayBuffer())));
    soll.forEach(s => zuletzt.set(s, ++zaehler));
    u.modelle.filter(m => m.an && !soll.includes(m.summe)).forEach(m => u.schalten(m, false));
    for (const m of u.modelle.filter(x => !soll.includes(x.summe)).sort((a, b) => zuletzt.get(a.summe)! - zuletzt.get(b.summe)!)) {
      if (u.modelle.reduce((n, x) => n + x.datei.size, 0) + liste.reduce((n, x) => n + x.daten.size, 0) > VORRAT) {
        u.schliessen(m);
      }
    }
    u.schneiden(null);
    u.szene.messen(null);
    u.durchsehen(false);
    u.einfaerben('');
    u.waehlen([]);
    u.allesZeigen();
    const fehler = await u.oeffnen(liste);
    u.modelle.forEach(m => soll.includes(m.summe) && !m.an && u.schalten(m, true));
    if (fehler.length) {
      stand.hidden = false;
      stand.textContent = fehler.join('\n');
      throw new Error(fehler.join('\n'));
    }
    u.szene.ganz(false);
    return { modelle: u.modelle.filter(m => m.an).map(m => ({ name: m.name, bauteile: u.szene.von(m).length })) };
  }
  async function pruefen(text: string, einfaerben: boolean): Promise<object | null> {
    const lauf = ++pruefung, { parseIDS } = await import('@ifc-lite/ids');
    let doc;
    try {
      doc = parseIDS(text);
    } catch (e) {
      console.warn(e);
      throw new Error('Die Prüfung lässt sich nicht als IDS lesen.');
    }
    const r = await auswerten(doc, u.modelle.filter(m => m.an), () => undefined, () => lauf === pruefung);
    if (!r) {
      throw new Error('Inzwischen läuft eine andere Prüfung.');
    }
    const zuForm = (t: { modell: (typeof u.modelle)[number]; e: { expressId: number } }[]) => formen(u, t.map(x => ({ modell: x.modell, id: x.e.expressId })));
    if (einfaerben) {
      const schlecht = new Set(r.ergebnisse.flatMap(x => zuForm(durchgefallen(x)))), gut = [...new Set(r.ergebnisse.flatMap(x => zuForm(x.teile)))].filter(t => !schlecht.has(t));
      u.ergebnisFaerben({ titel: doc.info.title, gruppen: geprueft(gut, [...schlecht]) });
    }
    return {
      titel: doc.info.title, erfuellt: r.ergebnisse.every(x => x.lage === 'gut'),
      anforderungen: r.ergebnisse.map(x => ({
        name: x.spez.name, lage: x.lage, geprueft: x.teile.length, hinweis: x.anzahl,
        durchgefallen: durchgefallen(x).slice(0, 200).map(t => ({ guid: t.modell.guid(t.e.expressId), name: t.modell.nameVon(t.e.expressId), grund: gruende(r.wer, x, t.e) })), durchgefallenGesamt: durchgefallen(x).length
      }))
    };
  }
  async function tun(a: Auftrag): Promise<object> {
    switch (a.tun) {
      case 'modelle': return modelle(a.modelle);
      case 'ansicht': return ansichtZeigen(u, a.ansicht, a.weich !== false && buehne.clientWidth > 0);
      case 'ansichtLesen':
        // Fliegt die Kamera noch, zählt, wo sie ankommt.
        for (let i = 0; i < 30 && u.szene.unterwegs; i++) {
          await new Promise(r => setTimeout(r, 50));
        }
        return { ansicht: ansichtVon(u) };
      case 'werkzeuge': {
        const falsch = Array.isArray(a.werkzeuge) ? a.werkzeuge.find(w => !WERKZEUGE.includes(w)) : 'keine Liste';
        if (falsch !== undefined) {
          throw new Error(`Das Werkzeug „${falsch}“ gibt es nicht. Möglich sind ${WERKZEUGE.join(', ')}.`);
        }
        begrenzen(a.werkzeuge);
        return {};
      }
      case 'design':
        document.documentElement.dataset.design = a.design === 'dunkel' ? 'dunkel' : 'hell';
        return {};
      case 'pruefen': return (await pruefen(String(a.ids), a.einfaerben !== false))!;
      case 'neuZeichnen':
        u.szene.malen();
        return {};
      default: throw new Error(`Den Auftrag „${(a as { tun: string }).tun}“ gibt es nicht.`);
    }
  }
  let schlange: Promise<unknown> = Promise.resolve();
  addEventListener('message', e => {
    const a = e.data as { binfIfc?: number; nr?: number } & Auftrag;
    // Nur die eigene Seite darum herum darf etwas auftragen. Fremde Seiten könnten sonst Modelle auslesen.
    if (e.origin !== location.origin || e.source !== oben || a?.binfIfc !== 1) {
      return;
    }
    schlange = schlange.then(async () => {
      still = true;
      try {
        const ergebnis = await tun(a);
        senden({ art: 'antwort', nr: a.nr, ergebnis });
      } catch (f) {
        console.warn(f);
        senden({ art: 'fehler', nr: a.nr, text: (f as Error).message });
      } finally {
        still = false;
      }
    });
  });
  senden({ art: 'bereit', werkzeuge: WERKZEUGE });
}
