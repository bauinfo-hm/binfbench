/** Kleine Helfer für die Oberfläche */
export function el<K extends keyof HTMLElementTagNameMap>(art: K, klasse = '', ...inhalt: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(art);
  if (klasse) {
    e.className = klasse;
  }
  e.append(...inhalt);
  return e;
}

export function knopf(text: string, hilfe: string, tun: () => unknown, klasse = '', zeichen = ''): HTMLButtonElement {
  const k = el('button', klasse, ...(zeichen ? [symbol(zeichen), wort(text)] : [text]));
  if (zeichen) {
    k.setAttribute('aria-label', text);
  }
  k.type = 'button';
  k.title = hilfe;
  k.addEventListener('click', () => void tun());
  return k;
}

/** Die Formen liegen in extension/src/symbole.ts und stehen in jeder Seite bereit. */
export function symbol(name: string): SVGElement {
  const halter = document.createElement('div');
  halter.innerHTML = `<svg class="binf-symbol" viewBox="0 0 24 24" aria-hidden="true"><use href="#binf-symbol-${name}"/></svg>`;
  return halter.firstElementChild as SVGElement;
}

/** Wo wenig Platz ist, zeigt die Leiste nur das erste Wort. */
function wort(text: string): HTMLElement {
  const [erstes, ...rest] = text.split(' ');
  return el('span', '', erstes, el('span', 'binf-lang', rest.length ? ` ${rest.join(' ')}` : ''));
}

export function beschriften(k: HTMLButtonElement, text: string, zeichen: string): void {
  k.replaceChildren(symbol(zeichen), wort(text));
  k.setAttribute('aria-label', text);
}
