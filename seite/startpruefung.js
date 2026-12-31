/**
 * Hilft, wenn die Umgebung gar nicht erst startet. Danach übernimmt extensions/hilfe.
 * Bewusst ohne neue Schreibweisen, damit auch alte Browser die Datei lesen können.
 */
(function () {
  var anzeige = document.getElementById('jupyterlite-loading-indicator');
  var gezeigt = '';

  function laedtNoch() {
    return !document.getElementById('main');
  }

  function zeigen(art, titel, schritte) {
    if (gezeigt === art || gezeigt === 'browser') {
      return;
    }
    gezeigt = art;
    var alt = document.getElementById('binf-starthilfe');
    if (alt) {
      alt.remove();
    }
    var kasten = document.createElement('div');
    kasten.id = 'binf-starthilfe';
    kasten.setAttribute('role', 'alert');
    kasten.style.cssText = 'max-width:32em;margin:24px auto 0;text-align:left;font:16px/1.5 Arial,Helvetica,sans-serif';
    var kopf = document.createElement('strong');
    kopf.textContent = titel;
    var liste = document.createElement('ol');
    liste.style.cssText = 'margin:8px 0 16px;padding-left:22px';
    schritte.forEach(function (text) {
      var zeile = document.createElement('li');
      zeile.textContent = text;
      liste.appendChild(zeile);
    });
    var knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.textContent = 'Seite neu laden';
    knopf.style.cssText = 'padding:10px 16px;border:0;background:#0033cc;color:#fff;font:inherit;cursor:pointer';
    knopf.onclick = function () {
      location.reload();
    };
    kasten.appendChild(kopf);
    kasten.appendChild(liste);
    kasten.appendChild(knopf);
    // Der Ladehinweis erscheint nicht immer, zum Beispiel wenn schon der erste Teil fehlt.
    var sichtbar = anzeige && !anzeige.classList.contains('hidden');
    (sichtbar ? anzeige.querySelector('.jupyterlite-loading-indicator-text') : document.body).appendChild(kasten);
    var warten = setInterval(function () {
      if (!laedtNoch()) {
        clearInterval(warten);
        kasten.remove();
      }
    }, 1000);
  }

  var kannAlles =
    typeof WebAssembly === 'object' && typeof BigInt64Array === 'function' && 'locks' in navigator && 'findLast' in Array.prototype;
  if (!kannAlles) {
    zeigen('browser', 'Dein Browser ist zu alt für die BINF Bench.', [
      'Aktualisiere deinen Browser und lade die Seite neu.',
      'Oder nimm die neueste Fassung von Chrome, Edge, Firefox oder Safari.'
    ]);
    return;
  }

  var OFFLINE = ['Prüf WLAN oder Kabel. Öffne zum Test eine andere Webseite.', 'Ist die Verbindung wieder da, lade die Seite neu. Deine Dateien liegen im Browser und bleiben erhalten.'];
  var NICHT_GELADEN = [
    'Lade die Seite neu.',
    'Schalte Werbeblocker oder andere Erweiterungen für diese Seite aus.',
    'Probier einen anderen aktuellen Browser oder ein anderes Netz. Deine Dateien liegen nur in dem Browser, in dem du sie angelegt hast.'
  ];

  window.addEventListener('error', function (e) {
    if (e.target && e.target.tagName === 'SCRIPT' && laedtNoch()) {
      zeigen('teil', navigator.onLine ? 'Ein Teil der BINF Bench ließ sich nicht laden.' : 'Du bist gerade offline.', navigator.onLine ? NICHT_GELADEN : OFFLINE);
    }
  }, true);

  setTimeout(function () {
    if (laedtNoch()) {
      zeigen('lang', navigator.onLine ? 'Das Laden dauert länger als sonst.' : 'Du bist gerade offline.', navigator.onLine
        ? ['Bei langsamer Verbindung dauert der erste Start einige Minuten. Warte noch etwas.'].concat(NICHT_GELADEN)
        : OFFLINE);
    }
  }, 45000);
})();
