"use strict";
/*
 * Collaudo delle superfici (matter.js): rumore, acqua sul vetro, macchie,
 * nuvole, pittura. Si esegue senza browser: node test/matter.test.js
 */
const assert = require("node:assert/strict");
const Core = require("../core.js");
global.Core = Core;
const Matter = require("../matter.js");
const Looks = require("../looks.js");

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("  ok  " + name); }
const MAPS = { beads: 0, drops: 0, wiper: 0, stains: 3, flakes: 3, bristles: 1, clouds: 1, smoke: 1 };
const make = (name, W, H, seed = 7) => { const m = Matter[name](W, H, Core.rng(seed), [0.5, 0.5]); return m.h ? Matter.slopes(m) : m; };
const correlation = (a, b) => { let ma = 0, mb = 0; const n = a.length; for (let i = 0; i < n; i++) { ma += a[i] / n; mb += b[i] / n; } let s = 0, u = 0, v = 0; for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; s += x * y; u += x * x; v += y * y; } return s / Math.sqrt(u * v); };
// Media di una matrice a c canali su una griglia grossolana: serve a confrontare risoluzioni diverse.
const cells = (a, W, H, c, k, n = 16) => { const out = new Float64Array(n * n), t = new Float64Array(n * n); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = Math.floor(y * n / H) * n + Math.floor(x * n / W); out[o] += a[(y * W + x) * c + k]; t[o]++; } return out.map((v, i) => v / t[i]); };

test("il rumore è ripetibile, resta in [0, 1] e varia con continuità", () => {
  const a = Matter.noise(5), b = Matter.noise(5);
  for (let i = 0; i < 4000; i++) { const x = i * 0.137 - 90, y = i * 0.071 + 3, v = a(x, y); assert.equal(v, b(x, y)); assert.ok(v >= 0 && v <= 1); assert.ok(Math.abs(a(x + 1e-3, y) - v) < 0.003); }
});

test("ogni superficie ha valori finiti, entro i limiti della virgola fissa a 16 bit", () => {
  for (const name in MAPS) for (const [W, H] of [[240, 160], [300, 500]]) { const m = make(name, W, H); assert.equal(m.length, W * H * (MAPS[name] || 4), name); for (const v of m) assert.ok(Number.isFinite(v) && Math.abs(v) < 3.99, name + ": " + v); }
});

test("lo stesso seme dà lo stesso disegno, semi diversi disegni diversi", () => {
  for (const name in MAPS) { const a = make(name, 240, 160, 3), b = make(name, 240, 160, 3), c = make(name, 240, 160, 4); assert.deepEqual(a, b, name); assert.notDeepEqual(a, c, name); }
});

test("il disegno non dipende dalla risoluzione: anteprima e file coincidono", () => {
  for (const [name, c, k, least] of [["stains", 3, 0, 0.95], ["stains", 3, 2, 0.9], ["clouds", 1, 0, 0.95], ["smoke", 1, 0, 0.95], ["beads", 4, 2, 0.9], ["drops", 4, 3, 0.75], ["wiper", 4, 2, 0.9], ["flakes", 3, 0, 0.9]]) {
    const r = correlation(cells(make(name, 480, 360), 480, 360, c, k), cells(make(name, 1200, 900), 1200, 900, c, k)); assert.ok(r > least, name + " canale " + k + ": correlazione " + r.toFixed(3));
  }
});

test("una goccia devia lo sguardo verso il lato opposto", () => {
  const W = 200, H = 200, m = { W, H, h: new Float32Array(W * H), fog: new Float32Array(W * H).fill(1), wet: new Float32Array(W * H) }; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const d = ((x - 100) ** 2 + (y - 100) ** 2) / 3600; if (d < 1) m.h[y * W + x] = 40 * Math.pow(1 - d, 0.8); }
  const s = Matter.slopes(m), at = (x, y) => [s[4 * (y * W + x)], s[4 * (y * W + x) + 1]]; assert.ok(at(100, 140)[1] < 0 && at(100, 60)[1] > 0, "in basso si legge più in alto e viceversa"); assert.ok(at(140, 100)[0] < 0 && at(60, 100)[0] > 0);
});

test("la pittura conserva campiture e contorni, e spegne la grana", () => {
  const W = 80, H = 60, d = new Uint8ClampedArray(4 * W * H), r = Core.rng(9); for (let i = 0; i < W * H; i++) { const v = i % W < 40 ? 60 : 200, e = (r() - 0.5) * 24; d.set([v + e, v + e, v + e, 255], 4 * i); }
  const o = Matter.paint(d, W, H, 5), at = (x, y) => o[4 * (y * W + x)]; let rough = 0, before = 0; for (let y = 10; y < 50; y++) for (let x = 8; x < 30; x++) { rough += Math.abs(at(x, y) - 60); before += Math.abs(d[4 * (y * W + x)] - 60); }
  assert.ok(rough < before * 0.5, "grana residua"); assert.ok(at(36, 30) < 90 && at(43, 30) > 170, "contorno: " + at(36, 30) + " " + at(43, 30));
});

test("la sfocatura a disco non cambia un campo uniforme e apre un punto in un cerchio", () => {
  const W = 61, H = 61, flat = new Uint8ClampedArray(4 * W * H).fill(120); for (let i = 3; i < flat.length; i += 4) flat[i] = 255; for (const v of Matter.disc(flat, W, H, 6).filter((_, i) => i % 4 < 3)) assert.ok(Math.abs(v - 120) <= 1);
  const dot = new Uint8ClampedArray(4 * W * H); dot.set([255, 255, 255, 255], 4 * (30 * W + 30)); const o = Matter.disc(dot, W, H, 8), at = (x, y) => o[4 * (y * W + x)]; assert.ok(at(30, 30) > 10 && at(37, 30) === at(30, 30) && at(30, 24) === at(30, 30), "disco uniforme"); assert.equal(at(40, 30), 0);
});

test("le pellicole usano solo voci di resa conosciute", () => {
  const known = new Set("grain grainSize chroma halation bloom soft edgeBlur fringe mottle mottleColor leak dust vignette detail deep deepSize oil stain stainTone peel weave brush scrape scrapeDark wash".split(" "));
  for (const p of Looks.catalog) for (const k of Object.keys(p.fx || {})) assert.ok(known.has(k), p.id + ": " + k);
});

console.log("\n" + passed + " prove superate — superfici");
