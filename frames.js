"use strict";
/*
 * Camera Obscura — frames.js
 * Cornici come oggetti: la carta di un'istantanea, una stampa ai sali
 * d'argento, una striscia di negativo. Ogni esemplare è diverso: il seme
 * decide tinta, difetti di fabbrica e incidenti, «usura» quanto si vedono.
 *
 * La cornice si compone di due strati, calcolati una volta sola e conservati:
 *   sotto  piano d'appoggio, ombra, oggetto (carta o pellicola)
 *   sopra  bordo della finestra, sviluppo disuguale, graffi, impronte
 * La foto sta in mezzo e resta dritta: a essere storti, di qualche decimo di
 * grado, sono i bordi dell'oggetto. Così le coordinate dell'app non cambiano.
 *
 * Unità: u è il lato corto della foto. Per la pellicola conta il millimetro:
 * mm = u / 24 nel 35 mm, u / 56 nel medio formato.
 */
const Frames = (() => {
  const { clamp, rng } = Core, { noise, fbm, step } = Matter, TAU = Math.PI * 2;
  const isFilm = type => type === "135" || type === "120";
  const defaultBed = type => (type === "instant" ? "dark" : "light");

  // Estrazioni a partire da un seme, con qualche scorciatoia.
  function dice(seed) {
    const r = rng(seed >>> 0);
    return { r, from: (a, b) => a + (b - a) * r(), chance: p => r() < p, one: list => list[Math.floor(r() * list.length)], seed: () => Math.floor(r() * 4294967296) >>> 0 };
  }

  /* Fori KS lungo una striscia di lunghezza len: ascissa sinistra di ciascuno,
     in millimetri. Passo 4,75 mm, foro 1,98 × 2,79 mm. */
  function holes(len, phase) { const out = []; for (let x = phase - 4.75; x < len + 1; x += 4.75) out.push(x); return out; }

  /* Contorno di un oggetto reale: quattro lati appena ondulati, angoli diversi
     fra loro. Restituisce punti [x, y], in senso orario. «deckle» è la
     profondità della dentellatura, come nelle stampe degli anni Cinquanta. */
  function outline(q, box, u, { radius = 0.012, wobble = 0.0012, skew = 0.0015, deckle = 0 } = {}) {
    const [x0, y0, x1, y1] = box, n = noise(q.seed()), jitter = () => (q.r() - 0.5) * 2 * skew * u, c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => [x + jitter(), y + jitter()]), R = c.map(() => radius * u * q.from(0.6, 1.5)), out = [];
    for (let i = 0; i < 4; i++) {
      const A = c[i], B = c[(i + 1) % 4], len = Math.hypot(B[0] - A[0], B[1] - A[1]), dx = (B[0] - A[0]) / len, dy = (B[1] - A[1]) / len, a = R[i], b = len - R[(i + 1) % 4], gap = Math.max(1, deckle ? u * 0.0022 : u * 0.008);
      const at = s => { let o = wobble * u * (n(s / u * 4 + i * 17, 0.5) - 0.5 + 0.3 * (n(s / u * 60 + i * 29, 7.3) - 0.5)); if (deckle) { const w = s / (u * 0.0155) + 0.6 * n(s / u * 30, i * 5 + 2.2), t = Math.abs(w % 1 - 0.5) * 2; o -= deckle * u * (0.25 + 0.75 * t * (0.6 + 0.8 * n(s / u * 45, i * 3 + 9))); } return [A[0] + dx * s + dy * o, A[1] + dy * s - dx * o]; };
      for (let s = a; s < b; s += gap) out.push(at(s)); out.push(at(b));
      const p = c[(i + 1) % 4], e = R[(i + 1) % 4], C = c[(i + 2) % 4], l2 = Math.hypot(C[0] - p[0], C[1] - p[1]), s0 = at(b), s1 = [p[0] + (C[0] - p[0]) / l2 * e, p[1] + (C[1] - p[1]) / l2 * e];
      for (let k = 1; k < 6; k++) { const t = k / 6, m = 1 - t; out.push([m * m * s0[0] + 2 * m * t * p[0] + t * t * s1[0], m * m * s0[1] + 2 * m * t * p[1] + t * t * s1[1]]); }
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  function create({ surface, ctx, release, reduced, blur, pixels, spot }) {
    const path = pts => { const p = new Path2D(); pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); return p; };
    const rgb = (c, a = 1) => "rgba(" + c.map(v => Math.round(clamp(v, 0, 255))).join(",") + "," + a + ")";
    const serif = px => "italic 400 " + px + "px Fraunces, 'Iowan Old Style', Palatino, Georgia, serif";
    const mono = (px, w = 600) => w + " " + px + "px 'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace", grotesk = px => "600 " + px + "px 'Space Grotesk', 'Helvetica Neue', Arial, sans-serif";

    /* ---------- Piano d'appoggio ---------- */
    function table(c, bed, film, q, u) {
      const g = ctx(c), w = c.width, h = c.height, base = bed === "dark" ? [17, 17, 18] : film ? [250, 248, 241] : [232, 230, 224];
      const a = g.createRadialGradient(w * q.from(0.3, 0.5), h * q.from(0.2, 0.45), 0, w / 2, h / 2, Math.hypot(w, h) * 0.62); a.addColorStop(0, rgb(base.map(v => v + (bed === "dark" ? 7 : 5)))); a.addColorStop(1, rgb(base.map(v => v - (bed === "dark" ? 6 : film ? 9 : 14)))); g.fillStyle = a; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 26; k++) { g.fillStyle = bed === "dark" ? "rgba(210,206,196," + q.from(0.06, 0.3) + ")" : "rgba(70,62,54," + q.from(0.05, 0.28) + ")"; g.beginPath(); g.arc(q.r() * w, q.r() * h, u * q.from(0.0004, 0.0011), 0, 7); g.fill(); }
    }
    // L'oggetto proietta due ombre: una larga e morbida, una stretta dove tocca il piano.
    function put(g, object, bed, u, thin = 1) {
      g.save(); g.shadowColor = bed === "dark" ? "rgba(0,0,0,.8)" : "rgba(38,30,22,.42)"; g.shadowBlur = u * 0.022 * thin; g.shadowOffsetX = u * 0.003 * thin; g.shadowOffsetY = u * 0.008 * thin; g.drawImage(object, 0, 0);
      g.shadowColor = "rgba(20,15,10,.5)"; g.shadowBlur = u * 0.0035 * thin; g.shadowOffsetX = u * 0.0006; g.shadowOffsetY = u * 0.0014 * thin; g.drawImage(object, 0, 0); g.restore();
    }
    // Spessore del bordo: filo di luce in alto a sinistra, d'ombra in basso a destra.
    function bevel(g, p, box, u, light, dark) {
      const a = g.createLinearGradient(box[0], box[1], box[2], box[3]); a.addColorStop(0, "rgba(255,253,246," + light + ")"); a.addColorStop(0.46, "rgba(255,253,246,0)"); a.addColorStop(0.54, "rgba(30,22,14,0)"); a.addColorStop(1, "rgba(30,22,14," + dark + ")");
      g.save(); g.clip(p); g.strokeStyle = a; g.lineWidth = Math.max(1.4, u * 0.0056); g.stroke(p); g.restore();
    }

    /* ---------- Carta ---------- */
    /* Superficie della carta: grana finissima, rilievo in luce radente,
       disuniformità ampie, ingiallimento che parte dai margini. «age» va da 0
       a 1. Dentro la foto si calcola solo una fascia, il resto non si vede. */
    function stock(c, box, b, u, q, { base, age, relief, spots, pitch }) {
      const n = noise(q.seed()), [x0, y0, x1, y1] = box, tan = [11, 22, 46], inset = u * 0.03, blot = [];
      for (let k = 0; k < spots; k++) blot.push([q.from(x0, x1), q.chance(0.5) ? q.from(y1 - (y1 - b.y - b.h), y1) : q.from(y0, y1), u * q.from(0.02, 0.075), q.from(0.25, 0.8)]);
      pixels(c, (d, w, top) => { for (let i = 0, y = top; i < d.length; y++) for (let x = 0; x < w; x++, i += 4) {
        if (x > b.x + inset && x < b.x + b.w - inset && y > b.y + inset && y < b.y + b.h - inset) { const jump = Math.floor(b.x + b.w - inset) - x; if (jump > 0) { x += jump - 1; i += 4 * (jump - 1); continue; } }
        const U = x / u, V = y / u, f = n(U * 900, V * 900) - 0.5, A = (U * 0.83 - V * 0.56) * pitch, B = (U * 0.56 + V * 0.83) * pitch, lit = n(A, B) - n(A + 0.1, B + 0.95) + 0.6 * (n(A * 2.1, B * 2.1) - n(A * 2.1 + 0.1, B * 2.1 + 0.95)), low = n(U * 3.3 + 40, V * 3.3) - 0.5 + 0.5 * (n(U * 11, V * 11 + 60) - 0.5), e = Math.min(x - x0, y - y0, x1 - x, y1 - y) / u;
        let old = age * Math.max(0, 0.3 + 0.95 * Math.exp(-Math.max(0, e) / 0.035) * (0.6 + n(U * 7 + 5, V * 7)) + 0.9 * low);
        for (const s of blot) { const r = Math.hypot(x - s[0], y - s[1]) / s[2] + 0.7 * (n(U * 19, V * 19) - 0.5); if (r < 1.1) old += s[3] * age * (0.3 * step(1 - r, 0, 0.5) + 0.75 * Math.exp(-(((r - 0.92) / 0.06) ** 2))); }
        const k = 1 + 0.02 * f + relief * lit + 0.02 * low; d[i] = base[0] * k - tan[0] * old; d[i + 1] = base[1] * k - tan[1] * old; d[i + 2] = base[2] * k - tan[2] * old; d[i + 3] = 255;
      } });
    }
    // Piega o ammaccatura: un filo scuro accanto a uno chiaro, a tratti.
    function crease(g, pts, u, strength) {
      for (const [dx, color] of [[0, "rgba(52,42,32," + 0.4 * strength + ")"], [u * 0.0014, "rgba(255,254,248," + 0.8 * strength + ")"]]) { g.strokeStyle = color; g.lineWidth = Math.max(0.7, u * 0.0011); g.lineJoin = "round"; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dx) : g.moveTo(x + dx, y + dx))); g.stroke(); }
    }
    const zigzag = (q, x0, y0, x1, y1, jag) => Array.from({ length: 9 }, (_, i) => { const t = i / 8, k = i && i < 8 ? (q.r() - 0.5) * jag : 0; return [x0 + (x1 - x0) * t + k, y0 + (y1 - y0) * t - k]; });
    // Angoli vissuti: l'orecchia di una piega e la carta che si sfibra.
    function corners(g, box, u, q, wear) {
      const [x0, y0, x1, y1] = box;
      for (const [x, y, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x1, y1, -1, -1], [x0, y1, 1, -1]]) {
        if (q.r() > 0.25 + wear * 0.75) continue; const a = u * q.from(0.016, 0.055) * (0.5 + wear), b = a * q.from(0.6, 1.5);
        const lit = g.createLinearGradient(x + sx * a * 0.6, y + sy * b * 0.6, x, y); lit.addColorStop(0, "rgba(60,48,36,0)"); lit.addColorStop(0.15, "rgba(60,48,36," + 0.16 * wear + ")"); lit.addColorStop(1, "rgba(60,48,36,0)"); g.fillStyle = lit; g.beginPath(); g.moveTo(x, y); g.lineTo(x + sx * a, y); g.lineTo(x, y + sy * b); g.fill();
        if (q.chance(0.35 + wear * 0.5)) crease(g, zigzag(q, x + sx * a, y, x, y + sy * b, u * 0.004), u, 0.35 + 0.6 * wear);
      }
      for (let k = Math.round(46 * wear); k > 0; k--) { const side = Math.floor(q.r() * 4), t = q.r() ** (q.chance(0.5) ? 2.5 : 1), f = q.chance(0.5) ? t : 1 - t, x = side < 2 ? (side ? x1 : x0) : x0 + (x1 - x0) * f, y = side < 2 ? y0 + (y1 - y0) * f : side === 2 ? y0 : y1; spot(g, x, y, u * q.from(0.002, 0.008), q.chance(0.7) ? "96,80,62" : "255,254,250", q.from(0.15, 0.5) * wear); }
    }
    // Sporco delle mani: velature grigie, più dense dove si afferra la foto.
    function handling(g, box, u, q, wear) {
      for (let k = Math.round(7 * wear); k > 0; k--) { const x = q.chance(0.5) ? q.from(box[0], box[0] + u * 0.1) : q.from(box[2] - u * 0.1, box[2]), y = q.from(box[1], box[3]); g.save(); g.translate(x, y); g.rotate(q.from(-0.6, 0.6)); g.scale(1, q.from(1.3, 2.6)); spot(g, 0, 0, u * q.from(0.02, 0.055), "84,74,64", q.from(0.05, 0.14) * wear * 1.5, 0.5); g.restore(); }
    }
    /* Impronta digitale: creste concentriche deformate e interrotte. */
    function fingerprint(g, x, y, r, q, color, alpha) {
      const n = noise(q.seed()), loop = q.from(0.12, 0.4); g.save(); g.translate(x, y); g.rotate(q.from(-0.9, 0.9)); g.lineWidth = Math.max(0.6, r * 0.036); g.lineCap = "round";
      for (let k = 1; k <= 15; k++) { const R = r * k / 15; let on = false; g.strokeStyle = "rgba(" + color + "," + alpha * (1 - (k / 16) ** 4) + ")"; g.beginPath();
        for (let t = 0; t <= 90; t++) { const a = t / 90 * TAU, e = R * (1 + 0.16 * (n(Math.cos(a) * 1.4 + 5, Math.sin(a) * 1.4 + k * 0.09) - 0.5)), px = Math.cos(a) * e * 0.72, py = Math.sin(a) * e + loop * R * Math.cos(a) * 0.5, ink = n(px / r * 5 + 20, py / r * 5) > 0.36 && n(px / r * 17, py / r * 17 + 9) > 0.27; if (ink && on) g.lineTo(px, py); else if (ink) g.moveTo(px, py); on = ink; } g.stroke(); }
      g.restore();
    }

    /* ---------- Istantanea ---------- */
    function instant(lay, look) {
      const { W, H, b, u, wear } = look, q = dice(look.seed), box = [look.m, look.m, W - look.m, H - look.m], under = surface(W, H), over = surface(W, H), g = ctx(under), o = ctx(over);
      const age = clamp(wear * q.from(0.35, 1.25), 0, 1), base = q.one([[241, 240, 235], [243, 239, 230], [238, 238, 236], [240, 236, 224]]), full = look.bed === "none", edge = path(outline(q, full ? [-u * 0.01, -u * 0.01, W + u * 0.01, H + u * 0.01] : box, u, { radius: 0.019, wobble: 0.0016, skew: 0.0024 })), card = surface(W, H), k = ctx(card);
      stock(card, box, b, u, q, { base, age, relief: 0.026, pitch: 640, spots: Math.round(wear * q.from(0, 3.4)) });
      /* Il serbatoio dei reagenti, sotto la foto: appena in rilievo, con la
         piega di chiusura e i segni dei rulli che lo hanno schiacciato. */
      const low = b.y + b.h, deep = box[3] - low, a = k.createLinearGradient(0, low, 0, box[3]); a.addColorStop(0, "rgba(60,50,38,.05)"); a.addColorStop(0.1, "rgba(255,255,255,.12)"); a.addColorStop(0.5, "rgba(255,255,255,0)"); a.addColorStop(1, "rgba(60,50,38,.09)"); k.fillStyle = a; k.fillRect(0, low, W, deep);
      const fold = low + deep * q.from(0.2, 0.3), tilt = u * q.from(-0.002, 0.002); crease(k, zigzag(q, box[0], fold - tilt, box[2], fold + tilt, u * 0.0008), u, 0.16 + 0.2 * wear);
      for (const x of [b.x + b.w * q.from(0.1, 0.2), b.x + b.w * q.from(0.78, 0.9)]) { const s = k.createLinearGradient(x - u * 0.02, 0, x + u * 0.02, 0); s.addColorStop(0, "rgba(60,50,38,0)"); s.addColorStop(0.5, "rgba(60,50,38," + (0.02 + 0.05 * wear) + ")"); s.addColorStop(1, "rgba(60,50,38,0)"); k.fillStyle = s; k.fillRect(x - u * 0.02, low, u * 0.04, deep); }
      if (q.chance(wear * 0.8)) { const x = q.from(box[0], box[2]), y = q.from(low + deep * 0.3, box[3]); crease(k, zigzag(q, x, y, x + u * q.from(-0.12, 0.12), y + u * q.from(-0.05, 0.05), u * 0.006), u, 0.3 * wear + 0.12); }
      corners(k, box, u, q, wear); handling(k, box, u, q, wear);
      if (q.chance(0.25 + 0.6 * wear)) fingerprint(k, q.from(b.x, b.x + b.w), q.from(low + deep * 0.35, low + deep * 0.75), u * q.from(0.05, 0.07), q, "92,80,70", 0.07 + 0.11 * wear);
      k.globalCompositeOperation = "destination-in"; k.fillStyle = "#000"; k.fill(edge); k.globalCompositeOperation = "source-over"; if (!full) bevel(k, edge, box, u, 0.75, 0.42);
      if (full) g.drawImage(card, 0, 0); else { table(under, look.bed, false, q, u); put(g, card, look.bed, u); }

      /* Finestra: la carta copre di poco la foto, con angoli non perfetti. */
      const hole = path(outline(q, [b.x + u * 0.002, b.y + u * 0.002, b.x + b.w - u * 0.002, b.y + b.h - u * 0.002], u, { radius: 0.0065, wobble: 0.0016, skew: 0.0014 })), ring = new Path2D(); ring.rect(b.x - 3, b.y - 3, b.w + 6, b.h + 6); ring.addPath(hole);
      chemistry(o, hole, b, u, q, wear);
      o.save(); o.clip(hole);
      for (const [x, y, dx, dy, depth, alpha] of [[b.x, b.y, 0, 1, 0.016, 0.34], [b.x, b.y, 1, 0, 0.012, 0.24], [b.x, b.y + b.h, 0, -1, 0.006, 0.12], [b.x + b.w, b.y, -1, 0, 0.006, 0.12]]) { const s = o.createLinearGradient(x, y, x + dx * depth * u, y + dy * depth * u); s.addColorStop(0, "rgba(14,11,8," + alpha + ")"); s.addColorStop(0.35, "rgba(14,11,8," + alpha * 0.4 + ")"); s.addColorStop(1, "rgba(14,11,8,0)"); o.fillStyle = s; o.fillRect(b.x, b.y, b.w, b.h); } // la foto sta un decimo di millimetro più in basso
      const shine = o.createLinearGradient(b.x, b.y + b.h * q.from(0, 0.3), b.x + b.w, b.y + b.h * q.from(0.5, 1)); shine.addColorStop(0.15, "rgba(255,255,255,0)"); shine.addColorStop(0.36, "rgba(255,255,255,.05)"); shine.addColorStop(0.44, "rgba(255,255,255,.02)"); shine.addColorStop(0.62, "rgba(255,255,255,0)"); o.fillStyle = shine; o.fillRect(b.x, b.y, b.w, b.h);
      scuffs(o, b, u, q, wear); o.restore();
      o.save(); o.clip(ring, "evenodd"); o.drawImage(card, 0, 0); o.restore(); release(card);
      o.strokeStyle = "rgba(34,26,18,.5)"; o.lineWidth = Math.max(0.8, u * 0.0014); o.stroke(hole); o.save(); o.translate(u * 0.0018, u * 0.0018); o.strokeStyle = "rgba(255,255,252,.5)"; o.lineWidth = Math.max(0.7, u * 0.001); o.clip(ring, "evenodd"); o.stroke(hole); o.restore();
      return { under, over };
    }
    /* Sviluppo disuguale: la pasta dei reagenti non arriva sempre ai margini.
       Restano una frangia chiara o bruna, mancanze negli angoli in alto,
       qualche lunetta e striature nel verso dei rulli. */
    function chemistry(o, hole, b, u, q, wear) {
      const k = Math.min(1, 1100 / Math.max(b.w, b.h)), w = Math.max(2, Math.round(b.w * k)), h = Math.max(2, Math.round(b.h * k)), s = surface(w, h), t = ctx(s), im = t.createImageData(w, h), d = im.data, U = u * k, n = noise(q.seed()), shift = q.r() * 50, force = 0.35 + wear;
      const sides = [q.from(0.5, 1.5), q.from(0.1, 1), q.from(0.2, 1.2), q.from(0.1, 1)], bare = q.one([[229, 214, 178], [222, 206, 176], [206, 214, 210], [232, 206, 160]]), rust = q.one([[158, 98, 52], [128, 84, 60], [176, 116, 58]]), lack = q.chance(0.35 + 0.4 * wear) ? q.from(0.05, 0.16) * force : 0, left = q.chance(0.5), bites = Array.from({ length: Math.round(q.from(0, 3) * force) }, () => [q.r(), q.chance(0.75), q.from(0.012, 0.04)]), streaks = q.from(0, 0.85) * wear;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const X = x / U, Y = y / U, e = [Y, (w - x) / U, (h - y) / U, X]; let a = 0, r = 0;
        for (let i = 0; i < 4; i++) if (e[i] < 0.09) { const along = i % 2 ? Y : X, reach = sides[i] * force * (0.003 + 0.05 * Math.max(0, n(along * 3.4 + shift + i * 13, 2.5) - 0.42) + 0.008 * n(along * 34 + i * 7, 8.5)); a = Math.max(a, step(reach - e[i], -0.0035, 0.004)); r = Math.max(r, Math.exp(-(((e[i] - reach) / 0.0075) ** 2)) * 0.6 * sides[i]); }
        if (lack) { const c = (left ? X : w / U - X) + Y * 1.15 + 0.05 * (n(X * 9 + 3, Y * 9) - 0.5) + 0.016 * (n(X * 46, Y * 46) - 0.5); a = Math.max(a, step(lack - c, -0.004, 0.008)); r = Math.max(r, Math.exp(-(((c - lack) / 0.02) ** 2)) * 0.8); }
        for (const [f, top, R] of bites) { const c = Math.hypot((X - f * w / U) * 0.62, top ? Y + R * 0.35 : h / U - Y + R * 0.35) / R + 0.5 * (n(X * 24 + f * 40, Y * 24) - 0.5); if (c < 1.6) { a = Math.max(a, step(1 - c, -0.03, 0.05)); r = Math.max(r, Math.exp(-(((c - 1.05) / 0.12) ** 2)) * 0.8); } }
        const line = streaks * Math.max(0, n(X * 70 + 9, Y * 0.9) - 0.7) * 0.5, A = clamp(a * 0.94, 0, 1), B = clamp(r * 0.55 * Math.min(1, force) * (0.5 + n(X * 14, Y * 14)), 0, 1) * (1 - A), T = A + B + line * (1 - A); if (T < 0.004) continue;
        const i = 4 * (y * w + x), g = 10 * (n(X * 60, Y * 60) - 0.5); for (let c = 0; c < 3; c++) d[i + c] = (bare[c] * A + rust[c] * B + 236 * line * (1 - A)) / T + g; d[i + 3] = 255 * Math.min(1, T);
      }
      t.putImageData(im, 0, 0); o.save(); o.clip(hole); o.imageSmoothingQuality = "high"; o.drawImage(s, b.x, b.y, b.w, b.h); o.restore(); release(s);
    }
    // Graffietti, polvere e un'impronta sulla superficie lucida.
    function scuffs(o, b, u, q, wear) {
      for (let k = Math.round(26 * wear); k > 0; k--) { const x = q.from(b.x, b.x + b.w), y = q.from(b.y, b.y + b.h), a = q.r() * TAU, l = u * q.from(0.008, 0.07) * (q.chance(0.12) ? 4 : 1), bow = q.from(-0.12, 0.12) * l; o.strokeStyle = "rgba(255,252,244," + q.from(0.06, 0.26) + ")"; o.lineWidth = Math.max(0.5, u * q.from(0.0004, 0.0011)); o.beginPath(); o.moveTo(x, y); o.quadraticCurveTo(x + Math.cos(a) * l / 2 - Math.sin(a) * bow, y + Math.sin(a) * l / 2 + Math.cos(a) * bow, x + Math.cos(a) * l, y + Math.sin(a) * l); o.stroke(); }
      for (let k = Math.round(60 * wear); k > 0; k--) { o.fillStyle = q.chance(0.8) ? "rgba(250,247,238," + q.from(0.2, 0.7) + ")" : "rgba(20,16,12," + q.from(0.2, 0.6) + ")"; o.beginPath(); o.ellipse(q.from(b.x, b.x + b.w), q.from(b.y, b.y + b.h), u * q.from(0.0005, 0.0018), u * q.from(0.0004, 0.0012), q.r() * 3, 0, 7); o.fill(); }
      if (q.chance(0.15 + 0.6 * wear)) { const side = q.chance(0.5); fingerprint(o, side ? b.x + b.w * q.from(0.03, 0.16) : b.x + b.w * q.from(0.84, 0.97), q.from(b.y + b.h * 0.55, b.y + b.h * 0.96), u * q.from(0.055, 0.075), q, "255,250,240", 0.07 + 0.13 * wear); }
    }

    /* ---------- Stampe su carta ---------- */
    function print(lay, look, filed) {
      const { W, H, b, u, wear } = look, q = dice(look.seed), box = [look.m, look.m, W - look.m, H - look.m], under = surface(W, H), over = surface(W, H), g = ctx(under), o = ctx(over), full = look.bed === "none", age = clamp(wear * q.from(0.4, 1.4), 0, 1), deckled = !filed && !full && q.chance(0.4);
      const base = q.one([[243, 240, 231], [240, 238, 233], [244, 238, 224], [238, 235, 226]]), edge = path(outline(q, full ? [-u * 0.01, -u * 0.01, W + u * 0.01, H + u * 0.01] : box, u, deckled ? { radius: 0.004, wobble: 0.002, skew: 0.002, deckle: q.from(0.006, 0.011) } : { radius: 0.0025 + 0.006 * wear, wobble: 0.0014, skew: 0.003 })), card = surface(W, H), k = ctx(card);
      stock(card, box, b, u, q, { base, age, relief: q.from(0.018, 0.045), pitch: q.from(330, 620), spots: Math.round(wear * q.from(0, 4)) }); corners(k, box, u, q, wear); handling(k, box, u, q, wear * 0.8);
      if (wear > 0.3 && q.chance(0.3)) for (const [x, y] of [[(box[0] + b.x) / 2, (box[1] + b.y) / 2], [(box[2] + b.x + b.w) / 2, (box[1] + b.y) / 2]]) { const X = x + u * q.from(-0.006, 0.006), Y = y + u * q.from(-0.006, 0.006); spot(k, X, Y, u * 0.017, "122,74,36", 0.4 * wear, 0.45); spot(k, X, Y, u * 0.0042, "18,14,12", 0.9, 0.75); } // fori di puntina, con la ruggine attorno
      k.globalCompositeOperation = "destination-in"; k.fillStyle = "#000"; k.fill(edge); k.globalCompositeOperation = "source-over"; if (!full) bevel(k, edge, box, u, 0.6, 0.36);
      if (full) g.drawImage(card, 0, 0); else { table(under, look.bed, false, q, u); put(g, card, look.bed, u, 0.8); } release(card);
      if (filed) carrier(o, b, u, q, wear); else { // il marginatore non è mai del tutto a contatto: il bordo sfuma di un soffio
        const p = path(outline(q, [b.x + u * 0.0012, b.y + u * 0.0012, b.x + b.w - u * 0.0012, b.y + b.h - u * 0.0012], u, { radius: 0.001, wobble: 0.0012, skew: 0.0016 })), ring = new Path2D(); ring.rect(b.x - 2, b.y - 2, b.w + 4, b.h + 4); ring.addPath(p); o.fillStyle = rgb(base.map((v, i) => v - age * [5, 11, 24][i])); o.fill(ring, "evenodd"); o.strokeStyle = rgb(base, 0.4); o.lineWidth = Math.max(0.8, u * 0.0016); o.stroke(p);
      }
      o.save(); o.beginPath(); o.rect(b.x, b.y, b.w, b.h); o.clip(); scuffs(o, b, u, q, wear * 0.75);
      if (q.chance(wear * 0.55)) { const c = q.chance(0.5), x = c ? b.x : b.x + b.w, y = q.chance(0.5) ? b.y : b.y + b.h, sx = c ? 1 : -1, sy = y === b.y ? 1 : -1, a = u * q.from(0.08, 0.26); crease(o, zigzag(q, x + sx * a, y, x, y + sy * a * q.from(0.6, 1.4), u * 0.006), u, 0.3 + 0.5 * wear); } // piega d'angolo che spacca l'emulsione
      o.restore(); return { under, over };
    }
    /* Portanegativi limato a mano: l'ingranditore stampa in nero il bordo della
       pellicola e i segni della lima. Il profilo è diverso su ogni lato. */
    function carrier(o, b, u, q, wear) {
      const pad = Math.ceil(u * 0.075), w = b.w + 2 * pad, h = b.h + 2 * pad, k = Math.min(1, 1700 / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k), s = surface(W, H), t = ctx(s), im = t.createImageData(W, H), d = im.data, n = noise(q.seed()), U = u * k, P = pad * k, wide = [0, 1, 2, 3].map(() => q.from(0.008, 0.03)), rag = [0, 1, 2, 3].map(() => q.from(0.5, 1.7)), bw = b.w * k, bh = b.h * k;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const X = x - P, Y = y - P, e = [-Y, X - bw, Y - bh, -X], out = Math.max(...e) / U; if (out < -0.022) { x = Math.max(x, Math.floor(P + bw - 0.022 * U)); continue; } // dentro la foto non c'è bordo
        const i = e.indexOf(Math.max(...e)), along = (i % 2 ? Y : X) / U, f = n(along * 5 + i * 31, 1.5) * 0.65 + n(along * 21 + i * 11, 4.5) * 0.35, hair = Math.max(0, n(along * 150 + i * 5, out * 14) - 0.62) * n(along * 9 + i * 23, 3.3), T = wide[i] + rag[i] * (0.034 * (f - 0.4) + 0.016 * hair) + 0.0016 * (n(X / U * 240, Y / U * 240) - 0.5), B = -0.0012 - rag[i] * 0.013 * Math.max(0, n(along * 11 + i * 19, 9.5) - 0.52) - 0.0022 * n(along * 90, i * 3 + 0.5);
        const a = step(T - out, -0.0012, 0.0022) * step(out - B, -0.0006, 0.0016); if (a <= 0) continue; const j = 4 * (y * W + x), v = 13 + 12 * n(X / U * 60, Y / U * 60); d[j] = v + 2; d[j + 1] = v; d[j + 2] = v - 1; d[j + 3] = 255 * a * (0.93 + 0.07 * n(X / U * 26, Y / U * 26));
      }
      t.putImageData(im, 0, 0); o.imageSmoothingQuality = "high"; o.drawImage(s, b.x - pad, b.y - pad, w, h); release(s);
      for (let j = Math.round(q.from(8, 24)); j > 0; j--) { const side = Math.floor(q.r() * 4), f = q.r(), l = u * q.from(0.006, 0.03) * (0.6 + wear), a = [-1.57, 0, 1.57, 3.14][side] + q.from(-0.35, 0.35), x = side % 2 ? (side === 1 ? b.x + b.w : b.x) : b.x + b.w * f, y = side % 2 ? b.y + b.h * f : side ? b.y + b.h : b.y, z = u * wide[side] * 0.6; o.strokeStyle = "rgba(16,13,12," + q.from(0.4, 0.95) + ")"; o.lineWidth = Math.max(0.6, u * q.from(0.0005, 0.0018)); o.beginPath(); o.moveTo(x + Math.cos(a) * z, y + Math.sin(a) * z); o.lineTo(x + Math.cos(a) * (z + l), y + Math.sin(a) * (z + l)); o.stroke(); } // colpi di lima
    }

    /* ---------- Pellicola ---------- */
    /* Si disegna sempre distesa in orizzontale, poi la si ruota se la foto è
       verticale. L'asse x corre lungo la pellicola. */
    function strip(lay, look) {
      const small = look.type === "135", { u, wear } = look, mm = u / (small ? 24 : 56), upright = look.b.h > look.b.w, W = upright ? look.H : look.W, H = upright ? look.W : look.H, b = upright ? { x: look.b.y, y: look.W - look.b.x - look.b.w, w: look.b.h, h: look.b.w } : look.b, q = dice(look.seed), full = look.bed === "none";
      const under = surface(W, H), over = surface(W, H), g = ctx(under), o = ctx(over), y0 = look.m, y1 = H - look.m, tone = q.one([[23, 19, 17], [20, 18, 17], [27, 21, 17], [18, 18, 19]]), turn = full ? 0 : q.from(-0.0022, 0.0022);
      // Un capo può essere tagliato con le forbici; altrimenti la striscia prosegue fuori campo.
      const cut = !full && q.chance(0.42) ? (q.chance(0.5) ? -1 : 1) : 0, end = (b.x - 0.35 * mm) * q.from(0.25, 0.55), lean = mm * q.from(-0.5, 0.5), xa = cut < 0 ? end : -mm * 2, xb = cut > 0 ? W - end : W + mm * 2, body = path([[xa - (cut < 0 ? lean : 0), y0], [xb + (cut > 0 ? lean : 0), y0], [xb - (cut > 0 ? lean : 0), y1], [xa + (cut < 0 ? lean : 0), y1]]);
      const gaps = []; // tutto ciò che è vuoto nella pellicola: fori e strappi
      const film = surface(W, H), k = ctx(film), n = noise(q.seed()), across = y1 - y0, warm = look.bed === "light" ? 1 : 0.35;
      pixels(film, (d, w, top) => { for (let i = 0, y = top; i < d.length; y++) for (let x = 0; x < w; x++, i += 4) { // base annerita: striature nel verso di marcia, riflesso della curvatura
        const X = x / mm, Y = y / mm, t = (y - y0) / across, sheen = 15 * Math.exp(-(((t - 0.075) / 0.05) ** 2)) + 10 * Math.exp(-(((t - 0.93) / 0.04) ** 2)), v = 1 + 0.2 * (n(X * 0.3, Y * 14) - 0.5) + 0.42 * (n(X * 27 + Y * 13, Y * 27 - X * 13) - 0.5) + 0.3 * (n(X * 0.35 + 9, Y * 0.35) - 0.5);
        d[i] = tone[0] * v + sheen * (0.7 + 0.5 * warm); d[i + 1] = tone[1] * v + sheen * 0.72; d[i + 2] = tone[2] * v + sheen * 0.62; d[i + 3] = 255; } });
      edgePrint(k, look, q, { W, y0, y1, mm, small, b });
      if (small) { // perforazioni
        const phase = q.from(0, 4.75), list = holes(W / mm, phase), rough = noise(q.seed());
        const shape = (x, y) => { const p = new Path2D(), j = 0.05 * mm, X = x * mm + (rough(x, y) - 0.5) * j, Y = y + (rough(y, x) - 0.5) * j, w = 1.98 * mm, h = 2.79 * mm, r = 0.5 * mm; p.moveTo(X + r, Y); p.lineTo(X + w - r, Y); p.quadraticCurveTo(X + w, Y, X + w, Y + r); p.lineTo(X + w, Y + h - r); p.quadraticCurveTo(X + w, Y + h, X + w - r, Y + h); p.lineTo(X + r, Y + h); p.quadraticCurveTo(X, Y + h, X, Y + h - r); p.lineTo(X, Y + r); p.quadraticCurveTo(X, Y, X + r, Y); p.closePath(); return p; };
        const rows = [y0 + 2.01 * mm, y1 - 4.8 * mm], every = rows.flatMap(y => list.map(x => [x, y, shape(x, y)]));
        if (look.bed !== "dark") { k.save(); k.shadowColor = "rgba(255,128,54,.55)"; k.shadowBlur = mm * 0.55; k.fillStyle = "rgba(120,52,20,.6)"; for (const h of every) k.fill(h[2]); k.restore(); } // la luce del tavolo si propaga nella base
        for (const h of every) gaps.push(h[2]);
        let open = q.chance(wear * 0.5); for (let j = Math.round(q.from(0, 4.2) * wear * 1.3); j > 0; j--) { // fori strappati dal trascinamento
          const [x, y] = q.one(every), X = x * mm, topRow = y < H / 2, right = q.chance(0.5), p = new Path2D();
          if (open) { open = false; const e = topRow ? y0 - 2 : y1 + 2, a = topRow ? y + 0.3 * mm : y + 2.5 * mm; p.moveTo(X + mm * q.from(0.2, 0.5), a); p.lineTo(X + mm * q.from(0.1, 0.6), (a + e) / 2); p.lineTo(X + mm * q.from(-0.1, 0.6), e); p.lineTo(X + mm * q.from(1.1, 1.9), e); p.lineTo(X + mm * q.from(1.2, 1.7), (a + e) / 2); p.lineTo(X + mm * q.from(1.4, 1.8), a); } // aperto fino al bordo
          else { const cx = X + (right ? 1.86 : 0.12) * mm, cy = y + (q.chance(0.5) ? 0.14 : 2.65) * mm, l = mm * q.from(0.35, 1.3), s = right ? 1 : -1; p.moveTo(cx, cy - 0.16 * mm); p.lineTo(cx + s * l * 0.5, cy + mm * q.from(-0.12, 0.02)); p.lineTo(cx + s * l, cy + mm * q.from(-0.25, 0.25)); p.lineTo(cx, cy + 0.16 * mm); }
          p.closePath(); gaps.push(p);
        }
        k.save(); k.globalCompositeOperation = "destination-out"; k.fillStyle = "#000"; for (const p of gaps) k.fill(p); k.restore();
        k.lineWidth = Math.max(0.7, 0.07 * mm); for (const h of every) { k.save(); k.translate(0.03 * mm, 0.05 * mm); k.strokeStyle = "rgba(196,170,142,.34)"; k.stroke(h[2]); k.restore(); } // spessore del supporto
      }
      if (!full) { k.globalCompositeOperation = "destination-in"; k.fillStyle = "#000"; k.fill(body); k.globalCompositeOperation = "source-over"; bevel(k, body, [0, y0, W * 0.2, y1], mm * 12, 0.26, 0.1); }
      if (full) { if (look.bed === "none") { g.fillStyle = "#ece8dc"; g.fillRect(0, 0, W, H); } g.drawImage(film, 0, 0); } else { table(under, look.bed, true, q, u); g.save(); g.translate(W / 2, H / 2); g.rotate(turn); g.translate(-W / 2, -H / 2); put(g, film, look.bed, mm * 24, 0.5); g.restore(); } release(film);

      /* Finestra della macchina: bordo morbido, angoli stondati, piccole sbavature. */
      const gate = surface(W, H), t = ctx(gate), i = small ? 0.16 : 0.3, frame = path(outline(q, [b.x + i * mm, b.y + i * mm, b.x + b.w - i * mm, b.y + b.h - i * mm], u, { radius: small ? q.from(0.008, 0.022) : q.from(0.004, 0.012), wobble: small ? 0.006 : 0.004, skew: 0.0032 })), ring = new Path2D(); ring.rect(b.x - 0.05 * mm, b.y - 0.05 * mm, b.w + 0.1 * mm, b.h + 0.1 * mm); ring.addPath(frame);
      t.fillStyle = rgb(tone.map(v => v * 0.96)); t.fill(ring, "evenodd"); for (let j = Math.round(q.from(0, 5)); j > 0; j--) { const f = q.r(), side = Math.floor(q.r() * 4), x = side % 2 ? (side === 1 ? b.x + b.w - i * mm : b.x + i * mm) : b.x + b.w * f, y = side % 2 ? b.y + b.h * f : side ? b.y + b.h - i * mm : b.y + i * mm; t.beginPath(); t.ellipse(x, y, mm * q.from(0.06, 0.3), mm * q.from(0.05, 0.16), side % 2 ? 1.57 : 0, 0, 7); t.fill(); } // lanugine nella finestra
      const soft = blur(gate, mm * 0.045); release(gate); o.drawImage(soft, 0, 0); release(soft);
      wounds(o, { W, H, y0, y1, xa, xb, mm, b, small, wear, q, u });
      const fogged = q.chance(small ? 0.17 : 0.36); if (fogged) fog(o, { W, y0, y1, mm, q, small, wear }); // luce entrata fra i giri del rullo
      if (gaps.length) { o.save(); o.translate(W / 2, H / 2); o.rotate(turn); o.translate(-W / 2, -H / 2); o.globalCompositeOperation = "destination-out"; o.fillStyle = "#000"; for (const p of gaps) o.fill(p); o.restore(); }
      if (!full) { o.globalCompositeOperation = "destination-in"; o.save(); o.translate(W / 2, H / 2); o.rotate(turn); o.translate(-W / 2, -H / 2); o.fillStyle = "#000"; o.fill(body); o.restore(); o.globalCompositeOperation = "source-over"; }

      const sides = [-1, 1].map(s => (cut === s ? null : { kind: q.one(["photo", "photo", "photo", "photo", "blank", "burnt"]), gap: mm * (small ? q.from(1.75, 2.35) : q.from(2.4, 4)), at: q.from(0.15, 0.7), dim: q.from(0.6, 1.05), seed: q.seed() })), notch = !small && !fogged && q.chance(0.55) ? { f: q.from(0.12, 0.3), size: q.from(0.7, 1) * mm } : null;
      if (!upright) return { under, over, mm, sides, notch, upright };
      const spin = c => { const r = surface(c.height, c.width), z = ctx(r); z.translate(c.height, 0); z.rotate(Math.PI / 2); z.drawImage(c, 0, 0); release(c); return r; };
      return { under: spin(under), over: spin(over), mm, sides, notch, upright };
    }
    /* Scritte di bordo: impresse in fabbrica con una luce, quindi un poco
       sfocate, con alone, e mai della stessa densità. */
    function edgePrint(k, look, q, { W, y0, y1, mm, small, b }) {
      const s = surface(W, k.canvas.height), t = ctx(s), size = small ? 1.24 * mm : 1.72 * mm, inks = [[236, 164, 62], [240, 128, 56], [222, 196, 92], [226, 146, 78]], ink = q.one(inks), first = 1 + Math.floor(q.r() * (small ? 34 : 11)), swap = q.chance(0.4), rail = small ? 1.03 : 1.28, rows = [y0 + rail * mm, y1 - rail * mm], [words, count] = swap ? [rows[1], rows[0]] : rows, wide = small ? 38 : 62, code = String(Math.floor(q.from(1000, 9999))), batch = Math.floor(q.from(10, 99)) + q.one(["A", "B", "E", "K", "R", "T"]);
      t.fillStyle = rgb(ink); t.textBaseline = "middle"; t.textAlign = "left";
      const put = (font, text, x, y, gap = 0) => { t.font = font; if (!gap) { t.fillText(text, x, y); return x + t.measureText(text).width; } for (const c of text) { t.fillText(c, x, y); x += t.measureText(c).width + gap; } return x; }, arrow = (x, y, h, hollow) => { t.beginPath(); t.moveTo(x, y - h / 2); t.lineTo(x + h * 0.95, y); t.lineTo(x, y + h / 2); t.closePath(); if (hollow) { t.strokeStyle = rgb(ink); t.lineWidth = h * 0.13; t.stroke(); } else t.fill(); };
      const text = (look.edge || "").toUpperCase(), face = q.chance(0.6) ? grotesk(size) : mono(size, 700); let x = -mm * q.from(2, 26); // la scritta comincia fuori campo, come capita
      while (x < W) { x = put(face, text, x, words, size * 0.09); x = put(mono(size * 0.86), code, x + mm * q.from(2.5, 5), words); if (q.chance(0.6)) x = put(mono(size * 0.86), batch, x + mm * 2.2, words); x += mm * q.from(4, 9); }
      const from = b.x + b.w / 2 - wide * mm + mm * q.from(-7, 7);
      for (let j = 0; j < 6; j++) { const X = from + j * wide / 2 * mm, label = String(first + (j >> 1)) + (j % 2 ? "A" : ""); if (X > W) break; const e = put(j % 2 ? mono(size * 0.92) : grotesk(size * 1.12), label, X, count); arrow(e + 0.6 * mm, count, size * 0.72, j % 2 === 1);
        if (small && j % 2 === 0) for (let m = 0, bx = e + 3.4 * mm; m < 27; m++) { if (m % 2 === 0 || m < 2 || m > 24) t.fillRect(bx + m * 0.33 * mm, count - 0.62 * mm, 0.33 * mm, 0.42 * mm); if (q.chance(0.5) || m < 3 || m > 24) t.fillRect(bx + m * 0.33 * mm, count - 0.16 * mm, 0.33 * mm, 0.78 * mm); } } // codice a barre latente
      const n = noise(q.seed()); pixels(s, (d, w, top) => { for (let i = 3, y = top; i < d.length; y++) for (let X = 0; X < w; X++, i += 4) if (d[i]) d[i] *= 0.72 + 0.28 * n(X / mm * 0.5, y / mm * 3) + 0.22 * (n(X / mm * 14, y / mm * 14) - 0.5); });
      const halo = blur(s, mm * 0.22), sharp = blur(s, mm * 0.026); k.save(); k.globalCompositeOperation = "screen"; k.globalAlpha = 0.62; k.drawImage(halo, 0, 0); k.globalAlpha = 0.94; k.drawImage(sharp, 0, 0); k.restore(); [s, halo, sharp].forEach(release);
    }
    // Danni della pellicola: righe lunghe, mezzelune, aloni d'acqua, polvere, un'impronta.
    function wounds(o, { W, y0, y1, xa, xb, mm, b, small, wear, q, u }) {
      o.lineCap = "round";
      for (let k = Math.round(q.from(2, 9) * wear * 1.3); k > 0; k--) { // righe nel verso di marcia: attraversano foto e bordo
        let x = q.chance(0.55) ? -mm : q.from(0, W * 0.7); const y = q.from(y0 + mm * 0.4, y1 - mm * 0.4), stop = q.chance(0.5) ? W + mm : q.from(x + mm * 5, W), slope = q.from(-0.004, 0.004), a = q.from(0.12, 0.5) * (0.5 + wear * 0.7), color = q.one(["238,240,236", "238,240,236", "150,196,206", "18,14,12"]); const start = x; o.lineWidth = Math.max(0.5, mm * q.from(0.016, 0.055)); o.strokeStyle = "rgba(" + color + "," + a + ")";
        while (x < stop) { const l = mm * q.from(1.5, 11); o.globalAlpha = q.from(0.45, 1); o.beginPath(); o.moveTo(x, y + (x - start) * slope); o.lineTo(Math.min(stop, x + l), y + (Math.min(stop, x + l) - start) * slope); o.stroke(); x += l + (q.chance(0.3) ? mm * q.from(0.2, 2.5) : 0); } o.globalAlpha = 1;
      }
      for (let k = q.chance(wear * 0.8) ? Math.round(q.from(1, 2.6)) : 0; k > 0; k--) { const x = q.from(b.x + b.w * 0.05, b.x + b.w * 0.95), y = q.chance(0.5) ? q.from(b.y, b.y + b.h * 0.25) : q.from(b.y + b.h * 0.75, b.y + b.h), r = mm * q.from(0.9, 2.1), a = q.r() * TAU; for (const [e, c] of [[0.07, "20,12,8,.3"], [0, "255,244,222,.42"]]) { const z = 1.1, d = mm * q.from(0.1, 0.18), X = x + e * mm, Y = y + e * mm; o.fillStyle = "rgba(" + c + ")"; o.beginPath(); o.arc(X, Y, r, a, a + z); o.quadraticCurveTo(X + Math.cos(a + z / 2) * (r * 1.14 - 2.2 * d), Y + Math.sin(a + z / 2) * (r * 1.14 - 2.2 * d), X + Math.cos(a) * r, Y + Math.sin(a) * r); o.fill(); } } // pieghe a mezzaluna, da caricamento della spirale
      for (let k = Math.round(q.from(0, 5) * wear); k > 0; k--) { const x = q.from(0, W), y = q.from(y0, y1), r = mm * q.from(0.5, 1.9) * (small ? 1 : 1.8), n = noise(q.seed()), ring = f => { o.beginPath(); for (let t = 0; t <= 40; t++) { const a = t / 40 * TAU, R = r * f * (0.8 + 0.45 * n(Math.cos(a) + 3, Math.sin(a) + 3)); o.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R * 0.8); } o.closePath(); }; ring(1); o.fillStyle = "rgba(236,238,232,.035)"; o.fill(); o.strokeStyle = "rgba(240,240,232," + q.from(0.1, 0.24) + ")"; o.lineWidth = Math.max(0.6, mm * 0.05); o.stroke(); ring(0.86); o.strokeStyle = "rgba(240,240,232,.07)"; o.stroke(); } // gocce asciugate male
      for (let k = Math.round(120 * wear); k > 0; k--) { o.fillStyle = q.chance(0.82) ? "rgba(246,243,234," + q.from(0.25, 0.85) + ")" : "rgba(12,10,9," + q.from(0.3, 0.8) + ")"; o.beginPath(); o.ellipse(q.from(0, W), q.from(y0, y1), mm * q.from(0.012, 0.07), mm * q.from(0.01, 0.045), q.r() * 3, 0, 7); o.fill(); }
      for (let k = Math.round(q.from(1, 6) * wear); k > 0; k--) { const x = q.from(0, W), y = q.from(y0, y1), l = mm * q.from(0.8, 3.2), a = q.r() * TAU, c = q.from(-1, 1) * l; o.strokeStyle = "rgba(246,243,234," + q.from(0.3, 0.7) + ")"; o.lineWidth = Math.max(0.5, mm * 0.035); o.beginPath(); o.moveTo(x, y); o.quadraticCurveTo(x + Math.cos(a) * l / 2 - Math.sin(a) * c, y + Math.sin(a) * l / 2 + Math.cos(a) * c, x + Math.cos(a) * l, y + Math.sin(a) * l); o.stroke(); } // peli
      if (q.chance(0.1 + 0.55 * wear)) fingerprint(o, q.from(b.x, b.x + b.w), q.chance(0.5) ? b.y + mm * q.from(-1, 3) : b.y + b.h - mm * q.from(-1, 3), u * q.from(0.07, 0.1), q, "240,238,230", 0.06 + 0.12 * wear);
    }
    function fog(o, { W, y0, y1, mm, q, small, wear }) {
      const low = q.chance(0.5), reach = mm * (small ? 5 : 11) * (0.5 + 0.7 * wear); for (let k = 0, count = 3 + Math.floor(q.r() * 4); k < count; k++) { const x = q.from(-0.05, 1.05) * W, r = reach * q.from(0.5, 1.2); o.save(); o.translate(x, low ? y1 : y0); o.scale(q.from(1.6, 3.6), 1); spot(o, 0, 0, r, "232,74,26", q.from(0.25, 0.5), 0.3); spot(o, 0, 0, r * 0.55, "255,176,84", q.from(0.35, 0.7), 0.3); spot(o, 0, 0, r * 0.24, "255,240,206", q.from(0.4, 0.8), 0.4); o.restore(); }
    }

    /* ---------- Montaggio ---------- */
    const plates = new Map(); // ultime cornici calcolate: durante i ritocchi cambia solo la foto
    function plate(film, full) {
      const k = Math.min(1, 3000 / Math.max(full.W, full.H)), lay = { W: Math.round(full.W * k), H: Math.round(full.H * k), x: full.x * k, y: full.y * k, iw: full.iw * k, ih: full.ih * k, m: (full.m || 0) * k }; // carta e bordi non hanno dettagli più minuti: nei file grandi si risparmia memoria
      const b = { x: lay.x, y: lay.y, w: lay.iw, h: lay.ih }, look = { type: film.frame, W: lay.W, H: lay.H, m: lay.m || 0, b, u: Math.min(b.w, b.h), seed: film.frameSeed >>> 0, wear: clamp((film.wear === undefined ? 45 : film.wear) / 100, 0, 1), bed: film.bed || "none", edge: isFilm(film.frame) ? film.edge : "" };
      const key = JSON.stringify([look.type, look.W, look.H, look.m, b, look.seed, look.wear, look.bed, look.edge]), kept = plates.get(key); if (kept) { plates.delete(key); plates.set(key, kept); return { ...kept, mm: kept.mm / k, keep: true }; }
      const made = look.type === "instant" ? instant(lay, look) : isFilm(look.type) ? strip(lay, look) : print(lay, look, look.type === "rough"), keep = k === 1;
      if (keep) { while (plates.size > 1) { const old = plates.keys().next().value, p = plates.get(old); release(p.under); release(p.over); plates.delete(old); } plates.set(key, made); }
      return { ...made, mm: made.mm / k, notch: made.notch && { ...made.notch, size: made.notch.size / k }, sides: made.sides && made.sides.map(s => s && { ...s, gap: s.gap / k }), keep };
    }
    /* Pezzi di fotogrammi vicini: quello prima e quello dopo sulla striscia.
       Vengono dalla stessa foto, presi in un altro punto. */
    function neighbours(g, image, p, b, W, H) {
      const L = p.upright ? H : W, at = p.upright ? b.y : b.x, len = p.upright ? b.h : b.w, inset = 0.16 * p.mm;
      p.sides.forEach((s, i) => {
        if (!s || s.kind === "blank") return; const from = i ? at + len + s.gap : 0, to = i ? L : at - s.gap, wide = to - from; if (wide < 2) return; g.save(); g.beginPath();
        const over = p.mm * 2, a = i ? from : from - over, z = i ? to + over : to, r = 0.5 * p.mm, [x, y, w, h] = p.upright ? [b.x + inset, a, b.w - 2 * inset, z - a] : [a, b.y + inset, z - a, b.h - 2 * inset]; if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); g.clip();
        if (s.kind === "burnt") { const q = dice(s.seed), c = p.upright ? g.createLinearGradient(0, i ? from : to, 0, i ? to : from) : g.createLinearGradient(i ? from : to, 0, i ? to : from, 0); c.addColorStop(0, q.one(["#6e1f10", "#8a2c12", "#3a1510"])); c.addColorStop(0.5, "#e8782c"); c.addColorStop(1, "#fff0cf"); g.fillStyle = c; g.fillRect(x, y, w, h); const e = p.mm * 0.9; for (let k = 0; k < 9; k++) { const f = q.r(); spot(g, p.upright ? x + w * f : i ? x + e * q.r() : x + w - e * q.r(), p.upright ? (i ? y + e * q.r() : y + h - e * q.r()) : y + h * f, p.mm * q.from(1, 3), q.one(["40,12,8", "255,190,110", "90,24,12"]), q.from(0.2, 0.5)); } }
        else { const iw = image.width, ih = image.height; g.imageSmoothingQuality = "high"; if (p.upright) { const o = Math.min(ih - wide, s.at * ih); g.translate(b.x, from); g.drawImage(image, 0, Math.max(0, o), iw, Math.min(ih, wide), 0, 0, b.w, wide); } else { const o = Math.min(iw - wide, s.at * iw); g.translate(from, b.y); g.drawImage(image, Math.max(0, o), 0, Math.min(iw, wide), ih, 0, 0, wide, b.h); } g.fillStyle = "rgba(12,9,8," + clamp(1.12 - s.dim, 0.08, 0.6) + ")"; g.fillRect(0, 0, b.w + wide, b.h + wide); }
        g.restore();
      });
    }
    /* «plain» serve all'originale nel confronto: stessa cornice, foto intatta. */
    function mount(image, film, lay, plain = false) {
      const p = plate(film, lay), b = { x: lay.x, y: lay.y, w: lay.iw, h: lay.ih }, out = surface(lay.W, lay.H), g = ctx(out); g.imageSmoothingQuality = "high"; g.drawImage(p.under, 0, 0, lay.W, lay.H);
      if (p.sides) neighbours(g, image, p, b, lay.W, lay.H);
      g.drawImage(image, b.x, b.y);
      if (!plain) g.drawImage(p.over, 0, 0, lay.W, lay.H);
      if (p.sides && !plain) { // la luce della foto sconfina di un soffio nel bordo nero
        const e = p.mm * 1.1, k = Math.min(1, 520 / Math.max(b.w, b.h)), s = surface((b.w + 2 * e) * k, (b.h + 2 * e) * k), hole = 0.2 * p.mm; ctx(s).drawImage(image, e * k, e * k, b.w * k, b.h * k); const soft = blur(s, e * k * 0.42); g.save(); g.beginPath(); g.rect(b.x - e, b.y - e, b.w + 2 * e, b.h + 2 * e); g.rect(b.x + hole, b.y + hole, b.w - 2 * hole, b.h - 2 * hole); g.clip("evenodd"); g.globalCompositeOperation = "screen"; g.globalAlpha = 0.5; g.imageSmoothingQuality = "high"; g.drawImage(soft, b.x - e, b.y - e, b.w + 2 * e, b.h + 2 * e); g.restore(); release(s); release(soft);
        if (p.notch) for (const d of [0, 1.9]) { const z = p.notch.size, t = p.upright ? b.y + b.h * p.notch.f + d * z : b.x + b.w * p.notch.f + d * z; g.save(); g.beginPath(); if (p.upright) { g.moveTo(b.x + b.w - z * 0.4, t); g.lineTo(b.x + b.w + z * 0.75, t + z / 2); g.lineTo(b.x + b.w - z * 0.4, t + z); g.clip(); g.drawImage(image, image.width - z, Math.max(0, t - b.y), z, z, b.x + b.w - z * 0.5, t, z * 1.4, z); } else { g.moveTo(t, b.y + z * 0.4); g.lineTo(t + z / 2, b.y - z * 0.75); g.lineTo(t + z, b.y + z * 0.4); g.clip(); g.drawImage(image, Math.max(0, t - b.x), 0, z, z, t, b.y - z * 0.9, z, z * 1.4); } g.restore(); } // tacche del caricatore
      }
      release(image); if (!p.keep) { release(p.under); release(p.over); }
      if (!plain) sign(g, film, b, lay);
      return out;
    }
    // Firma: a penna sulla carta, incisa in chiaro sulla foto negli altri casi.
    function sign(g, film, b, lay) {
      const text = (film.signature || "").trim(); if (!film.sign || !text) return;
      const u = Math.min(b.w, b.h), paper = ["white", "rough", "instant"].includes(film.frame), q = dice((film.frameSeed ^ 0x51ab) >>> 0); g.save(); g.textAlign = "right"; g.textBaseline = "alphabetic";
      if (paper) {
        const wide = film.frame === "instant", room = lay.H - (lay.m || 0) - b.y - b.h, size = wide ? u * 0.055 : Math.min(u * 0.027, room * 0.5); g.font = serif(size); g.translate(b.x + b.w - (wide ? u * 0.03 : 0), b.y + b.h + room * (wide ? 0.62 : 0.52) + size * 0.3); g.rotate(q.from(-0.03, 0.008)); g.globalCompositeOperation = "multiply";
        const ink = q.one(["34,34,52", "28,26,26", "36,40,72"]); g.fillStyle = "rgba(" + ink + ",.3)"; g.fillText(text, u * 0.0006, u * 0.0009); g.fillStyle = "rgba(" + ink + ",.8)"; g.fillText(text, 0, 0);
      } else { const size = u * 0.027; g.font = serif(size); g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = size * 0.5; g.fillStyle = "rgba(244,240,232,.78)"; g.fillText(text, b.x + b.w - u * 0.028, b.y + b.h - u * 0.03); }
      g.restore();
    }
    return { mount, sign };
  }
  return { create, outline, holes, dice, isFilm, defaultBed };
})();

if (typeof module !== "undefined") module.exports = Frames;
