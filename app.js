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
  const prefs = { edge: "RAUCCI 400", signature: "Biagio Raucci", sign: false, type: "image/jpeg", resolution: "0", quality: 92, recipes: [] };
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
  let before = [], after = [], view = "after", peek = false, split = 50, sheet = "Tutti", zoom = 1;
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
    function change(v, draft) {
      if (history && !captured) { remember(); captured = true; }
      set(v); paint(); update();
      if (history) { if (view === "before") { view = "after"; syncView(); } schedule(draft); }
    }
    input.oninput = () => change(Number(input.value), true);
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
  advanced.innerHTML = "<summary>Altre regolazioni<i>" + icon("down") + "</i></summary>";
  manual.forEach(([k, label, min, max, format], i) => {
    if (i === 5) $("manual").append(advanced);
    slider(i < 5 ? $("manual") : advanced, { label, min, max, format }, { get: () => state.light[k], set: v => (state.light[k] = v) });
  });
  $("zero").onclick = () => mutate(() => (state.light = D.blank().light));

  // Pellicola: finitura applicata dopo tutti i livelli
  [["grain", "Grana", 0, 100, pct], ["grainSize", "Dimensione della grana", 0, 100, pct, 50], ["halation", "Alonatura", 0, 100, pct], ["bloom", "Diffusione", 0, 100, pct],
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
  $("ascii-on").onchange = () => toggleLayer("ascii");

  const TABS = ["light", "film", "crop", "ascii"];
  function selectTab(name) {
    document.querySelectorAll("[data-tab]").forEach(b => b.setAttribute("aria-pressed", b.dataset.tab === name));
    for (const n of TABS) $("panel-" + n).hidden = n !== name;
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
    state.layers.push(layer);
  }
  function toggleLayer(id) {
    mutate(() => {
      const on = activeLayers().filter(l => l.id === id);
      if (on.length) { on.forEach(l => (l.enabled = false)); return; }
      // Se lo stesso trattamento è già in lista ma spento, lo si riaccende
      // con le sue regolazioni invece di crearne un doppione.
      const parked = [...state.layers].reverse().find(l => l.id === id);
      if (parked) parked.enabled = true; else recordLayer(newLayer(id), "Provini");
      if (id === "ascii") selectTab("ascii");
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
      p.textContent = "Nessun livello. Tocca un provino per cominciare."; host.append(p);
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
    $("stage").dataset.view = peek ? "peek" : view;
    $("stage").style.setProperty("--split", split + "%"); $("split").setAttribute("aria-valuenow", Math.round(split));
  }
  function setView(v) { view = v; syncView(); schedule(); }
  document.querySelectorAll("[data-view]").forEach(b => (b.onclick = () => setView(b.dataset.view)));
  function setPeek(on) { if (peek === on || view !== "after") return; peek = on; syncView(); if (on) schedule(); }

  // Trascinamento sulla foto: divisore in confronto, scorrimento se ingrandita,
  // altrimenti «tieni premuto per vedere l'originale».
  let drag = null, holdTimer = 0;
  $("stage").addEventListener("pointerdown", e => {
    if (e.button) return;
    const area = $("viewarea");
    if (view === "split") { drag = { kind: "split" }; moveSplit(e); }
    else if (zoom > 1 && e.pointerType === "mouse") drag = { kind: "pan", x: e.clientX, y: e.clientY, left: area.scrollLeft, top: area.scrollTop };
    else { drag = { kind: "hold", x: e.clientX, y: e.clientY }; holdTimer = setTimeout(() => setPeek(true), e.pointerType === "mouse" ? 180 : 260); }
    if (drag.kind !== "hold") { $("stage").setPointerCapture(e.pointerId); e.preventDefault(); }
  });
  function moveSplit(e) { const r = $("photo").getBoundingClientRect(); split = Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100)); syncView(); }
  $("stage").addEventListener("pointermove", e => {
    if (!drag) return;
    if (drag.kind === "split") moveSplit(e);
    else if (drag.kind === "pan") { const area = $("viewarea"); area.scrollLeft = drag.left - (e.clientX - drag.x); area.scrollTop = drag.top - (e.clientY - drag.y); }
    else if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) { clearTimeout(holdTimer); setPeek(false); }
  });
  const endDrag = () => { clearTimeout(holdTimer); drag = null; setPeek(false); };
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) $("stage").addEventListener(type, endDrag);
  $("stage").addEventListener("contextmenu", e => e.preventDefault());
  $("split").addEventListener("keydown", e => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { split = Math.max(0, Math.min(100, split + (e.key === "ArrowLeft" ? -2 : 2))); syncView(); e.preventDefault(); }
  });

  function fit() {
    const area = $("viewarea"), c = $("photo"); if (!img || !c.width) return;
    const pad = window.innerWidth <= 760 ? 16 : 36, aw = area.clientWidth - pad, ah = area.clientHeight - pad;
    const k = Math.min(aw / c.width, ah / c.height) * zoom, w = Math.max(1, c.width * k), h = Math.max(1, c.height * k);
    c.style.width = w + "px"; c.style.height = h + "px";
    $("zoom").textContent = zoom === 1 ? "Adatta" : Math.round(zoom * 100) + "%"; $("minus").disabled = zoom <= 1; $("plus").disabled = zoom >= 4;
    $("stage").classList.toggle("zoomed", zoom > 1);
  }
  function zoomTo(z) { zoom = Math.min(4, Math.max(1, z)); fit(); schedule(); }
  $("plus").onclick = () => zoomTo(zoom * 1.5); $("minus").onclick = () => zoomTo(zoom / 1.5); $("zoom").onclick = () => zoomTo(1);
  $("viewarea").addEventListener("wheel", e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomTo(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2)); } }, { passive: false });
  function expand() {
    const on = $("viewer").classList.toggle("expanded"); $("expand").innerHTML = icon(on ? "collapse" : "expand");
    $("expand").setAttribute("aria-label", on ? "Riduci anteprima a finestra" : "Espandi anteprima"); $("expand").title = $("expand").getAttribute("aria-label") + " (F)";
    fit(); schedule();
  }
  $("expand").onclick = expand;
  window.addEventListener("resize", () => { fit(); schedule(); pageButtons(); });

  /* ------------------------------------------------------------------ */
  /* Anteprima                                                           */
  /* ------------------------------------------------------------------ */
  function histogram(c) {
    const target = $("hist"); if (!target.parentElement.open || !c.width) return;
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
      const full = Math.min(2250, Math.max(850, Math.ceil($("viewarea").clientWidth * zoom * Math.min(devicePixelRatio || 1, 1.35))));
      const max = draftPending ? Math.min(full, 1000) : full, p = $("photo");
      const c = D.render(img, state, max, view === "before");
      p.width = c.width; p.height = c.height; D.ctx(p).drawImage(c, 0, 0); D.release(c);
      if (view === "split" || peek) { // l'originale si ricalcola solo se cambiano ritaglio, cornice o scala
        const key = max + "|" + JSON.stringify(state.crop) + "|" + state.film.frame, b = $("before");
        if (key !== beforeKey || b.width !== p.width) { const o = D.render(img, state, max, true); b.width = o.width; b.height = o.height; D.ctx(b).drawImage(o, 0, 0); D.release(o); beforeKey = key; }
      }
      fit(); histogram(p);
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
  function pageButtons() { const el = $("cards"); $("prev").disabled = el.scrollLeft < 2; $("next").disabled = el.scrollLeft + el.clientWidth >= el.scrollWidth - 3; }
  function slideCards(dir) { const el = $("cards"); el.scrollBy({ left: dir * el.clientWidth * 0.82, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
  $("prev").onclick = () => slideCards(-1); $("next").onclick = () => slideCards(1); $("cards").addEventListener("scroll", pageButtons, { passive: true });
  // La rotella verticale scorre la striscia in orizzontale, come si sfoglia un rullino.
  $("cards").addEventListener("wheel", e => { if (!e.ctrlKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { $("cards").scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });

  function cover(target, source) { // riempie il provino tagliando al centro
    const g = D.ctx(target), w = source.naturalWidth || source.width, h = source.naturalHeight || source.height, k = Math.max(target.width / w, target.height / h);
    g.imageSmoothingQuality = "high"; g.drawImage(source, (target.width - w * k) / 2, (target.height - h * k) / 2, w * k, h * k);
  }
  function buildCards() {
    clearTimeout(thumbTimer); clearTimeout(recipeTimer); ++thumbSequence;
    $("strip").replaceChildren(); $("cards").scrollLeft = 0; $("recipe-tools").hidden = sheet !== "Ricette";
    if (sheet === "Ricette") buildRecipes();
    else {
      D.catalog.filter(p => sheet === "Tutti" || p.group === sheet).forEach((def, i) => {
        const card = shot(i, def.name, def.note, () => toggleLayer(def.id)); card.wrap.dataset.id = def.id;
        if (thumbs.has(def.id)) D.ctx(card.canvas).drawImage(thumbs.get(def.id), 0, 0);
      });
      syncCardStatus(); buildThumbs();
    }
    requestAnimationFrame(pageButtons);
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
  const FILM_KEYS = ["grain", "grainSize", "halation", "bloom", "fade", "leak", "dust", "vignette"];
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
    $("ascii-on").checked = activeLayers().some(l => l.id === "ascii"); $("ascii-options").hidden = !$("ascii-on").checked;
    $("frame").value = f.frame; $("edge").value = f.edge; $("edge-field").hidden = !["135", "120"].includes(f.frame);
    $("sign-on").checked = f.sign; $("signature").value = f.signature; $("sign-field").hidden = !f.sign;
    syncLayers(); syncCardStatus(); refreshRecipes(); schedule();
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
      syncAll(); buildCards(); if (!demo) announce("Fotografia aperta");
    } catch (e) { if (serial === loadSequence) announce("Formato non leggibile. Prova con una foto JPEG, PNG o WebP."); }
    finally { if (source.startsWith("blob:")) URL.revokeObjectURL(source); }
  }
  const openFile = f => { if (f) loadImage(URL.createObjectURL(f), f.name); };
  $("open").onclick = () => $("file").click(); $("file").onchange = e => { openFile(e.target.files[0]); e.target.value = ""; };
  window.addEventListener("dragover", e => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); $("viewer").classList.add("dragging"); } });
  window.addEventListener("dragleave", e => { if (!e.relatedTarget) $("viewer").classList.remove("dragging"); });
  window.addEventListener("drop", e => { e.preventDefault(); $("viewer").classList.remove("dragging"); openFile(e.dataTransfer.files[0]); });
  // Si può anche incollare un'immagine copiata da un'altra applicazione.
  window.addEventListener("paste", e => { const f = [...(e.clipboardData ? e.clipboardData.files : [])].find(x => x.type.startsWith("image/")); if (f) openFile(f); });

  /* ------------------------------------------------------------------ */
  /* Tastiera e finestre di dialogo                                      */
  /* ------------------------------------------------------------------ */
  document.querySelectorAll("dialog").forEach(d => {
    d.querySelectorAll("[data-close]").forEach(b => (b.onclick = () => d.close()));
    d.addEventListener("click", e => { if (e.target === d) d.close(); }); // clic sullo sfondo
  });
  $("help").onclick = () => $("help-dialog").showModal();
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
    if (e.key === "Escape" && $("viewer").classList.contains("expanded")) expand();
    else if (key === "o") setPeek(true);
    else if (key === "c") setView(view === "split" ? "after" : "split");
    else if (key === "f") expand();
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
  categories(); selectTab("light"); buildCards(); loadImage(DEMO_PHOTO, "Ora blu.jpg", true);
})();
