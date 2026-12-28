"use strict";
/*
 * Camera Obscura — app.js
 * Interfaccia dell'atelier: carica la foto, tiene lo stato dello sviluppo
 * con la sua cronologia, disegna i pannelli e chiede al motore (engine.js)
 * l'anteprima e il file finale.
 *
 * Regola unica: ogni modifica passa da mutate() o da un cursore; entrambi
 * salvano lo stato precedente nella cronologia e ridisegnano il necessario.
 */
(() => {
  const D = Darkroom, $ = id => document.getElementById(id);

  /* ------------------------------------------------------------------ */
  /* Icone (tratto unico, disegnate in linea: nessun file esterno)       */
  /* ------------------------------------------------------------------ */
  const icons = {
    aperture: '<circle cx="12" cy="12" r="9.5"/><path d="m14.4 3.1 4.8 8.3m1.9 3.2h-9.6m-2.7 6.3L13.6 12m-5.8 8.1L3 11.8m-.1-2.4h9.6m2.8-5.8L10.5 12"/>',
    folder: '<path d="M3 9V6a1 1 0 0 1 1-1h5l2 2h8a2 2 0 0 1 2 2v1M3 10h19l-2 9H4z"/>', download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    upload: '<path d="M12 15V3m-5 5 5-5 5 5M4 16v4h16v-4"/>', save: '<path d="M5 3h11l3 3v15H5zM8 3v6h7V3M8 21v-7h8v7"/>',
    undo: '<path d="m9 5-5 5 5 5M5 10h9a5 5 0 0 1 1 10"/>', redo: '<path d="m15 5 5 5-5 5m4-5h-9a5 5 0 0 0-1 10"/>',
    minus: '<path d="M5 12h14"/>', plus: '<path d="M5 12h14m-7-7v14"/>', check: '<path d="m4 12 5 5L20 6"/>',
    expand: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5M4 15v5h5"/>', collapse: '<path d="M9 4v5H4m11-5v5h5m-5 11v-5h5M4 15h5v5"/>',
    left: '<path d="m14 5-7 7 7 7"/>', right: '<path d="m10 5 7 7-7 7"/>', up: '<path d="m6 15 6-6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
    reset: '<path d="M4 5v6h6M5 10a7.5 7.5 0 1 1 .8 7"/>', layers: '<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
    hist: '<path d="M3 4v15h18M6 16v-4m3 4V8m3 8V5m3 11v-6m3 6v-3"/>', lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>', trash: '<path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13"/>',
    flip: '<path d="M12 3v18M9 7 4 12l5 5zM15 7l5 5-5 5z"/>', split: '<path d="m9 7-5 5 5 5m6-10 5 5-5 5"/>',
    turn: '<rect x="8.5" y="3" width="8" height="13" rx="1.5" transform="rotate(-14 12.5 9.5)"/><path d="M4 13a8.5 8.5 0 0 0 9 8m-3-2.6L13 21l-2.6 2.6"/>',
    help: '<circle cx="12" cy="12" r="9.5"/><path d="M9.3 9.3a2.8 2.8 0 1 1 4 2.6c-.9.5-1.3 1-1.3 2.1m0 3v.2"/>',
    dice: '<rect x="3" y="3" width="18" height="18" rx="4"/><g fill="currentColor" stroke="none"><circle cx="8" cy="8" r="1.25"/><circle cx="16" cy="8" r="1.25"/><circle cx="12" cy="12" r="1.25"/><circle cx="8" cy="16" r="1.25"/><circle cx="16" cy="16" r="1.25"/></g>'
  };
  const icon = n => '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[n] + "</svg>";
  document.querySelectorAll("[data-icon]").forEach(el => (el.innerHTML = icon(el.dataset.icon)));
  // Segno a matita grassa sui provini scelti, come su un foglio di contatti.
  const PENCIL = '<svg class="pencil" viewBox="0 0 240 160" preserveAspectRatio="none" aria-hidden="true"><path d="M34 92C22 44 92 12 150 13c52 1 82 30 78 70-4 44-58 68-118 66C58 147 18 122 20 84c2-30 34-54 82-64"/></svg>';

  /* ------------------------------------------------------------------ */
  /* Preferenze personali, conservate nel browser                        */
  /* ------------------------------------------------------------------ */
  const PREF_KEY = "camera-obscura";
  const prefs = { edge: "RAUCCI 400", signature: "Biagio Raucci", sign: false, type: "image/jpeg", resolution: "0", quality: 92, grow: true, recipes: [] };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREF_KEY) || "{}")); } catch (e) { /* archivio non disponibile: si lavora senza */ }
  if (!Array.isArray(prefs.recipes)) prefs.recipes = [];
  function savePrefs() { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) { /* idem */ } }

  /* ------------------------------------------------------------------ */
  /* Stato e cronologia                                                  */
  /* ------------------------------------------------------------------ */
  const clone = o => JSON.parse(JSON.stringify(o));
  const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];
  const newLayer = (id, s = seed()) => ({ id, strength: D.byId[id].strength, variation: 70, seed: s });
  function freshState() {
    const s = D.blank();
    s.film.edge = prefs.edge; s.film.signature = prefs.signature; s.film.sign = !!prefs.sign;
    return s;
  }
  let state = freshState(), img = null, fileName = "", loadSequence = 0, thumbSequence = 0;
  let before = [], after = [], view = "after", peek = false, split = 50, sheet = "Tutti", zoom = 1, tab = "sheet";
  let raf = 0, draftPending = false, settleTimer = 0, noticeTimer = 0, thumbTimer = 0, outputURL = null, working = false;
  const thumbs = new Map(), controls = [];

  function announce(msg) { clearTimeout(noticeTimer); $("notice").textContent = msg; noticeTimer = setTimeout(() => ($("notice").textContent = ""), 3800); }
  function remember() { before.push(clone(state)); if (before.length > 45) before.shift(); after = []; historyButtons(); }
  function historyButtons() { $("undo").disabled = !before.length; $("redo").disabled = !after.length; }
  function goHistory(forward) {
    const from = forward ? after : before, to = forward ? before : after;
    if (!from.length) return;
    to.push(clone(state)); state = from.pop(); if (view === "before") view = "after"; syncAll();
  }
  $("undo").onclick = () => goHistory(false); $("redo").onclick = () => goHistory(true);
  function mutate(fn) { remember(); fn(); if (view === "before") view = "after"; syncAll(); }

  /* ------------------------------------------------------------------ */
  /* Cursori                                                             */
  /* ------------------------------------------------------------------ */
  /* Un solo costruttore per tutti i cursori. I bipolari (minimo negativo)
     riempiono la traccia dal centro; il doppio clic riporta al valore
     predefinito; durante il trascinamento l'anteprima è in bozza. */
  function slider(host, spec, { get, set, history = true, update = () => {}, refresh = true }) {
    const row = document.createElement("label"); row.className = "slider";
    const line = document.createElement("span"); line.className = "rowlabel";
    const name = document.createElement("span"); name.textContent = spec.label;
    const out = document.createElement("span"); out.className = "readout"; line.append(name, out);
    const input = document.createElement("input"); input.type = "range"; input.min = spec.min; input.max = spec.max; input.step = spec.step || 1;
    input.setAttribute("aria-label", spec.label); row.append(line, input); host.append(row);
    const zero = spec.min < 0 ? 0 : spec.min, def = spec.def === undefined ? zero : spec.def, span = spec.max - spec.min;
    function paint() {
      const v = get(); input.value = v; out.textContent = spec.format ? spec.format(v) : String(v);
      const a = (Math.min(v, zero) - spec.min) / span * 100, b = (Math.max(v, zero) - spec.min) / span * 100;
      input.style.setProperty("--a", a + "%"); input.style.setProperty("--b", b + "%");
      input.setAttribute("aria-valuetext", out.textContent); row.classList.toggle("moved", v !== def);
    }
    let captured = false;
    if (history) input.addEventListener("pointerdown", () => grip(row));
    function change(v, draft) {
      if (history && !captured) { remember(); captured = true; }
      set(v); paint(); update();
      if (history) { if (view === "before") { view = "after"; syncView(); } schedule(draft); }
    }
    input.oninput = () => { change(Number(input.value), true); if (history) lift(); };
    input.onchange = input.onblur = () => { if (captured) { captured = false; if (history) schedule(false); } };
    row.ondblclick = e => { if (e.target === input || get() === def) return; e.preventDefault(); change(def, false); captured = false; };
    line.title = "Doppio clic per azzerare";
    paint(); if (refresh) controls.push(paint);
    return input;
  }
  const signed = x => (x > 0 ? "+" + x : String(x)), pct = x => x + "%";
  const ev = v => (v > 0 ? "+" : "") + (v / 100).toLocaleString("it-IT", { minimumFractionDigits: 2 }) + " EV";
  const degrees = v => (v > 0 ? "+" : "") + (v / 10).toLocaleString("it-IT", { minimumFractionDigits: 1 }) + "°";

  // Luce e colore
  const manual = [
    ["exposure", "Luminosità", -200, 200, ev], ["contrast", "Contrasto", -100, 100, signed], ["saturation", "Saturazione", -100, 100, signed],
    ["temp", "Temperatura", -100, 100, signed], ["tint", "Tinta", -100, 100, signed],
    ["high", "Alte luci", -100, 100, signed], ["shadow", "Ombre", -100, 100, signed], ["sharp", "Nitidezza", 0, 100, pct], ["blur", "Sfocatura", 0, 100, pct]
  ];
  const advanced = document.createElement("details"); advanced.className = "advanced";
  advanced.innerHTML = "<summary>Altre regolazioni<i>" + icon("down") + "</i></summary><div class='fields'></div>";
  const mainLight = document.createElement("div"); mainLight.className = "fields"; $("manual").append(mainLight, advanced);
  manual.forEach(([k, label, min, max, format], i) => {
    slider(i < 5 ? mainLight : advanced.lastElementChild, { label, min, max, format }, { get: () => state.light[k], set: v => (state.light[k] = v) });
  });
  $("zero").onclick = () => mutate(() => (state.light = D.blank().light));

  // Pellicola: finitura applicata dopo tutti i livelli
  [["grain", "Grana", 0, 100, pct], ["grainSize", "Dimensione della grana", 0, 100, pct, 50], ["grainDeep", "Grana nelle ombre", 0, 100, pct], ["halation", "Alonatura", 0, 100, pct], ["bloom", "Diffusione", 0, 100, pct],
   ["fade", "Dissolvenza", 0, 100, pct], ["leak", "Infiltrazioni di luce", 0, 100, pct], ["dust", "Polvere e graffi", 0, 100, pct], ["vignette", "Vignettatura", 0, 100, pct]
  ].forEach(([k, label, min, max, format, def]) => slider($("film-sliders"), { label, min, max, format, def }, { get: () => state.film[k], set: v => (state.film[k] = v) }));
  for (const [value, label] of Core.FRAMES) $("frame").add(new Option(label, value));
  $("reseed").onclick = () => mutate(() => (state.film.seed = seed()));
  $("frame").onchange = () => mutate(() => (state.film.frame = $("frame").value));
  $("edge").onchange = () => mutate(() => { state.film.edge = prefs.edge = $("edge").value.trim(); savePrefs(); });
  $("signature").onchange = () => mutate(() => { state.film.signature = prefs.signature = $("signature").value.trim(); savePrefs(); });
  $("sign-on").onchange = () => mutate(() => { state.film.sign = prefs.sign = $("sign-on").checked; savePrefs(); });
  $("zero-film").onclick = () => mutate(() => { const f = D.blank().film; state.film = { ...f, edge: state.film.edge, signature: state.film.signature, sign: state.film.sign }; });

  // Formato
  const cropInputs = {};
  [["zoom", "Ingrandimento", 100, 300, pct], ["x", "Posizione orizzontale", 0, 100, pct, 50], ["y", "Posizione verticale", 0, 100, pct, 50]]
    .forEach(([k, label, min, max, format, def]) => { cropInputs[k] = slider($("crop-sliders"), { label, min, max, format, def }, { get: () => state.crop[k], set: v => (state.crop[k] = v), update: syncCrop }); });
  // Raddrizzamento in decimi di grado, perché il cursore lavora su interi.
  slider($("crop-sliders"), { label: "Raddrizza", min: -150, max: 150, format: degrees }, { get: () => Math.round(state.crop.angle * 10), set: v => (state.crop.angle = v / 10) });
  $("ratio").onchange = () => mutate(() => (state.crop.ratio = $("ratio").value));
  $("rotate").onclick = () => mutate(() => (state.crop.rotation = (state.crop.rotation + 1) % 4));
  $("flip").onclick = () => mutate(() => (state.crop.flip = !state.crop.flip));
  function syncCrop() {
    if (!img) return;
    const d = D.cropSize(img, state.crop), out = D.dimensions(img, state);
    $("crop-size").textContent = "Ritaglio " + d.join(" × ") + " px" + (state.film.frame !== "none" ? " · con cornice " + out.join(" × ") + " px" : "");
    const oriented = state.crop.rotation % 2 ? [img.naturalHeight, img.naturalWidth] : [img.naturalWidth, img.naturalHeight];
    cropInputs.x.disabled = d[0] >= oriented[0]; cropInputs.y.disabled = d[1] >= oriented[1];
    $("flip").setAttribute("aria-pressed", !!state.crop.flip);
  }

  // ASCII
  slider($("ascii-sliders"), { label: "Densità", min: 24, max: 300, format: v => v + " colonne", def: 175 }, { get: () => asciiSettings().cols, set: v => (asciiSettings().cols = v) });
  for (const [id, key, prop] of [["ascii-palette", "palette", "value"], ["ascii-set", "set", "value"], ["ascii-light", "light", "checked"]])
    $(id).onchange = () => mutate(() => (asciiSettings()[key] = $(id)[prop]));

  const TABS = ["sheet", "light", "film", "crop", "layers"];
  function selectTab(name) {
    tab = name;
    document.querySelectorAll("[data-tab]").forEach(b => b.setAttribute("aria-pressed", b.dataset.tab === name));
    for (const n of TABS) $("panel-" + n).hidden = n !== name;
    if (name === "sheet" || name === "layers") syncLayers(); // i due pannelli mostrano gli stessi cursori
    if (name === "light") histogram($("photo"));
  }
  document.querySelectorAll("[data-tab]").forEach(b => (b.onclick = () => selectTab(b.dataset.tab)));

  /* ------------------------------------------------------------------ */
  /* Livelli                                                             */
  /* ------------------------------------------------------------------ */
  function activeLayers() { return state.layers.filter(l => l.enabled !== false); }
  // Le opzioni ASCII appartengono al livello ASCII acceso più in alto.
  function asciiSettings() { const top = activeLayers().reverse().find(l => l.id === "ascii"); return (top && top.ascii) || state.ascii; }
  function recordLayer(layer, source) {
    layer.sequence = ++state.lastSequence; layer.source = source; layer.enabled = true;
    if (layer.id === "ascii" && !layer.ascii) layer.ascii = clone(state.ascii);
    state.focus = layer.sequence;
    // Ciò che accade davanti all'obiettivo va sotto le pellicole: la grana resta in superficie.
    const film = D.byId[layer.id].scene && source === "Provini" ? state.layers.findIndex(l => !D.byId[l.id].scene) : -1;
    if (film < 0) state.layers.push(layer); else state.layers.splice(film, 0, layer);
  }
  function toggleLayer(id) {
    mutate(() => {
      const on = activeLayers().filter(l => l.id === id);
      if (on.length) { on.forEach(l => (l.enabled = false)); return; }
      // Se lo stesso trattamento è già in lista ma spento, lo si riaccende
      // con le sue regolazioni invece di crearne un doppione.
      const parked = [...state.layers].reverse().find(l => l.id === id);
      if (parked) { parked.enabled = true; state.focus = parked.sequence; } else recordLayer(newLayer(id), "Provini");
      if (id === "ascii") selectTab("layers"); // lì stanno le sue opzioni
    });
  }
  function button(label, glyph, action) {
    const b = document.createElement("button"); b.type = "button"; b.className = "icon"; b.title = label;
    b.setAttribute("aria-label", label); b.innerHTML = icon(glyph); b.onclick = action; return b;
  }
  function syncLayers() {
    const host = $("stack"), active = activeLayers();
    const focusId = host.contains(document.activeElement) ? document.activeElement.dataset.sequence : null;
    host.replaceChildren(); $("count").textContent = active.length; $("purge").hidden = active.length === state.layers.length;
    if (!state.layers.length) {
      const p = document.createElement("p"); p.className = "empty";
      p.textContent = "Nessun livello. Scegli un trattamento nei Provini."; host.append(p);
    }
    const last = state.layers.length - 1;
    [...state.layers].reverse().forEach(l => {
      const def = D.byId[l.id]; if (!def) return;
      const on = l.enabled !== false, at = state.layers.indexOf(l), wrap = document.createElement("div");
      wrap.className = "layer" + (on ? "" : " off");
      const head = document.createElement("div"); head.className = "layertitle";
      const eye = document.createElement("input"); eye.type = "checkbox"; eye.checked = on; eye.dataset.sequence = l.sequence;
      eye.setAttribute("aria-label", (on ? "Spegni " : "Accendi ") + def.name); eye.title = on ? "Spegni il livello" : "Accendi il livello";
      eye.onchange = () => mutate(() => (l.enabled = eye.checked));
      const names = document.createElement("span"); names.className = "names";
      const name = document.createElement("strong"); name.textContent = def.name;
      const origin = document.createElement("small"); origin.textContent = "n. " + l.sequence + ", " + l.source;
      names.append(name, origin);
      const move = delta => mutate(() => { [state.layers[at], state.layers[at + delta]] = [state.layers[at + delta], state.layers[at]]; });
      const up = button("Porta sopra " + def.name, "up", () => move(1)), down = button("Porta sotto " + def.name, "down", () => move(-1));
      up.disabled = at === last; down.disabled = at === 0;
      head.append(eye, names, up, down, button("Elimina " + def.name, "trash", () => mutate(() => state.layers.splice(at, 1))));
      wrap.append(head);
      if (on) {
        slider(wrap, { label: "Intensità", min: 0, max: 100, format: pct, def: def.strength }, { get: () => l.strength, set: v => (l.strength = v), refresh: false });
        if (def.variable) {
          const dice = document.createElement("button"); dice.type = "button"; dice.className = "subtle"; dice.innerHTML = icon("dice") + "Nuova variante";
          dice.disabled = !l.variation; dice.title = "Cambia la disposizione casuale dell’effetto"; dice.onclick = () => mutate(() => (l.seed = seed()));
          slider(wrap, { label: "Variabilità", min: 0, max: 100, format: pct, def: 70 }, { get: () => l.variation, set: v => { l.variation = v; dice.disabled = !v; }, refresh: false });
          wrap.append(dice);
        }
      }
      host.append(wrap);
      if (String(l.sequence) === focusId) eye.focus({ preventScroll: true });
    });
    syncQuick(active);
  }
  /* Sotto i provini resta a portata di mano l'intensità dell'ultimo livello
     acceso: si sceglie e si dosa senza cambiare pannello. */
  function syncQuick(active) {
    const host = $("quick"), l = active.find(x => x.sequence === state.focus) || active[active.length - 1]; host.replaceChildren(); host.hidden = !l; if (!l) return;
    const def = D.byId[l.id];
    slider(host, { label: def.name, min: 0, max: 100, format: pct, def: def.strength }, { get: () => l.strength, set: v => (l.strength = v), refresh: false });
    if (def.variable) { const b = button("Nuova variante di " + def.name, "dice", () => mutate(() => (l.seed = seed()))); b.disabled = !l.variation; host.append(b); }
  }
  $("purge").onclick = () => mutate(() => (state.layers = activeLayers()));
  $("restart").onclick = () => mutate(() => {
    const s = freshState(); state.light = s.light; state.layers = [];
    state.film = { ...s.film, edge: state.film.edge, signature: state.film.signature, sign: state.film.sign };
  });

  /* ------------------------------------------------------------------ */
  /* Vista: originale, sviluppo, confronto a tendina                     */
  /* ------------------------------------------------------------------ */
  function syncView() {
    document.querySelectorAll("[data-view]").forEach(b => b.setAttribute("aria-pressed", b.dataset.view === view));
    for (const id of ["compare", "solo-compare"]) $(id).setAttribute("aria-pressed", view === "split");
    $("stage").dataset.view = peek ? "peek" : view;
    $("stage").style.setProperty("--split", split + "%"); $("split").setAttribute("aria-valuenow", Math.round(split));
  }
  function setView(v) { view = v; syncView(); schedule(); }
  const toggleSplit = () => setView(view === "split" ? "after" : "split");
  $("compare").onclick = $("solo-compare").onclick = toggleSplit;
  document.querySelectorAll("[data-view]").forEach(b => (b.onclick = () => setView(b.dataset.view)));
  function setPeek(on) { if (peek === on || view !== "after") return; peek = on; syncView(); if (on) schedule(); }

  /* ------------------------------------------------------------------ */
  /* Disposizione: la foto prima di tutto                                */
  /* ------------------------------------------------------------------ */
  /* La finestra contiene una barra, la foto e una sola colonna di strumenti.
     La colonna sta a lato oppure in basso: si calcola l'area che la foto
     avrebbe nei due casi e si sceglie la maggiore. La scelta si rifà solo
     all'apertura di una foto o al cambio di finestra, mai durante il lavoro. */
  const app = $("app"), area = $("viewarea"), coarse = matchMedia("(pointer: coarse)");
  const SHEET_MIN = 232; // altezza minima degli strumenti quando stanno in basso
  let solo = false, turned = false, live = null;
  const aspect = () => { const [w, h] = D.dimensions(img, state, 2000); return w / h; };
  const fitted = (w, h, a) => { const k = Math.min(w, h * a); return k > 0 ? k * k / a : 0; }; // area dell'immagine adattata a w × h
  const margin = () => (solo || live || Math.min(innerWidth, innerHeight) < 600 ? 0 : 12);
  function arrange(decide = false) {
    if (!img) return;
    const W = app.clientWidth, H = app.clientHeight - (solo ? 0 : $("bar").offsetHeight), a = aspect();
    const side = W >= 1300 ? 320 : W >= 900 ? 288 : 264, m = margin() * 2;
    if (decide) app.dataset.dock = W < 600 ? "bottom" : app.clientHeight < 480 ? "side" : fitted(W - side - m, H - m, a) >= fitted(W - m, H - SHEET_MIN - m, a) ? "side" : "bottom";
    // In basso gli strumenti prendono tutto e solo lo spazio che la foto, a piena larghezza, lascia libero.
    const sheetHeight = Math.max(SHEET_MIN, Math.min(H * 0.62, H - ((W - m) / a + m)));
    app.style.setProperty("--side", side + "px"); app.style.setProperty("--sheet", Math.round(sheetHeight) + "px");
    app.dataset.sheet = app.dataset.dock === "bottom" && sheetHeight < 330 ? "strip" : "grid";
    if (solo) $("solo-turn").hidden = !coarse.matches || turnGain() < 1.3;
    fit();
  }
  function fit() {
    if (!img) return;
    const m = margin() * 2, aw = area.clientWidth - m, ah = area.clientHeight - m, a = turned ? 1 / aspect() : aspect();
    const w = Math.max(1, Math.min(aw, ah * a) * zoom), h = Math.max(1, w / a), t = $("turn").style, s = $("stage").style;
    t.width = w + "px"; t.height = h + "px";
    s.width = (turned ? h : w) + "px"; s.height = (turned ? w : h) + "px";
    s.transform = turned ? "translate(-50%, -50%) rotate(90deg)" : "translate(-50%, -50%)";
    $("zoom").textContent = zoom === 1 ? "Adatta" : Math.round(zoom * 100) + "%"; $("minus").disabled = zoom <= 1; $("plus").disabled = zoom >= 5;
    area.classList.toggle("zoomed", zoom > 1);
  }
  // Passaggio morbido fra due disposizioni: si misura prima e dopo e si anima la differenza.
  function glide(change) {
    const box = $("turn"), from = box.getBoundingClientRect(); change(); const to = box.getBoundingClientRect();
    if (!from.width || !to.width || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    box.animate([{ transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${from.width / to.width})` }, { transform: "none" }], { duration: 230, easing: "cubic-bezier(.2,.7,.2,1)" });
  }

  /* Cursore in mano: se a tutta finestra la foto crescerebbe di almeno un
     terzo, gli strumenti si dissolvono e resta solo il cursore che si muove. */
  let gripped = null, liftTimer = 0;
  function grip(row) { gripped = row; clearTimeout(liftTimer); }
  function lift() {
    if (!gripped || live || solo || !prefs.grow || zoom > 1) return;
    const box = $("turn").getBoundingClientRect(), full = fitted(app.clientWidth, app.clientHeight, aspect());
    if (full < box.width * box.height * 1.33) return;
    live = gripped; live.classList.add("held"); glide(() => { app.classList.add("live"); fit(); });
  }
  function release() {
    if (!gripped) return;
    gripped = null; clearTimeout(liftTimer);
    if (live) liftTimer = setTimeout(() => { live.classList.remove("held"); live = null; glide(() => { app.classList.remove("live"); fit(); }); schedule(); }, 420);
  }
  for (const type of ["pointerup", "pointercancel", "touchend", "blur"]) window.addEventListener(type, release);

  /* Solo foto: nessun comando, schermo intero dove il browser lo permette.
     Su uno schermo a tocco, se la foto è orizzontale e lo schermo verticale
     (o viceversa), la si gira di 90°: basta ruotare il dispositivo. */
  let idleTimer = 0;
  const turnGain = () => { const a = aspect(), W = app.clientWidth, H = app.clientHeight; return fitted(W, H, 1 / a) / fitted(W, H, a); };
  function wake() { app.classList.remove("idle"); clearTimeout(idleTimer); if (solo) idleTimer = setTimeout(() => app.classList.add("idle"), 2600); }
  function setSolo(on) {
    if (on === solo || !img) return;
    glide(() => { solo = on; zoom = 1; app.classList.toggle("solo", on); turned = on && coarse.matches && turnGain() >= 1.3; $("solo-turn").setAttribute("aria-pressed", turned); arrange(); });
    const root = document.documentElement;
    if (on && root.requestFullscreen) root.requestFullscreen().catch(() => {}); // rifiutato: resta a tutta finestra
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    wake(); schedule(); (on ? $("solo-exit") : $("solo")).focus({ preventScroll: true });
  }
  $("solo").onclick = () => setSolo(true); $("solo-exit").onclick = () => setSolo(false);
  $("solo-turn").onclick = () => { turned = !turned; $("solo-turn").setAttribute("aria-pressed", turned); fit(); schedule(); wake(); };
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) setSolo(false); });
  app.addEventListener("pointermove", wake); app.addEventListener("pointerdown", wake); app.addEventListener("keydown", wake);

  /* ---------- Zoom e gesti sulla foto ---------- */
  function zoomAt(z, x, y) { // il punto sotto il dito o il cursore resta fermo
    const before = $("turn").getBoundingClientRect(), fx = (x - before.left) / before.width, fy = (y - before.top) / before.height;
    zoom = Math.min(5, Math.max(1, z)); if (zoom < 1.03) zoom = 1; fit();
    const now = $("turn").getBoundingClientRect();
    area.scrollLeft += now.left + fx * now.width - x; area.scrollTop += now.top + fy * now.height - y; refine();
  }
  function zoomTo(z) { const r = area.getBoundingClientRect(); zoomAt(z, r.left + r.width / 2, r.top + r.height / 2); }
  let refineTimer = 0; // la resa alla nuova scala arriva quando il gesto si ferma
  function refine() { clearTimeout(refineTimer); refineTimer = setTimeout(() => schedule(), 170); }
  $("plus").onclick = () => zoomTo(zoom * 1.5); $("minus").onclick = () => zoomTo(zoom / 1.5); $("zoom").onclick = () => zoomTo(1);
  area.addEventListener("wheel", e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomAt(zoom * Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.01), e.clientX, e.clientY); } }, { passive: false });
  // Safari su Mac segnala il pizzico sul trackpad con eventi propri.
  let gestureZoom = 1;
  area.addEventListener("gesturestart", e => { e.preventDefault(); gestureZoom = zoom; });
  area.addEventListener("gesturechange", e => { e.preventDefault(); if (!fingers.size) zoomAt(gestureZoom * e.scale, e.clientX, e.clientY); });

  // Un dito: divisore, spostamento o «tieni premuto». Due dita: zoom e spostamento.
  const fingers = new Map(); let drag = null, holdTimer = 0, lastTap = null;
  const span = () => { const [p, q] = [...fingers.values()]; return { d: Math.max(1, Math.hypot(p.x - q.x, p.y - q.y)), x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; };
  const splitAt = e => { const r = $("photo").getBoundingClientRect(); return turned ? (e.clientY - r.top) / r.height * 100 : (e.clientX - r.left) / r.width * 100; };
  function moveSplit(e) { split = Math.max(0, Math.min(100, splitAt(e))); syncView(); }
  area.addEventListener("pointerdown", e => {
    if (e.button || !img) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { area.setPointerCapture(e.pointerId); } catch (err) { /* puntatore già rilasciato */ }
    clearTimeout(holdTimer);
    if (fingers.size === 2) { setPeek(false); drag = { kind: "pinch", zoom, ...span() }; return; }
    if (fingers.size > 2) return;
    const r = $("photo").getBoundingClientRect(), near = Math.abs(splitAt(e) - split) / 100 * (turned ? r.height : r.width) < 30;
    if (view === "split" && (zoom === 1 || near)) { drag = { kind: "split", x: e.clientX, y: e.clientY, t: e.timeStamp }; moveSplit(e); }
    else { drag = { kind: "hold", x: e.clientX, y: e.clientY, t: e.timeStamp }; holdTimer = setTimeout(() => setPeek(true), e.pointerType === "mouse" ? 200 : 280); }
  });
  area.addEventListener("pointermove", e => {
    const f = fingers.get(e.pointerId); if (!f || !drag) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
    if (drag.kind === "pinch") {
      if (fingers.size < 2) return;
      const s = span(); zoomAt(drag.zoom * s.d / drag.d, s.x, s.y); area.scrollLeft -= s.x - drag.x; area.scrollTop -= s.y - drag.y; drag.x = s.x; drag.y = s.y;
    } else if (drag.kind === "split") moveSplit(e);
    else if (drag.kind === "pan") { area.scrollLeft -= dx; area.scrollTop -= dy; }
    else if (!peek && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) {
      clearTimeout(holdTimer); drag.kind = zoom > 1 ? "pan" : "none";
      if (zoom > 1) { area.scrollLeft -= e.clientX - drag.x; area.scrollTop -= e.clientY - drag.y; } // recupera i primi pixel, usati per riconoscere il gesto
    }
  });
  function lifted(e) {
    if (!fingers.delete(e.pointerId)) return;
    clearTimeout(holdTimer);
    const tap = drag && drag.kind === "hold" && !peek && e.type === "pointerup" && e.timeStamp - drag.t < 260;
    setPeek(false);
    if (tap && lastTap && e.timeStamp - lastTap.t < 340 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) { lastTap = null; zoomAt(zoom > 1 ? 1 : 2.5, e.clientX, e.clientY); }
    else lastTap = tap ? { t: e.timeStamp, x: e.clientX, y: e.clientY } : null;
    drag = null;
  }
  for (const type of ["pointerup", "pointercancel"]) area.addEventListener(type, lifted);
  area.addEventListener("contextmenu", e => e.preventDefault());
  $("split").addEventListener("keydown", e => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { split = Math.max(0, Math.min(100, split + (e.key === "ArrowLeft" ? -2 : 2))); syncView(); e.preventDefault(); }
  });
  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    if (!img) return;
    if (solo) { turned = coarse.matches && turnGain() >= 1.3; $("solo-turn").setAttribute("aria-pressed", turned); }
    // La tastiera a schermo riduce la finestra ma non deve spostare gli strumenti.
    arrange(!/^(INPUT|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.type === "range");
    clearTimeout(resizeTimer); resizeTimer = setTimeout(() => schedule(), 120);
  });

  /* ------------------------------------------------------------------ */
  /* Anteprima                                                           */
  /* ------------------------------------------------------------------ */
  function histogram(c) {
    const target = $("hist"); if (!target.parentElement.open || tab !== "light" || !c.width) return;
    const s = D.surface(220, 120), g = D.ctx(s); g.drawImage(c, 0, 0, s.width, s.height);
    const data = g.getImageData(0, 0, s.width, s.height).data, bins = 128, counts = [0, 1, 2].map(() => new Float32Array(bins));
    for (let i = 0; i < data.length; i += 4) for (let ch = 0; ch < 3; ch++) counts[ch][data[i + ch] >> 1]++;
    const out = D.ctx(target), h = target.height, w = target.width, peak = Math.log1p(Math.max(...counts.map(a => Math.max(...a))));
    out.clearRect(0, 0, w, h); out.globalCompositeOperation = "screen";
    ["#c8473a", "#5f9c5a", "#4a7fc0"].forEach((color, ch) => {
      out.fillStyle = color; out.beginPath(); out.moveTo(0, h);
      counts[ch].forEach((v, i) => out.lineTo(i * w / (bins - 1), h - 1 - (h - 4) * Math.log1p(v) / peak));
      out.lineTo(w, h); out.fill();
    });
    out.globalCompositeOperation = "source-over"; D.release(s);
  }
  $("hist").parentElement.addEventListener("toggle", () => histogram($("photo")));

  /* Le richieste di ridisegno si accumulano in un solo fotogramma. Con
     draft = true (cursore in movimento) l'anteprima è calcolata a risoluzione
     ridotta; un quarto di secondo dopo l'ultimo movimento arriva quella piena. */
  function schedule(draft = false) {
    if (!img) return;
    clearTimeout(settleTimer); draftPending = draft;
    if (draft) settleTimer = setTimeout(() => schedule(false), 260);
    if (!raf) raf = requestAnimationFrame(paintPreview);
  }
  let beforeKey = "";
  function paintPreview() {
    raf = 0;
    try {
      const shown = Math.max($("turn").offsetWidth, $("turn").offsetHeight) * Math.min(devicePixelRatio || 1, 2);
      const full = Math.round(Math.min(2600, Math.max(850, shown))), max = draftPending ? Math.min(full, 1100) : full, p = $("photo");
      const c = D.render(img, state, max, view === "before");
      p.width = c.width; p.height = c.height; D.ctx(p).drawImage(c, 0, 0); D.release(c);
      if (view === "split" || peek) { // l'originale si ricalcola solo se cambiano ritaglio, cornice o scala
        const key = max + "|" + JSON.stringify(state.crop) + "|" + state.film.frame, b = $("before");
        if (key !== beforeKey || b.width !== p.width) { const o = D.render(img, state, max, true); b.width = o.width; b.height = o.height; D.ctx(b).drawImage(o, 0, 0); D.release(o); beforeKey = key; }
      }
      histogram(p);
    } catch (e) { console.error(e); announce("Anteprima non disponibile per questa immagine."); }
  }

  /* ------------------------------------------------------------------ */
  /* Provini a contatto: catalogo dei trattamenti e ricette              */
  /* ------------------------------------------------------------------ */
  const SHEETS = ["Tutti", ...Looks.GROUPS, "Ricette"];
  let randomRecipes = [], recipeKey = "", recipeTimer = 0;
  function categories() {
    for (const k of SHEETS) {
      const b = document.createElement("button"); b.textContent = k; b.dataset.sheet = k; if (k === "Ricette") b.className = "recipes-chip";
      b.setAttribute("aria-pressed", sheet === k);
      b.onclick = () => { sheet = k; [...$("categories").children].forEach(v => v.setAttribute("aria-pressed", v === b)); buildCards(); };
      $("categories").append(b);
    }
  }
  const frameNumber = i => (Math.floor(i / 2) + 1) + (i % 2 ? "A" : "");
  function shot(index, label, title, onclick) {
    const wrap = document.createElement("div"); wrap.className = "shot";
    const b = document.createElement("button"); b.type = "button"; b.className = "shot-btn"; b.title = title; b.setAttribute("aria-label", label + ". " + title);
    const c = D.surface(240, 160); b.append(c); b.insertAdjacentHTML("beforeend", PENCIL);
    const foot = document.createElement("span"); foot.className = "shot-foot";
    const num = document.createElement("span"); num.className = "shot-num"; num.textContent = frameNumber(index);
    const name = document.createElement("span"); name.className = "shot-name"; name.textContent = label;
    foot.append(num, name); b.append(foot); b.onclick = onclick; wrap.append(b); $("strip").append(wrap);
    return { wrap, button: b, canvas: c };
  }
  function syncCardStatus() {
    document.querySelectorAll("#strip .shot[data-id]").forEach(card => {
      const on = activeLayers().some(l => l.id === card.dataset.id);
      card.querySelector(".shot-btn").setAttribute("aria-pressed", on);
    });
  }
  // Nella striscia orizzontale la rotella verticale scorre di lato, come si sfoglia un rullino.
  $("cards").addEventListener("wheel", e => { if (app.dataset.sheet === "strip" && !e.ctrlKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { $("cards").scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });

  function cover(target, source) { // riempie il provino tagliando al centro
    const g = D.ctx(target), w = source.naturalWidth || source.width, h = source.naturalHeight || source.height, k = Math.max(target.width / w, target.height / h);
    g.imageSmoothingQuality = "high"; g.drawImage(source, (target.width - w * k) / 2, (target.height - h * k) / 2, w * k, h * k);
  }
  function buildCards() {
    clearTimeout(thumbTimer); clearTimeout(recipeTimer); ++thumbSequence;
    $("strip").replaceChildren(); $("cards").scrollLeft = 0; $("cards").scrollTop = 0; $("recipe-tools").hidden = sheet !== "Ricette";
    if (sheet === "Ricette") buildRecipes();
    else {
      D.catalog.filter(p => sheet === "Tutti" || p.group === sheet).forEach((def, i) => {
        const card = shot(i, def.name, def.note, () => toggleLayer(def.id)); card.wrap.dataset.id = def.id;
        if (thumbs.has(def.id)) D.ctx(card.canvas).drawImage(thumbs.get(def.id), 0, 0);
      });
      syncCardStatus(); buildThumbs();
    }
  }
  // I provini si sviluppano uno alla volta, lasciando respirare l'interfaccia.
  function buildThumbs() {
    const serial = thumbSequence; if (!img) return;
    const cards = [...document.querySelectorAll("#strip .shot[data-id]")]; let i = 0;
    function next() {
      if (serial !== thumbSequence || i >= cards.length) return;
      const card = cards[i++], id = card.dataset.id, c = card.querySelector("canvas");
      if (!thumbs.has(id)) {
        const sample = D.surface(c.width, c.height); cover(sample, img);
        D.apply(sample, newLayer(id, 62638), { palette: "color", set: "classic", cols: 66, light: false }); thumbs.set(id, sample);
      }
      D.ctx(c).drawImage(thumbs.get(id), 0, 0); thumbTimer = setTimeout(next, 10);
    }
    thumbTimer = setTimeout(next, 5);
  }

  /* ---------- Ricette: personali (salvate nel browser) e casuali ---------- */
  const FILM_KEYS = ["grain", "grainSize", "grainDeep", "halation", "bloom", "fade", "leak", "dust", "vignette"];
  // Ricostruisce una ricetta da dati esterni tenendo solo ciò che il motore conosce.
  function cleanRecipe(raw) {
    if (!raw || typeof raw.name !== "string" || !Array.isArray(raw.layers)) return null;
    const b = D.blank(), num = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Number(v))) : d);
    const light = b.light, film = b.film, ascii = b.ascii;
    for (const k of Object.keys(light)) light[k] = num(raw.light && raw.light[k], k === "exposure" ? -200 : k === "sharp" || k === "blur" ? 0 : -100, k === "exposure" ? 200 : 100, 0);
    for (const k of FILM_KEYS) film[k] = num(raw.film && raw.film[k], 0, 100, b.film[k]);
    if (raw.film && Core.FRAMES.some(f => f[0] === raw.film.frame)) film.frame = raw.film.frame;
    film.seed = num(raw.film && raw.film.seed, 0, 4294967295, film.seed) >>> 0;
    const cleanAscii = a => ({ palette: ["color", "mono", "amber", "green"].includes(a && a.palette) ? a.palette : "color", set: ["classic", "fine", "binary"].includes(a && a.set) ? a.set : "classic", cols: num(a && a.cols, 24, 300, 175), light: !!(a && a.light) });
    const layers = raw.layers.filter(l => l && D.byId[l.id]).slice(0, 24).map(l => {
      const out = { id: l.id, strength: num(l.strength, 0, 100, D.byId[l.id].strength), variation: num(l.variation, 0, 100, 70), seed: num(l.seed, 0, 4294967295, 1) >>> 0 };
      if (l.id === "ascii") out.ascii = cleanAscii(l.ascii || raw.ascii);
      return out;
    });
    return { name: raw.name.trim().slice(0, 40) || "Ricetta", light, film, ascii: cleanAscii(raw.ascii), layers };
  }
  function applyRecipe(recipe, source) {
    mutate(() => {
      const r = clone(recipe);
      state.light = r.light; state.ascii = r.ascii;
      state.film = { ...r.film, edge: state.film.edge, signature: state.film.signature, sign: state.film.sign };
      state.layers.forEach(l => (l.enabled = false)); r.layers.forEach(l => recordLayer(l, source));
    });
    announce("Ricetta applicata: " + recipe.name);
  }
  function buildRecipes() {
    if (!randomRecipes.length) randomRecipes = Recipes.draw();
    const entries = [...prefs.recipes.map((r, i) => ({ recipe: r, mine: i })), ...randomRecipes.map(r => ({ recipe: r }))], jobs = [];
    entries.forEach(({ recipe, mine }, i) => {
      const list = recipe.layers.map(l => D.byId[l.id] && D.byId[l.id].name).filter(Boolean).join(", ") || "solo regolazioni";
      const card = shot(i, recipe.name, (mine === undefined ? "Ricetta casuale: " : "Tua ricetta: ") + list, () => applyRecipe(recipe, recipe.name));
      card.wrap.classList.add(mine === undefined ? "random" : "mine");
      if (mine !== undefined) {
        const del = button("Elimina la ricetta " + recipe.name, "close", () => { prefs.recipes.splice(mine, 1); savePrefs(); buildCards(); announce("Ricetta eliminata"); });
        del.classList.add("shot-del"); card.wrap.append(del);
      }
      jobs.push({ recipe, canvas: card.canvas });
    });
    recipeKey = JSON.stringify(state.crop);
    const serial = thumbSequence; let i = 0;
    function next() { // l'anteprima usa gli stessi parametri e gli stessi semi della stampa
      if (serial !== thumbSequence || i >= jobs.length || !img) return;
      const { recipe, canvas } = jobs[i++];
      try { const preview = D.render(img, { ...clone(recipe), film: { ...recipe.film, frame: "none", sign: false }, crop: state.crop }, 360); cover(canvas, preview); D.release(preview); } catch (e) { console.error(e); }
      recipeTimer = setTimeout(next, 10);
    }
    recipeTimer = setTimeout(next, 5);
  }
  // Se cambia il ritaglio mentre si guardano le ricette, i provini si aggiornano.
  function refreshRecipes() { if (sheet === "Ricette" && img && recipeKey !== JSON.stringify(state.crop)) { clearTimeout(recipeTimer); recipeTimer = setTimeout(buildCards, 350); } }
  $("shuffle").onclick = () => { randomRecipes = Recipes.draw(); buildCards(); announce("Tre nuove ricette estratte"); };
  $("recipe-save").onclick = () => { $("recipe-name").value = ""; $("recipe-dialog").showModal(); };
  $("recipe-form").addEventListener("submit", e => {
    e.preventDefault();
    const film = clone(state.film); delete film.edge; delete film.signature; delete film.sign;
    const recipe = cleanRecipe({ name: $("recipe-name").value, light: state.light, film, ascii: state.ascii, layers: activeLayers() });
    prefs.recipes = prefs.recipes.filter(r => r.name !== recipe.name); prefs.recipes.unshift(recipe); savePrefs();
    $("recipe-dialog").close(); buildCards(); announce("Ricetta salvata: " + recipe.name);
  });
  $("recipe-export").onclick = () => {
    if (!prefs.recipes.length) { announce("Non hai ancora ricette da esportare."); return; }
    const blob = new Blob([JSON.stringify({ app: "camera-obscura", version: Core.VERSION, recipes: prefs.recipes }, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "camera-obscura-ricette.json"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $("recipe-import").onclick = () => $("recipe-file").click();
  $("recipe-file").onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try {
      const data = JSON.parse(await f.text()), list = (Array.isArray(data) ? data : data.recipes || []).map(cleanRecipe).filter(Boolean);
      if (!list.length) throw Error("vuoto");
      const names = new Set(list.map(r => r.name)); prefs.recipes = [...list, ...prefs.recipes.filter(r => !names.has(r.name))]; savePrefs();
      buildCards(); announce(list.length === 1 ? "Una ricetta importata" : list.length + " ricette importate");
    } catch (err) { announce("Il file non contiene ricette di Camera Obscura."); }
  };

  /* ------------------------------------------------------------------ */
  /* Sincronizzazione generale                                           */
  /* ------------------------------------------------------------------ */
  function syncAll() {
    historyButtons(); syncView(); controls.forEach(fn => fn()); syncCrop();
    const a = asciiSettings(), f = state.film;
    $("ratio").value = state.crop.ratio; $("ascii-palette").value = a.palette; $("ascii-set").value = a.set; $("ascii-light").checked = a.light;
    $("ascii-options").hidden = !activeLayers().some(l => l.id === "ascii");
    $("frame").value = f.frame; $("edge").value = f.edge; $("edge-field").hidden = !["135", "120"].includes(f.frame);
    $("sign-on").checked = f.sign; $("signature").value = f.signature; $("sign-field").hidden = !f.sign;
    syncLayers(); syncCardStatus(); refreshRecipes(); arrange(); schedule();
  }

  /* ------------------------------------------------------------------ */
  /* Apertura della foto                                                 */
  /* ------------------------------------------------------------------ */
  async function loadImage(source, name, demo = false) {
    const serial = ++loadSequence, pic = new Image();
    try {
      await new Promise((ok, no) => { pic.onload = ok; pic.onerror = no; pic.src = source; });
      if (serial !== loadSequence) return;
      if (!pic.naturalWidth) throw Error("Immagine vuota");
      img = pic; fileName = name; state = freshState();
      if (demo) { const l = newLayer("tungsten", 307); l.strength = 70; recordLayer(l, "foto dimostrativa"); state.film.grain = 12; }
      before = []; after = []; zoom = 1; view = "after"; peek = false; beforeKey = ""; thumbs.forEach(D.release); thumbs.clear();
      $("filename").textContent = name; $("source-size").textContent = pic.naturalWidth + " × " + pic.naturalHeight + " px"; $("export").disabled = false;
      syncAll(); arrange(true); buildCards(); if (!demo) announce("Fotografia aperta");
    } catch (e) { if (serial === loadSequence) announce("Formato non leggibile. Prova con una foto JPEG, PNG o WebP."); }
    finally { if (source.startsWith("blob:")) URL.revokeObjectURL(source); }
  }
  const openFile = f => { if (f) loadImage(URL.createObjectURL(f), f.name); };
  $("open").onclick = () => $("file").click(); $("file").onchange = e => { openFile(e.target.files[0]); e.target.value = ""; };
  window.addEventListener("dragover", e => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); app.classList.add("dragging"); } });
  window.addEventListener("dragleave", e => { if (!e.relatedTarget) app.classList.remove("dragging"); });
  window.addEventListener("drop", e => { e.preventDefault(); app.classList.remove("dragging"); openFile(e.dataTransfer.files[0]); });
  // Si può anche incollare un'immagine copiata da un'altra applicazione.
  window.addEventListener("paste", e => { const f = [...(e.clipboardData ? e.clipboardData.files : [])].find(x => x.type.startsWith("image/")); if (f) openFile(f); });

  /* ------------------------------------------------------------------ */
  /* Tastiera e finestre di dialogo                                      */
  /* ------------------------------------------------------------------ */
  document.querySelectorAll("dialog").forEach(d => {
    d.querySelectorAll("[data-close]").forEach(b => (b.onclick = () => d.close()));
    d.addEventListener("click", e => { if (e.target === d) d.close(); }); // clic sullo sfondo
  });
  $("help").onclick = $("help-2").onclick = () => $("help-dialog").showModal();
  $("grow").checked = prefs.grow !== false; $("grow").onchange = () => { prefs.grow = $("grow").checked; savePrefs(); };
  document.addEventListener("keydown", e => {
    if (document.querySelector("dialog[open]")) return;
    const typing = /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== "range" && e.target.type !== "checkbox", key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key === "z" && !typing) { e.preventDefault(); goHistory(e.shiftKey); }
      else if (key === "o") { e.preventDefault(); $("file").click(); }
      else if (key === "s" || key === "e") { e.preventDefault(); $("export").click(); }
      return;
    }
    if (typing || e.altKey) return;
    if (e.key === "Escape" && solo) setSolo(false);
    else if (key === "o") setPeek(true);
    else if (key === "c") toggleSplit();
    else if (key === "f") setSolo(!solo);
    else if (e.key === "+" || e.key === "=") zoomTo(zoom * 1.5);
    else if (e.key === "-") zoomTo(zoom / 1.5);
    else if (e.key === "0") zoomTo(1);
    else if (e.key === "?") $("help-dialog").showModal();
  });
  document.addEventListener("keyup", e => { if (e.key.toLowerCase() === "o") setPeek(false); });
  window.addEventListener("blur", () => setPeek(false));

  /* ------------------------------------------------------------------ */
  /* Esportazione                                                        */
  /* ------------------------------------------------------------------ */
  slider($("quality-wrap"), { label: "Qualità", min: 35, max: 100, format: pct, def: 92 }, { get: () => prefs.quality, set: v => (prefs.quality = v), history: false });
  const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
  function exportMax() { return $("resolution").value === "custom" ? Math.max(1, Number($("custom-size").value) || 1) : Number($("resolution").value); }
  function exportSize() {
    if (!img) return;
    $("custom-size").max = Math.max(...D.dimensions(img, state)); $("custom-field").hidden = $("resolution").value !== "custom";
    $("custom-size").disabled = $("custom-field").hidden; $("quality-wrap").hidden = $("type").value === "image/png";
    $("out-size").textContent = D.dimensions(img, state, exportMax()).join(" × ") + " px"; clearExportFeedback();
  }
  function clearExportFeedback() { $("feedback").textContent = ""; $("download").hidden = true; }
  $("export").onclick = () => {
    if (!img) return;
    $("export-name").value = fileName.replace(/\.[^.]*$/, "") + "-sviluppo"; $("type").value = prefs.type;
    $("resolution").value = [...$("resolution").options].some(o => o.value === prefs.resolution) ? prefs.resolution : "0";
    $("custom-size").value = Math.min(1600, Math.max(...D.dimensions(img, state))); exportSize(); $("dialog").showModal();
  };
  $("type").onchange = exportSize; $("resolution").onchange = exportSize; $("custom-size").oninput = exportSize; $("export-name").oninput = clearExportFeedback;
  $("export-form").addEventListener("submit", async e => {
    e.preventDefault(); if (working || !img) return;
    working = true; const save = $("save"); save.disabled = true; $("feedback").textContent = "Preparazione della fotografia…"; $("download").hidden = true;
    const exportState = clone(state), format = $("type").value, max = exportMax(), source = img;
    const name = $("export-name").value.trim().replace(/[\\/:*?"<>|]/g, "-") || "fotografia";
    prefs.type = format; prefs.resolution = $("resolution").value; savePrefs();
    // Due fotogrammi di attesa: il messaggio compare prima che il calcolo blocchi la pagina.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    let canvas = null;
    try {
      canvas = D.render(source, exportState, max);
      if (format === "image/jpeg") { const g = D.ctx(canvas); g.save(); g.globalCompositeOperation = "destination-over"; g.fillStyle = "white"; g.fillRect(0, 0, canvas.width, canvas.height); g.restore(); }
      const blob = await new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(Error("Codifica non riuscita"))), format, prefs.quality / 100));
      if (!blob.size) throw Error("File vuoto");
      if (outputURL) URL.revokeObjectURL(outputURL);
      outputURL = URL.createObjectURL(blob); const a = $("download"); a.href = outputURL; a.download = name + "." + extensions[blob.type]; a.hidden = false; a.click();
      $("feedback").textContent = (blob.type !== format ? "Il browser ha usato il formato " + extensions[blob.type].toUpperCase() + ". " : "") + "File pronto, " + canvas.width + " × " + canvas.height + " px";
    } catch (err) { console.error(err); $("feedback").textContent = "Memoria o formato non disponibili. Prova con un lato lungo più piccolo o con PNG."; }
    finally { if (canvas) D.release(canvas); save.disabled = false; working = false; }
  });

  /* ------------------------------------------------------------------ */
  /* Avvio                                                               */
  /* ------------------------------------------------------------------ */
  $("version").textContent = Core.VERSION;
  // Il manifesto serve solo quando l'app è servita via web (su file:// darebbe un errore).
  if (location.protocol.startsWith("http")) { const link = document.createElement("link"); link.rel = "manifest"; link.href = "./manifest.webmanifest"; document.head.append(link); }
  // Cornici e firma scrivono testo sul canvas: si ridisegna quando i caratteri sono pronti.
  if (document.fonts && document.fonts.load) Promise.all([document.fonts.load("600 12px 'JetBrains Mono'"), document.fonts.load("italic 12px Fraunces")]).then(() => schedule()).catch(() => {});
  categories(); selectTab("sheet"); buildCards(); loadImage(DEMO_PHOTO, "Ora blu.jpg", true);
})();
