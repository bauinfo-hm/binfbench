/**
 * „KI erleben“ als Fenster in einer anderen Seite von uns, etwa neben einem Schritt einer Lektion: ki/?eingebettet
 * Zeigt nur, was die Seite darum herum schickt, und merkt sich nichts. Die Nachrichten stehen in docs/entwickeln.md.
 */
import { lesen } from './satz.js';

export function starten({ einsetzen, zustand, zustandSetzen, beiAenderung }) {
  const oben = window.parent;
  const stand = document.querySelector('#meldung');
  stand.hidden = false;
  stand.textContent = oben === window ? 'Diese Ansicht gehört in eine Lektion.' : 'Hier erscheinen gleich die Fotos.';
  document.body.classList.add('leer');
  if (oben === window) return;
  const senden = nachricht => oben.postMessage({ binfKi: 1, ...nachricht }, location.origin);
  let da = false;
  const auftraege = {
    async satz({ daten }) {
      if (!(daten instanceof Blob)) throw new Error('Zum Fotosatz gehört die Datei.');
      await einsetzen(lesen(await daten.text()));
      da = true;
      stand.hidden = true;
      document.body.classList.remove('leer');
      return {};
    },
    async zustand(a) { await zustandSetzen(a.zustand); return {}; },
    zustandLesen: () => ({ zustand: zustand() }),
    design({ design }) { document.documentElement.dataset.design = design === 'dunkel' ? 'dunkel' : 'hell'; return {}; }
  };
  let schlange = Promise.resolve();
  addEventListener('message', e => {
    const a = e.data;
    // Nur die eigene Seite darum herum darf etwas auftragen.
    if (e.origin !== location.origin || e.source !== oben || a?.binfKi !== 1) return;
    schlange = schlange.then(async () => {
      try {
        if (!Object.hasOwn(auftraege, a.tun)) throw new Error(`Den Auftrag „${a.tun}“ gibt es nicht.`);
        if (!da && a.tun.startsWith('zustand')) throw new Error('Zuerst braucht es einen Fotosatz.');
        senden({ art: 'antwort', nr: a.nr, ergebnis: await auftraege[a.tun](a) });
      } catch (f) { console.warn(f); senden({ art: 'fehler', nr: a.nr, text: f.message }); }
    });
  });
  beiAenderung(() => senden({ art: 'geaendert' }));
  senden({ art: 'bereit' });
}
