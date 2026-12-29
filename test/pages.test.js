"use strict";
/*
 * Collaudo dell'impaginazione (pages.js), senza browser:
 *     node test/pages.test.js
 */
const assert = require("node:assert/strict");
const Pages = require("../pages.js");

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("  ok  " + name); }
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const SETS = [[1.5], [1.5, 0.667], [1.5, 1.5, 1.5], [0.8, 1.5, 1, 2.35], [1.5, 0.667, 1.5, 1, 1.5, 1.78, 0.5], Array(24).fill(1.5)];
const every = fn => { for (const [template] of Pages.TEMPLATES) for (const format of Object.keys(Pages.FORMATS)) for (const landscape of [false, true]) for (const aspects of SETS) for (const caption of [false, true]) for (const fill of [false, true]) { const o = { template, format, landscape, aspects, caption, fill, foot: caption, margin: 6, gap: 2 }; fn(Pages.plan(o), o, `${template} ${format} ${landscape ? "oriz" : "vert"} n=${aspects.length} ${fill ? "riempi" : "intere"}`); } };

test("ogni foto ha una casella, dentro la pagina e fuori dai margini", () => every((p, o, name) => {
  assert.equal(p.cells.length, o.aspects.length, name);
  for (const c of p.cells) assert.ok(c.w > 1 && c.h > 1 && c.x >= p.margin - 0.6 && c.y >= p.margin - 0.6 && c.x + c.w <= p.W - p.margin + 0.6 && c.y + c.h <= p.H - p.margin + 0.6, name + " " + JSON.stringify(c));
}));

test("le caselle non si sovrappongono e non toccano il piè di pagina", () => every((p, o, name) => {
  p.cells.forEach((a, i) => { for (const b of p.cells.slice(i + 1)) assert.ok(a.x + a.w <= b.x + 0.6 || b.x + b.w <= a.x + 0.6 || a.y + a.h <= b.y + 0.6 || b.y + b.h <= a.y + 0.6, name); if (p.foot) assert.ok(a.y + a.h <= p.foot.y + 0.6, name + ": piè di pagina"); });
}));

test("con «foto intere» le proporzioni restano esatte", () => every((p, o, name) => {
  if (o.fill || o.template === "contact") return; for (const c of p.cells) assert.ok(Math.abs(c.w / c.h / o.aspects[c.i] - 1) < 1e-6, name);
}));

test("dittico e trittico: stessa altezza, larghezza sfruttata", () => {
  for (const aspects of [[1.5, 0.667], [1.5, 1, 0.8]]) { const p = Pages.plan({ template: "row", format: "a4", landscape: true, aspects }); for (const c of p.cells) assert.ok(near(c.h, p.cells[0].h, 1e-6)); const last = p.cells[p.cells.length - 1]; assert.ok(near(p.cells[0].x, p.margin) && near(last.x + last.w, p.W - p.margin)); }
});

test("una foto grande e le altre: i due lati finiscono alla stessa altezza", () => {
  const p = Pages.plan({ template: "lead", format: "free", aspects: [1.5, 1.5, 0.8], caption: true }), [a, , c] = p.cells; assert.ok(near(a.y + a.h, c.y + c.h, 1e-6));
});

test("il foglio di provini rispetta le misure della pellicola 35 mm", () => {
  const p = Pages.plan({ template: "contact", format: "a4", aspects: Array(14).fill(1.5), per: 6 }); assert.equal(p.strips.length, 3);
  for (const s of p.strips) assert.ok(near(s.h / s.mm, 35, 1e-6)); const [a, b] = p.cells, mm = p.strips[0].mm; assert.ok(near(a.w / mm, 36, 1e-6) && near(a.h / mm, 24, 1e-6) && near((b.x - a.x) / mm, 38, 1e-6));
  assert.ok(near(p.strips[2].w / mm, 38 * 2 + 2, 1e-6), "l'ultima striscia è tagliata dopo due fotogrammi");
});

test("i formati di stampa hanno 300 punti per pollice, entro il limite dei canvas", () => {
  assert.deepEqual([Pages.sheet("a4", false).W, Pages.sheet("a4", false).H], [2480, 3508]); assert.deepEqual([Pages.sheet("a4", true).W, Pages.sheet("a4", true).H], [3508, 2480]);
  for (const f of Object.keys(Pages.FORMATS)) { const s = Pages.sheet(f, false); if (s) assert.ok(s.W * s.H <= 16777216, f); } assert.ok(Pages.sheet("a3", false).dpi >= 290);
});

test("riempiendo la casella la foto non si deforma", () => {
  for (const [w, h] of [[3000, 2000], [2000, 3000]]) for (const o of [0, 0.5, 1]) { const q = Pages.window(w, h, { x: 10, y: 20, w: 400, h: 500 }, true, o, o); assert.ok(near(q.sw / q.sh, 400 / 500, 1e-9) && q.sx >= 0 && q.sy >= 0 && q.sx + q.sw <= w + 1e-6 && q.sy + q.sh <= h + 1e-6); }
});

test("il PDF ha indirizzi corretti e misura fisica esatta", () => {
  const jpeg = new Uint8Array([255, 216, 255, 217]), b = Buffer.from(Pages.pdf(jpeg, 2480, 3508, [210, 297], "Città d’estate")), s = b.toString("latin1");
  const start = Number(s.match(/startxref\n(\d+)/)[1]); assert.equal(s.slice(start, start + 4), "xref");
  [...s.slice(start).matchAll(/(\d{10}) 00000 n/g)].forEach((m, i) => assert.ok(s.slice(Number(m[1])).startsWith(i + 1 + " 0 obj"), "oggetto " + (i + 1)));
  const [, w, h] = s.match(/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/); assert.ok(near(w * 25.4 / 72, 210, 0.01) && near(h * 25.4 / 72, 297, 0.01)); assert.ok(s.includes("FEFF00430069007400740 0E0".replace(" ", "")));
});

test("la densità si scrive solo in un JPEG con intestazione JFIF", () => {
  const j = new Uint8Array(20); j.set([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1]); Pages.density(j, 300); assert.deepEqual([...j.subarray(13, 18)], [1, 1, 44, 1, 44]);
  const e = new Uint8Array([255, 216, 255, 225, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), copy = [...e]; Pages.density(e, 300); assert.deepEqual([...e], copy);
});

console.log("\n" + passed + " prove superate — impaginazione");
