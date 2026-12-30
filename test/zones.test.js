"use strict";
/*
 * Collaudo delle zone (zones.js) e della geometria che le aggancia alla
 * foto (core.js), senza browser:
 *     node test/zones.test.js
 */
const assert = require("node:assert/strict");
const Core = require("../core.js");
const Develop = require("../develop.js");
const Zones = require("../zones.js");
const Looks = require("../looks.js");

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("  ok  " + name); }
const CROPS = []; for (const rotation of [0, 1, 2, 3]) for (const angle of [0, 7.5, -12]) for (const flip of [false, true]) for (const ratio of ["original", "4:5", "16:9"]) CROPS.push({ ratio, zoom: 130, x: 20, y: 75, rotation, angle, flip });

test("la trasformazione foto → ritaglio si inverte esattamente", () => {
  for (const c of CROPS) { const l = Core.layout(6000, 4000, c, "none", 1200), m = Core.matrix(6000, 4000, c, l.iw, l.ih), q = Core.invert(m); for (const [x, y] of [[0, 0], [6000, 4000], [1234, 3210]]) { const [a, b] = Core.project(q, ...Core.project(m, x, y)); assert.ok(Math.hypot(a - x, b - y) < 1e-6); } }
});

test("il centro del ritaglio cade dove dice la geometria, e la scala è uniforme", () => {
  for (const c of CROPS) {
    const l = Core.layout(6000, 4000, c, "none", 1200), d = Core.geometry(6000, 4000, c), m = Core.matrix(6000, 4000, c, l.iw, l.ih), [x, y] = Core.project(Core.invert(m), l.iw / 2, l.ih / 2), cx = d.x + d.w / 2, cy = d.y + d.h / 2;
    const want = [[cx, cy], [cy, 4000 - cx], [6000 - cx, 4000 - cy], [6000 - cy, cx]][c.rotation]; assert.ok(Math.hypot(x - want[0], y - want[1]) < 1e-6, JSON.stringify(c)); assert.ok(Math.abs(Math.hypot(m[0], m[1]) / Math.hypot(m[2], m[3]) - 1) < 2e-3);
    for (const [u, v] of [[0, 0], [l.iw, 0], [0, l.ih], [l.iw, l.ih]]) { const [a, b] = Core.project(Core.invert(m), u, v); assert.ok(a > -1e-6 && b > -1e-6 && a < 6000 + 1e-6 && b < 4000 + 1e-6, "gli angoli del ritaglio stanno dentro la foto"); }
  }
});

test("il pennello raggiunge la copertura voluta con passate sovrapposte", () => {
  for (const soft of [0, 30, 70, 100]) for (const flow of [10, 50, 100]) {
    const profile = Zones.brushProfile(soft, flow); let cover = 0, last = 0; for (const [w, a] of profile) { assert.ok(a >= 0 && a <= 1 && w > 0 && w <= 1); cover = 1 - (1 - cover) * (1 - a); assert.ok(cover >= last - 1e-12); last = cover; } assert.ok(Math.abs(cover - flow / 100) < 1e-9, soft + "/" + flow + ": " + cover);
  }
});

test("una zona senza pennellate, o fatta solo di cancellature, non agisce", () => {
  const z = Zones.zone("brush", 1); z.adjust.exposure = 50; assert.equal(Zones.isActive(z), false); z.strokes.push({ k: 1, size: 0.1, soft: 0, flow: 100, erase: true, points: [0.5, 0.5] }); assert.equal(Zones.isActive(z), false); z.strokes.push({ k: 2, size: 0.1, soft: 0, flow: 100, erase: false, points: [0.5, 0.5] }); assert.equal(Zones.isActive(z), true); z.enabled = false; assert.equal(Zones.isActive(z), false);
  const g = Zones.zone("linear", 2); assert.equal(Zones.isActive(g), false, "senza regolazioni"); g.adjust.temp = -10; assert.equal(Zones.isActive(g), true);
});

test("le regolazioni di una zona sono un sottoinsieme di quelle generali", () => { for (const k of Zones.ADJUST) assert.ok(k in Develop.RANGE, k); });

test("maniglie: ciò che si trascina arriva sotto il dito", () => {
  const W = 6000, H = 4000, l = Zones.zone("linear", 1), r = Zones.zone("radial", 2); for (const [z, keys] of [[l, ["from", "to", "move"]], [r, ["move", "rx"]]]) for (const k of keys) { Zones.drag(z, k, 2500, 1700, W, H); const p = Zones.handles(z, W, H)[k]; assert.ok(Math.hypot(p[0] - 2500, p[1] - 1700) < 1e-6, z.kind + " " + k); Zones.drag(z, k, 4000, 3000, W, H); }
  const before = Zones.handles(l, W, H), d = [before.to[0] - before.from[0], before.to[1] - before.from[1]]; Zones.drag(l, "move", 1000, 1000, W, H); const after = Zones.handles(l, W, H); assert.ok(Math.abs(after.to[0] - after.from[0] - d[0]) < 1e-6 && Math.abs(after.to[1] - after.from[1] - d[1]) < 1e-6, "spostando non cambia l'inclinazione");
  Zones.drag(l, "to", ...after.from, W, H); const p = Zones.handles(l, W, H); assert.ok(Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]) > 10, "gli estremi non coincidono mai");
});

test("la firma cambia con la forma e resta uguale altrimenti", () => {
  const z = Zones.zone("radial", 1), k = Zones.key(z); assert.equal(Zones.key(JSON.parse(JSON.stringify(z))), k); for (const set of [q => (q.feather = 10), q => (q.invert = true), q => (q.similar = 20), q => (q.adjust.blur = 5), q => (q.at = [0.1, 0.1]), q => q.strokes.push({ k: 9, size: 0.1, soft: 1, flow: 9, points: [0, 0] })]) { const q = JSON.parse(JSON.stringify(z)); set(q); assert.notEqual(Zones.key(q), k); }
});

test("colori simili: il riferimento è il colore prevalente, non quelli isolati", () => {
  const sky = Zones.opponent(200, 220, 245), branch = Zones.opponent(60, 70, 40), refs = Zones.references([...Array(23).fill(sky), branch], 35, 0.07); assert.equal(refs.length, 1); refs[0].forEach((v, i) => assert.ok(Math.abs(v - sky[i]) < 1e-9));
  const d = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])); assert.ok(d(sky, Zones.opponent(214, 228, 246)) < Zones.threshold(35) * 0.6, "altro cielo"); assert.ok(d(sky, Zones.opponent(170, 75, 50)) > Zones.threshold(35) * 1.4, "tetto rosso"); assert.equal(Zones.references([branch], 35, 0.07).length, 1, "un solo campione basta");
});

test("dati guasti tornano validi, dati buoni restano identici", () => {
  const z = Zones.zone("radial", 3); Object.assign(z, { at: [0.3, 0.6], rx: 0.11, ry: 0.4, angle: 0.5, feather: 20, invert: true, similar: 44 }); z.adjust.clarity = 30; z.strokes.push({ k: 5, size: 0.03, soft: 50, flow: 80, erase: false, points: [0.1, 0.2, 0.3, 0.4] }); assert.deepEqual(Zones.clean(JSON.parse(JSON.stringify(z))), z);
  assert.equal(Zones.clean(null), null); assert.equal(Zones.clean({ kind: "<b>" }), null); const bad = Zones.clean({ kind: "linear", from: "x", to: [9, NaN], strokes: [null, { points: [1] }, { points: [0, "a"] }], similar: 900, adjust: { exposure: 1e9, foo: 1 } }); assert.deepEqual(bad.from, [0.5, 0.05]); assert.equal(bad.to[0], 3); assert.equal(bad.strokes.length, 0); assert.equal(bad.similar, 100); assert.equal(bad.adjust.exposure, 300); assert.ok(!("foo" in bad.adjust));
});

test("i trattamenti con un punto da indicare esistono nel catalogo", () => { for (const k in Looks.AIM) for (const id of Looks.AIM[k]) assert.equal(Looks.byId[id] && Looks.byId[id].aim, k, id); assert.ok(Looks.catalog.filter(p => p.scene && !p.aim).every(p => ["redveil", "stillwater", "wiper", "orbs"].includes(p.id))); });

console.log("\n" + passed + " prove superate — zone");
