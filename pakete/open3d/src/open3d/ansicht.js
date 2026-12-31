// Drehbare 3D-Ansicht mit WebGL2. Gezeichnet wird nur, wenn sich etwas ändert.
const STIL = `
.o3a { position:relative; border:1px solid var(--jp-border-color1,#d9d9d9); background:var(--jp-layout-color1,#fff); color:var(--jp-ui-font-color1,#161616); font:13px Arial,Helvetica,sans-serif; max-width:100%; display:flex; flex-direction:column }
.o3a .kopf { padding:6px 10px; border-bottom:1px solid var(--jp-border-color1,#d9d9d9); font-weight:600 }
.o3a .bild { position:relative; flex:1; min-height:0; overflow:hidden }
.o3a canvas { position:absolute; inset:0; width:100%; height:100%; touch-action:none; cursor:grab; outline:none }
.o3a canvas:active { cursor:grabbing }
.o3a canvas:focus-visible { box-shadow:inset 0 0 0 2px var(--jp-brand-color1,#0033cc) }
.o3a .knoepfe { position:absolute; top:8px; right:8px; display:flex; flex-wrap:wrap; justify-content:flex-end; gap:4px; max-width:75% }
.o3a button { font:inherit; padding:4px 9px; border:1px solid var(--binf-rand,#767676); background:var(--jp-layout-color1,#fff); color:inherit; cursor:pointer; border-radius:0 }
.o3a button:hover { background:var(--jp-layout-color2,#f4f4f4) }
.o3a button:focus-visible { outline:2px solid var(--jp-brand-color1,#0033cc); outline-offset:1px }
.o3a .fuss { display:flex; flex-wrap:wrap; gap:4px 20px; align-items:center; padding:6px 10px; border-top:1px solid var(--jp-border-color1,#d9d9d9) }
.o3a .fuss .hilfe { color:var(--jp-ui-font-color2,#595959); margin-left:auto }
.o3a .skala { display:inline-flex; align-items:center; gap:6px }
.o3a .skala i { width:90px; height:10px; background:linear-gradient(90deg,#440154,#3b528b,#21918c,#5ec962,#fde725) }
.o3a .marke { position:absolute; pointer-events:none; transform:translate(10px,-50%); background:#161616; color:#fff; padding:3px 7px; white-space:nowrap }
.o3a .marke::before { content:''; position:absolute; left:-14px; top:50%; width:7px; height:7px; margin-top:-5px; border:1px solid #161616; background:#fc5555; border-radius:50% }
.o3a .meldung { padding:16px }
.o3a:fullscreen { width:100% !important; height:100% !important; border:0 }
`;
const ECKE = `#version 300 es
in vec3 ort; in vec4 farbe; uniform mat4 m; uniform vec3 auge; uniform float punkt;
out vec3 f; out vec3 blick;
void main() { gl_Position = m * vec4(ort, 1.0); gl_PointSize = punkt; f = farbe.rgb; blick = ort - auge; }`;
const PIXEL = `#version 300 es
precision highp float; in vec3 f; in vec3 blick; uniform int art; out vec4 aus;
void main() {
  vec3 c = f;
  if (art == 0) { vec2 d = gl_PointCoord - 0.5; if (dot(d, d) > 0.25) discard; }
  if (art == 2) { vec3 n = normalize(cross(dFdx(blick), dFdy(blick))); c *= 0.35 + 0.65 * abs(dot(n, normalize(blick))); }
  aus = vec4(c, 1.0);
}`;
const zahl = (n, stellen = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
const plus = (a, b, s = 1) => a.map((v, i) => v + s * b[i]);
const punktprodukt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const FELD = Math.tan(Math.PI / 6); // halber Öffnungswinkel, 60 Grad wie bei Open3D

function render({ model, el }) {
  const huelle = document.createElement('div');
  huelle.className = 'o3a';
  huelle.innerHTML = `<style>${STIL}</style><div class="kopf" hidden></div><div class="bild"><canvas tabindex="0" role="img"></canvas>
    <div class="marke" hidden></div><div class="knoepfe"></div></div><div class="fuss"></div>`;
  el.append(huelle);
  const [kopf, bild, marke, leiste, fuss] = ['.kopf', '.bild', '.marke', '.knoepfe', '.fuss'].map(s => huelle.querySelector(s));
  let leinwand = huelle.querySelector('canvas');
  let gl = null, prog, orte, felder = [], geplant = 0, sichtbar = false;
  let puffer, punkt = 3, gewaehlt = null;
  let achse, seite, quer, kamera; // Drehachse und zwei Richtungen senkrecht dazu
  const szene = () => model.get('szene');

  const start = () => {
    const s = szene();
    achse = norm(s.oben ?? [0, 0, 1]);
    seite = norm(kreuz(Math.abs(achse[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0], achse)).map(v => -v); // vorn: -y bei z nach oben
    seite = achse[2] === 1 ? [0, -1, 0] : seite;
    quer = kreuz(achse, seite);
    const vorn = norm(s.vorn ?? plus(plus(achse.map(v => 0.5 * v), seite, 0.75), quer, 0.45));
    kamera = {
      ziel: s.ziel ? plus(s.ziel, s.mitte, -1) : [0, 0, 0],
      drehung: Math.atan2(punktprodukt(vorn, quer), punktprodukt(vorn, seite)),
      neigung: Math.asin(Math.max(-1, Math.min(1, punktprodukt(vorn, achse)))),
      abstand: ((s.zoom ?? 0.7) / 0.7) * ((Math.hypot(...s.groesse) / 2) || 1) / FELD * 0.85
    };
  };
  const richtungen = () => {
    const { drehung: d, neigung: n } = kamera;
    const flach = plus(seite.map(v => v * Math.cos(d)), quer, Math.sin(d));
    const zurueck = plus(flach.map(v => v * Math.cos(n)), achse, Math.sin(n));
    const rechts = plus(quer.map(v => v * Math.cos(d)), seite, -Math.sin(d));
    return { zurueck, rechts, hoch: kreuz(zurueck, rechts) };
  };
  const matrix = () => {
    const { zurueck: z, rechts: x, hoch: y } = richtungen();
    const auge = plus(kamera.ziel, z, kamera.abstand);
    const r = Math.hypot(...szene().groesse) || 1;
    const weit = Math.hypot(...auge) + r, nah = Math.max(kamera.abstand * 0.01, Math.hypot(...auge) - r);
    const b = bild.clientWidth || 1, h = bild.clientHeight || 1;
    const fy = 1 / (FELD * Math.min(1, b / h)), fx = fy * h / b;
    const a = (weit + nah) / (nah - weit), c = 2 * weit * nah / (nah - weit);
    const tx = -punktprodukt(x, auge), ty = -punktprodukt(y, auge), tz = -punktprodukt(z, auge);
    return { auge, m: new Float32Array([
      fx * x[0], fy * y[0], a * z[0], -z[0], fx * x[1], fy * y[1], a * z[1], -z[1],
      fx * x[2], fy * y[2], a * z[2], -z[2], fx * tx, fy * ty, a * tz + c, -tz]) };
  };
  const aufBild = (m, x, y, z) => {
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, w];
  };

  const zeichnen = () => {
    geplant = 0;
    if (!gl || gl.isContextLost()) return;
    const dpr = window.devicePixelRatio || 1;
    const b = Math.max(1, Math.round(bild.clientWidth * dpr)), h = Math.max(1, Math.round(bild.clientHeight * dpr));
    if (leinwand.width !== b || leinwand.height !== h) [leinwand.width, leinwand.height] = [b, h];
    gl.viewport(0, 0, b, h);
    gl.clearColor(...(szene().grund ?? [1, 1, 1]), 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const { m, auge } = matrix();
    gl.uniformMatrix4fv(orte.m, false, m);
    gl.uniform3fv(orte.auge, auge);
    gl.uniform1f(orte.punkt, punkt * dpr);
    for (const { art, anzahl, vao } of felder) {
      gl.uniform1i(orte.art, art);
      gl.bindVertexArray(vao);
      gl.drawArrays([gl.POINTS, gl.LINES, gl.TRIANGLES][art], 0, anzahl);
    }
    marke.hidden = !gewaehlt;
    if (gewaehlt) {
      const [x, y, w] = aufBild(m, ...gewaehlt);
      marke.hidden = w <= 0;
      marke.style.left = `${(x + 1) / 2 * bild.clientWidth}px`;
      marke.style.top = `${(1 - y) / 2 * bild.clientHeight}px`;
    }
  };
  const neu = () => { geplant ||= requestAnimationFrame(zeichnen); };

  const hochladen = () => {
    felder.forEach(f => { gl.deleteVertexArray(f.vao); f.puffer.forEach(p => gl.deleteBuffer(p)); });
    felder = szene().teile.map(t => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const lege = (ort, stelle, laenge, ...art) => {
        const p = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, p);
        gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(puffer, stelle, laenge), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(ort);
        gl.vertexAttribPointer(ort, ...art, 0, 0);
        return p;
      };
      const teile = [lege(0, t.ort, t.anzahl * 12, 3, gl.FLOAT, false), lege(1, t.farbe, t.anzahl * 4, 4, gl.UNSIGNED_BYTE, true)];
      return { art: ['punkte', 'linien', 'flaechen'].indexOf(t.art), anzahl: t.anzahl, vao, puffer: teile };
    });
  };
  const einschalten = () => {
    if (gl) return;
    gl = leinwand.getContext('webgl2', { antialias: true });
    if (!gl) {
      bild.innerHTML = '<div class="meldung">Dieser Browser zeigt keine 3D-Grafik (WebGL 2 fehlt oder ist abgeschaltet). Probier es mit einem aktuellen Firefox, Chrome oder Edge.</div>';
      return;
    }
    prog = gl.createProgram();
    for (const [art, text] of [[gl.VERTEX_SHADER, ECKE], [gl.FRAGMENT_SHADER, PIXEL]]) {
      const s = gl.createShader(art);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      gl.attachShader(prog, s);
    }
    gl.bindAttribLocation(prog, 0, 'ort');
    gl.bindAttribLocation(prog, 1, 'farbe');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    gl.enable(gl.DEPTH_TEST);
    orte = Object.fromEntries(['m', 'auge', 'punkt', 'art'].map(n => [n, gl.getUniformLocation(prog, n)]));
    felder = [];
    hochladen();
    neu();
  };
  // Browser erlauben nur etwa 16 aktive 3D-Bilder. Was aus dem Blick ist, gibt seines frei.
  const ausschalten = () => {
    if (!gl) return;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    gl = null;
    felder = [];
    const frisch = leinwand.cloneNode();
    leinwand.replaceWith(frisch);
    leinwand = frisch;
    bedienen();
  };

  // ---- Maus, Finger, Tastatur -----------------------------------------------
  const zoomen = f => {
    const r = Math.hypot(...szene().groesse) || 1;
    kamera.abstand = Math.max(r * 1e-3, Math.min(r * 20, kamera.abstand * f));
    neu();
  };
  const drehen = (dx, dy) => {
    kamera.drehung -= dx * 0.008;
    kamera.neigung = Math.max(-1.5707, Math.min(1.5707, kamera.neigung + dy * 0.008));
    neu();
  };
  const schieben = (dx, dy) => {
    const { rechts, hoch } = richtungen();
    const s = 2 * FELD * kamera.abstand / Math.min(bild.clientHeight, bild.clientWidth);
    kamera.ziel = plus(plus(kamera.ziel, rechts, -dx * s), hoch, dy * s);
    neu();
  };
  const antippen = e => {
    const r = leinwand.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top, { m } = matrix();
    let beste = null, tiefe = Infinity;
    for (const t of szene().teile) {
      if (t.art !== 'punkte') continue;
      const o = new Float32Array(puffer, t.ort, t.anzahl * 3);
      for (let i = 0; i < o.length; i += 3) {
        const [x, y, w] = aufBild(m, o[i], o[i + 1], o[i + 2]);
        const dx = (x + 1) / 2 * r.width - px, dy = (1 - y) / 2 * r.height - py;
        // Unter dem Mauszeiger zählt der vorderste Punkt.
        if (w > 0 && dx * dx + dy * dy < 36 && w < tiefe) [tiefe, beste] = [w, [o[i], o[i + 1], o[i + 2]]];
      }
    }
    gewaehlt = beste;
    if (beste) marke.textContent = ['x', 'y', 'z'].map((n, i) => `${n} = ${zahl(beste[i] + szene().mitte[i], 3)}`).join('   ');
    neu();
  };
  const finger = new Map();
  let weg = 0;
  const bedienen = () => {
    leinwand.setAttribute('aria-label', 'Drehbare 3D-Ansicht. Pfeiltasten drehen, Plus und Minus zoomen.');
    leinwand.addEventListener('contextmenu', e => e.preventDefault());
    leinwand.addEventListener('pointerdown', e => {
      leinwand.setPointerCapture(e.pointerId);
      leinwand.focus({ preventScroll: true });
      if (!finger.size) weg = 0;
      finger.set(e.pointerId, [e.clientX, e.clientY]);
    });
    leinwand.addEventListener('pointermove', e => {
      const alt = finger.get(e.pointerId);
      if (!alt) return;
      const dx = e.clientX - alt[0], dy = e.clientY - alt[1];
      weg += Math.abs(dx) + Math.abs(dy);
      if (finger.size === 2) {
        const andere = [...finger].find(([id]) => id !== e.pointerId)[1];
        const l = p => Math.hypot(p[0] - andere[0], p[1] - andere[1]) || 1;
        zoomen(l(alt) / l([e.clientX, e.clientY]));
        schieben(dx / 2, dy / 2);
      } else if (e.shiftKey || e.ctrlKey || e.buttons & 6) schieben(dx, dy);
      else drehen(dx, dy);
      finger.set(e.pointerId, [e.clientX, e.clientY]);
    });
    const los = e => {
      if (finger.delete(e.pointerId) && e.type === 'pointerup' && weg < 4 && e.button === 0) antippen(e);
    };
    leinwand.addEventListener('pointerup', los);
    leinwand.addEventListener('pointercancel', los);
    // Erst nach einem Klick ins Bild, sonst bleibt man beim Blättern im Notebook hängen.
    leinwand.addEventListener('wheel', e => {
      if (document.activeElement !== leinwand && !leinwand.matches(':focus')) return;
      e.preventDefault();
      e.stopPropagation();
      zoomen(Math.exp(Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 20 : 1))) * 0.003));
    }, { passive: false });
    leinwand.addEventListener('keydown', e => {
      const tun = {
        ArrowLeft: () => drehen(-15, 0), ArrowRight: () => drehen(15, 0), ArrowUp: () => drehen(0, -15), ArrowDown: () => drehen(0, 15),
        '+': () => zoomen(0.87), '-': () => zoomen(1.15)
      }[e.key];
      if (!tun) return;
      e.preventDefault();
      e.stopPropagation();
      tun();
    });
  };
  const knopf = (text, hilfe, tun) => {
    const k = document.createElement('button');
    k.type = 'button';
    k.textContent = text;
    k.title = hilfe;
    k.addEventListener('click', tun);
    leiste.append(k);
  };
  const blick = (drehung, neigung) => { start(); Object.assign(kamera, { drehung, neigung }); neu(); };
  knopf('Von oben', 'Blick von oben', () => blick(0, 1.5707));
  knopf('Von vorn', 'Ansicht von vorn', () => blick(0, 0));
  knopf('Zurücksetzen', 'Zurück zur Ansicht vom Anfang', () => { gewaehlt = null; start(); neu(); });
  knopf('−', 'Punkte kleiner', () => { punkt = Math.max(1, punkt - 1); neu(); });
  knopf('+', 'Punkte größer', () => { punkt = Math.min(20, punkt + 1); neu(); });
  if (document.fullscreenEnabled) {
    knopf('Vollbild', 'Ganzer Bildschirm, zurück mit Esc', () => (document.fullscreenElement ? document.exitFullscreen() : huelle.requestFullscreen()));
  }

  const beschriften = () => {
    const s = szene();
    kopf.hidden = !s.titel;
    kopf.textContent = s.titel ?? '';
    huelle.style.width = s.breite ? `${s.breite}px` : '';
    huelle.style.height = `${Math.min(s.hoch ?? 480, 900)}px`;
    fuss.replaceChildren();
    const text = (t, klasse) => { const e = document.createElement('span'); e.textContent = t; if (klasse) e.className = klasse; fuss.append(e); return e; };
    if (s.gesamt) {
      const da = s.teile.filter(t => t.art === 'punkte').reduce((n, t) => n + t.anzahl, 0);
      text(`${zahl(s.gesamt)} Punkte${da < s.gesamt ? `, davon ${zahl(da)} gezeichnet` : ''}`);
    }
    if (s.hoehe) {
      const e = text('', 'skala');
      e.append(`Farbe = Höhe z:  ${zahl(s.hoehe[0], 2)}`, document.createElement('i'), zahl(s.hoehe[1], 2));
    }
    text('Ziehen dreht, Umschalt + Ziehen verschiebt, Mausrad zoomt nach einem Klick, Klick auf einen Punkt zeigt seine Lage', 'hilfe');
  };
  const einlesen = () => {
    const d = model.get('daten');
    // Eigene Kopie, damit die Zahlen an einer passenden Speicherstelle beginnen.
    puffer = d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength);
  };
  const geaendert = () => {
    einlesen();
    punkt = szene().punkt ?? punkt;
    beschriften();
    if (gl) hochladen();
    neu();
  };
  const n = szene().teile.filter(t => t.art === 'punkte').reduce((a, t) => a + t.anzahl, 0);
  punkt = n > 200000 ? 2 : n > 5000 ? 3 : 5;
  start();
  bedienen();
  geaendert();
  model.on('change:daten', geaendert);
  const groesse = new ResizeObserver(neu);
  groesse.observe(bild);
  const blickfeld = new IntersectionObserver(e => {
    sichtbar = e.at(-1).isIntersecting;
    if (sichtbar) einschalten(); else ausschalten();
  }, { rootMargin: '200px' });
  blickfeld.observe(huelle);
  return () => {
    model.off('change:daten', geaendert);
    groesse.disconnect();
    blickfeld.disconnect();
    cancelAnimationFrame(geplant);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  };
}
export default { render };
