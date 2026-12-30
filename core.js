"use strict";
/*
 * Camera Obscura — core.js
 * Nucleo matematico dell'atelier: nessun accesso al DOM né al canvas.
 * Tutto ciò che sta qui è una funzione pura e si collauda con Node
 * (vedi test/core.test.js), senza bisogno di un browser.
 */
const Core = (() => {
  const VERSION = "2.6.0";

  const clamp = (n, lo = 0, hi = 255) => (n < lo ? lo : n > hi ? hi : n);
  const smooth = t => t * t * (3 - 2 * t);
  // Luminanza Rec. 709: il verde pesa più del rosso, il blu quasi nulla.
  const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

  /* Generatore congruenziale lineare: stesso seme, stessa sequenza.
     È ciò che rende ripetibile una «variante» fra anteprima ed esportazione. */
  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // Impronta numerica di una stringa (FNV-1a), usata per i semi di riferimento.
  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  /* Curva tonale per punti di controllo [[x, y], …] in 0…1.
     Interpolazione cubica monotona (Fritsch–Carlson): a differenza di una
     spline naturale non oscilla fra i punti, quindi una curva crescente
     resta crescente e non inverte i toni. Restituisce 256 valori in 0…1. */
  function curve(points) {
    const n = points.length, xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const d = [], m = new Array(n);
    for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
      const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
      if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    const out = new Float32Array(256);
    let k = 0;
    for (let i = 0; i < 256; i++) {
      const x = i / 255;
      if (x <= xs[0]) { out[i] = ys[0]; continue; }
      if (x >= xs[n - 1]) { out[i] = ys[n - 1]; continue; }
      while (x > xs[k + 1]) k++;
      const h = xs[k + 1] - xs[k], t = (x - xs[k]) / h, t2 = t * t, t3 = t2 * t;
      out[i] = (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * h * m[k]
             + (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * h * m[k + 1];
    }
    return out;
  }

  const IDENTITY = [[0, 0], [1, 1]];
  const COLOUR_KEYS = ["curve", "r", "g", "b", "sat", "reds", "cool", "mono", "matrix", "shadows", "highs"];
  const hasColour = def => COLOUR_KEYS.some(k => def[k] !== undefined);

  /* Traduce la descrizione di una pellicola (looks.js) in tabelle pronte:
     tre LUT a 8 bit, una per canale, più le tabelle del viraggio di ombre
     e luci. La curva generale precede quella del singolo canale. */
  function compile(def) {
    let master;
    if (typeof def.curve === "function") {
      master = new Float32Array(256);
      for (let i = 0; i < 256; i++) master[i] = clamp(def.curve(i / 255), 0, 1);
    } else master = curve(def.curve || IDENTITY);
    const luts = ["r", "g", "b"].map(key => {
      const channel = def[key] ? curve(def[key]) : null, lut = new Uint8ClampedArray(256);
      for (let i = 0; i < 256; i++) {
        let v = clamp(master[i], 0, 1);
        if (channel) { // lettura interpolata della curva di canale
          const p = v * 255, a = Math.floor(p), b = Math.min(255, a + 1);
          v = channel[a] + (channel[b] - channel[a]) * (p - a);
        }
        lut[i] = v * 255;
      }
      return lut;
    });
    let tint = null;
    if (def.shadows || def.highs) {
      const sh = def.shadows || [0, 0, 0], hi = def.highs || [0, 0, 0];
      tint = [0, 1, 2].map(c => {
        const table = new Float32Array(256);
        for (let i = 0; i < 256; i++) { const t = i / 255; table[i] = sh[c] * (1 - t) * (1 - t) + hi[c] * t * t; }
        return table;
      });
    }
    return { luts, tint, sat: def.sat === undefined ? 1 : def.sat, reds: def.reds === undefined ? null : def.reds, cool: def.cool || null, mono: def.mono || null, matrix: def.matrix || null };
  }

  /* Applica una pellicola compilata a un blocco di pixel RGBA.
     Ordine: matrice (incroci fra canali) → bianco e nero oppure saturazione
     → curve → viraggio. L'array Uint8ClampedArray arrotonda e limita da sé. */
  function applyLook(data, k) {
    const LR = k.luts[0], LG = k.luts[1], LB = k.luts[2], M = k.matrix, mono = k.mono, sat = k.sat, reds = k.reds, cool = k.cool, T = k.tint;
    for (let i = 0; i < data.length; i += 4) {
      let r = data[i], g = data[i + 1], b = data[i + 2];
      // Gli azzurri si riconoscono sui valori di partenza: un cielo pallido resta distinto da un bianco.
      let sky = cool ? (b - r) / 42 : 0; sky = sky < 0 ? 0 : sky > 1 ? 1 : sky;
      if (M) {
        const R = M[0] * r + M[1] * g + M[2] * b, G = M[3] * r + M[4] * g + M[5] * b, B = M[6] * r + M[7] * g + M[8] * b;
        r = R; g = G; b = B;
      }
      if (mono) r = g = b = mono[0] * r + mono[1] * g + mono[2] * b;
      else if (reds !== null) { // i rossi hanno una saturazione propria: restano accesi mentre il resto si spegne
        let m = (r - (g > b ? g : b)) / 70; m = m < 0 ? 0 : m > 1 ? 1 : m;
        const y = luma(r, g, b), s = sat + (reds - sat) * m; r = y + (r - y) * s; g = y + (g - y) * s; b = y + (b - y) * s;
      } else if (sat !== 1) { const y = luma(r, g, b); r = y + (r - y) * sat; g = y + (g - y) * sat; b = y + (b - y) * sat; }
      r = LR[r < 0 ? 0 : r > 255 ? 255 : (r + 0.5) | 0];
      g = LG[g < 0 ? 0 : g > 255 ? 255 : (g + 0.5) | 0];
      b = LB[b < 0 ? 0 : b > 255 ? 255 : (b + 0.5) | 0];
      if (T) { const y = (luma(r, g, b) + 0.5) | 0; const q = 1 - sky; r += T[0][y] * q; g += T[1][y] * q; b += T[2][y] * q; }
      if (sky) { r += cool[0] * sky; g += cool[1] * sky; b += cool[2] * sky; }
      data[i] = r; data[i + 1] = g; data[i + 2] = b;
    }
  }

  /* Geometria del ritaglio sulla sorgente già ruotata a passi di 90°. */
  function geometry(sw, sh, c) {
    const turn = c.rotation % 4, ow = turn % 2 ? sh : sw, oh = turn % 2 ? sw : sh;
    const [a, b] = c.ratio.split(":").map(Number), ratio = c.ratio === "original" ? ow / oh : a / b;
    const w = Math.min(ow, oh * ratio) * 100 / c.zoom, h = Math.min(oh, w / ratio);
    return { sw, sh, turn, w, h, x: (ow - w) * c.x / 100, y: (oh - h) * c.y / 100 };
  }

  /* Ingrandimento che compensa il raddrizzamento: ruotando di «angle» gradi
     un rettangolo w×h attorno al centro, questo fattore lo fa tornare a
     coprire l'intero riquadro senza angoli vuoti. */
  function straightenScale(w, h, angle) {
    const a = Math.abs(angle) * Math.PI / 180;
    return Math.cos(a) + Math.sin(a) * Math.max(w / h, h / w);
  }

  /* La stessa trasformazione come matrice affine [a, b, c, d, e, f], nella
     convenzione del canvas: porta i pixel della sorgente sw × sh in quelli del
     ritaglio w × h. Essendo invertibile, serve anche a sapere quale punto
     della foto si trova sotto il dito. */
  const times = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  function matrix(sw, sh, crop, w, h) {
    const d = geometry(sw, sh, crop), move = (x, y) => [1, 0, 0, 1, x, y], spin = a => [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0], steps = [];
    if (crop.angle || crop.flip) { // raddrizzamento e specchio attorno al centro del ritaglio
      steps.push(move(w / 2, h / 2));
      if (crop.angle) { const s = straightenScale(w, h, crop.angle); steps.push(spin(crop.angle * Math.PI / 180), [s, 0, 0, s, 0, 0]); }
      if (crop.flip) steps.push([-1, 0, 0, 1, 0, 0]);
      steps.push(move(-w / 2, -h / 2));
    }
    steps.push([w / d.w, 0, 0, h / d.h, 0, 0], move(-d.x, -d.y));
    if (d.turn === 1) steps.push(move(sh, 0), [0, 1, -1, 0, 0, 0]);
    if (d.turn === 2) steps.push(move(sw, sh), [-1, 0, 0, -1, 0, 0]);
    if (d.turn === 3) steps.push(move(0, sw), [0, -1, 1, 0, 0, 0]);
    return steps.reduce(times);
  }
  const project = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  function invert(m) {
    const D = m[0] * m[3] - m[1] * m[2];
    return [m[3] / D, -m[1] / D, -m[2] / D, m[0] / D, (m[2] * m[5] - m[3] * m[4]) / D, (m[1] * m[4] - m[0] * m[5]) / D];
  }

  const FRAMES = [
    ["none", "Nessuna"], ["white", "Margine bianco"], ["rough", "Portanegativi limato"],
    ["135", "Striscia 35 mm"], ["120", "Medio formato"], ["instant", "Istantanea"]
  ];

  /* Ingombro di una cornice attorno a un'immagine w×h.
     I margini sono proporzionali al lato corto, quindi la cornice ha lo
     stesso aspetto in anteprima e in esportazione. «bed» è il piano su cui
     poggia: se c'è, attorno all'oggetto ne resta visibile una striscia m. */
  function frameBox(w, h, type, bed = "none") {
    const u = Math.min(w, h), m = type === "none" || bed === "none" ? 0 : Math.max(1, Math.round(0.034 * u));
    let l = 0, t = 0, r = 0, b = 0;
    if (type === "white") l = t = r = b = 0.062 * u + m;
    else if (type === "rough") l = t = r = b = 0.098 * u + m;
    else if (type === "instant") { l = r = 0.064 * u + m; t = 0.072 * u + m; b = 0.262 * u + m; } // il serbatoio dei reagenti sta sotto
    else if (type === "120" || type === "135") { // fotogramma di 24 mm su 35, oppure di 56 mm su 61
      const mm = u / (type === "135" ? 24 : 56), side = (type === "135" ? 5.5 : 2.6) * mm + m, end = (type === "135" ? 3.7 : 6.2) * mm; // ai capi si vede l'inizio dei fotogrammi vicini
      if (w >= h) { t = b = side; l = r = end; } else { l = r = side; t = b = end; }
    }
    l = Math.round(l); t = Math.round(t); r = Math.round(r); b = Math.round(b);
    return { W: w + l + r, H: h + t + b, x: l, y: t, w, h, m };
  }

  /* Dimensioni finali: «max» limita il lato lungo dell'intera stampa,
     cornice compresa (0 = pixel nativi dell'area ritagliata). */
  function layout(sw, sh, crop, frame = "none", max = 0, bed = "none") {
    const d = geometry(sw, sh, crop), full = frameBox(d.w, d.h, frame, bed);
    let k = max ? Math.min(1, max / Math.max(full.W, full.H)) : 1, iw, ih, box;
    for (;;) { // gli arrotondamenti dei margini possono sforare di un pixel: si stringe finché rientra
      iw = Math.max(1, Math.round(d.w * k)); ih = Math.max(1, Math.round(d.h * k)); box = frameBox(iw, ih, frame, bed);
      if (!max || Math.max(box.W, box.H) <= max || (iw === 1 && ih === 1)) break;
      k *= 0.999;
    }
    return { iw, ih, W: box.W, H: box.H, x: box.x, y: box.y, m: box.m };
  }

  /* Ampiezza della grana densa in funzione della luminanza (0…1), relativa
     al massimo. I valori sono misurati su quattordici fotografie di
     riferimento: la grana resta viva nei neri e cala solo sulle luci. */
  const GRAIN_PROFILE = curve([[0, .8], [.05, .86], [.17, .97], [.31, 1], [.47, .95], [.63, .84], [.77, .67], [1, .4]]);

  // Stato neutro di uno sviluppo: è anche la definizione dei valori predefiniti.
  const blank = () => ({
    light: (typeof Develop !== "undefined" ? Develop : require("./develop.js")).blank(),
    film: { grain: 0, grainSize: 50, grainDeep: 0, halation: 0, bloom: 0, fade: 0, leak: 0, dust: 0, vignette: 0,
            frame: "none", frameSeed: 1, wear: 45, bed: "light", edge: "RAUCCI 400", sign: false, signature: "Biagio Raucci", seed: 4117 },
    crop: { ratio: "original", zoom: 100, x: 50, y: 50, rotation: 0, angle: 0, flip: false },
    ascii: { palette: "color", set: "classic", cols: 175, light: false },
    layers: [], lastSequence: 0,
    zones: [], lastZone: 0,             // parti della foto con regolazioni proprie (zones.js)
    aim: { focus: null, bright: null }  // soggetto e luce indicati a mano; null = stima automatica
  });

  return { VERSION, clamp, smooth, luma, rng, hash, curve, compile, applyLook, hasColour,
           geometry, straightenScale, matrix, project, invert, FRAMES, frameBox, layout, GRAIN_PROFILE, blank };
})();

if (typeof module !== "undefined") module.exports = Core;
