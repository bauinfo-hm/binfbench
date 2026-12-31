/** Piktogramme der ganzen Umgebung, 24 × 24, in der Farbe der Schrift. */
const FORMEN = {
  dateien: '<path d="M3 6h6l2 2h10v11H3z"/>',
  notebook: '<path d="M6 3h9l4 4v14H6z"/><path d="M12.5 11v6M9.5 14h6"/>',
  fragen: '<path fill="currentColor" stroke="none" d="M10 5l1.9 5.1L17 12l-5.1 1.9L10 19l-1.9-5.1L3 12l5.1-1.9zM18.5 2l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z"/>',
  hilfe: '<circle cx="12" cy="12" r="9"/><path d="M9.200 9.500a2.800 2.800 0 1 1 4.200 2.400c-.9.5-1.400 1-1.400 2.100M12 16v1.800"/>',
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
  neustart: '<path d="M19 12a7 7 0 1 1-2.200-5.100M19 3v5h-5"/>',
  einruecken: '<path d="M3 12h13M11 7l5 5-5 5M20 6v12"/>',
  zurueck: '<path d="M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10H9"/>',
  loeschen: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  vorlage: '<path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h3"/>',
  tabelle: '<path d="M3 5h18v14H3zM3 10h18M9 5v14"/>',
  einlesen: '<path d="M12 4v10M8 10l4 4 4-4M4 14v6h16v-6"/>',
  anhalten: '<path fill="currentColor" stroke="none" d="M6 6h12v12H6z"/>',
  sonne: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  mond: '<path d="M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z"/>'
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
