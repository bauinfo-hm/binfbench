// Zeichnet die Fenster aus tkinter/__init__.py und meldet Ereignisse zurück.
const STIL = `
.tkf { color-scheme:light; display:inline-flex; flex-direction:column; position:relative; max-width:100%; margin:6px; border:1px solid #161616; background:#f0f0f0; color:#161616; font:13px Arial,Helvetica,sans-serif; outline:none }
.tkf > .titel { display:flex; justify-content:space-between; gap:24px; padding:5px 10px; background:#161616; color:#fff }
.tkf > .titel button { all:unset; cursor:pointer; padding:0 4px }
.tkf .inhalt { position:relative; box-sizing:border-box; min-width:200px; min-height:40px; overflow:auto; display:flex }
.tkf .pack { display:flex; flex:1; min-width:0; min-height:0 }
.tkf .grid { display:grid; flex:1; justify-content:center; align-content:start }
.tkf .el { box-sizing:border-box; font:inherit; color:inherit; flex-shrink:0 }
.tkf button.el { padding:3px 10px; border:1px solid #767676; background:#e4e4e4; cursor:pointer }
.tkf button.el:active { background:#cfcfcf }
.tkf button.el:disabled { color:#8a8a8a; cursor:default }
.tkf input.el, .tkf textarea.el, .tkf select.el { border:1px solid #767676; background:#fff; padding:2px 4px; border-radius:0 }
.tkf .label { padding:1px 3px; white-space:pre-wrap; user-select:none }
.tkf fieldset.el { border:1px solid #a0a0a0; margin:0; padding:4px; display:flex }
.tkf div.el.frame { display:flex }
.tkf svg.el { display:block; touch-action:none }
.tkf > pre { margin:0; padding:6px 10px; border-top:1px solid #bbb; background:#fff; font:12px monospace; white-space:pre-wrap; max-height:180px; overflow:auto }
.tkf > pre .fehler { color:#c00000 }
.tkf .hinweis { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; background:#0006; z-index:9 }
.tkf .hinweis > div { background:#fff; padding:14px 18px; max-width:320px; box-shadow:0 2px 12px #0005 }
.tkf .hinweis p { margin:6px 0 12px; white-space:pre-wrap }
`;
const TASTEN = { Enter: 'Return', ' ': 'space', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', Backspace: 'BackSpace', Esc: 'Escape' };
const px = w => (typeof w === 'number' ? `${w}px` : w);
const paar = w => (Array.isArray(w) ? w : [w ?? 0, w ?? 0]);
const farbe = f => (typeof f === 'string' ? f.replace(/^System.*/, '') : '');
const SVG = 'http://www.w3.org/2000/svg';

function schrift(el, f) {
  if (!f) return;
  const [familie, groesse, ...rest] = Array.isArray(f) ? f : String(f).split(' ');
  el.style.fontFamily = familie;
  if (groesse) el.style.fontSize = `${Math.abs(groesse) * 1.33}px`;
  const art = rest.join(' ');
  el.style.fontWeight = /bold/.test(art) ? 'bold' : '';
  el.style.fontStyle = /italic/.test(art) ? 'italic' : '';
}

function render({ model, el: ziel }) {
  if (!document.getElementById('tkf-stil')) {
    const s = document.createElement('style');
    s.id = 'tkf-stil';
    s.textContent = STIL;
    document.head.append(s);
  }
  const elemente = new Map();
  const fenster = new Map();
  let unterwegs = false;
  let wartend = null;
  const senden = nachricht => model.send(nachricht);
  const melder = new ResizeObserver(() => messen());

  function messen() {
    const masse = {};
    for (const [id, { el, eltern }] of elemente) {
      const r = el.getBoundingClientRect();
      const p = eltern?.getBoundingClientRect() ?? r;
      masse[id] = [Math.round(r.width), Math.round(r.height), Math.round(r.left - p.left), Math.round(r.top - p.top)];
    }
    for (const [id, f] of fenster) masse[id] = [f.inhalt.clientWidth, f.inhalt.clientHeight, 0, 0];
    senden({ art: 'masse', masse });
  }

  function ereignis(knoten, folge, e, eltern, el) {
    const nachricht = { art: 'ereignis', id: knoten.id, folge };
    if (e.clientX !== undefined) {
      const r = el.getBoundingClientRect();
      const p = eltern.getBoundingClientRect();
      Object.assign(nachricht, {
        x: Math.round(e.clientX - r.left), y: Math.round(e.clientY - r.top),
        px: Math.round(e.clientX - p.left), py: Math.round(e.clientY - p.top),
        x_root: Math.round(e.screenX), y_root: Math.round(e.screenY), num: (e.button ?? 0) + 1
      });
    }
    if (e.key !== undefined) Object.assign(nachricht, { keysym: TASTEN[e.key] ?? e.key, char: e.key.length === 1 ? e.key : '' });
    if (/Motion/.test(folge)) {
      // Höchstens eine Bewegung unterwegs, damit Python hinterherkommt.
      if (unterwegs) { wartend = nachricht; return; }
      unterwegs = true;
    } else if (wartend) {
      senden(wartend);
      wartend = null;
    }
    senden(nachricht);
  }

  function binden(el, holen, eltern) {
    const hat = muster => holen().binds.filter(b => muster.test(b));
    el.addEventListener('pointerdown', e => {
      const k = holen();
      if (hat(/B1-Motion|ButtonRelease/).length) el.setPointerCapture(e.pointerId);
      for (const b of hat(/^<(Button|ButtonPress)(-\d)?>$|^<\d>$/)) {
        const n = b.match(/\d/)?.[0];
        if (!n || Number(n) === e.button + 1) ereignis(k, b, e, eltern(), el);
      }
    });
    el.addEventListener('pointermove', e => {
      for (const b of hat(/Motion>$/)) if (b === '<Motion>' || (/B1/.test(b) && e.buttons & 1) || (/B3/.test(b) && e.buttons & 2)) ereignis(holen(), b, e, eltern(), el);
    });
    el.addEventListener('pointerup', e => {
      for (const b of hat(/^<ButtonRelease/)) {
        const n = b.match(/\d/)?.[0];
        if (!n || Number(n) === e.button + 1) ereignis(holen(), b, e, eltern(), el);
      }
    });
    el.addEventListener('contextmenu', e => { if (hat(/Button-3|<3>/).length) e.preventDefault(); });
    el.addEventListener('dblclick', e => hat(/^<Double/).forEach(b => ereignis(holen(), b, e, eltern(), el)));
    el.addEventListener('pointerenter', e => hat(/^<Enter>$/).forEach(b => ereignis(holen(), b, e, eltern(), el)));
    el.addEventListener('pointerleave', e => hat(/^<Leave>$/).forEach(b => ereignis(holen(), b, e, eltern(), el)));
    el.addEventListener('focus', e => hat(/^<FocusIn>$/).forEach(b => ereignis(holen(), b, {}, eltern(), el)));
    el.addEventListener('blur', e => hat(/^<FocusOut>$/).forEach(b => ereignis(holen(), b, {}, eltern(), el)));
    el.addEventListener('keydown', e => {
      const sym = TASTEN[e.key] ?? e.key;
      for (const b of hat(/./)) {
        const teile = b.replace(/[<>]/g, '').split('-');
        const taste = teile.pop();
        const strg = teile.includes('Control');
        const trifft = /^(Key|KeyPress)$/.test(taste) && !teile.length ? true
          : (teile[0] === 'Key' || teile[0] === 'KeyPress' || strg || !teile.length) && taste === sym && strg === e.ctrlKey
            || (b.length === 1 && b === e.key);
        if (trifft) {
          if (strg) e.preventDefault();
          ereignis(holen(), b, e, eltern(), el);
        }
      }
    });
  }

  function bauen(k, eltern) {
    const neu = { textarea: 'textarea', text: 'textarea', button: 'button', entry: 'input', spinbox: 'input', scale: 'div', check: 'label', radio: 'label', listbox: 'select', labelframe: 'fieldset', combobox: 'input', progress: 'progress', separator: 'hr' }[k.typ];
    const el = k.typ === 'canvas' ? document.createElementNS(SVG, 'svg') : document.createElement(neu ?? 'div');
    el.classList.add('el', k.typ);
    const eintrag = { el, eltern, k, wv: -1 };
    const wert = (w, befehl) => senden({ art: 'wert', id: k.id, wert: w, befehl });
    if (k.typ === 'button') el.addEventListener('click', () => senden({ art: 'befehl', id: k.id }));
    if (['entry', 'spinbox', 'text', 'combobox'].includes(k.typ)) {
      el.addEventListener('input', () => wert(el.value, k.typ === 'spinbox'));
      el.spellcheck = false;
      for (const art of ['keydown', 'keyup', 'keypress']) el.addEventListener(art, e => e.stopPropagation());
    }
    if (k.typ === 'spinbox') el.type = 'number';
    if (k.typ === 'combobox') {
      const l = document.createElement('datalist');
      l.id = `tkl-${k.id}`;
      el.setAttribute('list', l.id);
      eintrag.liste = l;
      el.addEventListener('change', () => {
        if (eintrag.k.binds.includes('<<ComboboxSelected>>')) senden({ art: 'ereignis', id: k.id, folge: '<<ComboboxSelected>>' });
      });
    }
    if (k.typ === 'check' || k.typ === 'radio') {
      const feld = Object.assign(document.createElement('input'), { type: k.typ === 'check' ? 'checkbox' : 'radio' });
      feld.addEventListener('change', () => wert(feld.checked, true));
      el.append(feld, document.createElement('span'));
      eintrag.feld = feld;
    }
    if (k.typ === 'scale') {
      const zahl = document.createElement('div');
      const feld = Object.assign(document.createElement('input'), { type: 'range' });
      feld.addEventListener('input', () => { zahl.textContent = feld.value; wert(Number(feld.value), true); });
      zahl.style.textAlign = 'center';
      el.append(document.createElement('span'), zahl, feld);
      Object.assign(eintrag, { feld, zahl });
    }
    if (k.typ === 'listbox') el.addEventListener('change', () => {
      wert([...el.selectedOptions].map(o => o.index), false);
      if (eintrag.k.binds.includes('<<ListboxSelect>>')) senden({ art: 'ereignis', id: k.id, folge: '<<ListboxSelect>>' });
    });
    binden(el, () => eintrag.k, () => eintrag.eltern);
    melder.observe(el);
    return eintrag;
  }

  function malen(svg, teile) {
    svg.replaceChildren(...teile.map(t => {
      const p = t.punkte;
      const o = t.opt;
      const s = (name, a) => { const e = document.createElementNS(SVG, name); for (const [n, w] of Object.entries(a)) if (w !== undefined && w !== null) e.setAttribute(n, w); return e; };
      const rand = { fill: farbe(o.fill) || 'none', stroke: o.outline === '' ? 'none' : farbe(o.outline) || 'black', 'stroke-width': o.width ?? 1, 'stroke-dasharray': o.dash?.join?.(' ') };
      if (t.art === 'line') {
        const punkte = []; for (let i = 0; i < p.length; i += 2) punkte.push(`${p[i]},${p[i + 1]}`);
        return s('polyline', { points: punkte.join(' '), fill: 'none', stroke: farbe(o.fill) || 'black', 'stroke-width': o.width ?? 1, 'stroke-dasharray': o.dash?.join?.(' '), 'stroke-linecap': o.capstyle ?? 'butt', 'marker-end': /last|both/.test(o.arrow) ? 'url(#tk-pfeil)' : null });
      }
      if (t.art === 'rectangle') return s('rect', { x: Math.min(p[0], p[2]), y: Math.min(p[1], p[3]), width: Math.abs(p[2] - p[0]), height: Math.abs(p[3] - p[1]), ...rand });
      if (t.art === 'oval') return s('ellipse', { cx: (p[0] + p[2]) / 2, cy: (p[1] + p[3]) / 2, rx: Math.abs(p[2] - p[0]) / 2, ry: Math.abs(p[3] - p[1]) / 2, ...rand });
      if (t.art === 'polygon') return s('polygon', { points: p.join(' '), ...rand, fill: farbe(o.fill) || 'black', stroke: farbe(o.outline) || 'none' });
      if (t.art === 'arc') {
        const [rx, ry] = [Math.abs(p[2] - p[0]) / 2, Math.abs(p[3] - p[1]) / 2];
        const [cx, cy] = [(p[0] + p[2]) / 2, (p[1] + p[3]) / 2];
        const [a, w] = [(o.start ?? 0) * Math.PI / 180, (o.extent ?? 90) * Math.PI / 180];
        const ort = z => `${cx + rx * Math.cos(z)} ${cy - ry * Math.sin(z)}`;
        const bogen = `A ${rx} ${ry} 0 ${Math.abs(w) > Math.PI ? 1 : 0} ${w > 0 ? 0 : 1} ${ort(a + w)}`;
        return s('path', { d: o.style === 'arc' ? `M ${ort(a)} ${bogen}` : `M ${cx} ${cy} L ${ort(a)} ${bogen} Z`, ...rand, fill: o.style === 'arc' ? 'none' : rand.fill });
      }
      const anker = o.anchor ?? 'center';
      const links = /w/.test(anker), rechts = /e$/.test(anker) && anker !== 'center';
      const oben = /^n/.test(anker), unten = /^s/.test(anker);
      if (t.art === 'image') {
        const [b, h] = o.masse ?? [0, 0];
        return s('image', { href: o.image, width: b, height: h, x: p[0] - (links ? 0 : rechts ? b : b / 2), y: p[1] - (oben ? 0 : unten ? h : h / 2) });
      }
      const text = s('text', { x: p[0], y: p[1], fill: farbe(o.fill) || 'black', 'text-anchor': links ? 'start' : rechts ? 'end' : 'middle', 'dominant-baseline': oben ? 'hanging' : unten ? 'auto' : 'central' });
      schrift(text, o.font);
      text.textContent = o.text ?? '';
      return text;
    }));
    const pfeil = document.createElementNS(SVG, 'defs');
    pfeil.innerHTML = '<marker id="tk-pfeil" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L8 4L0 8z" fill="context-stroke"/></marker>';
    svg.prepend(pfeil);
  }

  function aktualisieren(k, eltern) {
    let e = elemente.get(k.id);
    if (!e) elemente.set(k.id, (e = bauen(k, eltern)));
    e.k = k;
    e.eltern = eltern;
    const { el } = e;
    const o = k.opt;
    const st = el.style;
    st.background = farbe(o.background);
    st.color = farbe(o.foreground);
    schrift(el, o.font);
    if (o.borderwidth && (o.relief ?? 'flat') !== 'flat') st.border = `${o.borderwidth}px ${{ raised: 'outset', sunken: 'inset' }[o.relief] ?? o.relief}`;
    if ('disabled' in el) el.disabled = o.state === 'disabled';
    if (o.fokus && o.fokus !== e.fokus) { e.fokus = o.fokus; setTimeout(() => el.focus()); }
    const geaendert = e.wv !== k.wv;
    e.wv = k.wv;
    if (k.typ === 'label' || k.typ === 'button') {
      if (e.bild !== o.image) {
        e.bild = o.image;
        e.img = o.image ? Object.assign(new Image(), { src: o.image, style: 'display:block' }) : null;
      }
      if (e.img) el.replaceChildren(e.img, ...(o.compound ? [String(o.text ?? '')] : []));
      else if (el.textContent !== String(o.text ?? '')) el.textContent = o.text ?? '';
      if (o.width && !e.img) st.width = `${o.width}ch`;
      if (o.height && !e.img) st.minHeight = `${o.height * 1.35}em`;
      st.textAlign = { w: 'left', e: 'right' }[o.anchor] ?? o.justify ?? 'center';
      if (o.wraplength) st.maxWidth = px(o.wraplength);
    } else if (['entry', 'spinbox', 'combobox'].includes(k.typ)) {
      if (geaendert && el.value !== String(k.wert)) el.value = k.wert;
      st.width = `${(o.width ?? 20) + 2}ch`;
      if (o.show && k.typ === 'entry') el.type = 'password';
      if (k.typ === 'spinbox') Object.assign(el, { min: o.from_ ?? '', max: o.to ?? '', step: o.increment ?? 1 });
      e.liste?.replaceChildren(...(o.values ?? []).map(w => new Option(w, w)));
      if (e.liste && !e.liste.isConnected) wurzel.append(e.liste);
    } else if (k.typ === 'text') {
      if (geaendert && el.value !== k.wert) el.value = k.wert;
      Object.assign(el, { cols: o.width ?? 50, rows: o.height ?? 10 });
    } else if (k.typ === 'check' || k.typ === 'radio') {
      e.feld.checked = k.wert;
      e.feld.disabled = o.state === 'disabled';
      el.lastChild.textContent = o.text ?? '';
    } else if (k.typ === 'scale') {
      Object.assign(e.feld, { min: o.from_ ?? 0, max: o.to ?? 100, step: o.resolution ?? 1 });
      if (geaendert) { e.feld.value = k.wert; e.zahl.textContent = e.feld.value; }
      el.firstChild.textContent = o.label ?? '';
      const hoch = o.orient !== 'horizontal';
      e.feld.style.cssText = hoch ? `writing-mode:vertical-lr;height:${o.length ?? 100}px` : `width:${o.length ?? 100}px`;
    } else if (k.typ === 'listbox') {
      el.multiple = /multiple|extended/.test(o.selectmode ?? '');
      el.size = o.height ?? 10;
      if (geaendert) el.replaceChildren(...k.wert.eintraege.map((t, i) => new Option(t, i, false, k.wert.wahl.includes(i))));
    } else if (k.typ === 'canvas') {
      st.width = px(o.width ?? 378);
      st.height = px(o.height ?? 265);
      const stand = JSON.stringify(k.wert);
      if (stand !== e.stand) { e.stand = stand; malen(el, k.wert); }
    } else if (k.typ === 'progress') {
      el.max = o.maximum ?? 100;
      el.value = k.wert;
      if (o.length) st.width = px(o.length);
    } else {
      if (o.width) st.width = px(o.width);
      if (o.height) st.height = px(o.height);
      if (k.typ === 'labelframe') {
        e.kopf ??= document.createElement('legend');
        e.kopf.textContent = o.text ?? '';
        if (!e.kopf.isConnected) el.prepend(e.kopf);
      }
      anordnen(k, el, e);
    }
    return el;
  }

  // Kinder nach pack, grid oder place anordnen. Neu gehängt wird nur, wenn sich die Anordnung ändert.
  function anordnen(k, behaelter, merk) {
    const kinder = k.kinder.filter(c => c.lage);
    const els = kinder.map(c => aktualisieren(c, behaelter));
    const muster = JSON.stringify([kinder.map(c => [c.id, c.lage.art === 'place' ? 'place' : c.lage]), k.opt.spalten, k.opt.zeilen]);
    kinder.forEach((c, i) => {
      if (c.lage.art !== 'place') return;
      const l = c.lage;
      const an = l.anchor ?? 'nw';
      Object.assign(els[i].style, {
        position: 'absolute',
        left: `calc(${(l.relx ?? 0) * 100}% + ${l.x ?? 0}px)`, top: `calc(${(l.rely ?? 0) * 100}% + ${l.y ?? 0}px)`,
        width: l.width ? px(l.width) : l.relwidth ? `${l.relwidth * 100}%` : els[i].style.width,
        height: l.height ? px(l.height) : l.relheight ? `${l.relheight * 100}%` : els[i].style.height,
        transform: `translate(${an === 'center' || an === 'n' || an === 's' ? -50 : /e$/.test(an) ? -100 : 0}%, ${an === 'center' || an === 'w' || an === 'e' ? -50 : /^s/.test(an) ? -100 : 0}%)`
      });
    });
    if (merk.muster === muster) return;
    merk.muster = muster;
    [...behaelter.children].filter(c => c !== merk.kopf).forEach(c => c.remove());
    behaelter.append(...els.filter((_, i) => kinder[i].lage.art === 'place'));
    const raster = kinder.map((c, i) => [c.lage, els[i]]).filter(([l]) => l.art === 'grid');
    if (raster.length) {
      const g = document.createElement('div');
      g.className = 'grid';
      for (const [achse, wahl] of [['gridTemplateColumns', k.opt.spalten], ['gridTemplateRows', k.opt.zeilen]]) {
        if (!wahl) continue;
        const n = Math.max(...Object.keys(wahl).map(Number), ...raster.map(([l]) => (achse === 'gridTemplateRows' ? l.row : l.column))) + 1;
        g.style[achse] = Array.from({ length: n }, (_, i) => (wahl[i]?.[0] ? `minmax(${wahl[i][1] || 'auto'}${wahl[i][1] ? 'px' : ''}, ${wahl[i][0]}fr)` : wahl[i]?.[1] ? `minmax(${wahl[i][1]}px, auto)` : 'auto')).join(' ');
        if (Object.values(wahl).some(w => w[0])) g.style[achse === 'gridTemplateRows' ? 'alignContent' : 'justifyContent'] = 'stretch';
      }
      for (const [l, el] of raster) {
        const s = String(l.sticky ?? '');
        const lage = (a, b) => (s.includes(a) && s.includes(b) ? 'stretch' : s.includes(a) ? 'start' : s.includes(b) ? 'end' : 'center');
        const [xa, xb] = paar(l.padx), [ya, yb] = paar(l.pady);
        Object.assign(el.style, {
          gridRow: `${l.row + 1} / span ${l.rowspan}`, gridColumn: `${l.column + 1} / span ${l.columnspan}`,
          justifySelf: lage('w', 'e'), alignSelf: lage('n', 's'), margin: `${ya}px ${xb}px ${yb}px ${xa}px`
        });
        if (/e/.test(s) && /w/.test(s) && el.tagName !== 'svg') el.style.width = 'auto';
        g.append(el);
      }
      behaelter.append(g);
    }
    let hohl = behaelter;
    kinder.forEach((c, i) => {
      if (c.lage.art !== 'pack') return;
      const l = c.lage;
      const senkrecht = l.side === 'top' || l.side === 'bottom';
      const d = document.createElement('div');
      d.className = 'pack';
      d.style.flexDirection = { top: 'column', bottom: 'column-reverse', left: 'row', right: 'row-reverse' }[l.side];
      const [xa, xb] = paar(l.padx), [ya, yb] = paar(l.pady);
      const quer = l.fill === 'both' || l.fill === (senkrecht ? 'x' : 'y');
      const laengs = l.fill === 'both' || l.fill === (senkrecht ? 'y' : 'x');
      const st = els[i].style;
      st.margin = `${ya}px ${xb}px ${yb}px ${xa}px`;
      const an = l.anchor ?? '';
      st.alignSelf = quer ? 'stretch' : (senkrecht ? { w: 'flex-start', e: 'flex-end' }[an.slice(-1)] : { n: 'flex-start', s: 'flex-end' }[an[0]]) ?? 'center';
      if (quer) st[senkrecht ? 'width' : 'height'] = 'auto';
      if (l.expand && laengs) { st.flex = '1 1 0'; st[senkrecht ? 'minHeight' : 'minWidth'] = '0'; }
      d.append(els[i]);
      if (l.expand && !laengs) { const h = document.createElement('div'); h.style.cssText = 'flex:1;display:flex;align-items:center;justify-content:center'; h.append(els[i]); d.replaceChildren(h); }
      hohl.append(d);
      hohl = d;
    });
  }

  const wurzel = document.createElement('div');
  ziel.append(wurzel);

  function fensterZeigen(k) {
    let f = fenster.get(k.id);
    if (!f) {
      const rahmen = Object.assign(document.createElement('div'), { className: 'tkf', tabIndex: 0 });
      rahmen.dataset.lmSuppressShortcuts = 'true';
      const titel = Object.assign(document.createElement('div'), { className: 'titel' });
      const zu = Object.assign(document.createElement('button'), { textContent: '×', title: 'Schließen' });
      zu.addEventListener('click', () => senden({ art: 'zu', id: k.id }));
      titel.append(document.createElement('span'), zu);
      const inhalt = Object.assign(document.createElement('div'), { className: 'inhalt' });
      rahmen.append(titel, inhalt);
      wurzel.append(rahmen);
      f = { rahmen, titel, inhalt, k };
      fenster.set(k.id, f);
      binden(rahmen, () => f.k, () => inhalt);
      melder.observe(inhalt);
    }
    f.k = k;
    f.titel.firstChild.textContent = k.opt.titel ?? 'tk';
    f.inhalt.style.background = farbe(k.opt.background);
    if (k.opt.breite) Object.assign(f.inhalt.style, { width: px(k.opt.breite), height: px(k.opt.hoehe) });
    anordnen(k, f.inhalt, f);
    return f;
  }

  function zeichnen() {
    const baum = model.get('baum');
    const lebt = new Set();
    const sammeln = k => { lebt.add(k.id); k.kinder.forEach(sammeln); };
    if (baum.id) sammeln(baum);
    for (const [id, e] of elemente) if (!lebt.has(id)) { e.el.remove(); elemente.delete(id); }
    for (const [id, f] of fenster) if (!lebt.has(id)) { f.rahmen.remove(); fenster.delete(id); }
    if (!baum.id) return;
    const oben = k => { if (k.typ === 'tk' || k.typ === 'toplevel') fensterZeigen(k); k.kinder.forEach(oben); };
    oben(baum);
  }

  function konsole(text, klasse) {
    const f = fenster.values().next().value;
    const wohin = f?.rahmen ?? wurzel;
    let pre = wohin.querySelector(':scope > pre');
    if (!pre) wohin.append((pre = document.createElement('pre')));
    pre.append(Object.assign(document.createElement('span'), { className: klasse, textContent: text.endsWith('\n') ? text : `${text}\n` }));
    pre.scrollTop = pre.scrollHeight;
  }

  model.on('change:baum', zeichnen);
  model.on('msg:custom', n => {
    if (n.art === 'fertig') {
      unterwegs = false;
      if (wartend) { const w = wartend; wartend = null; unterwegs = true; senden(w); }
    } else if (n.art === 'ausgabe' && n.text) konsole(n.text, '');
    else if (n.art === 'fehler') konsole(n.text, 'fehler');
    else if (n.art === 'hinweis') {
      const h = Object.assign(document.createElement('div'), { className: 'hinweis' });
      const kasten = document.createElement('div');
      const ok = Object.assign(document.createElement('button'), { className: 'el button', textContent: 'OK' });
      ok.addEventListener('click', () => h.remove());
      kasten.append(Object.assign(document.createElement('strong'), { textContent: n.titel }), Object.assign(document.createElement('p'), { textContent: n.text }), ok);
      h.append(kasten);
      (fenster.values().next().value?.rahmen ?? wurzel).append(h);
      ok.focus();
    }
  });
  zeichnen();
  messen();
  return () => melder.disconnect();
}

export default { render };
