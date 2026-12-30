"use strict";
/*
 * Collaudo del nucleo matematico. Si esegue senza browser:
 *     node test/core.test.js
 * Verifica gli invarianti su cui poggia tutto lo sviluppo.
 */
const assert = require("node:assert/strict");
const Core = require("../core.js");
global.Core = Core;
const Looks = require("../looks.js");
const Recipes = require("../recipes.js");

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("  ok  " + name); }
const pixel = (r, g, b) => new Uint8ClampedArray([r, g, b, 255]);

test("la curva identità restituisce il valore di ingresso", () => {
  const c = Core.curve([[0, 0], [1, 1]]);
  for (let i = 0; i < 256; i++) assert.ok(Math.abs(c[i] - i / 255) < 1e-6);
});

test("una curva per punti crescenti resta crescente e passa per i punti", () => {
  const pts = [[0, .035], [.22, .21], [.5, .52], [.78, .8], [1, .965]], c = Core.curve(pts);
  for (let i = 1; i < 256; i++) assert.ok(c[i] >= c[i - 1] - 1e-7, "inversione a " + i);
  for (const [x, y] of pts) assert.ok(Math.abs(c[Math.round(x * 255)] - y) < 0.012);
});

test("il generatore casuale è ripetibile e resta in [0, 1)", () => {
  const a = Core.rng(1234), b = Core.rng(1234), c = Core.rng(1235);
  let differs = false;
  for (let i = 0; i < 500; i++) { const v = a(); assert.equal(v, b()); assert.ok(v >= 0 && v < 1); if (v !== c()) differs = true; }
  assert.ok(differs);
});

test("una pellicola neutra non altera i pixel", () => {
  const k = Core.compile({});
  for (const p of [[0, 0, 0], [255, 255, 255], [12, 200, 97], [130, 4, 250]]) { const d = pixel(...p); Core.applyLook(d, k); assert.deepEqual([...d], [...p, 255]); }
});

test("ogni pellicola del catalogo si compila e produce valori validi", () => {
  const samples = [[0, 0, 0], [255, 255, 255], [128, 128, 128], [220, 40, 30], [30, 160, 60], [40, 70, 210]];
  for (const def of Looks.catalog.filter(p => p.kind === "film")) {
    if (!Core.hasColour(def)) continue;
    const k = Core.compile(def);
    for (const s of samples) {
      const d = pixel(...s); Core.applyLook(d, k);
      assert.equal(d[3], 255, def.id + ": canale alfa alterato");
      if (def.mono && !def.r && !def.g && !def.b && !def.shadows && !def.highs) assert.ok(d[0] === d[1] && d[1] === d[2], def.id + ": non è monocromatica");
    }
  }
});

test("un bianco e nero ordina i grigi come la luminosità", () => {
  const k = Core.compile(Looks.byId.slow); let prev = -1;
  for (let v = 0; v < 256; v += 5) { const d = pixel(v, v, v); Core.applyLook(d, k); assert.ok(d[1] >= prev); prev = d[1]; }
});

test("gli identificativi del catalogo sono unici e hanno una famiglia nota", () => {
  const ids = Looks.catalog.map(p => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of Looks.catalog) { assert.ok(Looks.GROUPS.includes(p.group), p.id); assert.ok(p.name && p.note, p.id + ": manca nome o descrizione"); assert.ok(p.strength > 0 && p.strength <= 100); }
});

test("le ricette citano solo trattamenti e regolazioni esistenti", () => {
  const blank = Core.blank();
  for (const f of Recipes.families) {
    for (const [id, min, max] of f.layers) { assert.ok(Looks.byId[id], f.name + ": " + id); assert.ok(min <= max && min >= 0 && max <= 100); }
    for (const k of Object.keys(f.light || {})) assert.ok(k in blank.light, f.name + ": light." + k);
    for (const k of Object.keys(f.film || {})) assert.ok(k in blank.film, f.name + ": film." + k);
    if (f.film && f.film.frame) assert.ok(Core.FRAMES.some(x => x[0] === f.film.frame));
  }
});

test("le ricette pronte sono valide, distinte e sempre uguali", () => {
  const list = Recipes.ready(), blank = Core.blank(), names = [...list, ...Recipes.families].map(r => r.name); assert.equal(new Set(names).size, names.length, "nomi ripetuti"); assert.deepEqual(list, Recipes.ready());
  for (const r of list) { let film = false; for (const l of r.layers) { assert.ok(Looks.byId[l.id], r.name + ": " + l.id); assert.ok(l.strength > 0 && l.strength <= 100); if (Looks.byId[l.id].scene) assert.ok(!film, r.name + ": l'effetto di scena va sotto la pellicola"); else film = true; } assert.deepEqual(Object.keys(r.light), Object.keys(blank.light)); }
});

test("il ritaglio rispetta proporzioni, rotazione e limiti della sorgente", () => {
  const crop = Core.blank().crop;
  let d = Core.geometry(6000, 4000, crop); assert.deepEqual([d.w, d.h, d.x, d.y], [6000, 4000, 0, 0]);
  d = Core.geometry(6000, 4000, { ...crop, ratio: "1:1" }); assert.deepEqual([d.w, d.h, d.x], [4000, 4000, 1000]);
  d = Core.geometry(6000, 4000, { ...crop, rotation: 1 }); assert.deepEqual([d.w, d.h], [4000, 6000]);
  d = Core.geometry(6000, 4000, { ...crop, zoom: 200, x: 100, y: 0 }); assert.deepEqual([d.w, d.h, d.x, d.y], [3000, 2000, 3000, 0]);
});

test("il raddrizzamento ingrandisce quanto basta a coprire il riquadro", () => {
  assert.equal(Core.straightenScale(300, 200, 0), 1);
  for (const a of [1, 5, 10, 15]) {
    const s = Core.straightenScale(300, 200, a), rad = a * Math.PI / 180;
    // semi-dimensioni del riquadro d'uscita viste nel sistema ruotato dell'immagine
    const needW = 150 * Math.cos(rad) + 100 * Math.sin(rad), needH = 150 * Math.sin(rad) + 100 * Math.cos(rad);
    assert.ok(150 * s >= needW - 1e-9 && 100 * s >= needH - 1e-9);
    assert.equal(s, Core.straightenScale(300, 200, -a));
  }
});

test("la cornice non supera mai il lato lungo richiesto", () => {
  const crop = Core.blank().crop;
  for (const [type] of Core.FRAMES) for (const [sw, sh] of [[6000, 4000], [4000, 6000], [3000, 3000], [1537, 1023]]) for (const max of [0, 3840, 2048, 1080, 333]) {
    const l = Core.layout(sw, sh, crop, type, max);
    if (max) assert.ok(Math.max(l.W, l.H) <= max, type + " " + sw + "x" + sh + " max " + max + " → " + l.W + "x" + l.H);
    assert.ok(l.x >= 0 && l.y >= 0 && l.x + l.iw <= l.W && l.y + l.ih <= l.H);
    if (type === "none") assert.deepEqual([l.W, l.H, l.x, l.y], [l.iw, l.ih, 0, 0]);
  }
});

test("i rossi e gli azzurri seguono regole proprie, i grigi no", () => {
  const k = Core.compile({ sat: 0, reds: 1, cool: [-20, 0, 10] }), look = (...p) => { const d = pixel(...p); Core.applyLook(d, k); return [...d].slice(0, 3); };
  assert.deepEqual(look(200, 40, 40), [200, 40, 40]); // rosso pieno: saturazione conservata
  const grey = look(120, 120, 120); assert.deepEqual(grey, [120, 120, 120]);
  const sky = look(60, 100, 180); assert.ok(sky[2] - sky[0] === 30, "l'azzurro spento riceve solo lo spostamento freddo");
});

test("la grana densa resta viva nei neri e cala sulle luci", () => {
  const P = Core.GRAIN_PROFILE; assert.equal(P.length, 256);
  assert.ok(P[0] >= 0.75 && Math.max(...P) <= 1.001 && P[255] < P[128] && P[255] > 0.3);
});

test("gli effetti davanti all'obiettivo precedono le pellicole nelle ricette", () => {
  for (const f of Recipes.families) { let film = false; for (const [id] of f.layers) { if (Looks.byId[id].scene) assert.ok(!film, f.name); else film = true; } }
});

test("lo stato neutro è una copia nuova a ogni chiamata", () => {
  const a = Core.blank(), b = Core.blank(); a.light.exposure = 50; a.layers.push(1);
  assert.equal(b.light.exposure, 0); assert.equal(b.layers.length, 0);
});

console.log("\n" + passed + " prove superate — Camera Obscura " + Core.VERSION);
