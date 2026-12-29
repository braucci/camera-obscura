"use strict";
/*
 * Camera Obscura — zones.js
 * Zone: parti della foto con regolazioni proprie, oppure parti da cui un
 * livello viene tolto. Solo funzioni pure, nessun accesso al DOM: si
 * collauda con Node (vedi test/zones.test.js). Il disegno della maschera
 * sta in engine.js, i gesti in retouch.js.
 *
 * Una zona è una forma più eventuali pennellate:
 *   kind     "brush" (solo pennellate), "linear" (sfumatura), "radial" (ellisse)
 *   from,to  sfumatura: dal punto a effetto pieno al punto a effetto nullo
 *   at,rx,ry,angle,feather   ellisse
 *   strokes  pennellate: { k, size, soft, flow, erase, points: [x, y, x, y, …] }
 *   invert   scambia dentro e fuori
 *   similar  0 = spento; da 1 a 100 tiene solo i colori vicini a quelli sotto
 *            il pennello, con tolleranza crescente
 *
 * Le posizioni sono frazioni della foto originale, non del ritaglio: se si
 * ritaglia, ruota o raddrizza dopo, ogni zona resta dov'era sul soggetto.
 * Le lunghezze (size, rx, ry) sono frazioni del suo lato lungo.
 */
const Zones = (() => {
  const { clamp } = typeof Core !== "undefined" ? Core : require("./core.js");
  const KINDS = [["brush", "Pennello"], ["linear", "Sfumatura"], ["radial", "Ellisse"]];
  const MAX_ZONES = 16, MAX_STROKES = 400, MAX_POINTS = 4000;

  // Regolazioni disponibili in una zona: un sottoinsieme di Develop.RANGE.
  const ADJUST = ["exposure", "contrast", "high", "shadow", "temp", "tint", "saturation", "clarity", "dehaze", "sharp", "blur"];
  const blankAdjust = () => Object.fromEntries(ADJUST.map(k => [k, 0]));

  const shape = kind => ({
    kind, strokes: [], invert: false, similar: 0,
    ...(kind === "linear" ? { from: [0.5, 0.05], to: [0.5, 0.45] } : {}),
    ...(kind === "radial" ? { at: [0.5, 0.5], rx: 0.2, ry: 0.2, angle: 0, feather: 55 } : {})
  });
  const zone = (kind, id) => ({ id, enabled: true, ...shape(kind), adjust: blankAdjust() });

  // Una zona a pennello senza pennellate non seleziona nulla: va ignorata, non applicata ovunque.
  const isEmpty = z => !z || (z.kind === "brush" && !z.strokes.some(s => !s.erase));
  const isActive = z => z.enabled !== false && !isEmpty(z) && ADJUST.some(k => z.adjust[k]);

  /* Firma della forma, per sapere se la maschera già disegnata è ancora
     valida. Le pennellate finite non cambiano: bastano numero e lunghezza. */
  const shapeKey = z => JSON.stringify([z.kind, z.from, z.to, z.at, z.rx, z.ry, z.angle, z.feather]);
  const strokeKey = s => s.k + ":" + s.points.length + ":" + s.size + ":" + s.flow;
  const key = z => shapeKey(z) + "|" + z.invert + "|" + z.similar + "|" + z.strokes.map(strokeKey).join() + "|" + (z.adjust ? ADJUST.map(k => z.adjust[k]).join() : "") + "|" + z.enabled;

  /* Pennello morbido senza campionare timbri: lo stesso tracciato si ripete
     con larghezze decrescenti. Se la copertura voluta al passo i è t(i), con
     la composizione 1 − (1 − a)(1 − b) serve un'opacità
         a(i) = [t(i) − t(i−1)] / [1 − t(i−1)].
     Restituisce coppie [frazione del diametro, opacità], dalla più larga. */
  function brushProfile(soft, flow) {
    const s = clamp(soft, 0, 100) / 100, f = clamp(flow, 1, 100) / 100, n = s < 0.02 ? 1 : 3 + Math.round(11 * s), out = []; let last = 0;
    for (let i = 1; i <= n; i++) {
      const u = i / n, t = f * (n === 1 ? 1 : u * u * (3 - 2 * u)), a = (t - last) / (1 - last || 1); // con flow pieno l'ultimo passo copre del tutto
      out.push([1 - s * (i - 1) / n, clamp(a, 0, 1)]); last = t;
    }
    return out;
  }

  // Aggiunge un punto solo se il tratto è avanzato abbastanza: meno dati, stessa linea.
  function extend(points, x, y, minimum) {
    const n = points.length; if (n && Math.hypot(x - points[n - 2], y - points[n - 1]) < minimum) return false;
    if (n >= MAX_POINTS * 2) return false;
    points.push(+x.toFixed(5), +y.toFixed(5)); return true;
  }

  /* Ricostruisce una forma da dati esterni: ciò che manca torna al valore
     predefinito, ciò che eccede viene limitato. */
  function clean(raw) {
    if (!raw || !KINDS.some(k => k[0] === raw.kind)) return null;
    const num = (v, lo, hi, d) => (v !== null && v !== "" && Number.isFinite(Number(v)) ? clamp(Number(v), lo, hi) : d), out = shape(raw.kind);
    const pair = (p, d) => (Array.isArray(p) && p.length >= 2 ? [num(p[0], -2, 3, d[0]), num(p[1], -2, 3, d[1])] : d);
    out.invert = !!raw.invert; out.similar = Math.round(num(raw.similar, 0, 100, 0));
    if (raw.kind === "linear") { out.from = pair(raw.from, out.from); out.to = pair(raw.to, out.to); }
    if (raw.kind === "radial") { out.at = pair(raw.at, out.at); out.rx = num(raw.rx, 0.005, 2, 0.2); out.ry = num(raw.ry, 0.005, 2, 0.2); out.angle = num(raw.angle, -7, 7, 0); out.feather = num(raw.feather, 0, 100, 55); }
    if (Array.isArray(raw.strokes)) out.strokes = raw.strokes.slice(0, MAX_STROKES).map((s, i) => {
      if (!s || !Array.isArray(s.points) || s.points.length < 2) return null;
      const points = s.points.slice(0, MAX_POINTS * 2).map(Number); if (points.length % 2 || !points.every(Number.isFinite)) return null;
      return { k: num(s.k, 0, 4294967295, i), size: num(s.size, 0.0005, 2, 0.05), soft: num(s.soft, 0, 100, 60), flow: num(s.flow, 1, 100, 100), erase: !!s.erase, points };
    }).filter(Boolean);
    if (raw.adjust) {
      out.adjust = blankAdjust(); const R = (typeof Develop !== "undefined" ? Develop : require("./develop.js")).RANGE;
      for (const k of ADJUST) out.adjust[k] = num(raw.adjust[k], R[k][0], R[k][1], 0);
      out.id = num(raw.id, 0, 1e9, 1); out.enabled = raw.enabled !== false;
    }
    return out;
  }

  /* «Solo colori simili». La somiglianza si misura in luminanza e crominanza,
     con più peso alla seconda: una nuvola in ombra resta cielo. */
  const TONE = 0.55, HUE = 1.35;
  const opponent = (r, g, b) => { const y = 0.2126 * r + 0.7152 * g + 0.0722 * b; return [y * TONE, (b - y) * 0.54 * HUE, (r - y) * 0.64 * HUE]; };
  // Punti della forma da cui prendere i colori di riferimento (frazioni della foto).
  function probes(z, W, H) {
    const out = [], L = Math.max(W, H);
    for (const s of z.strokes) if (!s.erase) { const n = s.points.length / 2, step = Math.max(1, Math.floor(n / 24)); for (let i = 0; i < n; i += step) out.push([s.points[2 * i], s.points[2 * i + 1]]); }
    if (z.kind === "linear") { // lungo il lato a effetto pieno, da un bordo all'altro
      const dx = (z.to[0] - z.from[0]) * W, dy = (z.to[1] - z.from[1]) * H, d = Math.hypot(dx, dy) || 1;
      for (let i = -12; i <= 12; i++) out.push([z.from[0] - dy / d * i / 12 * L / W, z.from[1] + dx / d * i / 12 * L / H]);
    }
    if (z.kind === "radial") for (let i = 0; i < 25; i++) { const t = i * 2.4, r = 0.32 * Math.sqrt(i / 25), x = Math.cos(t) * r * z.rx * L, y = Math.sin(t) * r * z.ry * L; out.push([z.at[0] + (x * Math.cos(z.angle) - y * Math.sin(z.angle)) / W, z.at[1] + (x * Math.sin(z.angle) + y * Math.cos(z.angle)) / H]); }
    return out;
  }
  /* Raggruppa i campioni in pochi colori di riferimento e scarta quelli
     isolati: un ramo attraversato dal pennello non diventa parte del cielo. */
  function references(samples, tolerance, share) {
    const near = (threshold(tolerance) * 0.6) ** 2, groups = [];
    for (const s of samples) {
      const g = groups.find(q => (q.c[0] - s[0]) ** 2 + (q.c[1] - s[1]) ** 2 + (q.c[2] - s[2]) ** 2 < near);
      if (g) { g.n++; for (let i = 0; i < 3; i++) g.c[i] += (s[i] - g.c[i]) / g.n; } else groups.push({ c: [...s], n: 1 });
    }
    groups.sort((a, b) => b.n - a.n); return groups.filter((g, i) => !i || g.n >= samples.length * share).slice(0, 8).map(g => g.c);
  }
  const threshold = tolerance => 5 + tolerance * 0.75;

  /* Maniglie di una forma in pixel della foto (W × H): servono al disegno e
     al riconoscimento del tocco. */
  function handles(z, W, H) {
    const L = Math.max(W, H);
    if (z.kind === "linear") { const a = [z.from[0] * W, z.from[1] * H], b = [z.to[0] * W, z.to[1] * H]; return { from: a, to: b, move: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; }
    if (z.kind === "radial") { const c = [z.at[0] * W, z.at[1] * H], x = Math.cos(z.angle), y = Math.sin(z.angle); return { move: c, rx: [c[0] + z.rx * L * x, c[1] + z.rx * L * y], ry: [c[0] - z.ry * L * y, c[1] + z.ry * L * x] }; }
    return {};
  }
  // Sposta una maniglia nel punto (x, y) della foto. «rx» regola insieme semiasse e inclinazione.
  function drag(z, handle, x, y, W, H) {
    const L = Math.max(W, H), fx = clamp(x / W, -2, 3), fy = clamp(y / H, -2, 3);
    if (z.kind === "linear") {
      if (handle === "move") { const dx = fx - (z.from[0] + z.to[0]) / 2, dy = fy - (z.from[1] + z.to[1]) / 2; z.from = [z.from[0] + dx, z.from[1] + dy]; z.to = [z.to[0] + dx, z.to[1] + dy]; }
      else z[handle] = [fx, fy];
      // I due estremi non possono coincidere: la direzione andrebbe persa.
      const d = Math.hypot((z.to[0] - z.from[0]) * W, (z.to[1] - z.from[1]) * H); if (d < L * 0.004) z.to = [z.from[0], z.from[1] + 0.004 * L / H];
    } else if (z.kind === "radial") {
      const dx = x - z.at[0] * W, dy = y - z.at[1] * H;
      if (handle === "move") z.at = [fx, fy];
      else if (handle === "rx") { z.rx = clamp(Math.hypot(dx, dy) / L, 0.01, 2); z.angle = Math.atan2(dy, dx); }
      else if (handle === "ry") z.ry = clamp(Math.abs(dy * Math.cos(z.angle) - dx * Math.sin(z.angle)) / L, 0.01, 2);
    }
  }

  return { KINDS, ADJUST, MAX_ZONES, MAX_STROKES, blankAdjust, shape, zone, isEmpty, isActive, key, shapeKey, strokeKey, brushProfile, extend, clean, handles, drag, opponent, probes, references, threshold };
})();

if (typeof module !== "undefined") module.exports = Zones;
