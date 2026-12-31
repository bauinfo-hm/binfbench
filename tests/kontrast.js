// Rechnet im Browser den Kontrast jedes sichtbaren Textes aus (WCAG AA: 4,5, bei großer Schrift 3).
// axe-core hält Texte in JupyterLab für verdeckt und meldet dort keine Kontrastfehler, deshalb diese eigene Rechnung.
window.kontrast = () => {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = s => { c.clearRect(0,0,1,1); c.fillStyle = '#000'; c.fillStyle = s; c.fillRect(0,0,1,1); const d=[...c.getImageData(0,0,1,1).data]; d[3]/=255; return d; };
  const lum = ([r,g,b]) => { const f=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}; return .2126*f(r)+.7152*f(g)+.0722*f(b); };
  const misch = (o,u) => [0,1,2].map(i=>o[i]*o[3]+u[i]*(1-o[3])).concat(1);
  const aus = {}; let n = 0;
  const lauf = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (lauf.nextNode()) {
    const t = lauf.currentNode, e = t.parentElement;
    if (!t.data.trim() || !e || e.closest('svg,script,style,[disabled],[aria-disabled=true],.lm-mod-disabled') || !e.checkVisibility({opacityProperty:true,visibilityProperty:true})) continue;
    const r = document.createRange(); r.selectNodeContents(t); const b = r.getBoundingClientRect();
    if (b.width < 2 || b.bottom < 0 || b.top > innerHeight || b.left > innerWidth) continue;
    const s = getComputedStyle(e); const kette = []; let op = 1;
    for (let x = e; x; x = x.parentElement) { const y = getComputedStyle(x); kette.push(rgba(y.backgroundColor)); op *= +y.opacity; if (kette.at(-1)[3] === 1) break; }
    let g = [255,255,255,1]; for (const k of kette.reverse()) g = misch(k, g);
    const f = rgba(s.color); f[3] *= op; const v = misch(f, g);
    const [h,d] = [lum(v),lum(g)].sort((a,b)=>b-a); const q = (h+.05)/(d+.05);
    const px = parseFloat(s.fontSize), gross = px >= 24 || (px >= 18.66 && +s.fontWeight >= 700); n++;
    if (q < (gross ? 3 : 4.5)) aus[`${e.tagName.toLowerCase()}.${(e.className?.baseVal ?? e.className).toString().slice(0,60)} < ${(e.parentElement?.className??'').toString().slice(0,50)} | ${s.color} auf ${g.slice(0,3).map(Math.round)}`] ??= `${q.toFixed(2)} „${t.data.trim().slice(0,30)}“`;
  }
  return { n, aus };
};
