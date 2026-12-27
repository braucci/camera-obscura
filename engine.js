"use strict";
/*
 * Camera Obscura — engine.js
 * Motore di sviluppo su canvas 2D. Riceve un'immagine e uno «stato»
 * (vedi Core.blank) e restituisce un canvas con la stampa finita.
 * Anteprima ed esportazione passano dalla stessa funzione render():
 * cambia soltanto il lato lungo richiesto.
 *
 *   sorgente → ritaglio → luce e colore → livelli → finitura → cornice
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
    const [sw, sh] = sourceSize(img), d = Core.geometry(sw, sh, crop), out = surface(w, h), g = ctx(out);
    g.imageSmoothingQuality = "high";
    if (crop.angle || crop.flip) { // raddrizzamento e specchio attorno al centro del ritaglio
      g.translate(w / 2, h / 2);
      if (crop.angle) { const s = Core.straightenScale(w, h, crop.angle); g.rotate(crop.angle * Math.PI / 180); g.scale(s, s); }
      if (crop.flip) g.scale(-1, 1);
      g.translate(-w / 2, -h / 2);
    }
    g.scale(w / d.w, h / d.h); g.translate(-d.x, -d.y);
    if (d.turn === 1) { g.translate(d.sh, 0); g.rotate(Math.PI / 2); }
    if (d.turn === 2) { g.translate(d.sw, d.sh); g.rotate(Math.PI); }
    if (d.turn === 3) { g.translate(0, d.sw); g.rotate(-Math.PI / 2); }
    g.drawImage(img, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Tono: regolazioni manuali e trattamenti storici                     */
  /* ------------------------------------------------------------------ */
  function tone(c, id, m) {
    m = m || Core.blank().light;
    const ev = 2 ** (m.exposure / 100), contrast = 2 ** (m.contrast / 85), sat = 1 + m.saturation / 100;
    const warm = m.temp * 0.45, tint = (m.tint || 0) * 0.3;
    pixels(c, data => {
      for (let i = 0; i < data.length; i += 4) {
        let r = data[i], g = data[i + 1], b = data[i + 2];
        const y = luma(r, g, b), t = y / 255;
        if (id === "manual") {
          const lift = m.shadow * 0.82 * (1 - smooth(t)) * (1 - t) * Math.min(1, t * 12) + m.high * 0.8 * smooth(t) * t;
          r = ((y + (r - y) * sat + lift + warm + tint * 0.5) * ev - 127.5) * contrast + 127.5;
          g = ((y + (g - y) * sat + lift + warm * 0.09 - tint) * ev - 127.5) * contrast + 127.5;
          b = ((y + (b - y) * sat + lift - warm + tint * 0.5) * ev - 127.5) * contrast + 127.5;
        } else if (id === "silver" || id === "street" || id === "moon") {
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

  // Maschera di contrasto: differenza fra l'immagine e la sua copia sfocata.
  function detail(c, amount, moon = false) {
    const soft = blur(c, Math.max(c.width, c.height) * 0.00115), sg = ctx(soft);
    pixels(c, (d, w, y) => {
      const a = sg.getImageData(0, y, w, d.length / (4 * w)).data;
      for (let i = 0; i < d.length; i += 4) {
        const gain = moon ? amount * Math.min(1, d[i] / 35) : amount;
        for (let ch = 0; ch < 3; ch++) d[i + ch] += clamp((d[i + ch] - a[i + ch]) * gain, -16, 16);
      }
    });
    release(soft);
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

  function atmosphere(c, def, l) {
    const id = def.id, g = ctx(c), w = c.width, h = c.height, L = Math.max(w, h), u = Math.min(w, h), pick = picker(def, l);
    const px = () => pick() * w, py = () => pick() * h;
    if (id === "mist" || id === "steam") {
      const soft = blur(c, L * (id === "steam" ? 0.006 : 0.002)); mix(c, soft, id === "steam" ? 0.72 : 0.35); release(soft);
      for (let n = 0; n < 12; n++) spot(g, px(), py(), u * (0.14 + 0.62 * pick()), id === "steam" ? "207,204,192" : "195,209,211", 0.08 + 0.22 * pick());
    } else if (["glow", "flare", "backlight"].includes(id)) {
      const x = w * (0.04 + pick() * 0.91), y = h * (0.04 + pick() * 0.63), color = pick() > 0.55 ? "255,185,104" : "255,151,87";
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
      const soft = blur(c, L * (0.004 + 0.005 * pick())), s = ctx(soft), x = w * (0.3 + 0.4 * pick()), y = h * (0.32 + 0.36 * pick()), r = u * (0.13 + 0.14 * pick());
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
    if (fx.grain) grain(c, fx.grain, fx.grainSize || 1, def.mono ? 0 : (fx.chroma === undefined ? 0.5 : fx.chroma), grainSeed(l));
  }
  const grainSeed = l => (l.variation ? l.seed >>> 0 : 725921);

  /* Applica un livello. Sotto il 100 % lavora su una copia e la fonde
     con l'immagine di partenza: l'intensità è una dissolvenza incrociata. */
  function apply(c, l, asciiSettings) {
    const def = byId[l.id];
    if (!def || !l.strength) return;
    const dst = l.strength === 100 ? c : copy(c), id = l.id;
    if (def.kind === "ascii") ascii(dst, asciiSettings);
    else if (def.kind === "film") film(dst, def, l);
    else if (def.kind === "optic") atmosphere(dst, def, l);
    else {
      tone(dst, id);
      if (id === "moon") detail(dst, 0.8, true);
      if (id === "street") grain(dst, 0.62, 1.5, 0, grainSeed(l));
      if (id === "paper") { grain(dst, 0.3, 1.2, 0.25, grainSeed(l)); vignette(dst, 0.26); }
    }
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

  function finish(c, state) {
    const f = state.film, pick = rng(f.seed), mono = state.layers.some(l => l.enabled !== false && l.strength >= 60 && Looks.isMono(l.id));
    if (f.fade) fade(c, f.fade / 100);
    if (f.bloom) glow(c, { amount: f.bloom / 100 * 0.8, threshold: 105, radius: 0.03 });
    if (f.halation) glow(c, { amount: f.halation / 100, threshold: 132, radius: 0.024, color: [255, 72, 28] });
    if (f.leak) leak(c, f.leak / 100, pick);
    if (f.vignette) vignette(c, f.vignette / 100 * 0.92);
    if (f.dust) dust(c, f.dust / 100, pick);
    if (f.grain) grain(c, f.grain / 100, 0.6 + f.grainSize / 100 * 2, mono ? 0 : 0.5, f.seed >>> 0);
  }

  function render(img, state, max = 0, original = false) {
    const lay = layoutOf(img, state, max), c = croppedSource(img, state.crop, lay.iw, lay.ih);
    if (original) return mount(c, state.film, lay, true);
    const m = state.light;
    if (["exposure", "contrast", "saturation", "temp", "tint", "shadow", "high"].some(k => m[k])) tone(c, "manual", m);
    if (m.sharp) detail(c, m.sharp / 48);
    if (m.blur) { const soft = blur(c, Math.max(c.width, c.height) * m.blur * 0.00016); ctx(c).clearRect(0, 0, c.width, c.height); mix(c, soft); release(soft); }
    for (const l of state.layers) if (l.enabled !== false) apply(c, l, l.ascii || state.ascii);
    finish(c, state);
    return mount(c, state.film, lay);
  }

  // Dimensioni della stampa finita [larghezza, altezza], cornice compresa.
  const dimensions = (img, state, max = 0) => { const l = layoutOf(img, state, max); return [l.W, l.H]; };
  // Dimensioni della sola area ritagliata della sorgente.
  const cropSize = (img, crop) => { const d = Core.geometry(...sourceSize(img), crop); return [Math.round(d.w), Math.round(d.h)]; };

  return { catalog, byId, blank: Core.blank, surface, ctx, release, dimensions, cropSize, apply, render };
})();
