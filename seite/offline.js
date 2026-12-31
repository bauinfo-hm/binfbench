/**
 * Lässt die installierte App auch ohne Internet starten. Der Bau setzt diese Datei vor den Service Worker von
 * JupyterLite. Die Kopie legt extension/src/app.ts an, hier wird sie nur gelesen und um benutzte Pakete ergänzt.
 * Ohne Kopie, also in jedem gewöhnlichen Browser-Tab, geht jede Anfrage unverändert ins Netz.
 *
 * Bei jedem Start entscheidet version.json: Ist online eine neuere Fassung, kommt sie aus dem Netz.
 * Ist die Kopie aktuell oder das Netz weg, startet die App aus der Kopie. So mischen sich nie zwei Fassungen.
 */
(() => {
  const wurzel = new URL('./', self.location.href);
  const STAND = new URL('__app__/stand', wurzel).href;
  const MODUS = new URL('__app__/modus', wurzel).href;
  const GEDULD = 4000; // so lange darf ein schlechtes Netz den Start aufhalten
  const NIE = /^(api\/(drive|stdin\/|service-worker-heartbeat)|version\.json$|app-dateien\.json$|service-worker\.js$|__app__\/)/;
  const IMMER_FRISCH = new Set(['kurse.json']);

  let stand = null; // bleibt leer, solange es keine Kopie gibt
  let ausKopie = true;

  const ablage = () => caches.open('binf-app');
  const lesen = async () => {
    if (!stand && (await caches.has('binf-app'))) {
      const kopie = await ablage();
      stand = (await (await kopie.match(STAND))?.json()) ?? null;
      ausKopie = (await (await kopie.match(MODUS))?.text()) !== 'netz';
    }
    return stand;
  };
  const merken = async neu => {
    if (neu !== ausKopie) {
      ausKopie = neu;
      await (await ablage()).put(MODUS, new Response(neu ? 'kopie' : 'netz'));
    }
  };

  /** Dateien ohne Prüfsumme im Namen liegen unter ihrer Prüfsumme, damit zwei Fassungen nebeneinander passen. */
  const schluessel = (pfad, summe) => new URL(pfad, wurzel).href + (summe ? `?binf=${summe}` : '');

  const gemerkt = async (anfrage, pfad) => {
    const datei = stand.dateien[pfad];
    const treffer = await (await ablage()).match(schluessel(pfad, datei?.[1]));
    // Eine Antwort aus der Ablage trägt ihre alte Adresse. Worker verlören dabei ihre Angaben hinter dem „?“.
    return treffer && new URL(anfrage.url).search
      ? new Response(treffer.body, { status: treffer.status, headers: treffer.headers })
      : treffer;
  };

  /** Hebt auf, was die App benutzt, zum Beispiel ein Paket, das nicht zur Grundausstattung gehört. */
  const aufheben = async (pfad, antwort) => {
    const datei = stand?.dateien[pfad];
    if (!datei || antwort.status !== 200) {
      return;
    }
    if (datei[1]) {
      const summe = await crypto.subtle.digest('SHA-256', await antwort.clone().arrayBuffer());
      if (![...new Uint8Array(summe)].map(b => b.toString(16).padStart(2, '0')).join('').startsWith(datei[1])) {
        return; // gehört zu einer anderen Fassung
      }
    }
    await (await ablage()).put(schluessel(pfad, datei[1]), antwort);
  };

  const istAktuell = async () => {
    try {
      const antwort = await fetch(new URL('version.json', wurzel), { cache: 'no-store', signal: AbortSignal.timeout(GEDULD) });
      return !antwort.ok || (await antwort.json()).version === stand.version;
    } catch {
      return true; // kein Netz: Die Kopie ist das Neueste, was es gibt.
    }
  };

  const antworten = async (e, pfad) => {
    const { request } = e;
    const seite = request.mode === 'navigate';
    if (seite) {
      stand = null;
    }
    if (!(await lesen())) {
      return fetch(request);
    }
    if (seite) {
      await merken(await istAktuell());
    }
    const summe = stand.dateien[pfad]?.[1];
    const fest = summe === '';
    if (!IMMER_FRISCH.has(pfad) && (fest || ausKopie)) {
      const treffer = await gemerkt(request, pfad);
      if (treffer) {
        return treffer;
      }
    }
    try {
      const antwort = await (fest || summe === undefined ? fetch(request) : fetch(seite ? request.url : request, { cache: 'no-cache' }));
      if (summe !== undefined && !seite) {
        const doppel = antwort.clone();
        e.waitUntil(aufheben(pfad, doppel).catch(() => undefined)); // Speicher voll: dann eben nicht
      }
      return antwort;
    } catch (fehler) {
      const treffer = await gemerkt(request, pfad);
      if (treffer) {
        return treffer;
      }
      throw fehler;
    }
  };

  self.addEventListener('message', e => {
    if (e.data === 'binf-app-stand') {
      stand = null;
    }
  });

  self.addEventListener('fetch', e => {
    const { request } = e;
    if (request.method !== 'GET' || !request.url.startsWith(wurzel.href) || request.headers.has('range') || request.headers.has('x-binf-kopie')) {
      return;
    }
    let pfad = decodeURIComponent(new URL(request.url).pathname.slice(wurzel.pathname.length));
    if (NIE.test(pfad)) {
      return; // weiter mit dem Service Worker von JupyterLite
    }
    if (!pfad || pfad.endsWith('/')) {
      pfad += 'index.html';
    }
    e.stopImmediatePropagation();
    e.respondWith(antworten(e, pfad));
  });
})();
