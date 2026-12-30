"use strict";
/*
 * Camera Obscura — matter.js
 * Materia: rumore, acqua sul vetro, macchie, nuvole, pennellate.
 * Sono funzioni pure su matrici di numeri, senza canvas: si provano in Node
 * (test/matter.test.js). Il motore le chiede a una risoluzione fissa e le
 * applica alla foto, così anteprima ed esportazione mostrano lo stesso disegno.
 *
 * Unità: le posizioni e le grandezze passate ai generatori sono frazioni del
 * lato lungo D del fotogramma; le matrici hanno W × H elementi, per righe.
 * «pick» estrae numeri in [0, 1): decide la composizione. Le migliaia di
 * particolari minuti usano un generatore proprio, avviato da una sola estrazione.
 */
const Matter = (() => {
  const { clamp, smooth, rng } = Core;
  const seedOf = pick => Math.floor(pick() * 4294967296) >>> 0;
  const step = (v, lo, hi) => smooth(clamp((v - lo) / (hi - lo), 0, 1));

  /* ------------------------------------------------------------------ */
  /* Rumore                                                              */
  /* ------------------------------------------------------------------ */
  /* Rumore a reticolo: valori casuali ai nodi interi, raccordati con un
     polinomio di quinto grado (derivate prima e seconda nulle ai nodi). */
  function noise(seed) {
    const t = new Float32Array(65536), r = rng(seed >>> 0); for (let i = 0; i < 65536; i++) t[i] = r();
    return (x, y) => {
      const X = Math.floor(x), Y = Math.floor(y), p = x - X, q = y - Y, u = p * p * p * (p * (p * 6 - 15) + 10), v = q * q * q * (q * (q * 6 - 15) + 10);
      const a = (Y & 255) << 8, b = ((Y + 1) & 255) << 8, c = X & 255, d = (X + 1) & 255, top = t[a + c] + (t[a + d] - t[a + c]) * u, low = t[b + c] + (t[b + d] - t[b + c]) * u;
      return top + (low - top) * v;
    };
  }
  /* Somma di ottave, ciascuna a frequenza doppia e ampiezza metà. Ogni ottava
     è ruotata di 37°: gli allineamenti del reticolo non si sommano. */
  function fbm(n, x, y, octaves) {
    let s = 0, w = 0.5, t = 0;
    for (let i = 0; i < octaves; i++) { s += w * n(x, y); t += w; w *= 0.5; const a = 1.62 * x - 1.222 * y + 17.3; y = 1.222 * x + 1.62 * y + 9.1; x = a; }
    return s / t;
  }
  // Un campo lento si calcola ogni k elementi e si interpola: stesso disegno, frazione del costo.
  function coarse(W, H, k, fn) {
    const D = Math.max(W, H), gw = Math.ceil(W / k) + 2, gh = Math.ceil(H / k) + 2, g = new Float32Array(gw * gh), out = new Float32Array(W * H);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) g[j * gw + i] = fn(i * k / D, j * k / D);
    for (let y = 0; y < H; y++) { const v = y / k, j = Math.floor(v), q = v - j; for (let x = 0; x < W; x++) { const u = x / k, i = Math.floor(u), p = u - i, o = j * gw + i, a = g[o] + (g[o + 1] - g[o]) * p, b = g[o + gw] + (g[o + gw + 1] - g[o + gw]) * p; out[y * W + x] = a + (b - a) * q; } }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Acqua sul vetro                                                     */
  /* ------------------------------------------------------------------ */
  /* Il vetro è descritto da tre matrici: h, spessore dell'acqua in elementi;
     fog, condensa opaca; wet, dove l'acqua ha un bordo che prende luce.
     La pendenza di h devia lo sguardo come fa una lente (engine.js, glass). */
  const pane = (W, H) => ({ W, H, h: new Float32Array(W * H), fog: new Float32Array(W * H), wet: new Float32Array(W * H) });

  /* Goccia: calotta ellittica dal contorno appena irregolare. rx, ry in
     elementi; «tall» moltiplica lo spessore, quindi quanto la goccia deforma. */
  function bead(m, x, y, rx, ry, turn, tall, R) {
    const { W, H, h, fog, wet } = m, c = Math.cos(turn), s = Math.sin(turn), far = Math.max(rx, ry) * 1.25, a = 0.1 * R(), b = 0.08 * R(), pa = R() * 6.28, pb = R() * 6.28, high = Math.min(rx, ry) * tall;
    for (let j = Math.max(0, Math.floor(y - far)), J = Math.min(H - 1, Math.ceil(y + far)); j <= J; j++) for (let i = Math.max(0, Math.floor(x - far)), I = Math.min(W - 1, Math.ceil(x + far)); i <= I; i++) {
      const dx = i - x, dy = j - y, p = (dx * c + dy * s) / rx, q = (dy * c - dx * s) / ry; let d = p * p + q * q; if (d > 1.5) continue;
      if (rx > 3) { const t = Math.atan2(q, p), k = 1 + a * Math.cos(2 * t + pa) + b * Math.cos(3 * t + pb); d /= k * k; }
      if (d >= 1) continue;
      const o = j * W + i, v = high * Math.pow(1 - d, 0.8); if (v > h[o]) h[o] = v; const e = Math.min(1, (1 - d) * 3); if (e > wet[o]) wet[o] = e; fog[o] *= 1 - e;
    }
  }
  /* Colatura: scende serpeggiando, spazza via ciò che incontra, lascia una
     striscia liscia dai bordi vivi e finisce in una goccia. */
  function run(m, n, x0, y0, y1, wide, sway, R) {
    const { W, H, h, fog, wet } = m, D = Math.max(W, H), s = R() * 200, lean = (R() - 0.5) * 0.09, top = Math.max(0, Math.round(y0 * D)), low = Math.min(H, Math.round(y1 * D)); let x = 0, r = 1;
    for (let j = top; j < low; j++) {
      const y = j / D; x = (x0 + lean * (y - y0) + sway * (0.8 * (n(y * 3.4 + s, 5.3) - 0.5) + 0.9 * (step(n(y * 5 + s, 47.9), 0.45, 0.55) - 0.5) * 0.5 + 0.2 * (n(y * 31 + s, 31.7) - 0.5))) * D; r = Math.max(0.7, wide * D * (0.6 + 0.8 * n(y * 16 + s, 71.1)) * Math.min(1, (j - top) / (wide * D * 6) + 0.25));
      for (let i = Math.max(0, Math.floor(x - r * 1.9)), I = Math.min(W - 1, Math.ceil(x + r * 1.9)); i <= I; i++) {
        const q = (i - x) / r, o = j * W + i, clear = 1 - step(Math.abs(q), 1, 1.9); h[o] *= 1 - clear; fog[o] *= 1 - 0.9 * clear; wet[o] *= 1 - clear;
        if (q * q < 1) { h[o] = r * 0.62 * Math.pow(1 - q * q * q * q, 0.9); wet[o] = Math.min(1, (1 - q * q) * 2.4) * 0.9; }
      }
    }
    if (low < H) bead(m, x, low, r * 1.5, r * 2, 0, 1.1, R);
  }

  // Condensa fitta: goccioline a perdita d'occhio, interrotte da passate e colature.
  function beads(W, H, pick, [fx, fy]) {
    const m = pane(W, H), D = Math.max(W, H), w = W / D, t = H / D, n = noise(seedOf(pick)), R = rng(seedOf(pick)), ox = pick() * 60, oy = pick() * 60, wipes = [];
    for (let k = 0, count = 2 + Math.floor(pick() * 2.99); k < count; k++) wipes.push({ x: w * (0.1 + 0.8 * pick()), y: t * (0.1 + 0.8 * pick()), a: (pick() - 0.5) * 2.6, len: 0.16 + 0.2 * pick(), wide: 0.02 + 0.035 * pick() });
    const cover = (x, y) => {
      let c = step(fbm(n, x * 3.4 + ox, y * 3.4 + oy, 4) + 0.1 * (n(x * 26, y * 9) - 0.5), 0.4, 0.5);
      for (const p of wipes) { const dx = x - p.x, dy = y - p.y, u = dx * Math.cos(p.a) + dy * Math.sin(p.a), v = dy * Math.cos(p.a) - dx * Math.sin(p.a) + 0.05 * Math.sin(u * 5), q = (1 - step(Math.abs(v), p.wide * 0.7, p.wide * 1.15)) * (1 - step(Math.abs(u), p.len * 0.7, p.len)); c *= 1 - 0.95 * q; }
      return c * (1 - 0.35 * Math.exp(-(((x - fx * w) / 0.11) ** 2 + ((y - fy * t) / 0.14) ** 2)));
    };
    m.fog.set(coarse(W, H, 6, (x, y) => 0.16 + 0.5 * cover(x, y)));
    for (const [pitch, big] of [[0.0043, 0], [0.0066, 1]]) for (let y = 0; y < t; y += pitch) for (let x = 0; x < w; x += pitch) {
      const u = x + (R() - 0.5) * pitch, v = y + (R() - 0.5) * pitch, roll = R(), size = R(), turn = (R() - 0.5) * 0.9, coarseHere = n(u * 6 + 90, v * 6 + 40) > 0.52; // zone a grana fine e zone a grana grossa
      if (coarseHere !== !!big || roll > cover(u, v)) continue;
      const r = pitch * D * (0.34 + 0.3 * size * size); bead(m, u * D, v * D, r, r * (1.05 + 0.5 * R()), turn, 0.72, R);
    }
    for (let k = 0; k < 26; k++) { const r = D * (0.003 + 0.006 * pick() ** 2); bead(m, pick() * W, pick() * H, r, r * (1 + 0.7 * pick()), (pick() - 0.5) * 0.6, 1.5, R); }
    for (let k = 0, count = 5 + Math.floor(pick() * 5); k < count; k++) { const y0 = t * (pick() * 0.7 - 0.12); run(m, n, w * pick(), y0, Math.min(t * 1.05, y0 + t * (0.25 + 0.8 * pick())), 0.0024 + 0.006 * pick() ** 2, 0.03 + 0.035 * pick(), R); }
    const gx = w * (0.15 + 0.7 * pick()), gy = t * (0.05 + 0.4 * pick()); // un fascio di colature sottili e parallele
    for (let k = 0; k < 7; k++) run(m, n, gx + (k - 3) * 0.013 + (pick() - 0.5) * 0.01, gy + 0.12 * pick(), gy + t * (0.3 + 0.45 * pick()), 0.0013 + 0.0014 * pick(), 0.016, R);
    return m;
  }

  // Gocce grosse: poche, irregolari, con un film d'acqua che fa ondeggiare la scena.
  function drops(W, H, pick, [fx, fy]) {
    const m = pane(W, H), D = Math.max(W, H), w = W / D, t = H / D, n = noise(seedOf(pick)), R = rng(seedOf(pick)), ox = pick() * 60, wave = coarse(W, H, 4, (x, y) => step(y / t, 0.2, 0.75) * step(fbm(n, x * 5 + ox, y * 3.4, 3), 0.42, 0.62) * fbm(n, x * 17, y * 11 + ox, 2) * 0.017);
    for (let i = 0; i < wave.length; i++) m.h[i] = wave[i] * D;
    for (let k = 0; k < 2; k++) { sweep(m.h, wave, W, H, 3, true); sweep(wave, m.h, W, H, 3, false); } // la pendenza deve variare con continuità
    for (let k = 0, count = 3 + Math.floor(pick() * 3.99); k < count; k++) { const y0 = t * (0.05 + 0.5 * pick()); run(m, n, w * pick(), y0, y0 + t * (0.18 + 0.4 * pick()), 0.003 + 0.005 * pick(), 0.035, R); }
    // più in basso le gocce si infittiscono
    for (const [count, small, big, tall] of [[1700, 0.0009, 0.0026, 0.9], [560, 0.0026, 0.0068, 1.25], [120, 0.0065, 0.014, 1.5], [22, 0.014, 0.026, 1.6]]) for (let k = 0; k < count; k++) {
      const y = 1 - pick() ** 1.7, x = pick(), r = D * (small + (big - small) * pick() ** 2), near = Math.hypot((x - fx) * w / 0.13, (y - fy) * t / 0.17); if (big > 0.012 && near < 1) continue;
      const slim = 0.58 + 0.3 * pick(), turn = (pick() - 0.5) * 0.4; if (big > 0.005 && R() < 0.35) bead(m, x * W + r * (R() - 0.5) * 2, y * H + r * R() * 1.4, r * 0.55, r * 0.4, turn, tall, R); // gocce che si sono fuse
      bead(m, x * W, y * H, r, r * slim, turn, tall / slim, R);
    }
    for (const v of [m.h, m.wet]) { sweep(v, wave, W, H, 1, true); sweep(wave, v, W, H, 1, false); } // toglie la seghettatura dai bordi delle gocce
    return m;
  }

  /* Tergicristallo. Si lavora in coordinate polari attorno al perno della
     spazzola: gli strappi del film d'acqua si allungano lungo l'arco, oltre il
     bordo del settore pulito le striature diventano radiali. */
  function wiper(W, H, pick) {
    const m = pane(W, H), D = Math.max(W, H), w = W / D, t = H / D, n = noise(seedOf(pick)), R = rng(seedOf(pick)), left = pick() > 0.5, ox = pick() * 50;
    const px = left ? -0.12 - 0.3 * pick() : w + 0.12 + 0.3 * pick(), py = t + 0.05 + 0.3 * pick(), rim = Math.hypot(px - (left ? w : 0), py - t * 0.35) * (0.82 + 0.14 * pick());
    const thick = coarse(W, H, 8, (x, y) => fbm(n, x * 2.7 + ox, y * 2.7 + 11, 4)), { h, fog, wet } = m;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = i / D, y = j / D, dx = x - px, dy = y - py, r = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx) * 1.05, o = j * W + i, edge = r - rim - 0.004 * (n(a * 40, 3.7) - 0.5);
      if (edge < 0) { // settore spazzato: strappi e fili lungo l'arco
        const hair = n(r * 420, a * 9 + ox), tear = 0.5 * n(r * 62 + ox, a * 13) + 0.3 * n(r * 150, a * 34) + 0.2 * n(r * 240, a * 120), film = tear + (thick[o] - 0.5) * 1.15 + (hair - 0.5) * 0.12, on = step(film, 0.5, 0.56);
        h[o] = D * 0.0026 * on * (0.55 + 0.9 * tear) + D * 0.0004 * hair; wet[o] = on * 0.92; fog[o] = 0.12 + 0.3 * on * step(thick[o], 0.45, 0.65);
      } else { // fuori settore: velo sporco e colature radiali
        const ray = n(a * 330 + ox, r * 7) * 0.6 + n(a * 120, r * 15) * 0.4, on = step(ray + (thick[o] - 0.5) * 0.6, 0.48, 0.6); h[o] = D * 0.0022 * on * ray; wet[o] = on * 0.7; fog[o] = 0.3 + 0.35 * on;
      }
      const ridge = Math.exp(-((edge / 0.0028) ** 2)); if (ridge > 0.02) { h[o] += D * 0.0042 * ridge; wet[o] = Math.max(wet[o], ridge * 0.95); fog[o] *= 1 - ridge; } // cordone d'acqua lasciato dalla spazzola
    }
    for (let k = 0; k < 420; k++) { const r = D * (0.0009 + 0.0026 * pick() ** 3), x = pick() * W, y = pick() * H; bead(m, x, y, r * (1 + pick()), r, Math.atan2(y / D - py, x / D - px) + 1.57, 1, R); }
    for (let k = 0; k < 12; k++) { const r = D * (0.002 + 0.0022 * pick()), x = pick() * W, y = pick() * H; bead(m, x, y, r * (2 + 1.6 * pick()), r, Math.atan2(y / D - py, x / D - px) + 1.57 + (pick() - 0.5) * 0.5, 2.2, R); } // gocce trascinate, scure e lucide
    return m;
  }

  // Pendenza dello spessore, limitata: [∂h/∂x, ∂h/∂y, condensa, bordo] per ogni elemento.
  function slopes({ W, H, h, fog, wet }) {
    const out = new Float32Array(4 * W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = y * W + x, gx = (h[y * W + Math.min(W - 1, x + 1)] - h[y * W + Math.max(0, x - 1)]) / 2, gy = (h[Math.min(H - 1, y + 1) * W + x] - h[Math.max(0, y - 1) * W + x]) / 2;
      out[4 * o] = clamp(gx, -1.8, 1.8); out[4 * o + 1] = clamp(gy, -1.8, 1.8); out[4 * o + 2] = fog[o]; out[4 * o + 3] = wet[o];
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Lastre e supporti                                                   */
  /* ------------------------------------------------------------------ */
  /* Macchie d'umidità: [chiaro, scuro, consumato] per ogni elemento. Le chiazze
     si addensano verso i margini e hanno un orlo più scuro, dove l'acqua si è
     fermata; «consumato» è il bordo della lastra mangiato dal tempo. */
  function stains(W, H, pick) {
    const D = Math.max(W, H), w = W / D, t = H / D, n = noise(seedOf(pick)), ox = pick() * 60, oy = pick() * 60, out = new Float32Array(3 * W * H), cx = w * (0.35 + 0.3 * pick()), cy = t * (0.45 + 0.25 * pick());
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = i / D, y = j / D, border = Math.min(x, w - x, y, t - y), far = step(Math.hypot((x - cx) / w, (y - cy) / t), 0.18, 0.62), a = fbm(n, x * 3.1 + ox, y * 3.1 + oy, 5), b = fbm(n, x * 11 - y * 7 + oy, x * 7 + y * 11 + ox, 5), f = fbm(n, x * 78 - y * 78, x * 78 + y * 78, 3);
      const v = a + 0.5 * (b - 0.5) + 0.22 * (f - 0.5) + 0.1 * (far - 0.5), crust = step(b + 0.55 * (f - 0.5), 0.34, 0.68), blot = step(v, 0.52, 0.66), tide = Math.exp(-(((v - 0.525) / 0.012) ** 2)), o = 3 * (j * W + i);
      out[o] = clamp(blot * (0.12 + 0.95 * crust), 0, 1) * (0.3 + 0.7 * far); out[o + 1] = clamp(0.3 * tide * far + step(0.5 - v, 0, 0.3) * (0.1 + 0.4 * (1 - crust)) * (0.2 + 0.8 * far) + 0.7 * (0.5 - f) * far, 0, 1);
      out[o + 2] = step(0.002 + 0.13 * Math.max(0, fbm(n, x * 4 + 31, y * 4 + 7, 3) - 0.47) + 0.016 * (b - 0.5) - border, -0.004, 0.008) * clamp(0.4 + 1.2 * (b - 0.3) + 0.8 * (f - 0.5), 0, 1);
    }
    return out;
  }
  // Emulsione sollevata: [caduta, orlo, superficie della lastra scoperta]. Un distacco ampio e squame allungate, sparse.
  function flakes(W, H, pick) {
    const D = Math.max(W, H), w = W / D, t = H / D, n = noise(seedOf(pick)), out = new Float32Array(3 * W * H), ox = pick() * 60, spots = [], side = pick() > 0.5;
    for (let k = 0; k < 3; k++) spots.push([(side === (k !== 1) ? 0.02 + 0.2 * pick() : 0.8 + 0.18 * pick()) * w, t * (0.15 + 0.7 * pick()), (k ? 0.022 : 0.062) + 0.035 * pick()]);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = i / D, y = j / D, a = fbm(n, x * 8 + ox, y * 21, 6), g = fbm(n, x * 46, y * 150 + ox, 4), s = fbm(n, x * 34 + 70, y * 118 + ox, 3), zone = n(x * 4 + 11, y * 4 + ox); let v = -1;
      for (const [cx, cy, r] of spots) v = Math.max(v, 1 - Math.hypot((x - cx) * 0.8, y - cy) / r + (a - 0.5) * 3.6 + (g - 0.5) * 1.1);
      const scale = s - 0.825 + 0.26 * (zone - 0.5), e = Math.max(v * 0.12, scale), o = 3 * (j * W + i);
      out[o] = step(e, 0, 0.005); out[o + 1] = Math.exp(-((e / 0.0045) ** 2)); out[o + 2] = g;
    }
    return out;
  }
  // Setole: segni sottilissimi verticali, uno strato obliquo e poche righe orizzontali.
  function bristles(W, H, pick) {
    const D = Math.max(W, H), n = noise(seedOf(pick)), a = 0.35 + 0.5 * pick(), c = Math.cos(a), s = Math.sin(a), ox = pick() * 40, out = new Float32Array(W * H), press = coarse(W, H, 8, (x, y) => fbm(n, x * 4 + ox, y * 4, 3));
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = i / D, y = j / D, p = press[j * W + i], up = n(x * 620, y * 17 + ox) + 0.6 * n(x * 270 + 9, y * 11), across = n((x * c + y * s) * 460 + ox, (y * c - x * s) * 14), flat = n(x * 12, y * 520);
      out[j * W + i] = (up / 1.6 - 0.5) * 1.15 * step(p, 0.3, 0.6) + (across - 0.5) * 0.9 * step(1 - p, 0.38, 0.62) + (flat - 0.5) * 0.14 + (p - 0.5) * 0.5;
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Aria                                                                */
  /* ------------------------------------------------------------------ */
  /* Cumuli. Un campo lento decide dove stanno le masse; sette ottave, le più
     fini «a sbuffi» (|2n − 1|, dorso tondo e solco netto), sfrangiano i bordi.
     Il valore è la densità: piena nel corpo, velata ai margini. */
  function clouds(W, H, pick) {
    const D = Math.max(W, H), n = noise(seedOf(pick)), k = noise(seedOf(pick)), ox = pick() * 60, oy = pick() * 60, out = new Float32Array(W * H), base = coarse(W, H, 6, (x, y) => fbm(k, x * 2.4 + ox, y * 3 + oy, 3)), bend = coarse(W, H, 4, (x, y) => fbm(k, x * 7 + oy, y * 7 + ox, 4));
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const o = j * W + i, b = bend[o]; let x = i / D * 5.2 + ox + 0.9 * b, y = j / D * 6 + oy - 0.9 * b, s = 0, g = 0.5, t = 0;
      for (let q = 0; q < 7; q++) { const e = n(x, y); s += g * (q > 1 ? 0.35 + 1.1 * Math.abs(e - 0.5) : e); t += g; g *= 0.6; const a = 1.62 * x - 1.222 * y + 5.1; y = 1.222 * x + 1.62 * y + 3.3; x = a; }
      const v = 0.8 * base[o] + s / t - 0.9; out[o] = Math.pow(clamp((v + 0.055) / 0.2, 0, 1), 1.15);
    }
    return out;
  }
  // Fumo: volute lente, deformate due volte su sé stesse, con una grana di fuliggine.
  function smoke(W, H, pick) {
    const n = noise(seedOf(pick)), ox = pick() * 60, oy = pick() * 60;
    return coarse(W, H, 2, (x, y) => { x = x * 2.3 + ox; y = y * 2.3 + oy; const a = fbm(n, x, y, 3), b = fbm(n, x + 5.2, y + 1.3, 3), c = fbm(n, x + 2.2 * a, y + 2.2 * b, 6), d = fbm(n, x * 5 + 3 * b, y * 5 + 3 * a, 4); return clamp((c - 0.5) * 3 + (d - 0.5) * 0.7 + 0.5, 0, 1); });
  }

  /* ------------------------------------------------------------------ */
  /* Pittura e fuoco                                                     */
  /* ------------------------------------------------------------------ */
  // Media mobile su una riga o una colonna di una matrice, bordi prolungati.
  function sweep(a, b, w, h, r, horizontal) {
    const step = horizontal ? 1 : w, len = horizontal ? w : h, lines = horizontal ? h : w, k = 1 / (2 * r + 1);
    for (let l = 0; l < lines; l++) { const o = horizontal ? l * w : l; let s = 0; for (let j = -r; j <= r; j++) s += a[o + clamp(j, 0, len - 1) * step];
      for (let p = 0; p < len; p++) { b[o + p * step] = s * k; s += a[o + Math.min(len - 1, p + r + 1) * step] - a[o + Math.max(0, p - r) * step]; } }
  }
  /* Filtro di Kuwahara a settori morbidi. Attorno a ogni punto si guardano
     otto macchie disposte in cerchio; ciascuna pesa quanto è uniforme (varianza
     bassa, peso alto). I contorni restano, le sfumature si raccolgono in
     campiture, come date a pennello. Medie e varianze delle macchie si
     ottengono sfocando una volta sola colore, luminosità e suo quadrato. */
  function paint(d, w, h, r) {
    const N = w * h, S = [0, 1, 2, 3, 4].map(() => new Float32Array(N)), t = new Float32Array(N), out = new Uint8ClampedArray(d.length), q = Math.max(1, Math.round(r * 0.5)), at = [];
    for (let i = 0; i < N; i++) { const a = d[4 * i], b = d[4 * i + 1], c = d[4 * i + 2], l = 0.299 * a + 0.587 * b + 0.114 * c; S[0][i] = a; S[1][i] = b; S[2][i] = c; S[3][i] = l; S[4][i] = l * l; }
    for (const s of S) for (let k = 0; k < 2; k++) { sweep(s, t, w, h, q, true); sweep(t, s, w, h, q, false); }
    for (let k = 0; k < 8; k++) at.push([Math.round(Math.cos(k * Math.PI / 4) * r), Math.round(Math.sin(k * Math.PI / 4) * r)]);
    const [A, B, C, L, Q] = S;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let a = 0, b = 0, c = 0, T = 0;
      for (let k = 0; k < 8; k++) { const u = x + at[k][0], v = y + at[k][1], o = (v < 0 ? 0 : v >= h ? h - 1 : v) * w + (u < 0 ? 0 : u >= w ? w - 1 : u), e = Math.max(0, Q[o] - L[o] * L[o]), g = 1 / (1 + e * e * e * 2e-3); a += g * A[o]; b += g * B[o]; c += g * C[o]; T += g; }
      const i = 4 * (y * w + x); out[i] = a / T; out[i + 1] = b / T; out[i + 2] = c / T; out[i + 3] = d[i + 3];
    }
    return out;
  }
  /* Sfocatura a disco, quella di un obiettivo vero: i punti chiari diventano
     cerchi dal bordo netto. La media si fa sui quadrati dei valori, vicini
     all'intensità della luce, così le luci non si spengono. */
  function disc(d, w, h, r) {
    const R = Math.floor(r), half = [], out = new Uint8ClampedArray(d.length), sums = [0, 1, 2].map(() => new Float64Array((w + 1) * h)); let area = 0;
    for (let k = -R; k <= R; k++) half.push(Math.floor(Math.sqrt(r * r - k * k)));
    for (let ch = 0; ch < 3; ch++) for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { const v = d[4 * (y * w + x) + ch]; s += v * v; sums[ch][y * (w + 1) + x + 1] = s; } }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let a = 0, b = 0, c = 0; area = 0;
      for (let k = -R; k <= R; k++) { const v = y + k < 0 ? 0 : y + k >= h ? h - 1 : y + k, q = half[k + R], lo = v * (w + 1) + Math.max(0, x - q), hi = v * (w + 1) + Math.min(w, x + q + 1); area += hi - lo; a += sums[0][hi] - sums[0][lo]; b += sums[1][hi] - sums[1][lo]; c += sums[2][hi] - sums[2][lo]; }
      const i = 4 * (y * w + x); out[i] = Math.sqrt(a / area); out[i + 1] = Math.sqrt(b / area); out[i + 2] = Math.sqrt(c / area); out[i + 3] = 255;
    }
    return out;
  }

  return { noise, fbm, coarse, step, beads, drops, wiper, slopes, stains, flakes, bristles, clouds, smoke, paint, disc };
})();

if (typeof module !== "undefined") module.exports = Matter;
