/** Piktogramme der ganzen Umgebung, 24 × 24, in der Farbe der Schrift. */
const FORMEN = {
  dateien: '<path d="M3 6h6l2 2h10v11H3z"/>',
  notebook: '<path d="M6 3h9l4 4v14H6z"/><path d="M12.5 11v6M9.5 14h6"/>',
  fragen: '<path fill="currentColor" stroke="none" d="M10 5l1.9 5.1L17 12l-5.1 1.9L10 19l-1.9-5.1L3 12l5.1-1.9zM18.5 2l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z"/>',
  hilfe: '<circle cx="12" cy="12" r="9"/><path d="M9.200 9.500a2.800 2.800 0 1 1 4.200 2.400c-.9.5-1.400 1-1.400 2.100M12 16v1.800"/>',
  feedback: '<path d="M4 4h16v12h-8l-5 4v-4H4zM12 7v4.500M12 13.200v.3"/>',
  variablen: '<path d="M3 8l7 8M10 8l-7 8M14 10h7M14 14h7"/>',
  sichern: '<path d="M12 4v11M7 11l5 5 5-5M4 20h16"/>',
  mehr: '<path fill="currentColor" stroke="none" d="M5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM19 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/>',
  ansicht: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  ausfuehren: '<path fill="currentColor" stroke="none" d="M7 4l13 8-13 8z"/>',
  alle: '<path fill="currentColor" stroke="none" d="M3 5l9 7-9 7zM12 5l9 7-9 7z"/>',
  code: '<path d="M7 9l-4 4 4 4M13 9l4 4-4 4M20 2v6M17 5h6"/>',
  text: '<path d="M3 7h10M3 12h16M3 17h11M20 2v6M17 5h6"/>',
  bloecke: '<path d="M4 8h4.2a2.3 2.3 0 1 1 4.6 0H17v4.2a2.3 2.3 0 1 1 0 4.6V21H4z"/>',
  schritt: '<path d="M4 5h5M4 12h5M4 19h5M13 5h3a3 3 0 0 1 3 3v8M15.5 12.5L19 16l3.500-3.500"/>',
  strecke: '<path d="M6 19h9a4 4 0 0 0 0-8H9a3.500 3.500 0 0 1 0-7h9"/><circle cx="4" cy="19" r="2"/><circle cx="20" cy="4" r="2"/>',
  roboter: '<path d="M5 9h14v9H5zM12 9V5M9 18v2M15 18v2M2 12v3M22 12v3"/><circle cx="12" cy="4" r="1.200"/><circle cx="9" cy="13" r="1"/><circle cx="15" cy="13" r="1"/>',
  neustart: '<path d="M19 12a7 7 0 1 1-2.200-5.100M19 3v5h-5"/>',
  einruecken: '<path d="M3 12h13M11 7l5 5-5 5M20 6v12"/>',
  zurueck: '<path d="M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10H9"/>',
  loeschen: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  vorlage: '<path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h3"/>',
  tabelle: '<path d="M3 5h18v14H3zM3 10h18M9 5v14"/>',
  einlesen: '<path d="M12 4v10M8 10l4 4 4-4M4 14v6h16v-6"/>',
  anhalten: '<path fill="currentColor" stroke="none" d="M6 6h12v12H6z"/>',
  sonne: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  mond: '<path d="M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z"/>',
  // Lektionen: Arten von Schritten
  erklaeren: '<path d="M4 4h16v12h-8l-5 4v-4H4zM8 8.500h8M8 12h5"/>',
  vorhersagen: '<path d="M2 12q4.500-7 10-7t10 7q-4.500 7-10 7T2 12z"/><circle cx="12" cy="12" r="3"/>',
  ordnen: '<path d="M10 6h11M10 12h11M10 18h11M5 20V5M2 8l3-3 3 3"/>',
  fehler: '<path d="M8 9h8v6a4 4 0 0 1-8 0zM9 9a3 3 0 0 1 6 0M8 12H3M21 12h-5M8 16l-4 3M16 16l4 3M8 9L5 6M16 9l3-3"/>',
  gemeinsam: '<circle cx="8" cy="8" r="3.500"/><path d="M2 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M15.500 5a3.500 3.500 0 0 1 0 6.500M18 14.500a4 4 0 0 1 4 4V20"/>',
  einsetzen: '<path d="M4 4h16M4 20h16M12 7v9M8 12.500l4 4 4-4"/>',
  trennen: '<path d="M3 12h4M10 12h4M17 12h4M12 3v5M9.500 5.500L12 8l2.500-2.500M12 21v-5M9.500 18.500L12 16l2.500 2.500"/>',
  veraendern: '<path d="M4 20l1-5L16 4l4 4L9 19zM13.500 6.500l4 4"/>',
  loesen: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  // Lektionen: Vorführen
  zeiger: '<path d="M5 3l6 16 2.500-6.500L20 10zM14 13l6 7"/>',
  schwarz: '<path fill="currentColor" d="M3 5h18v11H3z"/><path d="M12 16v4M8 20h8"/>',
  kleiner: '<path d="M3 19L9 5l6 14M5 14.500h8M16 8h6"/>',
  groesser: '<path d="M3 19L9 5l6 14M5 14.500h8M16 8h6M19 5v6"/>',
  bildschirme: '<path d="M2 4h13v9H2zM8.500 13v4M5 17h5M18 8h4v9h-9M17.500 17v3M14 20h6"/>',
  vollbild: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  beenden: '<path d="M6 6l12 12M18 6L6 18"/>',
  pause: '<path stroke-width="3.500" d="M8 5v14M16 5v14"/>',
  notiz: '<path d="M4 4h16v10l-6 6H4zM14 20v-6h6M8 8.500h8M8 12h4"/>',
  weiter: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  varianten: '<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>',
  einblenden: '<path d="M9 17a6 6 0 1 1 6 0v1H9zM9.500 21h5"/>',
  richtig: '<path d="M4 13l5 5L20 7"/>',
  loesung: '<circle cx="8" cy="16" r="4"/><path d="M11 13l9-9M16 8l3 3"/>',
  uhr: '<circle cx="12" cy="13" r="8"/><path d="M12 8.500V13l3 2M9 2h6"/>',
  ablauf: '<path d="M9 6h12M9 12h12M9 18h12M4 6h1M4 12h1M4 18h1"/>',
  // Live-Runde
  live: '<path d="M8 16a5.700 5.700 0 0 1 0-8M16 8a5.700 5.700 0 0 1 0 8M5 19a10 10 0 0 1 0-14M19 5a10 10 0 0 1 0 14"/><circle cx="12" cy="12" r="1.500" fill="currentColor"/>',
  qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 18v2"/>',
  abstimmung: '<path d="M5 20v-9M12 20V4M19 20v-6M3 20h18"/>',
  eckerechts: '<path d="M3 5h18v14H3z"/><path fill="currentColor" d="M14 13h5v4h-5z"/>',
  eckelinks: '<path d="M3 5h18v14H3z"/><path fill="currentColor" d="M5 13h5v4H5z"/>',
  offen: '<path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 6.800-1.200"/>',
  gesperrt: '<path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>',
  warnung: '<path d="M12 3.500L22 20.500H2zM12 10v5M12 17.600v.3"/>',
  schnell: '<path d="M4 6l7 6-7 6zM13 6l7 6-7 6z"/>',
  begriff: '<path d="M4 4h16v12H11l-4.500 4v-4H4zM10 8.600a2.100 2.100 0 1 1 3 1.900c-.7.3-1 .8-1 1.300M12 13.600v.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  hoch: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  runter: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  griff: '<path stroke-width="2.500" stroke-linecap="round" d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/>'
};
export type Symbol = keyof typeof FORMEN;

export function symbol(name: Symbol): SVGElement {
  const halter = document.createElement('div');
  halter.innerHTML = `<svg class="binf-symbol" viewBox="0 0 24 24" aria-hidden="true">${FORMEN[name]}</svg>`;
  return halter.firstElementChild as SVGElement;
}

/**
 * Legt die Formen einmal in die Seite. Die anderen Erweiterungen zeichnen sie mit
 * <svg class="binf-symbol"><use href="#binf-symbol-name"/></svg>, so gibt es jedes Piktogramm nur hier.
 */
export function symboleBereitstellen(): void {
  const halter = document.createElement('div');
  halter.hidden = true;
  halter.innerHTML = `<svg>${Object.entries(FORMEN).map(([name, form]) => `<symbol id="binf-symbol-${name}" viewBox="0 0 24 24">${form}</symbol>`).join('')}</svg>`;
  document.body.append(halter);
}
