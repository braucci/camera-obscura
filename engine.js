"use strict";
/*
 * Camera Obscura — engine.js
 * Motore di sviluppo su canvas 2D. Riceve un'immagine e uno «stato»
 * (vedi Core.blank) e restituisce un canvas con la stampa finita.
 * Anteprima ed esportazione passano dalla stessa funzione render():
 * cambia soltanto il lato lungo richiesto.
 *
 *   sorgente → ritaglio → sviluppo (develop.js) → zone (zones.js) → livelli
 *   → finitura → cornice
 */
const Darkroom = (() => {
  const { clamp, smooth, luma, rng, hash } = Core;
  const { catalog, byId } = Looks;

  /* ------------------------------------------------------------------ */
  /* Superfici                                                           */
  /* ------------------------------------------------------------------ */
  function surface(w, h) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    return c;
  }
  const ctx = c => c.getContext("2d", { willReadFrequently: true });
  function copy(c) { const n = surface(c.width, c.height); ctx(n).drawImage(c, 0, 0); return n; }
  // Safari tiene in memoria i canvas finché non vengono ridotti: lo si fa a mano.
  function release(c) { c.width = 1; c.height = 1; }
  function mix(dst, src, opacity = 1, mode = "source-over") {
    const g = ctx(dst);
    g.save(); g.globalAlpha = clamp(opacity, 0, 1); g.globalCompositeOperation = mode;
    g.drawImage(src, 0, 0, dst.width, dst.height); g.restore();
  }
  /* Elabora i pixel a fasce: la memoria temporanea resta limitata anche
     quando si esporta alla dimensione originale. */
  function pixels(c, fn) {
    const g = ctx(c), w = c.width, h = c.height, rows = Math.max(1, Math.floor(240000 / w));
    for (let y = 0; y < h; y += rows) {
      const im = g.getImageData(0, y, w, Math.min(rows, h - y));
      fn(im.data, w, y); g.putImageData(im, 0, y);
    }
  }

  /* Sfocatura a media mobile separabile, ripetuta due volte (≈ gaussiana).
     Per i raggi ampi lavora su una copia ridotta: stesso risultato visivo,
     costo quasi costante. Non usa ctx.filter, assente su Safari. */
  function blur(c, radius) {
    if (radius < 0.15) return copy(c);
    const k = Math.min(1, 3.8 / radius), tmp = surface(c.width * k, c.height * k), g = ctx(tmp);
    g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, tmp.width, tmp.height);
    const w = tmp.width, h = tmp.height, img = g.getImageData(0, 0, w, h), a = img.data;
    const b = new Uint8ClampedArray(a.length), r = Math.max(1, Math.round(radius * k * 0.75));
    function pass(src, dst, horizontal) {
      const step = horizontal ? 4 : w * 4, len = horizontal ? w : h, lines = horizontal ? h : w;
      for (let line = 0; line < lines; line++) {
        const start = horizontal ? line * w * 4 : line * 4;
        for (let ch = 0; ch < 4; ch++) {
          const first = start + ch; let sum = 0;
          for (let j = -r; j <= r; j++) sum += src[first + clamp(j, 0, len - 1) * step];
          for (let pos = 0; pos < len; pos++) {
            dst[first + pos * step] = sum / (2 * r + 1);
            sum += src[first + Math.min(len - 1, pos + r + 1) * step] - src[first + Math.max(0, pos - r) * step];
          }
        }
      }
    }
    for (let i = 0; i < 2; i++) { pass(a, b, true); pass(b, a, false); }
    g.putImageData(img, 0, 0);
    const out = surface(c.width, c.height), og = ctx(out);
    og.imageSmoothingQuality = "high"; og.drawImage(tmp, 0, 0, c.width, c.height);
    release(tmp); return out;
  }

  /* ------------------------------------------------------------------ */
  /* Ritaglio                                                            */
  /* ------------------------------------------------------------------ */
  const sourceSize = img => [img.naturalWidth || img.width, img.naturalHeight || img.height];
  const layoutOf = (img, state, max = 0) => Core.layout(...sourceSize(img), state.crop, state.film.frame, max);

  function base(img, crop, w, h) {
    const out = surface(w, h), g = ctx(out); g.imageSmoothingQuality = "high";
    g.setTransform(...Core.matrix(...sourceSize(img), crop, w, h));
    g.drawImage(img, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Tono dei trattamenti storici                                        */
  /* ------------------------------------------------------------------ */
  function tone(c, id) {
    pixels(c, data => {
      for (let i = 0; i < data.length; i += 4) {
        let r = data[i], g = data[i + 1], b = data[i + 2];
        const y = luma(r, g, b), t = y / 255;
        if (id === "silver" || id === "street" || id === "moon") {
          const s = id === "street" ? 1.5 : 1.28;
          r = g = b = id === "moon"
            ? 255 * Math.pow(t, 0.83) + 11 * Math.sin(Math.PI * t) - 10 * (1 - Math.min(1, t * 5))
            : 255 * (t + (smooth(t) - t) * s);
        } else if (id === "amber") { const d = 1 - t; r = (r - 110) * 1.1 + 110 + 26 * t - 12 * d; g += 8 * d + 3 * t; b = (b - 110) * 0.96 + 110 + 13 * d - 30 * t; }
        else if (id === "red") { const mask = clamp((r - Math.max(g, b)) / 65, 0, 1); r = y + (r - y) * (0.55 + mask * 0.94); g = y + (g - y) * (0.54 + mask * 0.78) - 3; b = y + (b - y) * (0.6 + mask * 0.55) + 3; }
        else if (id === "blue") { r = r * 0.82 - 6 + 10 * t; g = g * 0.94 + 4; b = b * 1.07 + 14 * (1 - t); }
        else if (id === "baroque") { const delta = 36 * (smooth(t) - 0.68) - 15 * (1 - t); r = r * 1.07 + delta + 18 * t; g = g + delta + 4 * t; b = b * 0.89 + delta - 6 * t; }
        else if (id === "muted" || id === "paper") { const f = id === "paper" ? 0.69 : 0.7; r = (y + (r - y) * f) * 0.92 + 15; g = (y + (g - y) * f) * 0.9 + 15; b = (y + (b - y) * f) * 0.84 + 19; }
        data[i] = r; data[i + 1] = g; data[i + 2] = b;
      }
    });
  }

  /* Maschera di contrasto: differenza fra l'immagine e la sua copia sfocata.
     «radius» sceglie la grandezza dei dettagli, «floor» esclude le differenze
     più piccole (in livelli su 255), così grana e cieli non si induriscono. */
  function detail(c, amount, { moon = false, radius = 0.00115, floor = 0 } = {}) {
    const soft = blur(c, Math.max(c.width, c.height) * radius), sg = ctx(soft);
    pixels(c, (d, w, y) => {
      const a = sg.getImageData(0, y, w, d.length / (4 * w)).data;
      for (let i = 0; i < d.length; i += 4) {
        let gain = moon ? amount * Math.min(1, d[i] / 35) : amount;
        if (floor) gain *= smooth(clamp((Math.abs(luma(d[i] - a[i], d[i + 1] - a[i + 1], d[i + 2] - a[i + 2])) - floor * 0.5) / floor, 0, 1));
        for (let ch = 0; ch < 3; ch++) d[i + ch] += clamp((d[i + ch] - a[i + ch]) * gain, -18, 18);
      }
    });
    release(soft);
  }

  /* Riduzione del rumore. La luminosità conserva le differenze ampie (i
     contorni) e attenua quelle piccole; il colore, dove il disturbo si nota
     di più, viene preso da una copia più sfocata. */
  function denoise(c, amount) {
    const L = Math.max(c.width, c.height), near = blur(c, L * 0.0008 * (0.7 + amount)), wide = blur(c, L * 0.0026 * (0.5 + amount)), ng = ctx(near), wg = ctx(wide), th = (3 + 20 * amount) ** 2, hue = Math.min(1, amount * 1.5);
    pixels(c, (d, w, y) => {
      const rows = d.length / (4 * w), a = ng.getImageData(0, y, w, rows).data, b = wg.getImageData(0, y, w, rows).data;
      for (let i = 0; i < d.length; i += 4) {
        const Y = luma(d[i], d[i + 1], d[i + 2]), Ya = luma(a[i], a[i + 1], a[i + 2]), Yb = luma(b[i], b[i + 1], b[i + 2]), e = Y - Ya, out = Ya + e * (e * e / (e * e + th));
        for (let ch = 0; ch < 3; ch++) { const own = d[i + ch] - Y; d[i + ch] = out + own + (b[i + ch] - Yb - own) * hue; }
      }
    });
    release(near); release(wide);
  }

  /* Sviluppo (develop.js). Le mappe locali nascono da una copia di lato
     fisso: luci, ombre, chiarezza e foschia sono uguali in anteprima e in
     esportazione. */
  let mapped = { key: "", maps: null }; // le mappe dipendono solo da foto, esposizione e bilanciamento: gli altri cursori le riusano
  function develop(c, light, source = "") {
    const k = Develop.compile(light), key = source && source + "|" + [light.exposure, light.temp, light.tint, light.noise, k.local, k.fine, !!k.haze].join(); let m = null;
    if (k.maps && key && mapped.key === key) m = mapped.maps;
    else if (k.maps) { const small = reduced(c, Develop.MAP_SIDE); m = Develop.maps(ctx(small).getImageData(0, 0, small.width, small.height).data, small.width, small.height, k); release(small); if (key) mapped = { key, maps: m }; }
    pixels(c, (d, w, y) => Develop.run(d, w, c.height, y, k, m));
  }
  function adjust(c, m, source) {
    if (m.noise) denoise(c, m.noise / 100);
    if (Develop.active(m)) develop(c, m, source);
    if (m.sharp) detail(c, m.sharp / 42, { radius: 0.00115 * 2 ** ((m.sharpRadius - 50) / 28), floor: m.sharpMask * 0.09 });
    if (m.blur) { const soft = blur(c, Math.max(c.width, c.height) * m.blur * 0.00016); ctx(c).clearRect(0, 0, c.width, c.height); mix(c, soft); release(soft); }
  }

  function spot(g, x, y, r, color, alpha, inner = 0) {
    if (r < 0.1) return;
    const a = g.createRadialGradient(x, y, 0, x, y, r);
    a.addColorStop(0, "rgba(" + color + "," + alpha + ")");
    if (inner) a.addColorStop(inner, "rgba(" + color + "," + alpha * 0.74 + ")");
    a.addColorStop(1, "rgba(" + color + ",0)");
    g.fillStyle = a; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }

  function vignette(c, amount) {
    const g = ctx(c), w = c.width, h = c.height;
    g.save(); g.translate(w / 2, h / 2); g.scale(w, h);
    const v = g.createRadialGradient(0, 0, 0.19, 0, 0, 0.7);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0," + amount + ")");
    g.fillStyle = v; g.fillRect(-0.5, -0.5, 1, 1); g.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Resa della pellicola                                                */
  /* ------------------------------------------------------------------ */

  /* Grana. Una piastrella di rumore 512×512, generata dal seme, viene
     ripetuta e fusa in «overlay»: così la grana è massima nei mezzitoni e
     svanisce nei neri e nei bianchi puri, come sull'emulsione.
     La piastrella è scalata sul lato lungo dell'immagine: i granuli hanno
     la stessa dimensione relativa in anteprima e nel file esportato.
     Due ottave (granuli e addensamenti) evitano l'aspetto di rumore digitale.
     chroma = 0 grana monocromatica, 1 = tre strati di colore indipendenti. */
  const tiles = new Map();
  function noiseTile(seed, chroma) {
    const key = seed + "|" + chroma;
    if (tiles.has(key)) return tiles.get(key);
    if (tiles.size > 10) { tiles.forEach(release); tiles.clear(); }
    const n = 512, c = surface(n, n), g = ctx(c), im = g.createImageData(n, n), d = im.data, rand = rng(seed);
    for (let i = 0; i < d.length; i += 4) {
      // somma di due uniformi: distribuzione triangolare, più vicina a una gaussiana
      const l = (rand() + rand() - 1) * 112;
      for (let ch = 0; ch < 3; ch++) d[i + ch] = 128 + l * (1 - chroma) + (chroma ? (rand() + rand() - 1) * 112 * chroma : 0);
      d[i + 3] = 255;
    }
    g.putImageData(im, 0, 0); tiles.set(key, c); return c;
  }
  function grain(c, amount, size, chroma, seed) {
    if (amount <= 0) return;
    const g = ctx(c), w = c.width, h = c.height, s = size * Math.max(w, h) / 1800;
    // Sotto la scala 1 i granuli sono più piccoli di un pixel: si attenua
    // l'ampiezza come farebbe la riduzione dell'immagine a piena risoluzione.
    const a = Math.min(1, amount) * (s < 1 ? Math.max(0.45, s) : 1);
    for (const [scale, alpha, sd] of [[s, a, seed], [s * 2.6, a * 0.38, (seed ^ 0x9e3779b9) >>> 0]]) {
      g.save(); g.globalCompositeOperation = "overlay"; g.globalAlpha = alpha; g.imageSmoothingEnabled = true;
      g.scale(scale, scale); g.fillStyle = g.createPattern(noiseTile(sd, chroma), "repeat");
      g.fillRect(0, 0, w / scale + 1, h / scale + 1); g.restore();
    }
  }

  /* Grana densa. A differenza della precedente si somma alla luminosità con
     un'ampiezza che dipende dal tono (Core.GRAIN_PROFILE) e non si annulla
     nel nero. I granuli sono ampi circa 1,35 pixel su un lato lungo di
     1437 px, quasi privi di colore. «amount» 1 vale σ ≈ 12 livelli su 255. */
  function denseGrain(c, amount, size, seed, mono = false) {
    if (amount <= 0) return;
    const w = c.width, s = 1.35 * size * Math.max(w, c.height) / 1437, P = Core.GRAIN_PROFILE;
    const k = amount * 0.42 * (s < 1 ? Math.max(0.45, s) : 1), tile = noiseTile(seed, mono ? 0 : 0.17);
    let layer = null, g = null;
    pixels(c, (d, width, y) => {
      const rows = d.length / (4 * width);
      if (!layer) { layer = surface(width, rows); g = ctx(layer); g.imageSmoothingEnabled = true; g.fillStyle = g.createPattern(tile, "repeat"); }
      g.setTransform(s, 0, 0, s, 0, -y); g.fillRect(0, y / s, width / s + 1, rows / s + 1);
      const n = g.getImageData(0, 0, width, rows).data;
      for (let i = 0; i < d.length; i += 4) {
        const a = k * P[(luma(d[i], d[i + 1], d[i + 2]) + 0.5) | 0];
        d[i] += (n[i] - 128) * a; d[i + 1] += (n[i + 1] - 128) * a; d[i + 2] += (n[i + 2] - 128) * a;
      }
    });
    if (layer) release(layer);
  }

  /* Bagliore delle alte luci. Con «color» è l'alonatura: la luce che
     attraversa l'emulsione, rimbalza sul dorso e torna arrossata attorno
     alle sorgenti. Senza colore è la diffusione di un filtro morbido. */
  function glow(c, { amount, threshold, radius, color = null }) {
    if (amount <= 0) return;
    const w = c.width, h = c.height, k = Math.min(1, 520 / Math.max(w, h));
    const small = surface(w * k, h * k), sg = ctx(small);
    sg.imageSmoothingQuality = "high"; sg.drawImage(c, 0, 0, small.width, small.height);
    const im = sg.getImageData(0, 0, small.width, small.height), d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      let v = clamp((luma(d[i], d[i + 1], d[i + 2]) - threshold) / (255 - threshold), 0, 1); v *= v;
      if (color) { d[i] = color[0] * v; d[i + 1] = color[1] * v; d[i + 2] = color[2] * v; }
      else { d[i] *= v; d[i + 1] *= v; d[i + 2] *= v; }
    }
    sg.putImageData(im, 0, 0);
    const halo = blur(small, radius * Math.max(small.width, small.height));
    mix(c, halo, amount, "screen"); release(small); release(halo);
  }

  function soften(c, amount) {
    const soft = blur(c, Math.max(c.width, c.height) * 0.006);
    mix(c, soft, amount); release(soft);
  }

  // Obiettivo semplice: nitido al centro, sempre più impastato verso i bordi.
  function edgeBlur(c, amount) {
    const w = c.width, h = c.height, u = Math.min(w, h), soft = blur(c, Math.max(w, h) * 0.009 * amount), s = ctx(soft);
    s.save(); s.globalCompositeOperation = "destination-out";
    const m = s.createRadialGradient(w / 2, h / 2, u * 0.22, w / 2, h / 2, Math.hypot(w, h) * 0.5);
    m.addColorStop(0, "rgba(0,0,0,1)"); m.addColorStop(1, "rgba(0,0,0,0)");
    s.fillStyle = m; s.fillRect(0, 0, w, h); s.restore();
    mix(c, soft); release(soft);
  }

  /* Aberrazione cromatica laterale: i tre canali vengono ingranditi in
     misura diversa e ricomposti per somma. Tutto con operazioni di fusione
     del canvas, senza cicli sui pixel. */
  function fringe(c, amount) {
    const w = c.width, h = c.height, src = copy(c), tmp = surface(w, h), t = ctx(tmp), g = ctx(c), k = 0.0032 * amount;
    g.save(); g.fillStyle = "#000"; g.fillRect(0, 0, w, h); g.globalCompositeOperation = "lighter";
    for (const [s, channel] of [[1 + 2 * k, "#f00"], [1 + k, "#0f0"], [1, "#00f"]]) {
      t.globalCompositeOperation = "source-over"; t.setTransform(s, 0, 0, s, w / 2 * (1 - s), h / 2 * (1 - s));
      t.drawImage(src, 0, 0); t.setTransform(1, 0, 0, 1, 0, 0);
      t.globalCompositeOperation = "multiply"; t.fillStyle = channel; t.fillRect(0, 0, w, h);
      g.drawImage(tmp, 0, 0);
    }
    g.restore(); release(src); release(tmp);
  }

  // Velo chimico irregolare delle pellicole scadute: chiazze ampie e leggere.
  function mottle(c, amount, color, pick) {
    const g = ctx(c), w = c.width, h = c.height, u = Math.min(w, h);
    g.save(); g.globalCompositeOperation = "screen";
    for (let n = 0; n < 7; n++) spot(g, pick() * w, pick() * h, u * (0.3 + 0.6 * pick()), color || "180,170,150", (0.05 + 0.13 * pick()) * amount);
    g.globalCompositeOperation = "multiply";
    for (let n = 0; n < 3; n++) spot(g, pick() * w, pick() * h, u * (0.2 + 0.4 * pick()), "120,104,82", (0.1 + 0.16 * pick()) * amount);
    g.restore();
  }

  // Infiltrazioni dal dorso: da una a tre lingue calde che entrano dai bordi.
  function leak(c, amount, pick) {
    const g = ctx(c), w = c.width, h = c.height, L = Math.max(w, h);
    const colors = ["255,96,40", "255,150,50", "255,64,58", "255,196,104"], count = 1 + Math.floor(pick() * 2.99);
    g.save(); g.globalCompositeOperation = "screen";
    for (let n = 0; n < count; n++) {
      const side = Math.floor(pick() * 3.99), pos = pick(), r = L * (0.22 + 0.4 * pick()), stretch = 1.3 + 1.2 * pick();
      const color = colors[Math.floor(pick() * 3.99)], alpha = (0.5 + 0.4 * pick()) * amount, vertical = side < 2;
      const x = vertical ? (side ? w : 0) : pos * w, y = vertical ? pos * h : (side === 3 ? h : 0);
      g.save(); g.translate(x, y); g.scale(vertical ? 1 : stretch, vertical ? stretch : 1);
      // Passata coprente leggera: tinge anche le zone già chiare, dove «screen» non si vedrebbe.
      g.globalCompositeOperation = "source-over"; spot(g, 0, 0, r, color, alpha * 0.4, 0.3);
      g.globalCompositeOperation = "screen"; spot(g, 0, 0, r, color, alpha, 0.3); spot(g, 0, 0, r * 0.4, "255,226,170", alpha * 0.6);
      g.restore();
    }
    g.restore();
  }

  // Polvere (chiara, come sulle stampe da negativo), peli e righe di trascinamento.
  function dust(c, amount, pick) {
    const g = ctx(c), w = c.width, h = c.height, L = Math.max(w, h);
    g.save(); g.lineCap = "round";
    for (let n = Math.round(110 * amount); n > 0; n--) {
      const r = L * (0.0004 + 0.0022 * Math.pow(pick(), 4)), light = pick() > 0.18, a = 0.35 + 0.5 * pick();
      g.fillStyle = light ? "rgba(246,241,230," + a + ")" : "rgba(14,12,10," + a + ")";
      g.beginPath(); g.ellipse(pick() * w, pick() * h, r, r * (0.45 + pick()), pick() * Math.PI, 0, Math.PI * 2); g.fill();
    }
    g.lineWidth = Math.max(0.6, L * 0.0006);
    for (let n = Math.round(6 * amount); n > 0; n--) {
      const x = pick() * w, y = pick() * h, len = L * (0.012 + 0.035 * pick()), a = pick() * Math.PI * 2, bend = (pick() - 0.5) * len * 1.4;
      g.strokeStyle = "rgba(244,238,226," + (0.3 + 0.35 * pick()) + ")"; g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * len / 2 - Math.sin(a) * bend, y + Math.sin(a) * len / 2 + Math.cos(a) * bend, x + Math.cos(a) * len, y + Math.sin(a) * len);
      g.stroke();
    }
    g.lineWidth = Math.max(0.6, L * 0.00045);
    for (let n = Math.round(3 * amount); n > 0; n--) {
      const x = pick() * w, y0 = pick() * h * 0.5, len = h * (0.3 + 0.7 * pick());
      g.strokeStyle = "rgba(242,236,224," + (0.1 + 0.22 * pick()) + ")"; g.beginPath(); g.moveTo(x, y0);
      for (let k = 1; k <= 4; k++) g.lineTo(x + (pick() - 0.5) * L * 0.0016, y0 + len * k / 4);
      g.stroke();
    }
    g.restore();
  }

  // Neri sollevati e bianchi trattenuti, come su una stampa schiarita dal tempo.
  function fade(c, amount) {
    const lut = new Uint8ClampedArray(256);
    for (let i = 0; i < 256; i++) lut[i] = amount * 44 + i * (1 - amount * 0.24);
    pixels(c, d => { for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; } });
  }

  /* ------------------------------------------------------------------ */
  /* Stampa in caratteri                                                 */
  /* ------------------------------------------------------------------ */
  function ascii(c, s) {
    const w = c.width, h = c.height, cols = Math.min(s.cols, Math.max(1, Math.floor(w / 2))), cw = w / cols, ch = cw * 1.52, rows = Math.ceil(h / ch);
    const small = surface(cols, rows), sg = ctx(small); sg.imageSmoothingQuality = "high"; sg.drawImage(c, 0, 0, cols, rows);
    const d = sg.getImageData(0, 0, cols, rows).data, g = ctx(c);
    const glyphs = { classic: " .:;=+*x#%@@", fine: " .,'-:;i!+coO8MW@", binary: " 001010111" }[s.set];
    const palettes = { mono: [224, 228, 228], amber: [255, 179, 93], green: [133, 237, 157] };
    g.fillStyle = s.light ? "#f5efe7" : "#090a12"; g.fillRect(0, 0, w, h);
    g.font = "600 " + (ch * 1.02) + "px monospace"; g.textAlign = "center"; g.textBaseline = "middle";
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 4, v = luma(d[i], d[i + 1], d[i + 2]) / 255, k = s.light ? 1 - v : v;
      const symbol = glyphs[Math.round(Math.pow(k, 0.66) * (glyphs.length - 1))];
      if (symbol === " ") continue;
      const rgb = s.palette === "color"
        ? [0, 1, 2].map(j => Math.round(s.light ? d[i + j] * 0.76 : clamp(d[i + j] * 1.3 + 18)))
        : palettes[s.palette].map(p => Math.round(s.light ? p * 0.37 : p * (0.48 + 0.52 * v)));
      g.fillStyle = "rgb(" + rgb.join(",") + ")"; g.fillText(symbol, (x + 0.5) * cw, (y + 0.5) * ch, cw);
    }
    release(small);
  }

  /* ------------------------------------------------------------------ */
  /* Effetti ottici a disposizione variabile                             */
  /* ------------------------------------------------------------------ */

  /* Ogni effetto ha una disposizione di riferimento (seme fisso) e una
     casuale (seme del livello). «Variabilità» sposta ogni estrazione dalla
     prima verso la seconda: a zero l'effetto è sempre uguale a sé stesso. */
  function picker(def, l) {
    const ref = rng(89271 + (def.ref !== undefined ? def.ref : 100 + hash(def.id) % 5000) * 991), jitter = rng(l.seed);
    const v = (l.variation === undefined ? 70 : l.variation) / 100;
    return () => { const a = ref(), b = jitter(); return (a + (((b - a + 1.5) % 1) - 0.5) * v + 1) % 1; };
  }

  /* ---------- Mosso ---------- */
  /* Media di 2ⁿ copie disposte lungo una traiettoria, ottenuta con n sole
     fusioni al 50 %: ogni passaggio dimezza lo spostamento del precedente.
     «place(g, f)» porta il disegno alla frazione f della traiettoria.
     Con layer = true l'immagine è trasparente e la media comprende l'alfa. */
  function trail(c, length, place, layer = false) {
    const steps = Math.max(1, Math.min(8, Math.ceil(Math.log2(Math.max(2, length / 1.4)))));
    const draw = (dst, src, f, alpha, mode) => { const g = ctx(dst); g.save(); g.globalAlpha = alpha; g.globalCompositeOperation = mode; place(g, f); g.drawImage(src, 0, 0); g.restore(); };
    let cur = layer ? surface(c.width, c.height) : copy(c);
    draw(cur, c, -0.5, 1, "source-over");
    for (let n = 1; n <= steps; n++) {
      const next = layer ? surface(c.width, c.height) : copy(cur);
      if (layer) draw(next, cur, 0, 0.5, "source-over");
      draw(next, cur, 1 / 2 ** n, 0.5, layer ? "lighter" : "source-over");
      release(cur); cur = next;
    }
    return cur;
  }
  // Prima di muovere la foto la si prolunga a specchio, così i bordi non lasciano strisce ferme.
  function smear(c, dx, dy, layer = false) {
    const move = (g, f) => g.translate(dx * f, dy * f), length = Math.hypot(dx, dy);
    if (layer) return trail(c, length, move, true);
    const w = c.width, h = c.height, px = Math.ceil(Math.abs(dx) / 2) + 1, py = Math.ceil(Math.abs(dy) / 2) + 1, wide = surface(w + 2 * px, h + 2 * py), g = ctx(wide);
    for (const [ox, sx] of [[0, 1], [0, -1], [2 * w, -1]]) for (const [oy, sy] of [[0, 1], [0, -1], [2 * h, -1]]) { g.setTransform(sx, 0, 0, sy, px + ox, py + oy); g.drawImage(c, 0, 0); }
    const moved = trail(wide, length, move), out = surface(w, h); release(wide);
    ctx(out).drawImage(moved, -px, -py); release(moved); return out;
  }
  const spin = (c, x, y, angle) => trail(c, Math.abs(angle) * Math.hypot(c.width, c.height) * 0.6, (g, f) => { g.translate(x, y); g.rotate(angle * f); g.translate(-x, -y); });

  /* Dove guarda l'occhio: zona con più contrasto e colore, con preferenza per
     il centro. È una media pesata, quindi varia con continuità e coincide in
     anteprima e in esportazione. Restituisce frazioni di larghezza e altezza. */
  function focusPoint(c) {
    const n = 36, small = surface(n, n), g = ctx(small); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data, y = new Float32Array(n * n), e = new Float32Array(n * n), m = [0, 0, 0]; release(small);
    for (let i = 0; i < n * n; i++) { y[i] = luma(d[4 * i], d[4 * i + 1], d[4 * i + 2]); for (let k = 0; k < 3; k++) m[k] += d[4 * i + k] / (n * n); }
    for (let r = 1; r < n - 1; r++) for (let q = 1; q < n - 1; q++) {
      const i = r * n + q;
      e[i] = Math.abs(y[i + 1] - y[i - 1]) + Math.abs(y[i + n] - y[i - n]) + 0.35 * Math.hypot(d[4 * i] - m[0], d[4 * i + 1] - m[1], d[4 * i + 2] - m[2]);
    }
    let sum = 0, sx = 0, sy = 0, peak = 1e-6; const z = new Float32Array(n * n);
    for (let r = 3; r < n - 3; r++) for (let q = 3; q < n - 3; q++) {
      let v = 0; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) v += e[(r + a) * n + q + b];
      const u = (q + 0.5) / n - 0.5, t = (r + 0.5) / n - 0.5; z[r * n + q] = v * Math.exp(-(u * u + t * t) / 0.16); peak = Math.max(peak, z[r * n + q]);
    }
    for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) { const v = Math.pow(z[r * n + q] / peak, 9); sum += v; sx += v * (q + 0.5); sy += v * (r + 0.5); }
    return sum ? [Math.min(0.8, Math.max(0.2, sx / sum / n)), Math.min(0.8, Math.max(0.2, sy / sum / n))] : [0.5, 0.5];
  }
  /* Sorgente di luce più intensa della scena. La copia di lato fisso viene
     mediata a mano su una griglia 32 × 32: così il punto scelto è lo stesso
     in anteprima e nel file a piena risoluzione. */
  function brightPoint(c) {
    const n = 32, q = 8, m = n * q, half = reduced(c, 640), small = surface(m, m), g = ctx(small); g.imageSmoothingQuality = "high"; g.drawImage(half, 0, 0, m, m); release(half);
    const d = g.getImageData(0, 0, m, m).data, cell = new Float32Array(n * n), y = new Float32Array(n * n); release(small);
    for (let i = 0; i < m * m; i++) { const j = 4 * i; cell[((i / m | 0) / q | 0) * n + ((i % m) / q | 0)] += (luma(d[j], d[j + 1], d[j + 2]) + 0.25 * Math.max(0, d[j] - d[j + 2])) / (q * q); }
    let peak = 1, sum = 0, sx = 0, sy = 0;
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) { // un po' di contesto: conta la sorgente estesa, non il singolo riflesso
      let t = 0, w = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (cell[(r + a) * n + k + b] !== undefined && k + b >= 0 && k + b < n) { const f = a || b ? 0.5 : 2; t += f * cell[(r + a) * n + k + b]; w += f; }
      y[r * n + k] = t / w; peak = Math.max(peak, t / w);
    }
    for (let i = 0; i < n * n; i++) { const v = Math.pow(y[i] / peak, 40); sum += v; sx += v * (i % n + 0.5); sy += v * (Math.floor(i / n) + 0.5); }
    return [clamp(sx / sum / n, 0.06, 0.94), clamp(sy / sum / n, 0.06, 0.94)];
  }
  const brightness = c => { const s = surface(8, 8), g = ctx(s); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, 8, 8); const d = g.getImageData(0, 0, 8, 8).data; release(s); let t = 0; for (let i = 0; i < 256; i += 4) t += luma(d[i], d[i + 1], d[i + 2]) / 16320; return t; };
  // Cancella con una sfumatura ellittica: serve a lasciare libero il soggetto.
  function clearSpot(c, x, y, rx, ry, inner, alpha = 1) {
    const g = ctx(c); g.save(); g.globalCompositeOperation = "destination-out"; g.translate(x, y); g.scale(rx, ry);
    const m = g.createRadialGradient(0, 0, inner, 0, 0, 1); m.addColorStop(0, "rgba(0,0,0," + alpha + ")"); m.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = m; g.fillRect(-1, -1, 2, 2); g.restore();
  }

  /* ---------- Forme in primo piano ---------- */
  /* Sagoma d'uccello ad ali aperte, vista dall'alto, lunga circa 1,3 e rivolta
     verso +x. a e b sono le aperture delle due ali, sweep quanto arretrano.
     Le punte delle remiganti (terzo valore 1) restano vive, il resto è curvo. */
  const WING = [[.2, .05], [.27, .17], [.25, .36], [.17, .62], [.04, .87], [-.1, 1.02, 1], [-.04, .85, 1], [-.21, .94, 1], [-.08, .75, 1], [-.28, .8, 1], [-.11, .64, 1], [-.3, .64, 1], [-.12, .52, 1], [-.25, .47], [-.17, .36], [-.21, .24], [-.17, .13], [-.15, .05]];
  const TAIL = [[-.32, .035], [-.52, .13, 1], [-.5, .07, 1], [-.61, .08, 1], [-.56, .03, 1], [-.64, 0, 1]];
  function birdPath(g, a, b, sweep) {
    const side = (s, span) => [[.46, .036], [.32, .026], ...WING.map(([x, y, tip]) => [x - sweep * y * y, y * span, tip]), ...TAIL].map(([x, y, tip]) => [x, y * s, tip]);
    const pts = [[.74, 0, 1], [.54, .02], ...side(1, a), ...side(-1, b).reverse(), [.54, -.02]], n = pts.length;
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i <= n; i++) {
      const p = pts[i % n], q = pts[(i + 1) % n];
      if (p[2]) g.lineTo(p[0], p[1]); else if (q[2]) g.quadraticCurveTo(p[0], p[1], q[0], q[1]); else g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    g.closePath();
  }
  // Tono scuro della scena, per tingere le forme come se fossero sotto la stessa luce.
  function darkTone(c) {
    const s = surface(12, 12), g = ctx(s); g.drawImage(c, 0, 0, 12, 12); const d = g.getImageData(0, 0, 12, 12).data; release(s);
    const px = []; for (let i = 0; i < d.length; i += 4) px.push([luma(d[i], d[i + 1], d[i + 2]), d[i], d[i + 1], d[i + 2]]);
    px.sort((p, q) => p[0] - q[0]); const m = [0, 0, 0]; for (const p of px.slice(0, 30)) for (let k = 0; k < 3; k++) m[k] += p[k + 1] / 30;
    const y = Math.max(1, luma(...m)), k = Math.min(1, 17 / y); return m.map((v, i) => Math.round(v * k * 0.7 + [7, 8, 9][i]));
  }
  /* Fogli trasparenti su cui disegnare le forme. Bastano piccoli, perché saranno
     sfocati; hanno un margine del 20 % attorno al fotogramma, così il mosso e
     la sfocatura non tagliano le forme sul bordo. */
  function sheetFor(c, max) {
    const k = Math.min(1, max / Math.max(c.width, c.height)), W = c.width * k, H = c.height * k, m = Math.ceil(Math.max(W, H) * 0.2);
    const s = surface(W + 2 * m, H + 2 * m), t = ctx(s); t.setTransform(1, 0, 0, 1, m, m); return { s, t, W, H, m };
  }
  function lay(c, sheet, at, radius, alpha = 1, mode = "source-over") {
    const soft = blur(sheet, radius * Math.max(at.W, at.H)), g = ctx(c); g.save(); g.globalAlpha = alpha; g.globalCompositeOperation = mode; g.imageSmoothingQuality = "high";
    g.drawImage(soft, at.m, at.m, at.W, at.H, 0, 0, c.width, c.height); g.restore(); release(soft); release(sheet);
  }

  // Penna o stelo: una fascia ricurva che si assottiglia verso la punta.
  function plume(g, x0, y0, angle, len, width, bend) {
    g.save(); g.translate(x0, y0); g.rotate(angle); g.beginPath(); g.moveTo(0, -width / 2);
    g.bezierCurveTo(len * 0.35, -width * 0.75 + bend * 0.5, len * 0.7, -width * 0.35 + bend, len, bend);
    g.bezierCurveTo(len * 0.7, width * 0.3 + bend, len * 0.35, width * 0.65 + bend * 0.5, 0, width / 2); g.closePath(); g.fill(); g.restore();
  }

  // Il mosso ampio cancella comunque i dettagli minuti: sui file grandi si calcola su una copia ridotta.
  function reduced(c, max) { const k = Math.min(1, max / Math.max(c.width, c.height)), s = surface(c.width * k, c.height * k), g = ctx(s); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, s.width, s.height); return s; }

  /* Soggetto e luce più forte si cercano sulla foto ritagliata ma non ancora
     sviluppata: ritoccando i toni o cambiando pellicola la composizione degli
     effetti non si sposta. Nei provini, senza ancora, si usa l'immagine stessa. */
  let anchor = null, anchored = { key: "", points: null };
  function anchorsFor(img, crop, aim = {}) {
    if (!serials.has(img)) serials.set(img, nextSerial++);
    const key = serials.get(img) + "|" + JSON.stringify(crop);
    if (anchored.key !== key) { const p = Core.layout(...sourceSize(img), crop, "none", 640), c = base(img, crop, p.iw, p.ih); anchored = { key, points: { focus: focusPoint(c), bright: brightPoint(c) } }; release(c); }
    const [sw, sh] = sourceSize(img), p = Core.layout(sw, sh, crop, "none", 640), m = Core.matrix(sw, sh, crop, p.iw, p.ih), given = {};
    for (const k of ["focus", "bright"]) if (aim[k]) { const [x, y] = Core.project(m, aim[k][0] * sw, aim[k][1] * sh); given[k] = [clamp(x / p.iw, 0.03, 0.97), clamp(y / p.ih, 0.03, 0.97)]; } // il punto indicato prevale sulla stima
    return { ...anchored.points, ...given, given };
  }

  function dream(c, def, l) {
    const id = def.id, g = ctx(c), w = c.width, h = c.height, L = Math.max(w, h), u = Math.min(w, h), pick = picker(def, l), [fx, fy] = anchor ? anchor.focus : focusPoint(c), X = fx * w, Y = fy * h;
    if (id === "chase") {
      const angle = (pick() - 0.5) * 0.62, len = L * (0.05 + 0.05 * pick()), calm = reduced(c, 3200), z = calm.width / w, moved = smear(calm, Math.cos(angle) * len * z, Math.sin(angle) * len * z); release(calm);
      const shake = smear(c, Math.cos(angle) * len * 0.09, Math.sin(angle) * len * 0.09); // neanche il soggetto è del tutto fermo
      clearSpot(moved, (X + (pick() - 0.5) * u * 0.12) * z, (Y + (pick() - 0.5) * u * 0.12) * z, u * (0.36 + 0.12 * pick()) * z, u * (0.42 + 0.14 * pick()) * z, 0.28, 0.94);
      mix(c, shake); mix(c, moved); release(shake); release(moved);
    } else if (id === "wingbeat") {
      const calm = reduced(c, 3200), z = calm.width / w, moved = spin(calm, (X + (pick() - 0.5) * u * 0.2) * z, (Y + (pick() - 0.5) * u * 0.2) * z, (pick() > 0.5 ? 1 : -1) * (0.12 + 0.12 * pick()));
      release(calm); clearSpot(moved, X * z, Y * z, u * 0.3 * z, u * 0.3 * z, 0.1, 0.55); mix(c, moved); release(moved);
    } else if (id === "wings") {
      const tone = darkTone(c), at = sheetFor(c, 620), { s, t, W, H, m } = at, U = Math.min(W, H), lean = -0.8 + 0.75 * pick(), count = 2 + Math.floor(pick() * 2.99);
      for (let n = 0; n < count; n++) {
        const right = (n + (pick() > 0.5 ? 1 : 0)) % 2, y = H * ((n + 0.1 + 0.8 * pick()) / count), a = lean + (pick() - 0.5) * 0.6, warm = pick() * 9, reach = Math.hypot(W, H) * (0.4 + 0.34 * pick()), bend = (pick() - 0.5) * U * 0.5;
        t.fillStyle = "rgba(" + [tone[0] + warm, tone[1] + warm * 0.4, tone[2]].map(Math.round).join(",") + "," + (0.8 + 0.17 * pick()) + ")";
        for (let f = 0, feathers = 3 + Math.floor(pick() * 2.99); f < feathers; f++) // un ventaglio di penne che si apre dal bordo
          plume(t, right ? W * 1.15 : -W * 0.15, y + f * U * 0.05, (right ? Math.PI : 0) + a + (right ? -1 : 1) * f * 0.13, reach * (1 - f * 0.1 + 0.14 * pick()), U * (0.1 + 0.1 * pick()), bend);
      }
      const len = Math.max(W, H) * (0.05 + 0.05 * pick()), moved = smear(s, Math.cos(lean) * len, Math.sin(lean) * len, true); release(s);
      clearSpot(moved, m + fx * W, m + fy * H, U * 0.4, U * 0.44, 0.06, 0.98); lay(c, moved, at, 0.016);
    } else if (id === "reeds") {
      const at = sheetFor(c, 620), { s, t, W, H, m } = at, U = Math.min(W, H), colors = ["52,28,20", "40,50,34", "96,62,36", "66,60,58", "26,34,30"], count = 3 + Math.floor(pick() * 2.99), lean = (pick() - 0.5) * 0.5;
      for (let n = 0; n < count; n++) {
        const x = W * ((n + 0.1 + 0.8 * pick()) / count), a = lean + (pick() - 0.5) * 0.22, wide = U * (0.035 + 0.06 * pick()), from = pick() > 0.4 ? -0.2 : 0.3 * pick(), sway = U * (pick() - 0.5) * 0.16, o = 0.78 + 0.2 * pick();
        const color = () => colors[Math.floor(pick() * 4.99)], grad = t.createLinearGradient(0, -H * 0.6, 0, H * 0.7);
        grad.addColorStop(0, "rgba(" + color() + "," + o * 0.6 + ")"); grad.addColorStop(0.3, "rgba(" + color() + "," + o + ")"); grad.addColorStop(0.6, "rgba(" + color() + "," + o * 0.85 + ")"); grad.addColorStop(1, "rgba(" + color() + "," + o + ")");
        t.save(); t.translate(x, H / 2); t.rotate(a); t.fillStyle = grad; const top = H * (from - 0.5), low = H * 0.75; t.beginPath();
        t.moveTo(0, top); t.quadraticCurveTo(sway - wide * 0.55, 0, -wide * 0.6, low); t.lineTo(wide * 0.6, low); t.quadraticCurveTo(sway + wide * 0.55, 0, 0, top); t.closePath(); t.fill(); t.restore();
      }
      clearSpot(s, m + fx * W, m + fy * H, U * 0.2, U * 0.26, 0.15, 0.7); lay(c, s, at, 0.011);
    } else if (id === "flight") {
      const at = sheetFor(c, 800), { s, t, W, H } = at, size = Math.hypot(W, H) * (0.42 + 0.16 * pick()), up = fy > 0.5 ? -1 : 1;
      t.translate(W * (0.5 + (0.5 - fx) * 0.8 + (pick() - 0.5) * 0.24), H * (0.5 + up * (0.12 + 0.12 * pick()))); t.rotate((pick() - 0.5) * 1.6 + (pick() > 0.5 ? Math.PI : 0)); t.scale(size, size);
      t.fillStyle = "rgb(16,48,58)"; birdPath(t, 1 + 0.35 * pick(), 0.85 + 0.45 * pick(), 0.05 + 0.4 * pick()); t.fill();
      const shade = blur(s, 0.0035 * Math.max(W, H)), veil = copy(shade); release(s); lay(c, shade, at, 0, 0.96, "multiply"); lay(c, veil, at, 0, 0.16); // l'aria rischiara appena l'ombra
    } else if (id === "flock") {
      const heading = -0.4 + 0.5 * pick() + (pick() > 0.5 ? Math.PI : 0), tone = darkTone(c), ground = fy > 0.45 ? 0.6 : 0.95, back = Math.cos(heading) < 0 ? -1 : 1;
      // dal fondo al primo piano: numero, lunghezza minima e massima, sfocatura, scia, opacità, definizione del foglio
      for (const [count, small, big, soft, travel, alpha, max] of [[15, 0.022, 0.05, 0, 0.007, 0.92, 1100], [9, 0.075, 0.14, 0.0018, 0.018, 0.96, 760], [2, 0.22, 0.32, 0.005, 0.05, 0.97, 420]]) {
        const at = sheetFor(c, max), { s, t, W, H, m } = at, D = Math.max(W, H);
        for (let n = 0; n < count; n++) {
          const size = D * (small + (big - small) * pick()), x = W * (pick() * 1.1 - 0.05), y = H * ground * (0.03 + 0.94 * pick()), a = heading + (pick() - 0.5) * 0.45, one = 0.35 + 0.75 * pick(), two = 0.15 + 0.7 * pick(), sweep = 0.15 + 0.6 * pick(), flip = pick() > 0.5 ? 1 : -1;
          t.save(); t.translate(x, y); t.rotate(a); t.scale(size, size * back * flip);
          t.fillStyle = "rgb(" + tone.join(",") + ")"; birdPath(t, one, two, sweep); t.fill();
          t.clip(); t.translate(-0.12 + 0.2 * pick(), 0.045 * flip); t.rotate((pick() - 0.5) * 0.3); t.scale(1, 0.16); spot(t, 0, 0, 0.2 + 0.12 * pick(), "232,122,46", 0.4 + 0.5 * pick(), 0.3); t.restore(); // luce radente sul ventre
        }
        const moved = smear(s, Math.cos(heading) * D * travel, Math.sin(heading) * D * travel, true); release(s);
        clearSpot(moved, m + fx * W, m + fy * H, Math.min(W, H) * 0.24, Math.min(W, H) * 0.28, 0.35, 0.95); lay(c, moved, at, soft, alpha);
      }
    } else if (id === "redveil") {
      const left = pick() > 0.5, x = left ? -w * 0.04 : w * 1.04, y = h * (0.72 + 0.26 * pick()), r = L * (0.36 + 0.2 * pick());
      g.save(); g.translate(x, y); g.rotate((left ? 1 : -1) * 0.18); g.scale(1.25, 0.72);
      spot(g, 0, 0, r, "214,38,14", 0.62, 0.35); g.globalCompositeOperation = "screen"; spot(g, 0, 0, r * 1.25, "236,64,24", 0.6, 0.25); spot(g, 0, 0, r * 0.45, "255,128,58", 0.3);
      g.restore();
    } else if (id === "stillwater") {
      const src = copy(c), line = Math.round(h * (0.6 + 0.1 * pick())), deep = h - line, step = Math.max(1, Math.round(h / 1100)), wave = u * (0.005 + 0.009 * pick()), ratio = Math.min(1.25, line / deep);
      /* Ogni riga d'acqua pesca dalla scena capovolta, con un'onda che cresce e
         si allarga verso chi guarda. Due treni d'onda diversi, alternati lungo
         la larghezza, evitano increspature tutte uguali da un lato all'altro. */
      const ripples = phase => {
        const s = surface(w, deep), t = ctx(s);
        for (let y = 0; y < deep; y += step) {
          const near = y / deep, amp = wave * (0.1 + 0.5 * near + 1.4 * near * near), f = Math.log(1 + 9 * near) * 26 + phase; // creste fitte all'orizzonte, larghe in primo piano
          const dx = amp * (Math.sin(f) + 0.6 * Math.sin(f * 2.3 + 1.7) + 0.35 * Math.sin(f * 5.1 + 0.4)), sy = Math.max(0, Math.min(line - step, line - step - y * ratio - amp * 1.5 * Math.sin(f * 1.4 + 0.6)));
          t.drawImage(src, 0, sy, w, step, dx - w * 0.02, y, w * 1.04, step);
        }
        return s;
      };
      const one = ripples(pick() * 6.28), two = ripples(pick() * 6.28 + 2), t = ctx(two), shift = pick() * 0.3; t.globalCompositeOperation = "destination-in";
      let a = t.createLinearGradient(0, 0, w, deep * 0.3); [0, 1, 0.1, 1, 0, 0.9, 0].forEach((v, i, all) => a.addColorStop(Math.min(1, i / (all.length - 1) * (0.7 + shift)), "rgba(0,0,0," + v + ")")); t.fillStyle = a; t.fillRect(0, 0, w, deep);
      g.drawImage(one, 0, line); g.drawImage(two, 0, line); release(one); release(two); release(src);
      g.save(); g.globalCompositeOperation = "multiply"; a = g.createLinearGradient(0, line, 0, h); a.addColorStop(0, "rgb(168,188,194)"); a.addColorStop(1, "rgb(62,90,102)"); g.fillStyle = a; g.fillRect(0, line, w, deep);
      g.globalCompositeOperation = "source-over"; const band = h * 0.012; a = g.createLinearGradient(0, line - band, 0, line + band); a.addColorStop(0, "rgba(26,42,48,0)"); a.addColorStop(0.5, "rgba(26,42,48,.26)"); a.addColorStop(1, "rgba(26,42,48,0)"); g.fillStyle = a; g.fillRect(0, line - band, w, band * 2); g.restore();
    } else if (id === "condensation") {
      /* Condensa: una copia sfocata e schiarita copre la scena; la maschera
         toglie vapore dove una mano ha pulito il vetro e dove l'acqua è colata. */
      const at = sheetFor(c, 1100), { s, t, W, H, m } = at, U = Math.min(W, H), D = Math.max(W, H);
      t.fillStyle = "rgba(0,0,0,.95)"; t.fillRect(-m, -m, W + 2 * m, H + 2 * m); t.globalCompositeOperation = "destination-out"; t.lineCap = t.lineJoin = "round";
      for (let n = 0; n < 900; n++) spot(t, pick() * W, pick() * H, D * (0.0012 + 0.0045 * pick() ** 3), "0,0,0", 0.2 + 0.4 * pick(), 0.5); // goccioline
      const cx = fx * W, cy = fy * H, a = -0.55 + pick() * 0.8, reach = U * (0.26 + 0.1 * pick()), passes = 3 + Math.floor(pick() * 1.99), px = -Math.sin(a), py = Math.cos(a);
      for (let n = 0; n < passes; n++) { // passate della mano: quattro dita, ognuna lascia la sua striscia
        const off = (n - (passes - 1) / 2) * U * 0.15, len = reach * (0.8 + 0.45 * pick()), slip = (pick() - 0.5) * U * 0.16, arc = U * (0.03 + 0.07 * pick());
        for (let f = 0; f < 6; f++) {
          const o = off + (f - 2.5) * U * 0.031, e = len * (0.86 + 0.24 * pick()), x = cx + px * o + Math.cos(a) * slip, y = cy + py * o + Math.sin(a) * slip;
          t.strokeStyle = "rgba(0,0,0," + (0.5 + 0.4 * pick()) + ")"; t.lineWidth = U * (0.03 + 0.016 * pick());
          t.beginPath(); t.moveTo(x - Math.cos(a) * e, y - Math.sin(a) * e); t.quadraticCurveTo(x - px * arc * 2, y - py * arc * 2, x + Math.cos(a) * e * 0.94, y + Math.sin(a) * e * 0.94); t.stroke();
        }
        t.strokeStyle = "rgba(0,0,0,.45)"; t.lineWidth = U * 0.15; t.beginPath(); // il palmo, più lieve, unisce le dita
        const x = cx + px * off + Math.cos(a) * slip, y = cy + py * off + Math.sin(a) * slip; t.moveTo(x - Math.cos(a) * len * 0.7, y - Math.sin(a) * len * 0.7); t.quadraticCurveTo(x - px * arc * 2, y - py * arc * 2, x + Math.cos(a) * len * 0.66, y + Math.sin(a) * len * 0.66); t.stroke();
      }
      const ends = [];
      for (let n = 0, runs = 7 + Math.floor(pick() * 6); n < runs; n++) { // colature: rallentano, deviano, finiscono in una goccia
        let x = W * pick(), y = H * (pick() * 0.75 - 0.05); const low = Math.min(H * 1.05, y + H * (0.16 + 0.6 * pick())), wide = D * (0.0018 + 0.0026 * pick());
        t.strokeStyle = "rgba(0,0,0," + (0.55 + 0.4 * pick()) + ")"; t.lineWidth = wide; t.beginPath(); t.moveTo(x, y);
        while (y < low) { y += H * (0.02 + 0.045 * pick()); x += (pick() - 0.5) * D * 0.007; t.lineTo(x, y); } t.stroke(); ends.push([x / W, y / H, wide * 1.5 / D]);
      }
      t.globalCompositeOperation = "source-over";
      const mask = blur(s, D * 0.0021), fog = blur(c, L * 0.011), f = ctx(fog); release(s);
      f.globalCompositeOperation = "source-over"; const veil = f.createLinearGradient(0, 0, w * 0.2, h), lit = brightness(c); // il vapore è chiaro quanto la luce che lo attraversa
      [[0, "214,212,202", 0.42], [0.55, "196,198,194", 0.26], [1, "206,204,196", 0.38]].forEach(([p, v, o]) => veil.addColorStop(p, "rgba(" + v + "," + (o * clamp(0.22 + lit * 1.5, 0.3, 1)).toFixed(3) + ")")); f.fillStyle = veil; f.fillRect(0, 0, w, h);
      f.globalCompositeOperation = "destination-in"; f.imageSmoothingQuality = "high"; f.drawImage(mask, m, m, W, H, 0, 0, w, h); mix(c, fog, 0.96); release(mask); release(fog);
      g.save(); for (const [x, y, r] of ends) if (y < 1) { const R = r * L, X1 = x * w, Y1 = y * h; spot(g, X1, Y1, R * 1.5, "18,20,22", 0.5, 0.4); spot(g, X1 - R * 0.3, Y1 - R * 0.4, R * 0.7, "250,248,240", 0.75, 0.2); } g.restore();
    } else if (id === "shopwindow") {
      /* Riflesso: la strada alle spalle, specchiata e fuori fuoco, si vede solo
         dove il vetro è in ombra, in larghe fasce verticali. */
      const back = reduced(c, 2200), soft = blur(back, Math.max(back.width, back.height) * 0.0035), r = surface(back.width, back.height), t = ctx(r), W = r.width, H = r.height, zoomed = 1.15 + 0.35 * pick(); release(back);
      t.imageSmoothingQuality = "high"; t.save(); t.translate(W / 2 + (pick() - 0.5) * W * 0.3, H / 2 + (pick() - 0.5) * H * 0.12); t.scale(-zoomed, zoomed); t.drawImage(soft, -W / 2, -H / 2);
      for (const side of [-1, 1]) { t.save(); t.scale(-1, 1); t.drawImage(soft, side * W - W / 2, -H / 2); t.restore(); } t.restore(); release(soft);
      const pane = surface(W, H), q = ctx(pane), count = 2 + Math.floor(pick() * 1.99); // fasce del vetro
      for (let n = 0; n < count; n++) {
        const x = W * ((n + 0.15 + 0.7 * pick()) / count), half = W * (0.1 + 0.13 * pick()), lean = (pick() - 0.5) * 0.12, o = 0.72 + 0.28 * pick();
        q.save(); q.translate(x, H / 2); q.rotate(lean); const a = q.createLinearGradient(-half * 1.5, 0, half * 1.5, 0); a.addColorStop(0, "rgba(0,0,0,0)"); a.addColorStop(0.24, "rgba(0,0,0," + o + ")"); a.addColorStop(0.8, "rgba(0,0,0," + o * 0.8 + ")"); a.addColorStop(1, "rgba(0,0,0,0)");
        q.fillStyle = a; q.fillRect(-half * 1.5, -H, half * 3, 2 * H); q.restore();
      }
      clearSpot(pane, X / w * W, Y / h * H, Math.min(W, H) * 0.26, Math.min(W, H) * 0.32, 0.1, 0.6);
      t.globalCompositeOperation = "destination-in"; t.drawImage(pane, 0, 0); q.globalCompositeOperation = "source-in"; q.fillStyle = "rgb(20,22,26)"; q.fillRect(0, 0, W, H);
      mix(c, pane, 0.56); mix(c, r, 0.84, "screen"); mix(c, r, 0.14); release(pane); release(r);
      const x = w * (fx > 0.5 ? 0.06 + 0.22 * pick() : 0.72 + 0.22 * pick()), half = w * (0.012 + 0.014 * pick()), a = g.createLinearGradient(x - half * 3, 0, x + half * 3, 0), dark = darkTone(c).join(","); // montante della vetrina
      for (let n = 0; n <= 16; n++) a.addColorStop(n / 16, "rgba(" + dark + "," + (0.86 * Math.exp(-(((n / 8 - 1) * 1.7) ** 4))).toFixed(3) + ")");
      g.fillStyle = a; g.fillRect(x - half * 3, 0, half * 6, h);
    } else if (id === "peephole") {
      /* Spiraglio: larghi piani scuri vicinissimi all'obiettivo lasciano una
         sola apertura attorno al soggetto — fra due assi, o sotto una tenda. */
      const at = sheetFor(c, 520), { s, t, W, H, m } = at, tone = darkTone(c), awning = pick() > 0.58, colors = [tone, tone.map(v => Math.round(v * 0.55)), [70, 18, 14], [58, 40, 24], [22, 34, 38]];
      const plane = (points, color, alpha) => { const lit = t.createLinearGradient(fx * W - W * 0.75, 0, fx * W + W * 0.75, H * 0.3), near = "rgba(" + color.map(v => Math.min(255, Math.round(v * 1.5 + 7))).join(",") + "," + alpha + ")", far = "rgba(" + color.map(v => Math.round(v * 0.72)).join(",") + "," + alpha + ")";
        lit.addColorStop(0, far); lit.addColorStop(0.5, near); lit.addColorStop(1, far); t.fillStyle = lit; t.beginPath(); points.forEach(([x, y], i) => (i ? t.lineTo(x, y) : t.moveTo(x, y))); t.closePath(); t.fill(); };
      const accent = colors[Math.floor(pick() * 4.99)], slope = () => (pick() - 0.5) * 0.09;
      if (awning) {
        const y = clamp(fy - 0.17 - 0.07 * pick(), 0.16, 0.6) * H, sag = H * (0.02 + 0.05 * pick()), tilt = slope() * W;
        plane([[-m, -m], [W + m, -m], [W + m, y + tilt], [W * 0.66, y + tilt * 0.4 + sag * pick()], [W * 0.33, y - tilt * 0.4 + sag * pick()], [-m, y - tilt]], colors[1], 0.985);
        plane([[-m, y - tilt - H * 0.03], [W + m, y + tilt - H * 0.03], [W + m, y + tilt + H * 0.012], [-m, y - tilt + H * 0.012]], accent, 0.9);
        if (pick() > 0.45) { const left = fx > 0.5, x = left ? W * 0.12 * pick() : W * (0.88 + 0.12 * pick()); plane(left ? [[-m, -m], [x, -m], [x + slope() * H, H + m], [-m, H + m]] : [[x, -m], [W + m, -m], [W + m, H + m], [x + slope() * H, H + m]], tone, 0.95); }
      } else {
        const open = 0.14 + 0.09 * pick(), shift = (pick() - 0.5) * 0.08, l0 = (fx + shift - open) * W, r0 = (fx + shift + open) * W, a = slope() * H, b = slope() * H;
        plane([[-m, -m], [l0 + a, -m], [l0 - a, H + m], [-m, H + m]], colors[1], 0.985); plane([[r0 + b, -m], [W + m, -m], [W + m, H + m], [r0 - b, H + m]], accent, 0.97);
        plane([[l0 + a - W * 0.03, -m], [l0 + a, -m], [l0 - a, H + m], [l0 - a - W * 0.03, H + m]], [...tone].map(v => Math.min(255, v + 26)), 0.6); // spigolo in luce
      }
      lay(c, s, at, 0.012 + 0.006 * pick());
    } else if (id === "oldflare") {
      /* Obiettivo non trattato: la luce più forte rimbalza fra le lenti, apre
         un alone, un anello iridato, qualche raggio, e vela i neri. */
      const [bx, by] = anchor ? anchor.bright : brightPoint(c), sx = bx * w, sy = by * h, at = sheetFor(c, 900), { s, t, W, H } = at, D = Math.max(W, H), U = Math.min(W, H), x = bx * W, y = by * H; t.globalCompositeOperation = "lighter";
      g.save(); g.globalCompositeOperation = "source-over"; spot(g, sx, sy, L * (0.85 + 0.2 * pick()), "226,168,122", 0.24, 0.3); g.restore(); // velo: abbassa il contrasto attorno alla sorgente
      spot(t, x, y, D * (0.42 + 0.14 * pick()), "255,150,84", 0.5); spot(t, x, y, D * (0.13 + 0.05 * pick()), "255,214,158", 0.75, 0.25);
      for (let n = 0, rays = 7 + Math.floor(pick() * 5), turn = pick() * 6.28; n < rays; n++) {
        const a = turn + (n + (pick() - 0.5) * 0.7) * 6.283 / rays, len = D * (0.14 + 0.34 * pick()), half = 0.012 + 0.03 * pick(), q = t.createRadialGradient(x, y, 0, x, y, len);
        q.addColorStop(0, "rgba(255,206,150,.2)"); q.addColorStop(1, "rgba(255,170,110,0)"); t.fillStyle = q; t.beginPath(); t.moveTo(x, y); t.lineTo(x + Math.cos(a - half) * len, y + Math.sin(a - half) * len); t.lineTo(x + Math.cos(a + half) * len, y + Math.sin(a + half) * len); t.closePath(); t.fill();
      }
      const R = U * (0.26 + 0.16 * pick()), ring = t.createRadialGradient(x, y, R * 0.8, x, y, R * 1.14); // anello: azzurro dentro, rosso fuori
      [[0, "90,120,255,0"], [0.3, "96,150,235,.08"], [0.5, "150,214,150,.09"], [0.68, "255,190,90,.14"], [0.84, "255,84,50,.16"], [1, "255,50,30,0"]].forEach(([p, v]) => ring.addColorStop(p, "rgba(" + v + ")")); t.fillStyle = ring; t.fillRect(x - R * 1.2, y - R * 1.2, R * 2.4, R * 2.4);
      for (let n = 0; n < 5; n++) { const k = 0.55 + 1.35 * (n + pick()) / 5, r = U * (0.018 + 0.075 * pick()), tint = ["190,120,235", "120,205,170", "255,150,80", "255,96,84", "150,180,255"][Math.floor(pick() * 4.99)]; spot(t, x + (W / 2 - x) * k, y + (H / 2 - y) * k, r, tint, 0.13 + 0.17 * pick(), 0.82); }
      lay(c, s, at, 0.0055, 1, "screen");
    } else if (id === "snowfall") {
      // Tre profondità di neve; i fiocchi vicini sono dischi larghi e sfocati.
      const heading = 1.15 + 0.85 * pick(), cold = g.createLinearGradient(0, 0, 0, h);
      g.save(); g.globalCompositeOperation = "multiply"; g.fillStyle = "rgb(206,212,220)"; g.fillRect(0, 0, w, h); g.restore(); // sotto la neve il cielo pesa: altrimenti i fiocchi non si staccano cold.addColorStop(0, "rgba(190,198,208,.26)"); cold.addColorStop(1, "rgba(196,204,214,.1)"); g.fillStyle = cold; g.fillRect(0, 0, w, h);
      for (const [count, small, big, soft, travel, alpha, max] of [[900, 0.0009, 0.0022, 0, 0.003, 0.95, 1150], [300, 0.0024, 0.0058, 0, 0.007, 0.95, 760], [44, 0.008, 0.021, 0.0026, 0.012, 0.8, 640]]) {
        const at = sheetFor(c, max), { s, t, W, H, m } = at, D = Math.max(W, H);
        for (let n = 0; n < count; n++) { const r = D * (small + (big - small) * pick() ** 2); t.save(); t.translate(pick() * (W + m) - m / 2, pick() * (H + m) - m / 2); t.rotate(pick() * 3); t.scale(1, 0.7 + 0.3 * pick()); spot(t, 0, 0, r * 1.25, "242,244,247", 0.5 + 0.5 * pick(), 0.6); t.restore(); }
        const moved = smear(s, Math.cos(heading) * D * travel, Math.sin(heading) * D * travel, true); release(s);
        if (big > 0.02) clearSpot(moved, m + fx * W, m + fy * H, Math.min(W, H) * 0.2, Math.min(W, H) * 0.25, 0.2, 0.8); lay(c, moved, at, soft, alpha);
      }
    }
  }

  function atmosphere(c, def, l) {
    if (def.scene) { dream(c, def, l); return; }
    const id = def.id, g = ctx(c), w = c.width, h = c.height, L = Math.max(w, h), u = Math.min(w, h), pick = picker(def, l);
    const px = () => pick() * w, py = () => pick() * h, chosen = anchor ? anchor.given : {};
    if (id === "mist" || id === "steam") {
      const soft = blur(c, L * (id === "steam" ? 0.006 : 0.002)); mix(c, soft, id === "steam" ? 0.72 : 0.35); release(soft);
      for (let n = 0; n < 12; n++) spot(g, px(), py(), u * (0.14 + 0.62 * pick()), id === "steam" ? "207,204,192" : "195,209,211", 0.08 + 0.22 * pick());
    } else if (["glow", "flare", "backlight"].includes(id)) {
      let x = w * (0.04 + pick() * 0.91), y = h * (0.04 + pick() * 0.63); if (chosen.bright) [x, y] = [chosen.bright[0] * w, chosen.bright[1] * h]; const color = pick() > 0.55 ? "255,185,104" : "255,151,87";
      g.save(); g.globalCompositeOperation = "screen";
      spot(g, x, y, L * (id === "backlight" ? 0.86 : 0.56), color, id === "backlight" ? 0.73 : 0.51);
      spot(g, x, y, L * (0.045 + pick() * 0.12), "255,224,175", id === "glow" ? 0.31 : 0.63);
      if (id === "glow") for (let n = 0; n < 6; n++) spot(g, px(), py(), u * (0.03 + 0.17 * pick()), color, 0.1 + 0.14 * pick());
      if (id === "flare") for (let n = 0; n < 6; n++) { const k = 0.35 + pick() * 1.5; spot(g, x + (w / 2 - x) * k, y + (h / 2 - y) * k, u * (0.012 + pick() * 0.061), n % 2 ? "158,192,165" : "238,136,92", 0.1 + 0.16 * pick(), 0.78); }
      g.restore();
    } else if (id === "rain") {
      const src = copy(c), soft = blur(c, L * 0.0013); mix(c, soft, 0.55); release(soft);
      for (let n = 0; n < Math.min(2400, Math.round(250 * w * h / (u * u))); n++) {
        const x = px(), y = py(), r = u * (0.0011 + 0.01 * Math.pow(pick(), 3)), ry = r * (1.12 + 0.92 * pick()), tilt = (pick() - 0.5) * 0.75;
        const sx = clamp(x - r * 2, 0, Math.max(0, w - r * 4)), sy = clamp(y - ry * 2, 0, Math.max(0, h - ry * 4));
        g.save(); g.beginPath(); g.ellipse(x, y, r, ry, tilt, 0, Math.PI * 2); g.clip();
        g.drawImage(src, sx, sy, r * 4, ry * 4, x - r * 1.8, y - ry, r * 3.6, ry * 2);
        const grad = g.createLinearGradient(x - r, y - ry, x + r, y + ry);
        grad.addColorStop(0, "rgba(230,239,236,.36)"); grad.addColorStop(0.24, "rgba(230,239,236,0)");
        grad.addColorStop(0.78, "rgba(10,14,16,.21)"); grad.addColorStop(1, "rgba(255,255,255,.42)");
        g.fillStyle = grad; g.fillRect(x - r * 2, y - ry * 2, r * 4, ry * 4); g.restore();
      }
      release(src);
    } else if (id === "bokeh") {
      const small = surface(48, 36), s = ctx(small); s.drawImage(c, 0, 0, 48, 36);
      const a = s.getImageData(0, 0, 48, 36).data; g.save(); g.globalCompositeOperation = "screen";
      for (let n = 0; n < 135; n++) {
        const x = pick(), y = pick(), r = u * (0.005 + pick() * 0.048), i = (Math.floor(y * 36) * 48 + Math.floor(x * 48)) * 4, lum = luma(a[i], a[i + 1], a[i + 2]);
        if (lum > 85) spot(g, x * w, y * h, r, [a[i], a[i + 1], a[i + 2]].join(","), 0.2 + 0.28 * lum / 255, 0.72);
      }
      g.restore(); release(small);
    } else if (id === "echo" || id === "sweep") {
      const src = copy(c), dx = (pick() - 0.5) * w * (id === "echo" ? 0.65 : 0.06), dy = (pick() - 0.5) * h * (id === "echo" ? 0.35 : 0.05);
      g.save(); const steps = id === "echo" ? 1 : 12;
      for (let j = 1; j <= steps; j++) { g.globalAlpha = id === "echo" ? 0.36 : 0.13; g.drawImage(src, dx * j / steps, dy * j / steps); }
      g.restore(); release(src);
    } else if (id === "focus") {
      const soft = blur(c, L * (0.004 + 0.005 * pick())), s = ctx(soft), at = [w * (0.3 + 0.4 * pick()), h * (0.32 + 0.36 * pick())], [x, y] = chosen.focus ? [chosen.focus[0] * w, chosen.focus[1] * h] : at, r = u * (0.13 + 0.14 * pick());
      s.save(); s.globalCompositeOperation = "destination-out";
      const m = s.createRadialGradient(x, y, r, x, y, r + u * 0.34); m.addColorStop(0, "rgba(0,0,0,1)"); m.addColorStop(1, "rgba(0,0,0,0)");
      s.fillStyle = m; s.fillRect(0, 0, w, h); s.restore(); mix(c, soft); release(soft);
    } else if (id === "double") {
      /* Il secondo scatto è la stessa foto specchiata, capovolta o
         ingrandita. Le due esposizioni si sommano in «screen», dopo aver
         scurito la prima per non bruciare le luci, come si fa in macchina
         sottoesponendo di uno stop. */
      const src = copy(c), mode = Math.floor(pick() * 3.99), zoom = 1 + 0.5 * pick(), ox = (pick() - 0.5) * w * 0.3, oy = (pick() - 0.5) * h * 0.3;
      const sg = ctx(src); sg.fillStyle = "rgba(0,0,0,.36)"; sg.fillRect(0, 0, w, h);
      g.save(); g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "screen"; g.translate(w / 2, h / 2);
      if (mode === 0) g.scale(-1, 1); else if (mode === 1) g.scale(1, -1); else if (mode === 2) g.rotate(Math.PI);
      else { g.scale(zoom, zoom); g.translate(ox / zoom, oy / zoom); }
      g.drawImage(src, -w / 2, -h / 2); g.restore(); release(src);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Pellicole descritte in looks.js                                     */
  /* ------------------------------------------------------------------ */
  const compiled = new Map();
  function film(c, def, l) {
    if (def.develop) develop(c, def.develop.curve ? def.develop : (def.develop = Develop.clean(def.develop))); // miscelatore per famiglie di colore
    if (Core.hasColour(def)) {
      if (!compiled.has(def.id)) compiled.set(def.id, Core.compile(def));
      const k = compiled.get(def.id); pixels(c, d => Core.applyLook(d, k));
    }
    const fx = def.fx; if (!fx) return;
    const pick = picker(def, l);
    if (fx.detail) detail(c, fx.detail);
    if (fx.soft) soften(c, fx.soft);
    if (fx.edgeBlur) edgeBlur(c, fx.edgeBlur);
    if (fx.fringe) fringe(c, fx.fringe);
    if (fx.bloom) glow(c, { amount: fx.bloom * 0.8, threshold: 105, radius: 0.03 });
    if (fx.halation) glow(c, { amount: fx.halation, threshold: 132, radius: 0.024, color: [255, 72, 28] });
    if (fx.mottle) mottle(c, fx.mottle, fx.mottleColor, pick);
    if (fx.leak) leak(c, fx.leak, pick);
    if (fx.vignette) vignette(c, fx.vignette);
    if (fx.dust) dust(c, fx.dust, pick);
    if (fx.deep) denseGrain(c, fx.deep, fx.deepSize || 1, grainSeed(l), !!def.mono);
    if (fx.grain) grain(c, fx.grain, fx.grainSize || 1, def.mono ? 0 : (fx.chroma === undefined ? 0.5 : fx.chroma), grainSeed(l));
  }
  let where = null; // foto e ritaglio in lavorazione: servono a collocare le maschere dei livelli
  const grainSeed = l => (l.variation ? l.seed >>> 0 : 725921);

  /* Applica un livello. Sotto il 100 % lavora su una copia e la fonde
     con l'immagine di partenza: l'intensità è una dissolvenza incrociata. */
  function apply(c, l, asciiSettings) {
    const def = byId[l.id], masked = where && l.mask && !Zones.isEmpty(l.mask);
    if (!def || !l.strength) return;
    const dst = l.strength === 100 && !masked ? c : copy(c), id = l.id;
    if (def.kind === "ascii") ascii(dst, asciiSettings);
    else if (def.kind === "film") film(dst, def, l);
    else if (def.kind === "optic") atmosphere(dst, def, l);
    else {
      tone(dst, id);
      if (id === "moon") detail(dst, 0.8, { moon: true });
      if (id === "street") grain(dst, 0.62, 1.5, 0, grainSeed(l));
      if (id === "paper") { grain(dst, 0.3, 1.2, 0.25, grainSeed(l)); vignette(dst, 0.26); }
    }
    if (masked) cut(dst, l.mask, where.img, where.crop);
    if (dst !== c) { mix(c, dst, l.strength / 100); release(dst); }
  }

  /* ------------------------------------------------------------------ */
  /* Cornici e firma                                                     */
  /* ------------------------------------------------------------------ */
  const PAPER = "#f3efe6", REBATE = "#0b0b0b", EDGE = "#e3a43a";
  const frameBackground = type => (["white", "rough", "instant"].includes(type) ? PAPER : REBATE);
  const serif = (px, italic) => (italic ? "italic " : "") + "400 " + px + "px Fraunces, 'Iowan Old Style', Palatino, Georgia, serif";
  const mono = px => "600 " + px + "px 'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace";

  /* Striscia perforata lungo l'asse x, di lunghezza «len» e altezza
     5,5 mm in scala. Fori KS: 1,98 × 2,79 mm, passo 4,75 mm, a 2 mm dal
     bordo esterno. La scritta di bordo corre fra i fori e il bordo. */
  function perforations(g, len, mm, text, number, outerTop) {
    const pitch = 4.75 * mm, hw = 1.98 * mm, hh = 2.79 * mm, y = outerTop ? 2 * mm : 0.71 * mm, r = 0.42 * mm;
    g.fillStyle = "#e9e5db";
    for (let x = pitch * 0.32; x < len; x += pitch) {
      g.beginPath();
      if (g.roundRect) g.roundRect(x, y, hw, hh, r); else g.rect(x, y, hw, hh);
      g.fill();
    }
    g.fillStyle = EDGE; g.font = mono(1.22 * mm); g.textBaseline = "middle"; g.textAlign = "left";
    const ty = outerTop ? 1.02 * mm : 4.5 * mm, period = 38 * mm;
    for (let x = 3 * mm, k = 0; x < len - 6 * mm; x += period, k++) {
      const label = outerTop ? text : (number + k) + (k % 2 ? "A" : "");
      g.fillText(label, x, ty);
      if (!outerTop) { // freccia di avanzamento accanto al numero
        const ax = x + g.measureText(label).width + 1.2 * mm;
        g.beginPath(); g.moveTo(ax, ty - 0.5 * mm); g.lineTo(ax + 0.9 * mm, ty); g.lineTo(ax, ty + 0.5 * mm); g.closePath(); g.fill();
      }
    }
  }

  // Bordo nero irregolare del portanegativi allargato a lima.
  function roughBorder(g, b, rand) {
    const u = Math.min(b.w, b.h), d = u * 0.016, step = u * 0.014;
    g.fillStyle = REBATE; g.beginPath();
    const side = (x0, y0, x1, y1, nx, ny) => {
      const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
      for (let i = 0; i <= n; i++) {
        const t = i / n, o = d * (0.55 + 0.9 * rand());
        g.lineTo(x0 + (x1 - x0) * t + nx * o, y0 + (y1 - y0) * t + ny * o);
      }
    };
    const x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
    g.moveTo(x0 - d, y0 - d); side(x0, y0, x1, y0, 0, -1); side(x1, y0, x1, y1, 1, 0); side(x1, y1, x0, y1, 0, 1); side(x0, y1, x0, y0, -1, 0);
    g.closePath(); g.fill();
  }
  // Morde il bordo interno: il nero invade di poco l'immagine, mai in linea retta.
  function roughInner(g, b, rand) {
    const u = Math.min(b.w, b.h), step = u * 0.006;
    g.fillStyle = REBATE;
    for (const [x0, y0, x1, y1] of [[b.x, b.y, b.x + b.w, b.y], [b.x + b.w, b.y, b.x + b.w, b.y + b.h], [b.x + b.w, b.y + b.h, b.x, b.y + b.h], [b.x, b.y + b.h, b.x, b.y]]) {
      const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / step);
      for (let i = 0; i <= n; i++) {
        const t = i / n, r = u * (0.0015 + 0.004 * rand() * rand());
        g.beginPath(); g.arc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, 0, Math.PI * 2); g.fill();
      }
    }
  }

  function signatureMark(g, film, b, W, H) {
    const text = (film.signature || "").trim();
    if (!film.sign || !text) return;
    const u = Math.min(b.w, b.h), onPaper = ["white", "rough", "instant"].includes(film.frame);
    g.save(); g.textAlign = "right"; g.textBaseline = "alphabetic";
    if (onPaper) {
      const margin = H - (b.y + b.h), size = film.frame === "instant" ? u * 0.052 : Math.min(u * 0.026, margin * 0.5);
      g.font = serif(size, true); g.fillStyle = "rgba(48,43,38,.82)";
      g.fillText(text, b.x + b.w - (film.frame === "instant" ? u * 0.02 : 0), b.y + b.h + margin * (film.frame === "instant" ? 0.58 : 0.5) + size * 0.34);
    } else {
      const size = u * 0.027; g.font = serif(size, true);
      g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = size * 0.5; g.fillStyle = "rgba(244,240,232,.78)";
      g.fillText(text, b.x + b.w - u * 0.028, b.y + b.h - u * 0.03);
    }
    g.restore();
  }

  /* Monta l'immagine sviluppata nella cornice scelta. In modalità «plain»
     (usata per l'originale) lascia solo il fondo, così il confronto resta
     perfettamente a registro. */
  function mount(image, film, lay, plain = false) {
    const type = film.frame;
    if (type === "none") {
      if (!plain) { const g = ctx(image); signatureMark(g, film, { x: 0, y: 0, w: image.width, h: image.height }, image.width, image.height); }
      return image;
    }
    const b = { x: lay.x, y: lay.y, w: lay.iw, h: lay.ih }, out = surface(lay.W, lay.H), g = ctx(out), u = Math.min(b.w, b.h);
    const rand = rng(film.seed ^ 0x5bd1e995);
    g.fillStyle = frameBackground(type); g.fillRect(0, 0, lay.W, lay.H);
    if (type === "rough" && !plain) roughBorder(g, b, rand);
    g.drawImage(image, b.x, b.y); release(image);
    if (plain) return out;
    if (type === "white" || type === "instant") { // filo d'ombra fra carta e immagine
      g.strokeStyle = "rgba(0,0,0,.16)"; g.lineWidth = Math.max(1, u * 0.0012); g.strokeRect(b.x, b.y, b.w, b.h);
    } else if (type === "rough") roughInner(g, b, rand);
    else if (type === "135") {
      const mm = u / 24, text = (film.edge || "").toUpperCase(), number = 1 + (film.seed >>> 0) % 34;
      if (b.w >= b.h) {
        perforations(g, lay.W, mm, text, number, true);
        g.save(); g.translate(0, b.y + b.h); perforations(g, lay.W, mm, text, number, false); g.restore();
      } else { // pellicola in verticale: stessa striscia, ruotata di 90°
        g.save(); g.translate(lay.W, 0); g.rotate(Math.PI / 2); perforations(g, lay.H, mm, text, number, true); g.restore();
        g.save(); g.translate(b.x, 0); g.rotate(Math.PI / 2); perforations(g, lay.H, mm, text, number, false); g.restore();
      }
    } else if (type === "120") {
      const size = u * 0.03, y = b.y + b.h + (lay.H - b.y - b.h) / 2, number = 1 + (film.seed >>> 0) % 12;
      g.fillStyle = EDGE; g.font = mono(size); g.textBaseline = "middle"; g.textAlign = "left";
      g.fillText((film.edge || "").toUpperCase(), b.x + u * 0.02, y);
      g.textAlign = "right"; g.fillText(String(number), b.x + b.w - u * 0.05, y);
      const ax = b.x + b.w - u * 0.035; g.beginPath(); g.moveTo(ax, y - size * 0.4); g.lineTo(ax + size * 0.7, y); g.lineTo(ax, y + size * 0.4); g.closePath(); g.fill();
      g.fillRect(b.x + b.w * 0.5 - size * 0.9, y - size * 0.12, size * 1.8, size * 0.24); // tacca di centratura
    }
    signatureMark(g, film, b, lay.W, lay.H);
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Zone                                                                */
  /* ------------------------------------------------------------------ */
  const MASK_SIDE = 1000; // le maschere sono sfumate: bastano 1000 px, gli stessi in anteprima e nel file
  const painted = new Map(); // pennellate già disegnate, per zona: a ogni fotogramma si aggiunge solo il tratto nuovo
  const smoothRamp = (gr, reverse) => { for (let i = 0; i <= 12; i++) { const t = i / 12, a = t * t * (3 - 2 * t); gr.addColorStop(t, "rgba(0,0,0," + (reverse ? 1 - a : a).toFixed(4) + ")"); } return gr; };

  function strokeOn(g, s, sw, sh) { // coordinate del canvas: pixel della foto originale
    const L = Math.max(sw, sh), p = s.points; g.save(); g.lineCap = g.lineJoin = "round"; g.globalCompositeOperation = s.erase ? "destination-out" : "source-over";
    const path = new Path2D(); path.moveTo(p[0] * sw, p[1] * sh);
    if (p.length === 2) path.lineTo(p[0] * sw + 0.01, p[1] * sh);
    else { // curva per i punti medi: il tratto non mostra gli spigoli del campionamento
      for (let i = 2; i < p.length - 2; i += 2) path.quadraticCurveTo(p[i] * sw, p[i + 1] * sh, (p[i] + p[i + 2]) / 2 * sw, (p[i + 1] + p[i + 3]) / 2 * sh);
      path.lineTo(p[p.length - 2] * sw, p[p.length - 1] * sh);
    }
    for (const [width, alpha] of Zones.brushProfile(s.soft, s.flow)) { g.strokeStyle = "rgba(0,0,0," + alpha + ")"; g.lineWidth = Math.max(0.5, s.size * L * width); g.stroke(path); }
    g.restore();
  }

  /* Maschera di una zona nel ritaglio w × h: opaca dove la zona agisce. */
  function maskOf(z, img, crop, w, h) {
    const [sw, sh] = sourceSize(img), L = Math.max(sw, sh), k = Math.min(1, MASK_SIDE / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k)), m = Core.matrix(sw, sh, crop, W, H);
    if (!serials.has(img)) serials.set(img, nextSerial++);
    // Le pennellate finite si conservano; l'ultima può essere ancora in corso e si ridisegna.
    const slot = z.strokes.length ? z.strokes[0].k : -1, frame = serials.get(img) + "|" + W + "x" + H + "|" + JSON.stringify(crop) + Zones.shapeKey(z), names = z.strokes.map(Zones.strokeKey);
    let kept = painted.get(slot), done = 0;
    if (kept && kept.frame === frame && kept.names.length <= names.length && kept.names.every((n, i) => n === names[i])) done = kept.names.length; else kept = null;
    const c = surface(W, H), g = ctx(c);
    if (kept) g.drawImage(kept.canvas, 0, 0);
    g.setTransform(...m);
    if (!kept) {
      if (z.kind === "linear") { g.fillStyle = smoothRamp(g.createLinearGradient(z.from[0] * sw, z.from[1] * sh, z.to[0] * sw, z.to[1] * sh), true); g.fillRect(-2 * sw, -2 * sh, 5 * sw, 5 * sh); }
      if (z.kind === "radial") {
        g.save(); g.translate(z.at[0] * sw, z.at[1] * sh); g.rotate(z.angle); g.scale(z.rx * L, z.ry * L);
        g.fillStyle = smoothRamp(g.createRadialGradient(0, 0, Math.min(0.995, 1 - z.feather / 100), 0, 0, 1), true); g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore();
      }
    }
    for (let i = done; i < z.strokes.length; i++) {
      if (i === z.strokes.length - 1 && i > done) { // tutto tranne l'ultima pennellata
        g.setTransform(1, 0, 0, 1, 0, 0); if (painted.has(slot)) release(painted.get(slot).canvas); painted.delete(slot);
        painted.set(slot, { frame, names: names.slice(0, i), canvas: copy(c) }); g.setTransform(...m);
        if (painted.size > 6) { const old = painted.keys().next().value; release(painted.get(old).canvas); painted.delete(old); }
      }
      strokeOn(g, z.strokes[i], sw, sh);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (z.similar) alike(c, z, img, crop, m);
    if (z.invert) { g.globalCompositeOperation = "source-out"; g.fillStyle = "#000"; g.fillRect(0, 0, W, H); g.globalCompositeOperation = "source-over"; }
    return c;
  }

  /* «Solo colori simili»: ogni punto della maschera pesa secondo la distanza
     del suo colore dai riferimenti presi sotto il pennello. Un filtro guidato
     dalla foto toglie poi i puntini e riporta il bordo sui contorni veri. */
  let guide = { key: "", data: null };
  function guideOf(img, crop, w, h) {
    const key = serials.get(img) + "|" + w + "x" + h + "|" + JSON.stringify(crop);
    if (guide.key !== key) {
      const n = w * h, b = base(img, crop, w, h), soft = blur(b, Math.max(w, h) * 0.0012), d = ctx(soft).getImageData(0, 0, w, h).data, o = new Float32Array(3 * n), Y = new Float32Array(n); release(b); release(soft);
      for (let i = 0; i < n; i++) { const q = Zones.opponent(d[4 * i], d[4 * i + 1], d[4 * i + 2]); o[3 * i] = q[0]; o[3 * i + 1] = q[1]; o[3 * i + 2] = q[2]; Y[i] = luma(d[4 * i], d[4 * i + 1], d[4 * i + 2]) / 255; }
      guide = { key, data: o, Y };
    }
    return guide;
  }
  function alike(c, z, img, crop, m) {
    const w = c.width, h = c.height, n = w * h, [sw, sh] = sourceSize(img), { data: o, Y } = guideOf(img, crop, w, h), samples = [];
    for (const [x, y] of Zones.probes(z, sw, sh)) { const [a, b] = Core.project(m, x * sw, y * sh), u = Math.floor(a), v = Math.floor(b); if (u >= 0 && v >= 0 && u < w && v < h) { const i = 3 * (v * w + u); samples.push([o[i], o[i + 1], o[i + 2]]); } }
    if (!samples.length) return;
    const refs = Zones.references(samples, z.similar, z.kind === "brush" ? 0.07 : 0.2), T = Zones.threshold(z.similar), lo = T * 0.6, span = T * 0.8, g = ctx(c), im = g.getImageData(0, 0, w, h), d = im.data, p = new Float32Array(n);
    for (let i = 0; i < n; i++) if (d[4 * i + 3]) {
      let best = 1e9; for (const r of refs) { const a = o[3 * i] - r[0], b = o[3 * i + 1] - r[1], e = o[3 * i + 2] - r[2], q = a * a + b * b + e * e; if (q < best) best = q; }
      p[i] = 1 - smooth(clamp((Math.sqrt(best) - lo) / span, 0, 1));
    }
    const [a, b] = Develop.guided(Y, p, w, h, Math.max(2, Math.round(Math.max(w, h) * 0.004)), 0.0004);
    for (let i = 0; i < n; i++) d[4 * i + 3] *= clamp((a[i] * Y[i] + b[i] - 0.05) / 0.9, 0, 1);
    g.putImageData(im, 0, 0);
  }

  // Ritaglia un'immagine sulla zona: fuori diventa trasparente.
  function cut(c, z, img, crop) {
    const m = maskOf(z, img, crop, c.width, c.height), g = ctx(c); g.save(); g.globalCompositeOperation = "destination-in"; g.imageSmoothingQuality = "high"; g.drawImage(m, 0, 0, c.width, c.height); g.restore(); release(m);
  }
  function retouch(c, zones, img, crop) {
    for (const z of zones) { const t = copy(c); adjust(t, { ...neutral, ...z.adjust }); cut(t, z, img, crop); mix(c, t); release(t); }
  }
  const neutral = Develop.blank();

  /* ------------------------------------------------------------------ */
  /* Resa completa                                                       */
  /* ------------------------------------------------------------------ */
  let cache = { key: "", canvas: null }, serials = new WeakMap(), nextSerial = 1;
  function croppedSource(img, crop, w, h) {
    // In anteprima il ritaglio della sorgente si riusa finché non cambia.
    if (w * h > 6e6) return base(img, crop, w, h);
    if (!serials.has(img)) serials.set(img, nextSerial++);
    const key = serials.get(img) + "|" + w + "x" + h + "|" + JSON.stringify(crop);
    if (cache.key !== key) { if (cache.canvas) release(cache.canvas); cache = { key, canvas: base(img, crop, w, h) }; }
    return copy(cache.canvas);
  }

  /* Lo sviluppo è la parte più costosa: in anteprima si conserva, così
     cursori di livelli e pellicola ripartono da un'immagine già pronta. */
  let ready = { key: "", canvas: null }, local = { key: "", canvas: null };
  /* Le zone partono dallo sviluppo generale. Anche il loro risultato si
     conserva: muovendo il cursore di una zona non si rifà tutto il resto. */
  function developed(img, state, w, h) {
    const zones = (state.zones || []).filter(Zones.isActive);
    if (!zones.length) return general(img, state, w, h);
    if (w * h > 6e6) { const c = general(img, state, w, h); retouch(c, zones, img, state.crop); return c; }
    if (!serials.has(img)) serials.set(img, nextSerial++);
    const key = serials.get(img) + "|" + w + "x" + h + "|" + JSON.stringify([state.crop, state.light]) + zones.map(Zones.key).join("/");
    if (local.key !== key) { const c = general(img, state, w, h); retouch(c, zones, img, state.crop); if (local.canvas) release(local.canvas); local = { key, canvas: c }; }
    return copy(local.canvas);
  }
  function general(img, state, w, h) {
    const m = state.light;
    if (!Develop.active(m) && !m.sharp && !m.noise && !m.blur) return croppedSource(img, state.crop, w, h);
    if (w * h > 6e6) { const c = croppedSource(img, state.crop, w, h); adjust(c, m); return c; }
    if (!serials.has(img)) serials.set(img, nextSerial++);
    const source = serials.get(img) + "|" + w + "x" + h + "|" + JSON.stringify(state.crop), key = source + JSON.stringify(m);
    if (ready.key !== key) { const c = croppedSource(img, state.crop, w, h); adjust(c, m, source); if (ready.canvas) release(ready.canvas); ready = { key, canvas: c }; }
    return copy(ready.canvas);
  }

  function finish(c, state) {
    const f = state.film, pick = rng(f.seed), mono = state.layers.some(l => l.enabled !== false && l.strength >= 60 && Looks.isMono(l.id));
    if (f.fade) fade(c, f.fade / 100);
    if (f.bloom) glow(c, { amount: f.bloom / 100 * 0.8, threshold: 105, radius: 0.03 });
    if (f.halation) glow(c, { amount: f.halation / 100, threshold: 132, radius: 0.024, color: [255, 72, 28] });
    if (f.leak) leak(c, f.leak / 100, pick);
    if (f.vignette) vignette(c, f.vignette / 100 * 0.92);
    if (f.dust) dust(c, f.dust / 100, pick);
    if (f.grain) { // «Grana nelle ombre» passa gradualmente dal modello classico a quello denso
      const amount = f.grain / 100, deep = (f.grainDeep || 0) / 100;
      grain(c, amount * (1 - deep), 0.6 + f.grainSize / 100 * 2, mono ? 0 : 0.5, f.seed >>> 0);
      denseGrain(c, amount * deep * 1.6, 0.6 + f.grainSize / 125, f.seed >>> 0, mono);
    }
  }

  function render(img, state, max = 0, original = false) {
    const lay = layoutOf(img, state, max);
    if (original) return mount(croppedSource(img, state.crop, lay.iw, lay.ih), state.film, lay, true);
    const c = developed(img, state, lay.iw, lay.ih);
    if (state.layers.some(l => l.enabled !== false && byId[l.id] && (byId[l.id].scene || byId[l.id].aim))) anchor = anchorsFor(img, state.crop, state.aim);
    where = { img, crop: state.crop };
    try { for (const l of state.layers) if (l.enabled !== false) apply(c, l, l.ascii || state.ascii); } finally { anchor = where = null; }
    finish(c, state);
    return mount(c, state.film, lay);
  }

  // Dimensioni della stampa finita [larghezza, altezza], cornice compresa.
  const dimensions = (img, state, max = 0) => { const l = layoutOf(img, state, max); return [l.W, l.H]; };
  // Dimensioni della sola area ritagliata della sorgente.
  const cropSize = (img, crop) => { const d = Core.geometry(...sourceSize(img), crop); return [Math.round(d.w), Math.round(d.h)]; };

  /* Fra stampa e foto: (u, v) sono frazioni della stampa finita, cornice
     compresa; (x, y) frazioni della foto originale. */
  function toSource(img, state, u, v) {
    const [sw, sh] = sourceSize(img), p = layoutOf(img, state), [x, y] = Core.project(Core.invert(Core.matrix(sw, sh, state.crop, p.iw, p.ih)), u * p.W - p.x, v * p.H - p.y);
    return [x / sw, y / sh];
  }
  function toPrint(img, state, x, y) {
    const [sw, sh] = sourceSize(img), p = layoutOf(img, state), [a, b] = Core.project(Core.matrix(sw, sh, state.crop, p.iw, p.ih), x * sw, y * sh);
    return [(a + p.x) / p.W, (b + p.y) / p.H];
  }
  // Riquadro dell'immagine dentro la stampa: [x, y, larghezza, altezza] in frazioni.
  const imageBox = (img, state) => { const p = layoutOf(img, state); return [p.x / p.W, p.y / p.H, p.iw / p.W, p.ih / p.H]; };
  // Soggetto e luce più forte in frazioni della stampa, indicati a mano o stimati.
  function aims(img, state) {
    const a = anchorsFor(img, state.crop, state.aim), [x, y, w, h] = imageBox(img, state), out = {};
    for (const k of ["focus", "bright"]) out[k] = [x + a[k][0] * w, y + a[k][1] * h]; return out;
  }
  // La zona come velo rosso, da mostrare sopra la foto.
  function veil(shape, img, state, max) {
    const p = Core.layout(...sourceSize(img), state.crop, "none", max), m = maskOf(shape, img, state.crop, p.iw, p.ih), g = ctx(m);
    g.globalCompositeOperation = "source-in"; g.fillStyle = "rgb(226,65,46)"; g.fillRect(0, 0, m.width, m.height); g.globalCompositeOperation = "source-over"; return m;
  }

  /* Colore medio attorno a un punto della stampa (frazioni u, v), prima di
     livelli e finitura. Con «light» il campione è già sviluppato. */
  function sample(img, state, u, v, light = null) {
    const p = layoutOf(img, state, 900), x = Math.round(u * p.W - p.x), y = Math.round(v * p.H - p.y);
    if (x < 0 || y < 0 || x >= p.iw || y >= p.ih) return null; // sulla cornice
    const c = base(img, state.crop, p.iw, p.ih); if (light && Develop.active(light)) develop(c, light);
    const d = ctx(c).getImageData(Math.max(0, x - 3), Math.max(0, y - 3), 7, 7).data, sum = [0, 0, 0, 0]; release(c);
    for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { for (let k = 0; k < 3; k++) sum[k] += d[i + k]; sum[3]++; }
    return sum[3] ? sum.slice(0, 3).map(t => t / sum[3]) : null;
  }
  function auto(img, state) {
    const p = Core.layout(...sourceSize(img), state.crop, "none", 260), c = base(img, state.crop, p.iw, p.ih), out = Develop.auto(ctx(c).getImageData(0, 0, c.width, c.height).data); release(c); return out;
  }
  // Segna in rosso le luci bruciate e in blu le ombre chiuse: solo sullo schermo, mai nel file.
  function warn(c) {
    pixels(c, d => { for (let i = 0; i < d.length; i += 4) {
      if (d[i] >= 254 && d[i + 1] >= 254 && d[i + 2] >= 254) { d[i] = 236; d[i + 1] = 44; d[i + 2] = 38; } else if (d[i] <= 1 && d[i + 1] <= 1 && d[i + 2] <= 1) { d[i] = 40; d[i + 1] = 96; d[i + 2] = 236; }
    } });
  }

  return { catalog, byId, sample, auto, warn, sourceSize, toSource, toPrint, imageBox, aims, veil, blank: Core.blank, surface, ctx, release, dimensions, cropSize, perforations, focusPoint, brightPoint, apply, render };
})();
