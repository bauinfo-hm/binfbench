/** Kleine Helfer zum Bauen von Elementen. Texte kommen nie als HTML hinein. */
export function el<K extends keyof HTMLElementTagNameMap>(art: K, klasse = '', ...kinder: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(art);
  e.className = klasse;
  e.append(...kinder);
  return e;
}

export function knopf(text: string, tun: () => unknown, klasse = '', hilfe = ''): HTMLButtonElement {
  const k = el('button', klasse, text);
  k.type = 'button';
  k.title = hilfe;
  k.addEventListener('click', () => void tun());
  return k;
}

/** Piktogramm aus der gemeinsamen Sammlung in extension/src/symbole.ts */
export function symbol(name: string): SVGElement {
  const halter = el('div');
  halter.innerHTML = `<svg class="binf-symbol" viewBox="0 0 24 24" aria-hidden="true"><use href="#binf-symbol-${name}"/></svg>`;
  return halter.firstElementChild as SVGElement;
}

/** Knopf nur mit Piktogramm. Was er tut, sagt der Tooltip, siehe tooltips(). */
export function bildknopf(zeichen: string, name: string, tun: () => unknown, hilfe = name, klasse = ''): HTMLButtonElement {
  const k = knopf('', tun, `binf-bildknopf ${klasse}`);
  k.append(symbol(zeichen));
  k.setAttribute('aria-label', name);
  k.removeAttribute('title');
  k.dataset.tipp = hilfe;
  return k;
}

/** Zeigt zu allem mit data-tipp in diesem Bereich sofort eine Erklärung, mit der Maus und mit der Tastatur. */
export function tooltips(bereich: HTMLElement): { weg(): void } {
  const blase = el('div', 'binf-tipp');
  blase.setAttribute('role', 'tooltip');
  let warten = 0;
  /** Nach einem Klick stört die Erklärung, bis die Maus weiterzieht. Die Ansicht baut sich dabei unter ihr neu auf. */
  let geklickt = '';
  const stelle = (e: Event) => (e instanceof PointerEvent ? `${e.clientX},${e.clientY}` : 'Tastatur');
  const weg = () => {
    clearTimeout(warten);
    blase.remove();
  };
  const hin = (e: Event) => {
    const ziel = (e.target as Element).closest<HTMLElement>('[data-tipp]');
    weg();
    if (!ziel || stelle(e) === geklickt || (e.type === 'focusin' && !ziel.matches(':focus-visible'))) {
      return;
    }
    warten = window.setTimeout(() => {
      if (!ziel.isConnected) {
        return;
      }
      blase.textContent = ziel.dataset.tipp!;
      document.body.append(blase);
      const z = ziel.getBoundingClientRect();
      const b = blase.getBoundingClientRect();
      const unten = z.bottom + 6 + b.height < innerHeight;
      blase.style.left = `${Math.max(6, Math.min(innerWidth - b.width - 6, z.left + z.width / 2 - b.width / 2))}px`;
      blase.style.top = `${unten ? z.bottom + 6 : z.top - b.height - 6}px`;
    }, 200);
  };
  bereich.addEventListener('pointerover', e => e.pointerType !== 'touch' && hin(e));
  bereich.addEventListener('focusin', hin);
  bereich.addEventListener('pointerdown', e => (geklickt = stelle(e)));
  for (const art of ['pointerleave', 'focusout', 'pointerdown', 'scroll', 'keydown']) {
    bereich.addEventListener(art, weg, { passive: true, capture: art === 'scroll' });
  }
  return { weg };
}

/** Kurzer Text mit `Code` und **Fett** */
export function satz(text: string, klasse = ''): HTMLParagraphElement {
  const p = el('p', klasse);
  for (const teil of text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/)) {
    p.append(/^`.+`$/.test(teil) ? el('code', '', teil.slice(1, -1)) : /^\*\*.+\*\*$/.test(teil) ? el('strong', '', teil.slice(2, -2)) : teil);
  }
  return p;
}

export function herunterladen(name: string, inhalt: string | Uint8Array<ArrayBuffer>): void {
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([inhalt], { type: name.endsWith('.ipynb') ? 'application/json' : 'application/octet-stream' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
