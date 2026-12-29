"use strict";
/*
 * Collaudo dello sviluppo (develop.js), senza browser:
 *     node test/develop.test.js
 */
const assert = require("node:assert/strict");
const Core = require("../core.js");
const Develop = require("../develop.js");
const Looks = require("../looks.js");

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("  ok  " + name); }

// Sviluppa un'immagine w × h con le regolazioni date.
function develop(src, w, h, set) {
  const l = Develop.blank(); set(l); const k = Develop.compile(l), d = src.slice();
  Develop.run(d, w, h, 0, k, k.maps ? Develop.maps(src, w, h, k) : null); return d;
}
const ramp = () => { const a = new Uint8ClampedArray(1024); for (let i = 0; i < 256; i++) a.set([i, i, i, 255], 4 * i); return a; };
const greys = set => { const d = develop(ramp(), 256, 1, set); return Array.from({ length: 256 }, (_, i) => d[4 * i]); };
const flat = (...c) => { const a = new Uint8ClampedArray(4 * 256); for (let i = 0; i < 256; i++) a.set([...c, 255], 4 * i); return a; };
const colour = (c, set) => [...develop(flat(...c), 16, 16, set).slice(0, 3)];
const BIPOLAR = ["exposure", "contrast", "high", "shadow", "white", "black", "texture", "clarity", "dehaze"];

test("lo sviluppo neutro restituisce l'immagine di partenza", () => {
  assert.equal(Develop.active(Develop.blank()), false);
  greys(() => {}).forEach((v, i) => assert.ok(Math.abs(v - i) <= 1, i + " → " + v));
});

test("nessun comando di tono inverte la scala dei grigi", () => {
  for (const k of BIPOLAR) for (const s of [-100, -50, 50, 100]) { const v = greys(l => (l[k] = s)); for (let i = 1; i < 256; i++) assert.ok(v[i] >= v[i - 1] - 1, k + " " + s + ": " + v[i - 1] + " → " + v[i] + " a " + i); }
});

test("bianchi e neri muovono il proprio estremo e lasciano fermo l'altro", () => {
  const w = greys(l => (l.white = -60)), b = greys(l => (l.black = 60));
  assert.ok(w[255] < 235 && w[250] < 230); for (let i = 0; i < 110; i++) assert.ok(Math.abs(w[i] - i) <= 1, "bianchi su " + i);
  assert.ok(b[0] > 12); for (let i = 120; i < 256; i++) assert.ok(Math.abs(b[i] - i) <= 1, "neri su " + i);
});

test("alte luci e ombre agiscono nella propria zona", () => {
  const h = greys(l => (l.high = -80)), s = greys(l => (l.shadow = 80));
  assert.ok(h[215] < 185); for (let i = 0; i < 80; i++) assert.ok(Math.abs(h[i] - i) <= 1, "luci su " + i);
  assert.ok(s[50] > 65); for (let i = 180; i < 256; i++) assert.ok(Math.abs(s[i] - i) <= 1, "ombre su " + i);
  assert.ok(s[0] <= 1, "il nero resta nero");
});

test("un'esposizione di +1 EV raddoppia la luce lineare", () => {
  const lin = v => (v /= 255, v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), enc = v => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055), v = greys(l => (l.exposure = 100));
  for (let i = 0; i <= 150; i++) assert.ok(Math.abs(v[i] - enc(2 * lin(i))) <= 1, i + ": " + v[i] + " invece di " + enc(2 * lin(i)).toFixed(1)); // oltre comincia la spalla
});

test("le luci portate oltre il bianco si recuperano", () => {
  const over = greys(l => (l.exposure = 100)), back = greys(l => { l.exposure = 100; l.high = -100; l.white = -60; });
  assert.ok(over[250] - over[225] <= 5); assert.ok(back[250] < 235 && back[250] - back[190] > 14, back[190] + " → " + back[250]);
});

test("i comandi di colore non tingono i grigi", () => {
  for (const g of [20, 128, 235]) for (const set of [l => (l.saturation = 100), l => (l.vibrance = 100), l => l.mix.h.fill(100), l => l.mix.s.fill(100), l => l.mix.l.fill(-100)]) { const c = colour([g, g, g], set); assert.ok(Math.max(...c) - Math.min(...c) <= 1 && Math.abs(c[0] - g) <= 1, g + " → " + c); }
});

test("il miscelatore tocca la famiglia scelta e non le altre", () => {
  const red = [190, 45, 40], blue = [45, 80, 190], set = l => { l.mix.s[0] = -100; };
  const r = colour(red, set), b = colour(blue, set); assert.ok(Math.max(...r) - Math.min(...r) <= 6, "rosso: " + r); b.forEach((v, i) => assert.ok(Math.abs(v - blue[i]) <= 1, "blu: " + b));
  const teal = colour(blue, l => (l.mix.h[5] = -100)); assert.ok(teal[1] > blue[1] + 15, "il blu deve scivolare verso l'acqua: " + teal);
});

test("la vividezza spinge i colori spenti più di quelli pieni e risparmia gli incarnati", () => {
  const chroma = c => Math.max(...c) - Math.min(...c), up = (c, k) => chroma(colour(c, l => (l[k] = 80))) / chroma(c);
  assert.ok(up([110, 120, 140], "vibrance") > up([20, 60, 220], "vibrance") + 0.2); assert.ok(up([214, 176, 156], "vibrance") < up([156, 176, 214], "vibrance"));
});

test("il contagocce neutralizza una dominante", () => {
  for (const cast of [[180, 150, 120], [120, 140, 170], [150, 170, 140]]) { const c = colour(cast, l => Object.assign(l, Develop.neutral(cast))); assert.ok(Math.max(...c) - Math.min(...c) <= 3, cast + " → " + c); }
});

test("il viraggio colora la zona scelta", () => {
  const d = colour([50, 50, 50], l => (l.grade.shadow = [220, 80])), h = colour([215, 215, 215], l => (l.grade.shadow = [220, 80]));
  assert.ok(d[2] - d[0] > 14, "ombre: " + d); assert.ok(h[2] - h[0] <= 3, "luci: " + h);
});

test("una regolazione salvata si rilegge identica, una guasta torna neutra", () => {
  const l = Develop.blank(); Object.assign(l, { exposure: 65, white: -20, clarity: 14 }); l.curve.rgb = [[0, 0], [0.3, 0.22], [1, 1]]; l.mix.h[3] = -40; l.grade.high = [48, 22];
  assert.deepEqual(Develop.clean(JSON.parse(JSON.stringify(l))), l);
  assert.deepEqual(Develop.clean(null), Develop.blank()); assert.deepEqual(Develop.clean({ exposure: "<script>", curve: { rgb: "x", r: [[0, 0]] }, mix: 3, grade: { shadow: [null] } }), Develop.blank());
  assert.equal(Develop.clean({ exposure: 9999 }).exposure, 300);
  const messy = Develop.clean({ curve: { rgb: [[1, 1], [0, 0], [0.5, 0.6], [0.5, 0.2]] } }).curve.rgb; for (let i = 1; i < messy.length; i++) assert.ok(messy[i][0] > messy[i - 1][0]);
});

test("la base automatica resta entro limiti prudenti", () => {
  for (const [lo, hi] of [[0, 60], [60, 180], [170, 255], [0, 255]]) {
    const a = new Uint8ClampedArray(4 * 2000); for (let i = 0; i < 2000; i++) { const v = lo + (hi - lo) * i / 1999; a.set([v, v, v, 255], 4 * i); }
    const p = Develop.auto(a); for (const [k, v] of Object.entries(p)) { const [min, max] = Develop.RANGE[k]; assert.ok(Number.isInteger(v) && v >= min && v <= max, k + ": " + v); }
    assert.ok(Math.abs(p.exposure) <= 130); if (hi === 60) assert.ok(p.exposure > 50); if (lo === 170) assert.ok(p.exposure < 0);
  }
});

test("le pellicole con miscelatore usano soltanto comandi esistenti", () => {
  for (const def of Looks.catalog.filter(d => d.develop)) {
    for (const k of Object.keys(def.develop)) assert.ok(k in Develop.blank(), def.id + ": " + k);
    for (const [k, v] of Object.entries(def.develop.mix || {})) assert.ok("hsl".includes(k) && v.length === 8, def.id + ": mix." + k);
    assert.ok(Develop.active(Develop.clean(def.develop)), def.id);
  }
});

console.log("\n" + passed + " prove superate — sviluppo");
