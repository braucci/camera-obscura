"use strict";
/*
 * Camera Obscura — recipes.js
 * Ricette casuali. Ogni famiglia fissa un ordine ottico deliberato dei
 * livelli e gli intervalli entro cui intensità e regolazioni restano
 * leggibili; l'estrazione sceglie un punto dentro quegli intervalli.
 *
 *   layers  [id, minimo, massimo] dell'intensità
 *   light   regolazioni di «Luce»       [minimo, massimo]
 *   film    regolazioni di «Pellicola»  [minimo, massimo], oppure frame
 */
const Recipes = (() => {
  const families = [
    // Famiglie della prima versione
    { name: "Dopo la pioggia", layers: [["amber", 45, 78], ["rain", 34, 72], ["bokeh", 8, 22]], light: { shadow: [4, 14], temp: [-8, 6] } },
    { name: "Argento di strada", layers: [["street", 100, 100], ["silver", 12, 38]], light: { contrast: [3, 17], shadow: [6, 19] }, film: { vignette: [8, 23] } },
    { name: "L’ultima vetrina", layers: [["blue", 32, 62], ["glow", 21, 49], ["echo", 12, 32]], light: { exposure: [-12, 9], temp: [-9, 3] } },
    { name: "Mattino di foschia", layers: [["muted", 35, 72], ["mist", 28, 63]], light: { contrast: [-15, -4], shadow: [6, 22], temp: [-8, 9] } },
    { name: "Il rosso che resta", layers: [["muted", 15, 35], ["red", 68, 96], ["paper", 10, 24]], light: { contrast: [3, 16], saturation: [-8, 4] } },
    { name: "Luce radente", layers: [["baroque", 42, 75], ["flare", 13, 36]], light: { high: [-17, -5], shadow: [3, 13], temp: [2, 12] } },
    { name: "Oltre il vetro", layers: [["blue", 22, 51], ["steam", 26, 61], ["glow", 10, 26]], light: { contrast: [-9, 4] }, film: { vignette: [6, 20] } },
    { name: "Appunti in caratteri", layers: [["amber", 30, 65], ["ascii", 100, 100]], light: { exposure: [15, 42], shadow: [8, 23] }, ascii: true },
    { name: "Passo lento", layers: [["muted", 40, 70], ["sweep", 22, 50], ["paper", 12, 32]], light: { saturation: [-14, 0], temp: [-4, 9] } },
    { name: "Seta d’argento", layers: [["silver", 100, 100], ["focus", 21, 48]], light: { high: [-16, -4], shadow: [6, 16] }, film: { grain: [8, 22] } },
    // Famiglie costruite sulle pellicole
    { name: "Domenica d’agosto", layers: [["pastel", 60, 90], ["veil", 15, 40]], light: { exposure: [0, 18], temp: [-4, 8] }, film: { grain: [6, 16] } },
    { name: "Insegne al tungsteno", layers: [["tungsten", 65, 92], ["bokeh", 6, 20]], light: { shadow: [4, 14] }, film: { halation: [10, 35] } },
    { name: "Trovata in un cassetto", layers: [["found", 60, 88], ["dust", 20, 55]], light: { contrast: [-10, 2] }, film: { fade: [5, 22], frame: "white" } },
    { name: "Estate del ’98", layers: [["expired98", 62, 90], ["leak", 15, 45]], light: { exposure: [-4, 12] }, film: { vignette: [6, 18] } },
    { name: "Soffitta", layers: [["attic", 60, 85], ["veil", 10, 30]], light: { saturation: [-6, 8] }, film: { fade: [4, 16] } },
    { name: "Reportage di notte", layers: [["pushed", 100, 100]], light: { contrast: [-6, 8], shadow: [4, 16] }, film: { frame: "rough" } },
    { name: "Due volte lo stesso istante", layers: [["gentle", 40, 75], ["double", 55, 85]], light: { exposure: [-10, 4] }, film: { grain: [10, 24] } },
    { name: "Giardino all’infrarosso", layers: [["infrared", 100, 100], ["veil", 10, 28]], light: { high: [-12, -2] }, film: { vignette: [6, 18] } },
    { name: "Carta al selenio", layers: [["slow", 100, 100], ["selenium", 45, 85]], light: { contrast: [0, 12] }, film: { grain: [6, 14], frame: "white" } },
    { name: "Giocattolo di plastica", layers: [["plastic", 65, 92], ["cross", 20, 50]], light: { saturation: [0, 12] } },
    { name: "Stenopeica al mare", layers: [["cinema", 30, 60], ["pinhole", 55, 85]], light: { exposure: [0, 14], temp: [-6, 6] } },
    // Famiglie oniriche: prima ciò che accade davanti all'obiettivo, poi la pellicola
    { name: "Corsa controvento", layers: [["chase", 85, 100], ["plume", 80, 95]], light: { exposure: [-6, 10] }, film: { vignette: [4, 14] } },
    { name: "Sotto le ali", layers: [["wings", 80, 96], ["lastlight", 78, 94]], light: { shadow: [2, 12] } },
    { name: "Ombra sul deserto", layers: [["flight", 80, 95], ["lagoon", 65, 90]], light: { exposure: [4, 20], temp: [2, 12] } },
    { name: "Stormo al tramonto", layers: [["flock", 88, 98], ["lastlight", 65, 88]], light: { temp: [0, 12] } },
    { name: "Fra le canne", layers: [["reeds", 75, 95], ["plume", 78, 95]], light: { contrast: [-8, 4] } },
    { name: "Lago fermo", layers: [["stillwater", 92, 100], ["lagoon", 70, 92]], light: { exposure: [4, 18] } },
    { name: "Orizzonte di brace", layers: [["redveil", 70, 95], ["powder", 65, 90]], light: { saturation: [0, 10] } },
    { name: "Battito", layers: [["wingbeat", 85, 100], ["plume", 78, 95]], light: { exposure: [0, 12] }, film: { bloom: [6, 18] } },
    { name: "Bagno di lith", layers: [["lith", 100, 100], ["dust", 10, 30]], light: { shadow: [0, 12] }, film: { fade: [0, 12] } }
  ];

  function between(min, max) { return min + Math.floor(Math.random() * (max - min + 1)); }

  function draw(count = 3) {
    const available = families.slice(), out = [];
    for (let i = 0; i < count; i++) {
      const [family] = available.splice(between(0, available.length - 1), 1);
      const { light, film, ascii } = Core.blank();
      for (const [key, range] of Object.entries(family.light || {})) light[key] = between(...range);
      for (const [key, range] of Object.entries(family.film || {})) film[key] = Array.isArray(range) ? between(...range) : range;
      const layers = family.layers.map(([id, min, max]) => ({ id, strength: between(min, max), variation: between(35, 90), seed: crypto.getRandomValues(new Uint32Array(1))[0] }));
      film.seed = crypto.getRandomValues(new Uint32Array(1))[0];
      if (family.ascii) { ascii.cols = between(80, 185); ascii.palette = ["color", "mono", "amber"][between(0, 2)]; ascii.set = ["classic", "fine"][between(0, 1)]; }
      out.push({ name: family.name, light, film, ascii, layers });
    }
    return out;
  }
  return { families, draw };
})();

if (typeof module !== "undefined") module.exports = Recipes;
