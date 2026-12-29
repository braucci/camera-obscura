"use strict";
/*
 * Camera Obscura — develop.js
 * Lo sviluppo vero e proprio: esposizione, bianchi e neri, luci e ombre,
 * curva, colore, dettaglio locale. Solo funzioni pure, nessun accesso al
 * DOM: si collauda con Node (vedi test/core.test.js).
 *
 * Tutto il calcolo avviene in virgola mobile e in un solo passaggio: i
 * valori si arrotondano a 8 bit una volta sola, alla fine. Un'alta luce
 * spinta oltre il bianco dall'esposizione resta quindi recuperabile con
 * «Alte luci» e «Bianchi».
 *
 *   bilanciamento ed esposizione (luce lineare) → foschia → luci e ombre
 *   (locali) → chiarezza e trama → bianchi, neri, contrasto, curve
 *   → miscelatore, vividezza, saturazione → viraggio
 */
const Develop = (() => {
  const { clamp, luma, rng, curve } = typeof Core !== "undefined" ? Core : require("./core.js");

  const step = (a, b, x) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;
  // Codifica sRGB, prolungata oltre 1 per non perdere le luci sovraesposte.
  const toLinear = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const toEncoded = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

  // Le otto famiglie di colore del miscelatore, con la tinta centrale in gradi.
  const BANDS = [["Rossi", 0], ["Aranci", 30], ["Gialli", 58], ["Verdi", 120], ["Acqua", 180], ["Blu", 222], ["Viola", 275], ["Magenta", 322]];

  /* Intervalli dei comandi: [minimo, massimo, valore predefinito]. */
  const RANGE = {
    exposure: [-300, 300, 0], contrast: [-100, 100, 0], high: [-100, 100, 0], shadow: [-100, 100, 0], white: [-100, 100, 0], black: [-100, 100, 0],
    temp: [-100, 100, 0], tint: [-100, 100, 0], vibrance: [-100, 100, 0], saturation: [-100, 100, 0],
    texture: [-100, 100, 0], clarity: [-100, 100, 0], dehaze: [-100, 100, 0],
    sharp: [0, 100, 0], sharpRadius: [0, 100, 50], sharpMask: [0, 100, 0], noise: [0, 100, 0], blur: [0, 100, 0]
  };
  const flat = () => [[0, 0], [1, 1]], zeros = () => [0, 0, 0, 0, 0, 0, 0, 0];
  function blank() {
    const l = {}; for (const k in RANGE) l[k] = RANGE[k][2];
    l.curve = { rgb: flat(), r: flat(), g: flat(), b: flat() };
    l.mix = { h: zeros(), s: zeros(), l: zeros() };
    l.grade = { shadow: [220, 0], mid: [35, 0], high: [45, 0], balance: 0 };
    return l;
  }
  const isFlat = p => p.length === 2 && p[0][0] === 0 && p[0][1] === 0 && p[1][0] === 1 && p[1][1] === 1;

  /* Ricostruisce uno sviluppo da dati esterni o di versioni precedenti:
     ciò che manca torna al valore neutro, ciò che eccede viene limitato. */
  function clean(raw) {
    const out = blank(), src = raw && typeof raw === "object" ? raw : {};
    const num = (v, lo, hi, d) => (v !== null && v !== "" && Number.isFinite(Number(v)) ? clamp(Number(v), lo, hi) : d);
    for (const k in RANGE) out[k] = num(src[k], ...RANGE[k]);
    for (const k of ["rgb", "r", "g", "b"]) {
      const pts = src.curve && Array.isArray(src.curve[k]) ? src.curve[k].filter(p => Array.isArray(p) && p.length >= 2 && p.every(v => Number.isFinite(Number(v)))).map(p => [clamp(Number(p[0]), 0, 1), clamp(Number(p[1]), 0, 1)]).sort((p, q) => p[0] - q[0]) : [];
      const unique = pts.filter((p, i) => !i || p[0] - pts[i - 1][0] > 0.004).slice(0, 16);
      if (unique.length > 1) out.curve[k] = unique;
    }
    for (const k of ["h", "s", "l"]) if (src.mix && Array.isArray(src.mix[k])) out.mix[k] = out.mix[k].map((d, i) => num(src.mix[k][i], -100, 100, 0));
    for (const k of ["shadow", "mid", "high"]) if (src.grade && Array.isArray(src.grade[k])) out.grade[k] = [num(src.grade[k][0], 0, 360, out.grade[k][0]), num(src.grade[k][1], 0, 100, 0)];
    if (src.grade) out.grade.balance = num(src.grade.balance, -100, 100, 0);
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Curve elementari (valori codificati, 0…1)                           */
  /* ------------------------------------------------------------------ */
  // Guadagni dei tre canali in luce lineare, normalizzati a luminanza costante.
  const WARM = 1, GREEN = 0.42;
  function balance(temp, tint) {
    const t = temp / 100 * WARM, n = tint / 100 * GREEN, g = [2 ** (t + n), 2 ** -n, 2 ** (n - t)], y = luma(...g);
    return g.map(v => v / y);
  }
  // Bianchi e neri spostano soltanto il proprio estremo della scala.
  const whites = (x, w) => x + w * 0.18 * step(0.45, 1, x);
  const blacks = (x, b) => x + b * 0.13 * (1 - step(0, 0.45, x));
  // Spalla: dove l'esposizione porta oltre il bianco, le luci si comprimono invece di tagliarsi.
  const shoulder = x => (x < 0.85 ? x : 0.85 + 0.15 * (1 - Math.exp((0.85 - x) / 0.15)));
  function contrast(x, c) {
    if (c < 0) return 0.5 + (x - 0.5) * (1 + 0.45 * c);
    const s = x * x * (3 - 2 * x); return lerp(x, (s + s * s * (3 - 2 * s)) / 2, c);
  }
  /* Luci e ombre agiscono sulla luminosità locale q, non sul singolo pixel. */
  function relight(q, high, shadow) {
    // Fra 0,35 e 0,9 la correzione cresce, poi resta costante: il contrasto vicino al bianco non si gonfia. Oltre 1 torna a crescere e recupera ciò che l'esposizione ha spinto fuori scala.
    const wh = step(0.35, 0.9, q) + Math.max(0, q - 1) * 3;
    const ws = Math.pow(Math.min(1, q / 0.28), 0.8) * (1 - step(0.28, 0.65, q));
    return Math.max(0, q + high * (high < 0 ? 0.18 : 0.14) * wh + shadow * (shadow < 0 ? 0.13 : 0.18) * ws);
  }

  /* ------------------------------------------------------------------ */
  /* Compilazione: dai comandi alle tabelle                              */
  /* ------------------------------------------------------------------ */
  const TOP = 2.7, N = 4096, SCALE = (N - 1) / TOP; // le tabelle coprono anche i valori oltre il bianco
  const NOISE = (() => { const r = rng(90210), t = new Float32Array(4096); for (let i = 0; i < 4096; i++) t[i] = r() - 0.5; return t; })();
  const hueVector = hue => { // direzione cromatica di una tinta, a luminanza nulla
    const f = n => { const k = (n + hue / 60) % 6; return 1 - Math.max(0, Math.min(1, Math.min(k, 4 - k))); }, c = [f(5), f(3), f(1)], y = luma(...c);
    return c.map(v => v - y);
  };

  function compile(l) {
    const u = k => l[k] / 100, ev = u("exposure"), g = balance(l.temp, l.tint).map(v => v * 2 ** ev);
    const k = {};
    k.input = g.map(gain => { const t = new Float32Array(256); for (let i = 0; i < 256; i++) t[i] = Math.min(TOP, toEncoded(toLinear(i / 255) * gain)); return t; });

    // Curva comune e curve dei canali, lette con interpolazione.
    const read = (t, x) => { const p = clamp(x, 0, 1) * 255, a = Math.floor(p), b = Math.min(255, a + 1); return t[a] + (t[b] - t[a]) * (p - a); };
    const shared = isFlat(l.curve.rgb) ? null : curve(l.curve.rgb), soft = clamp(Math.max(ev, Math.log2(Math.max(...g))), 0, 1);
    k.output = ["r", "g", "b"].map(ch => {
      const own = isFlat(l.curve[ch]) ? null : curve(l.curve[ch]), t = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        let x = blacks(whites(i / SCALE, u("white")), u("black"));
        if (soft) x = lerp(x, shoulder(x), soft);
        x = contrast(clamp(x, 0, 1), u("contrast"));
        if (shared) x = read(shared, x);
        if (own) x = read(own, x);
        t[i] = clamp(x, 0, 1);
      }
      return t;
    });

    k.local = !!(l.high || l.shadow || l.clarity); k.fine = !!l.texture; k.haze = u("dehaze"); k.maps = k.local || k.fine || !!l.dehaze;
    k.gain = new Float32Array(N); for (let i = 0; i < N; i++) { const q = Math.max(0.004, i / SCALE); k.gain[i] = clamp(relight(q, u("high"), u("shadow")) / q, 0.05, 5); }
    k.clarity = u("clarity") * (l.clarity > 0 ? 1.15 : 0.8); k.texture = u("texture") * (l.texture > 0 ? 1.5 : 0.85);

    /* Miscelatore: tre tabelle per grado di tinta. Fra i centri di due
       famiglie vicine il passaggio è a coseno, senza salti di colore. */
    const mixed = ["h", "s", "l"].some(m => l.mix[m].some(v => v));
    k.colour = mixed || !!l.saturation || !!l.vibrance; k.sat = 1 + u("saturation"); k.vibrance = u("vibrance");
    if (k.colour) {
      k.turn = new Float32Array(361); k.vivid = new Float32Array(361); k.light = new Float32Array(361);
      for (let d = 0; d <= 360; d++) {
        let i = BANDS.length - 1; while (i > 0 && BANDS[i][1] > d % 360) i--;
        const j = (i + 1) % BANDS.length, a = BANDS[i][1], b = j ? BANDS[j][1] : 360, t = (1 - Math.cos(Math.PI * ((d % 360) - a) / (b - a))) / 2;
        const at = m => lerp(l.mix[m][i], l.mix[m][j], t) / 100;
        k.turn[d] = at("h") * 32; const s = at("s"); k.vivid[d] = s < 0 ? 1 + s : 1 + s * 1.1; k.light[d] = at("l");
      }
    }
    // Viraggio a tre zone: tre pesi che si sovrappongono, spostati dal bilanciamento.
    const zones = ["shadow", "mid", "high"], tinted = zones.some(z => l.grade[z][1]);
    k.tint = null;
    if (tinted) {
      const dirs = zones.map(z => hueVector(l.grade[z][0]).map(v => v * l.grade[z][1] / 100 * 0.3)), bend = 2 ** (-l.grade.balance / 100);
      k.tint = [0, 1, 2].map(c => { const t = new Float32Array(256); for (let i = 0; i < 256; i++) { const y = i / 255, p = Math.pow(y, bend); t[i] = (dirs[0][c] * (1 - p) * (1 - p) + dirs[1][c] * 2.4 * p * (1 - p) + dirs[2][c] * p * p) * (0.3 + 0.7 * Math.min(1, y / 0.12)) * (0.45 + 0.55 * Math.min(1, (1 - y) / 0.1)); } return t; });
    }
    return k;
  }

  // Vero se i comandi richiedono il passaggio di sviluppo (nitidezza, rumore e sfocatura sono a parte).
  function active(l) {
    for (const k in RANGE) if (!["sharp", "sharpRadius", "sharpMask", "noise", "blur"].includes(k) && l[k]) return true;
    return Object.values(l.curve).some(p => !isFlat(p)) || ["h", "s", "l"].some(m => l.mix[m].some(v => v)) || ["shadow", "mid", "high"].some(z => l.grade[z][1]);
  }

  /* ------------------------------------------------------------------ */
  /* Mappe locali                                                        */
  /* ------------------------------------------------------------------ */
  // Media mobile separabile, normalizzata ai bordi. La passata verticale procede per righe intere: rispetta l'ordine dei dati in memoria ed è molto più rapida.
  function box(src, w, h, r) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h), acc = new Float64Array(w);
    for (let y = 0; y < h; y++) {
      const o = y * w; let s = 0, n = 0;
      for (let x = 0; x < Math.min(r, w); x++) { s += src[o + x]; n++; }
      for (let x = 0; x < w; x++) { if (x + r < w) { s += src[o + x + r]; n++; } if (x - r - 1 >= 0) { s -= src[o + x - r - 1]; n--; } tmp[o + x] = s / n; }
    }
    let n = 0;
    for (let y = 0; y < Math.min(r, h); y++, n++) for (let x = 0; x < w; x++) acc[x] += tmp[y * w + x];
    for (let y = 0; y < h; y++) {
      if (y + r < h) { const o = (y + r) * w; for (let x = 0; x < w; x++) acc[x] += tmp[o + x]; n++; }
      if (y - r - 1 >= 0) { const o = (y - r - 1) * w; for (let x = 0; x < w; x++) acc[x] -= tmp[o + x]; n--; }
      const o = y * w; for (let x = 0; x < w; x++) out[o + x] = acc[x] / n;
    }
    return out;
  }
  /* Filtro guidato (He, Sun, Tang): in ogni intorno approssima p con a·Y + b.
     Dove l'immagine è uniforme restituisce la media, dove c'è un contorno
     netto lo segue: luci, ombre e chiarezza non lasciano aloni. */
  function guided(Y, p, w, h, r, eps) {
    const mul = (a, b) => { const o = new Float32Array(a.length); for (let i = 0; i < o.length; i++) o[i] = a[i] * b[i]; return o; };
    const mY = box(Y, w, h, r), mp = p === Y ? mY : box(p, w, h, r), cY = box(mul(Y, Y), w, h, r), cp = p === Y ? cY : box(mul(Y, p), w, h, r), a = new Float32Array(w * h), b = new Float32Array(w * h);
    for (let i = 0; i < a.length; i++) { a[i] = (cp[i] - mY[i] * mp[i]) / (Math.max(0, cY[i] - mY[i] * mY[i]) + eps); b[i] = mp[i] - a[i] * mY[i]; }
    return [box(a, w, h, r), box(b, w, h, r)];
  }
  /* Calcola le mappe su una copia ridotta della foto (lato lungo MAP_SIDE).
     La dimensione è fissa: anteprima ed esportazione vedono le stesse mappe. */
  const MAP_SIDE = 480;
  function maps(data, w, h, k) {
    const n = w * h, Y = new Float32Array(n), [ER, EG, EB] = k.input, rgb = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    for (let i = 0; i < n; i++) { const r = rgb[0][i] = ER[data[4 * i]], g = rgb[1][i] = EG[data[4 * i + 1]], b = rgb[2][i] = EB[data[4 * i + 2]]; Y[i] = luma(r, g, b); }
    const m = { w, h, rows: [], air: [1, 1, 1] };
    if (k.haze) {
      // Canale scuro (He et al.): nella foschia anche il canale più buio di una zona è chiaro.
      const min = new Float32Array(n), dark = new Float32Array(n), r = Math.max(1, Math.round(Math.max(w, h) * 0.006));
      for (let i = 0; i < n; i++) min[i] = Math.min(rgb[0][i], rgb[1][i], rgb[2][i]);
      const across = new Float32Array(n); // minimo su una finestra quadrata: prima per righe, poi per colonne
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 9; for (let p = Math.max(0, x - r); p <= Math.min(w - 1, x + r); p++) if (min[y * w + p] < v) v = min[y * w + p]; across[y * w + x] = v; }
      dark.fill(9); for (let y = 0; y < h; y++) for (let q = Math.max(0, y - r); q <= Math.min(h - 1, y + r); q++) for (let x = 0, o = y * w, s = q * w; x < w; x++) if (across[s + x] < dark[o + x]) dark[o + x] = across[s + x];
      const cut = Float32Array.from(dark).sort()[Math.floor(n * 0.985)], sum = [0, 0, 0]; let count = 0;
      for (let i = 0; i < n; i++) if (dark[i] >= cut) { for (let c = 0; c < 3; c++) sum[c] += rgb[c][i]; count++; }
      m.air = sum.map(v => clamp(v / count, 0.55, 1.05)); const level = Math.min(...m.air);
      for (let i = 0; i < n; i++) dark[i] = Math.min(1, dark[i] / level);
      m.mist = guided(Y, dark, w, h, Math.round(Math.max(w, h) * 0.06), 0.0008);
    }
    if (k.local) m.wide = guided(Y, Y, w, h, Math.max(2, Math.round(Math.max(w, h) * 0.035)), 0.014);
    if (k.fine) m.near = guided(Y, Y, w, h, Math.max(1, Math.round(Math.max(w, h) * 0.0045)), 0.0016);
    return m;
  }

  /* ------------------------------------------------------------------ */
  /* Applicazione                                                        */
  /* ------------------------------------------------------------------ */
  /* Sviluppa una fascia di pixel RGBA larga W, che comincia alla riga y0 di
     un'immagine alta H. Le mappe si leggono con interpolazione bilineare. */
  function run(data, W, H, y0, k, m) {
    const [ER, EG, EB] = k.input, [PR, PG, PB] = k.output, G = k.gain, T = k.tint, rows = data.length / (4 * W), haze = k.haze, A = m ? m.air : null;
    const pairs = m ? [m.mist, m.wide, m.near] : [null, null, null], line = pairs.map(p => (p ? [new Float32Array(m.w), new Float32Array(m.w)] : null));
    let X0 = null, XF = null;
    if (m) { X0 = new Int32Array(W); XF = new Float32Array(W); for (let x = 0; x < W; x++) { const p = clamp((x + 0.5) / W * m.w - 0.5, 0, m.w - 1.001); X0[x] = p | 0; XF[x] = p - X0[x]; } }
    const [mist, wide, near] = line;
    for (let y = 0, i = 0; y < rows; y++) {
      if (m) {
        const p = clamp((y0 + y + 0.5) / H * m.h - 0.5, 0, Math.max(0, m.h - 1.001)), a = p | 0, f = p - a, b = Math.min(m.h - 1, a + 1);
        for (let q = 0; q < 3; q++) if (pairs[q]) for (let s = 0; s < 2; s++) { const src = pairs[q][s], dst = line[q][s]; for (let x = 0; x < m.w; x++) { const v = src[a * m.w + x]; dst[x] = v + (src[b * m.w + x] - v) * f; } }
      }
      const noise = ((y0 + y) * 1597) & 4095;
      for (let x = 0; x < W; x++, i += 4) {
        let r = ER[data[i]], g = EG[data[i + 1]], b = EB[data[i + 2]];
        if (m) {
          const j = X0[x], f = XF[x]; let Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          if (haze) {
            const ca = mist[0][j] + (mist[0][j + 1] - mist[0][j]) * f, cb = mist[1][j] + (mist[1][j + 1] - mist[1][j]) * f; let d = ca * Y + cb; d = d < 0 ? 0 : d > 1 ? 1 : d;
            if (haze > 0) { const t = Math.max(0.3, 1 - 0.6 * haze * d); r = (r - A[0]) / t + A[0]; g = (g - A[1]) / t + A[1]; b = (b - A[2]) / t + A[2]; r = r < 0 ? 0 : r; g = g < 0 ? 0 : g; b = b < 0 ? 0 : b; }
            else { const v = -haze * (0.2 + 0.5 * d); r += (A[0] - r) * v; g += (A[1] - g) * v; b += (A[2] - b) * v; }
          }
          let add = 0;
          if (near) { const ca = near[0][j] + (near[0][j + 1] - near[0][j]) * f, cb = near[1][j] + (near[1][j + 1] - near[1][j]) * f; add = (Y - ca * Y - cb) * k.texture; }
          if (wide) {
            const ca = wide[0][j] + (wide[0][j + 1] - wide[0][j]) * f, cb = wide[1][j] + (wide[1][j + 1] - wide[1][j]) * f, q = ca * Y + cb;
            const v = G[q <= 0 ? 0 : q >= TOP ? N - 1 : (q * SCALE) | 0], e = q - 0.5;
            add += (Y - q) * k.clarity * Math.max(0.25, 1 - 3 * e * e); r *= v; g *= v; b *= v; add *= v;
          }
          r += add; g += add; b += add;
        }
        r = PR[r <= 0 ? 0 : r >= TOP ? N - 1 : (r * SCALE + 0.5) | 0]; g = PG[g <= 0 ? 0 : g >= TOP ? N - 1 : (g * SCALE + 0.5) | 0]; b = PB[b <= 0 ? 0 : b >= TOP ? N - 1 : (b * SCALE + 0.5) | 0];
        if (k.colour) {
          const hi = r > g ? (r > b ? r : b) : g > b ? g : b, lo = r < g ? (r < b ? r : b) : g < b ? g : b, C = hi - lo;
          if (C > 0.0015) {
            let hue = hi === r ? (g - b) / C : hi === g ? 2 + (b - r) / C : 4 + (r - g) / C; hue *= 60; if (hue < 0) hue += 360;
            const d = hue | 0, fd = hue - d, S = C / hi; let Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            let s = k.sat * (k.vivid[d] + (k.vivid[d + 1] - k.vivid[d]) * fd);
            // La vividezza rinforza i colori spenti e tratta con riguardo gli incarnati.
            if (k.vibrance) { const skin = hue > 12 && hue < 52 ? 0.45 : 1; s *= 1 + k.vibrance * (k.vibrance > 0 ? (1 - S) * (1 - S) * 1.3 * skin : 0.75 * (1 - 0.4 * S)); }
            const turn = k.turn[d] + (k.turn[d + 1] - k.turn[d]) * fd, dl = k.light[d] + (k.light[d + 1] - k.light[d]) * fd;
            if (turn) { // ruota la tinta a luminanza costante
              let q = (hue + turn) / 60; q = q < 0 ? q + 6 : q >= 6 ? q - 6 : q; const z = C * (1 - Math.abs(q % 2 - 1));
              if (q < 1) { r = C; g = z; b = 0; } else if (q < 2) { r = z; g = C; b = 0; } else if (q < 3) { r = 0; g = C; b = z; } else if (q < 4) { r = 0; g = z; b = C; } else if (q < 5) { r = z; g = 0; b = C; } else { r = C; g = 0; b = z; }
              const o = Y - (0.2126 * r + 0.7152 * g + 0.0722 * b); r += o; g += o; b += o;
            }
            let Y2 = Y; if (dl) { const w = C > 0.55 ? 1 : C / 0.55; Y2 = Y + dl * w * (dl > 0 ? 0.5 * (1 - Y) : 0.62 * Y); }
            r = Y2 + (r - Y) * s; g = Y2 + (g - Y) * s; b = Y2 + (b - Y) * s;
            // Fuori gamma si riduce la saturazione, non si taglia il canale: la tinta non cambia.
            const top = r > g ? (r > b ? r : b) : g > b ? g : b, low = r < g ? (r < b ? r : b) : g < b ? g : b; let z = 1;
            if (top > 1) z = (1 - Y2) / (top - Y2); if (low < 0) z = Math.min(z, Y2 / (Y2 - low));
            if (z < 1) { r = Y2 + (r - Y2) * z; g = Y2 + (g - Y2) * z; b = Y2 + (b - Y2) * z; }
          }
        }
        if (T) { const y8 = ((0.2126 * r + 0.7152 * g + 0.0722 * b) * 255 + 0.5) | 0; r += T[0][y8]; g += T[1][y8]; b += T[2][y8]; }
        // Mezzo livello di rumore prima dell'arrotondamento: i cieli non si dividono in gradini.
        const z = NOISE[(noise + x) & 4095] * 0.9; data[i] = r * 255 + z; data[i + 1] = g * 255 + z; data[i + 2] = b * 255 + z;
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Aiuti: regolazione automatica e contagocce                          */
  /* ------------------------------------------------------------------ */
  /* Propone esposizione, bianchi, neri, luci e ombre dall'istogramma. È una
     base di partenza prudente, non un'interpretazione della foto. */
  function auto(data) {
    const hist = new Float32Array(256), n = data.length / 4;
    for (let i = 0; i < data.length; i += 4) hist[Math.round(luma(data[i], data[i + 1], data[i + 2]))]++;
    const at = q => { let s = 0; for (let i = 0; i < 256; i++) { s += hist[i]; if (s >= q * n) return i / 255; } return 1; };
    const mid = Math.max(0.03, at(0.5)), want = Math.log2(toLinear(0.42) / toLinear(mid)), ev = clamp(want * (want > 0 ? 0.38 : 0.22), -0.4, 0.9), push = v => toEncoded(toLinear(v) * 2 ** ev);
    const lo = push(at(0.004)), hi = push(at(0.996)), dark = at(0.25), bright = at(0.9);
    const white = clamp((0.97 - hi) / (0.18 * Math.max(0.3, step(0.45, 1, hi))), -0.7, 0.6), black = clamp((0.015 - lo) / (0.13 * Math.max(0.3, 1 - step(0, 0.45, lo))), -0.7, 0.3), r = v => Math.round(v * 100);
    return { exposure: r(ev), white: r(white), black: r(black), high: -r(clamp((push(bright) - 0.72) * 1.9, 0, 0.7)), shadow: r(clamp((0.2 - push(dark)) * 2.6, 0, 0.55)), contrast: 6, vibrance: 12 };
  }
  // Dato un colore che dovrebbe essere grigio, ricava temperatura e tinta che lo neutralizzano.
  function neutral([r, g, b]) {
    const [R, V, B] = [r, g, b].map(v => Math.log2(Math.max(0.002, toLinear(v / 255)))), t = clamp((B - R) / (2 * WARM), -1, 1), n = clamp((V - R - WARM * t) / (2 * GREEN), -1, 1);
    return { temp: Math.round(t * 100), tint: Math.round(n * 100) };
  }
  // Indice della famiglia di colore più vicina, oppure −1 se il punto è grigio.
  function bandOf([r, g, b]) {
    const hi = Math.max(r, g, b), C = hi - Math.min(r, g, b); if (C < 10) return -1;
    const hue = ((hi === r ? (g - b) / C : hi === g ? 2 + (b - r) / C : 4 + (r - g) / C) * 60 + 360) % 360, far = h => Math.min(Math.abs(h - hue), 360 - Math.abs(h - hue));
    return BANDS.reduce((best, band, i) => (far(band[1]) < far(BANDS[best][1]) ? i : best), 0);
  }

  return { BANDS, RANGE, MAP_SIDE, guided, blank, clean, isFlat, active, compile, maps, run, auto, neutral, bandOf, relight, whites, blacks };
})();

if (typeof module !== "undefined") module.exports = Develop;
