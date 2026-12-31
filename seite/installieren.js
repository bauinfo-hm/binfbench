/**
 * Die BINF Bench als App installieren: erkennt Gerät und Browser und zeigt nur die Schritte, die dort gelten.
 * Gemeinsam für installieren.html, die Startseite und die Umgebung (extension/src/app.ts).
 * Muss früh im <head> stehen, weil der Browser sein Angebot zum Installieren nur einmal meldet.
 */
(() => {
  const FORMEN = {
    teilen: '<path d="M12 15V3M8 6.500L12 3l4 3.500M8 10H5v11h14V10h-3"/>',
    plus: '<path d="M4 4h16v16H4zM12 8v8M8 12h8"/>',
    haken: '<path d="M4 12.500l5.500 5.500L20 7"/>',
    punkte: '<path fill="currentColor" stroke="none" d="M12 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM12 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/>',
    quer: '<path fill="currentColor" stroke="none" d="M5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM19 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/>',
    installieren: '<path d="M12 4v9M8 10l4 4 4-4M4 5h3M17 5h3v14H4V5"/>',
    dock: '<path d="M3 4h18v16H3zM6 16h12M8 13v3M12 13v3M16 13v3"/>',
    fenster: '<path d="M3 5h18v14H3zM3 9h18"/>'
  };
  const zeichnen = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${FORMEN[name]}</svg>`;

  // Schritte: Piktogramm, was zu tun ist, was hilft, wenn man es nicht findet
  const WEGE = {
    iphone: {
      name: 'iPhone', eigenerSpeicher: true,
      schritte: [
        ['teilen', 'Tippe auf „Teilen“.', 'Siehst du das Symbol nicht, tippe zuerst neben der Adresse auf die drei Punkte.'],
        ['plus', 'Wähle „Zum Home-Bildschirm“.', 'Der Punkt steht weiter unten in der Liste, manchmal unter „Mehr“.'],
        ['haken', 'Tippe auf „Hinzufügen“.', 'Lass „Als Web-App öffnen“ eingeschaltet.']
      ]
    },
    ipad: {
      name: 'iPad', eigenerSpeicher: true,
      schritte: [
        ['teilen', 'Tippe oben rechts auf „Teilen“.'],
        ['plus', 'Wähle „Zum Home-Bildschirm“.', 'Der Punkt steht weiter unten in der Liste, manchmal unter „Mehr“.'],
        ['haken', 'Tippe auf „Hinzufügen“.', 'Lass „Als Web-App öffnen“ eingeschaltet.']
      ]
    },
    safari: {
      name: 'Mac mit Safari', eigenerSpeicher: true,
      schritte: [
        ['teilen', 'Klicke oben rechts auf „Teilen“.'],
        ['dock', 'Wähle „Zum Dock hinzufügen“.', 'Fehlt der Punkt, ist dein macOS älter als Version 14. Dann geht es mit Chrome oder Edge.'],
        ['haken', 'Klicke auf „Hinzufügen“.']
      ]
    },
    chrome: {
      name: 'Windows, Mac oder Linux mit Chrome',
      schritte: [
        ['installieren', 'Klicke rechts in der Adressleiste auf das Symbol zum Installieren.', 'Siehst du es nicht: Menü mit den drei Punkten, dann „Streamen, speichern und teilen“ und „Seite als App installieren“.'],
        ['haken', 'Bestätige mit „Installieren“.']
      ]
    },
    edge: {
      name: 'Windows oder Mac mit Edge',
      schritte: [
        ['installieren', 'Klicke rechts in der Adressleiste auf das Symbol „App verfügbar“.', 'Siehst du es nicht: Menü mit den drei Punkten, dann „Weitere Tools“ und „Apps“.'],
        ['haken', 'Bestätige mit „Installieren“.']
      ]
    },
    android: {
      name: 'Android',
      schritte: [
        ['punkte', 'Öffne in Chrome das Menü mit den drei Punkten.'],
        ['plus', 'Wähle „Zum Startbildschirm hinzufügen“.', 'Bei manchen Geräten heißt der Punkt „App installieren“.'],
        ['haken', 'Bestätige mit „Installieren“.']
      ]
    },
    samsung: {
      name: 'Android mit Samsung Internet',
      schritte: [
        ['installieren', 'Tippe in der Adressleiste auf das Symbol zum Installieren.', 'Siehst du es nicht: Menü mit den drei Strichen, dann „Seite hinzufügen zu“ und „Startbildschirm“.'],
        ['haken', 'Bestätige mit „Installieren“ oder „Hinzufügen“.']
      ]
    },
    firefoxAndroid: {
      name: 'Android mit Firefox',
      schritte: [
        ['punkte', 'Öffne das Menü mit den drei Punkten.'],
        ['plus', 'Wähle „Zum Startbildschirm hinzufügen“.', 'Je nach Version steht der Punkt unter „Mehr“ oder heißt „Installieren“.'],
        ['haken', 'Bestätige mit „Hinzufügen“.']
      ]
    },
    firefoxWindows: {
      name: 'Windows mit Firefox',
      schritte: [
        ['fenster', 'Klicke rechts in der Adressleiste auf das Symbol für Web-Apps.', 'Fehlt es, aktualisiere Firefox oder nimm Edge. Edge ist auf jedem Windows-Rechner schon da.'],
        ['haken', 'Bestätige mit „Ja“.', 'Die BINF Bench steht danach in der Taskleiste und im Startmenü.']
      ]
    },
    firefoxSonst: {
      name: 'Mac oder Linux mit Firefox', andererBrowser: 'Firefox kann das auf diesem Rechner noch nicht. Öffne die BINF Bench dafür in Chrome oder Edge, auf dem Mac geht auch Safari.'
    },
    innen: {
      name: 'Aus einer anderen App heraus', andererBrowser: 'Diese Seite ist gerade in einer anderen App geöffnet, dort lässt sich nichts installieren. Kopiere den Link und öffne ihn in Safari.'
    }
  };

  const erkennen = (ua = navigator.userAgent, platform = navigator.platform, finger = navigator.maxTouchPoints) => {
    const ipad = /iPad/.test(ua) || (platform === 'MacIntel' && finger > 1);
    if (ipad || /iPhone|iPod/.test(ua)) {
      return !ipad && !/Safari\//.test(ua) ? 'innen' : ipad ? 'ipad' : 'iphone';
    }
    if (/Android/.test(ua)) {
      return /Firefox/.test(ua) ? 'firefoxAndroid' : /SamsungBrowser/.test(ua) ? 'samsung' : 'android';
    }
    if (/Firefox/.test(ua)) {
      return /Windows/.test(ua) ? 'firefoxWindows' : 'firefoxSonst';
    }
    return /Edg\//.test(ua) ? 'edge' : /Chrom/.test(ua) ? 'chrome' : /Safari\//.test(ua) ? 'safari' : 'chrome';
  };

  const installiert = () => navigator.standalone === true || ['standalone', 'minimal-ui', 'window-controls-overlay'].some(a => matchMedia(`(display-mode: ${a})`).matches);

  let angebot = null;
  const melden = () => dispatchEvent(new Event('binf-app'));
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); // Wir zeigen einen eigenen Knopf statt der Leiste des Browsers.
    angebot = e;
    melden();
  });
  addEventListener('appinstalled', () => {
    angebot = null;
    try { localStorage.setItem('binfbench-app', '1'); } catch { /* gesperrter Speicher */ }
    melden();
  });
  /** Öffnet die Rückfrage des Browsers. Wahr, wenn zugestimmt wurde. */
  const installieren = async () => {
    const e = angebot;
    angebot = null; // gilt nur einmal, danach meldet sich der Browser neu
    await e.prompt();
    const ja = (await e.userChoice).outcome === 'accepted';
    melden();
    return ja;
  };

  const STIL = `
    .binf-app ol { margin: 0; padding: 0; list-style: none; }
    .binf-app li { display: flex; gap: 14px; margin: 0 0 16px; }
    .binf-app li > svg { flex: none; width: 28px; height: 28px; padding: 9px; border: 1px solid currentColor; fill: none; stroke: currentColor; stroke-width: 2; box-sizing: content-box; }
    .binf-app li strong, .binf-app li span { display: block; }
    .binf-app li div { align-self: center; }
    .binf-app li span { margin-top: 2px; font-size: .9em; }
    .binf-app p { margin: 0 0 16px; }
    .binf-app button { min-height: 44px; padding: 10px 20px; border: 0; background: var(--knopf, var(--binf-flaeche, #0033cc)); color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
    .binf-app .binf-app-mitnehmen { margin: 4px 0 0; padding: 12px 14px; border-left: 4px solid var(--knopf, var(--binf-flaeche, #0033cc)); }`;

  const absatz = (text, klasse) => {
    const p = document.createElement('p');
    p.textContent = text;
    if (klasse) p.className = klasse;
    return p;
  };
  /** Anleitung für ein Gerät. Ohne Angabe für dieses hier, dann auch mit Knopf, sobald der Browser ihn erlaubt. */
  const anleitung = art => {
    const halter = document.createElement('div');
    halter.className = 'binf-app';
    const hier = !art;
    const weg = WEGE[art ?? erkennen()];
    const zeigen = () => {
      if (hier && installiert()) {
        halter.replaceChildren(absatz('Du benutzt die BINF Bench gerade als App. Neue Versionen kommen von selbst, sobald du Internet hast.'));
        return;
      }
      if (hier && self !== top) {
        const a = document.createElement('button');
        a.type = 'button';
        a.textContent = 'In eigenem Tab öffnen';
        a.onclick = () => open(location.href, '_blank');
        halter.replaceChildren(absatz('Die BINF Bench steckt hier in einer anderen Seite. Öffne sie zuerst in einem eigenen Tab.'), a);
        return;
      }
      if (hier && angebot) {
        const knopf = document.createElement('button');
        knopf.type = 'button';
        knopf.textContent = 'Jetzt installieren';
        knopf.onclick = () => void installieren();
        halter.replaceChildren(absatz('Ein Klick genügt. Dein Browser fragt danach noch einmal nach.'), knopf);
        return;
      }
      if (weg.andererBrowser) {
        halter.replaceChildren(absatz(weg.andererBrowser));
        return;
      }
      const liste = document.createElement('ol');
      weg.schritte.forEach(([zeichen, tun, hilfe], i) => {
        const li = document.createElement('li');
        li.innerHTML = zeichnen(zeichen);
        const text = document.createElement('div');
        const kopf = document.createElement('strong');
        kopf.textContent = `${i + 1}. ${tun}`;
        text.append(kopf);
        if (hilfe) {
          const klein = document.createElement('span');
          klein.textContent = hilfe;
          text.append(klein);
        }
        li.append(text);
        liste.append(li);
      });
      halter.replaceChildren(liste);
      if (weg.eigenerSpeicher) {
        halter.append(absatz('Schon etwas geschrieben? Die App hat einen eigenen Speicher und beginnt leer. Tippe hier zuerst auf „Sichern“ und wähle in der App unter „Mehr“ den Punkt „Sicherung laden“.', 'binf-app-mitnehmen'));
      }
    };
    zeigen();
    if (hier) addEventListener('binf-app', zeigen);
    return halter;
  };

  addEventListener('DOMContentLoaded', () => {
    const stil = document.createElement('style');
    stil.textContent = STIL;
    document.head.append(stil);
    // Die Fensterleiste der App hat dieselbe Farbe wie die Kopfzeile.
    const farbe = document.createElement('meta');
    farbe.name = 'theme-color';
    document.head.append(farbe);
    const faerben = () => (farbe.content = document.documentElement.dataset.design === 'dunkel' ? '#1c1c1f' : '#ffffff');
    faerben();
    new MutationObserver(faerben).observe(document.documentElement, { attributeFilter: ['data-design'] });
  });

  self.binfApp = { WEGE, erkennen, installiert, anleitung, installieren, kannDirekt: () => !!angebot, eigenerSpeicher: () => !!WEGE[erkennen()].eigenerSpeicher };
})();
