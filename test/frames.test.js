"use strict";
/*
 * Collaudo delle cornici (frames.js): geometria di contorni e perforazioni,
 * ripetibilità. Si esegue senza browser: node test/frames.test.js
 */
const assert = require("node:assert/strict");
const Core = require("../core.js"); global.Core = Core;
const Matter = require("../matter.js"); global.Matter = Matter;
const Frames = require("../frames.js");

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("  ok  " + name); }

test("lo stesso seme dà la stessa cornice, semi diversi cornici diverse", () => {
  const make = s => Frames.outline(Frames.dice(s), [0, 0, 300, 200], 200, {}); assert.deepEqual(make(5), make(5)); assert.notDeepEqual(make(5), make(6));
});

test("il contorno resta vicino al rettangolo e gira sempre nello stesso verso", () => {
  for (let s = 1; s < 60; s++) for (const o of [{}, { radius: 0.02, wobble: 0.004, skew: 0.004 }, { radius: 0.004, deckle: 0.011 }]) {
    const u = 200, p = Frames.outline(Frames.dice(s), [10, 20, 310, 220], u, o); let area = 0;
    for (let i = 0; i < p.length; i++) { const [x, y] = p[i], [a, b] = p[(i + 1) % p.length]; assert.ok(Number.isFinite(x) && Number.isFinite(y)); area += (x * b - a * y) / 2; assert.ok(x > 10 - 0.02 * u && x < 310 + 0.02 * u && y > 20 - 0.02 * u && y < 220 + 0.02 * u, "punto lontano dal bordo: " + x + ", " + y); }
    assert.ok(area > 300 * 200 * 0.95 && area < 300 * 200 * 1.02, "area " + area);
  }
});

test("le perforazioni hanno passo 4,75 mm e coprono tutta la striscia", () => {
  for (const phase of [0, 1.3, 4.7]) { const h = Frames.holes(43.4, phase); assert.ok(h[0] <= 0 && h[h.length - 1] >= 43.4 - 4.75); for (let i = 1; i < h.length; i++) assert.ok(Math.abs(h[i] - h[i - 1] - 4.75) < 1e-9); }
});

test("il piano d'appoggio aggiunge un margine uguale su ogni lato libero, la foto non cambia proporzioni", () => {
  const crop = Core.blank().crop;
  for (const [type] of Core.FRAMES) for (const [w, h] of [[3000, 2000], [2000, 3000], [2000, 2000]]) {
    const a = Core.frameBox(w, h, type), b = Core.frameBox(w, h, type, "dark"); assert.equal(a.m, 0);
    if (type === "none") { assert.deepEqual(a, b); continue; }
    const m = b.m; assert.ok(m > 0); if (["135", "120"].includes(type)) { const across = w >= h ? b.H - a.H : b.W - a.W, along = w >= h ? b.W - a.W : b.H - a.H; assert.equal(across, 2 * m); assert.equal(along, 0, "la striscia prosegue ai capi"); } else { assert.equal(b.W - a.W, 2 * m); assert.equal(b.H - a.H, 2 * m); }
    for (const max of [333, 1080, 2048]) for (const bed of ["none", "dark", "light"]) { const l = Core.layout(w, h, crop, type, max, bed); assert.ok(Math.max(l.W, l.H) <= max); assert.ok(Math.abs(l.iw / l.ih - w / h) < 0.02); assert.ok(l.x + l.iw <= l.W && l.y + l.ih <= l.H); }
  }
});

test("ogni cornice ha un piano predefinito valido", () => { for (const [type] of Core.FRAMES) assert.ok(["light", "dark"].includes(Frames.defaultBed(type))); });

console.log("\n" + passed + " prove superate — cornici");
