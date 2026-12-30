"use strict";
/*
 * Camera Obscura — app.js
 * Interfaccia dell'atelier: carica la foto, tiene lo stato dello sviluppo
 * con la sua cronologia, disegna i pannelli e chiede al motore (engine.js)
 * l'anteprima e il file finale. Zone, maschere e soggetto sono in
 * retouch.js, le pagine con più foto in desk.js.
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
    wand: '<path d="m4 20 10.5-10.5M13 8l3 3M17 3v4M15 5h4M20.5 10v3M19 11.5h3M8.5 3.5v3M7 5h3"/>', alert: '<path d="M12 4 2.5 20h19zM12 10v5m0 2.4v.3"/>',
    dropper: '<path d="M11.5 8.5 4 16v4h4l7.5-7.5M9.5 6.5l8 8M13 10l3.3-3.3a2.3 2.3 0 0 1 3.2 0 2.3 2.3 0 0 1 0-3.2L17 7"/>',
    brush: '<path d="M20.5 3.5c-4 1.5-8 5-10.3 8.7l2.6 2.6c3.7-2.3 6.7-6.8 7.7-11.3zM9.5 13c-2.5.2-3.6 1.9-3.9 3.9-.2 1.3-1 2.2-2.1 2.7 3.6 1.3 8.6.3 8.7-4z"/>', copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M15.5 5.5v-1a1 1 0 0 0-1-1h-10a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h1"/>',
    linear: '<path d="M4 4h16M4 9h16"/><path d="M4 14.5h16" stroke-dasharray="3 2.6"/><path d="M4 20h16" stroke-dasharray="1 3.6"/>', radial: '<ellipse cx="12" cy="12" rx="9.5" ry="7"/><ellipse cx="12" cy="12" rx="4.5" ry="3" stroke-dasharray="2 2"/>',
    page: '<path d="M4 3h16v18H4z"/><path d="M7 7h4v6H7zM13 7h4v6h-4zM7 17h7"/>', pencil: '<path d="m4 20 1-4L16.5 4.5a1.5 1.5 0 0 1 2 0l1 1a1.5 1.5 0 0 1 0 2L8 19zM14.5 6.5l3 3"/>',
    target: '<circle cx="12" cy="12" r="6"/><path d="M12 2.5v5m0 9v5M2.5 12h5m9 0h5"/>',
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
  const prefs = { edge: "RAUCCI 400", signature: "Biagio Raucci", sign: false, type: "image/jpeg", resolution: "0", quality: 92, grow: true, closed: [], recipes: [] };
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

  function announce(msg) { // una finestra aperta copre tutto il resto: l'avviso deve starle dentro per vedersi
    const host = document.querySelector("dialog[open]") || document.body; if ($("notice").parentElement !== host) host.append($("notice"));
    clearTimeout(noticeTimer); $("notice").textContent = msg; noticeTimer = setTimeout(() => ($("notice").textContent = ""), 3800); }
  function remember() { before.push(clone(state)); if (before.length > 45) before.shift(); after = []; historyButtons(); }
  function historyButtons() { $("undo").disabled = !before.length; $("redo").disabled = !after.length; }
  function goHistory(forward) {
    const from = forward ? after : before, to = forward ? before : after;
    if (!from.length) return;
    to.push(clone(state)); state = from.pop(); if (view === "before") view = "after"; syncAll();
  }
  $("undo").onclick = () => goHistory(false); $("redo").onclick = () => goHistory(true);
  // Rinuncia all'ultima modifica senza lasciarne traccia: serve ai gesti interrotti.
  function forget() { if (before.length) { state = before.pop(); syncAll(); } }
  function mutate(fn) { remember(); fn(); if (view === "before") view = "after"; syncAll(); }

  /* ------------------------------------------------------------------ */
  /* Cursori                                                             */
  /* ------------------------------------------------------------------ */
  /* Un solo costruttore per tutti i cursori. I bipolari (minimo negativo)
     riempiono la traccia dal centro. Tre modi di regolare, dal più rapido al
     più fine: la manopola; il nome, che trascinato la muove a un quarto della
     velocità; il numero, che si scrive o si sposta con le frecce.
     Durante il movimento l'anteprima è in bozza. */
  function slider(host, spec, { get, set, history = true, update = () => {}, refresh = true }) {
    const row = document.createElement("div"); row.className = "slider";
    const line = document.createElement("div"); line.className = "rowlabel";
    const name = document.createElement("span"); name.className = "name"; name.textContent = spec.label; name.title = "Trascina per regolare con finezza, doppio clic per azzerare";
    const out = document.createElement("input"); out.className = "readout"; out.type = "text"; out.inputMode = spec.min < 0 ? "text" : "decimal"; out.autocomplete = "off"; out.spellcheck = false; out.setAttribute("aria-label", (spec.full || spec.label) + ", valore"); line.append(name, out);
    const input = document.createElement("input"); input.type = "range"; input.min = spec.min; input.max = spec.max; input.step = spec.step || 1;
    if (spec.track) { input.classList.add("tinted"); input.style.setProperty("--track", spec.track); }
    input.setAttribute("aria-label", spec.full || spec.label); row.append(line, input); host.append(row);
    const step = spec.step || 1, zero = spec.min < 0 ? 0 : spec.min, def = spec.def === undefined ? zero : spec.def, span = spec.max - spec.min;
    const snap = v => Math.max(spec.min, Math.min(spec.max, Math.round(v / step) * step));
    const text = () => (spec.format ? spec.format(get()) : String(get()));
    function paint() {
      const v = get(); input.value = v; if (document.activeElement !== out) out.value = text(); out.style.width = "calc(" + Math.max(3, text().length) + "ch + 12px)";
      const a = (Math.min(v, zero) - spec.min) / span * 100, b = (Math.max(v, zero) - spec.min) / span * 100;
      input.style.setProperty("--a", a + "%"); input.style.setProperty("--b", b + "%");
      input.setAttribute("aria-valuetext", text()); row.classList.toggle("moved", v !== def);
    }
    let captured = false;
    function change(v, draft) {
      if (v === get()) return;
      if (history && !captured) { remember(); captured = true; }
      set(v); paint(); update();
      if (history) { if (view === "before") { view = "after"; syncView(); } schedule(draft); }
    }
    const settle = () => { if (captured) { captured = false; if (history) schedule(false); } };
    if (history) input.addEventListener("pointerdown", () => grip(row));
    input.oninput = () => { change(Number(input.value), true); if (history) lift(); };
    input.onchange = input.onblur = settle;
    input.onkeydown = e => { if (e.shiftKey && /^Arrow/.test(e.key)) { e.preventDefault(); change(snap(get() + (/Up|Right/.test(e.key) ? 10 : -10) * step), true); } };
    // Il numero: virgola o punto, con o senza unità. Le frecce lo spostano di un passo.
    const unit = spec.unit || 1, typed = () => { const m = out.value.replace(/\s/g, "").replace(/[−–]/g, "-").replace(",", ".").match(/[-+]?\d*\.?\d+/); if (m) change(snap(Number(m[0]) * unit), false); };
    out.onfocus = () => out.select();
    out.onblur = () => { typed(); settle(); out.value = text(); getSelection().removeAllRanges(); };
    out.onkeydown = e => {
      if (e.key === "Enter") out.blur();
      else if (e.key === "Escape") { out.value = text(); out.blur(); }
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); typed(); change(snap(get() + (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1) * step), true); out.value = text(); out.select(); }
    };
    // Il nome: trascinamento a un quarto della velocità; due tocchi azzerano.
    let hold = null, tapped = 0;
    const reset = () => { change(def, false); settle(); };
    name.addEventListener("pointerdown", e => { if (e.button) return; hold = { x: e.clientX, v: get(), moved: false }; name.setPointerCapture(e.pointerId); if (history) grip(row); });
    name.addEventListener("pointermove", e => {
      if (!hold) return; const dx = e.clientX - hold.x; if (!hold.moved && Math.abs(dx) < 3) return;
      hold.moved = true; change(snap(hold.v + dx / Math.max(80, input.clientWidth) * span / 4), true); if (history) lift();
    });
    for (const type of ["pointerup", "pointercancel"]) name.addEventListener(type, e => {
      if (!hold) return; const moved = hold.moved; hold = null; settle();
      if (!moved && type === "pointerup") { if (e.timeStamp - tapped < 380) { tapped = 0; reset(); } else tapped = e.timeStamp; }
    });
    line.ondblclick = e => { if (e.target === line) reset(); };
    paint(); if (refresh) controls.push(paint);
    return input;
  }
  const signed = x => (x > 0 ? "+" + x : String(x)), pct = x => x + "%";
  const ev = v => (v > 0 ? "+" : "") + (v / 100).toLocaleString("it-IT", { minimumFractionDigits: 2 }) + " EV";
  const degrees = v => (v > 0 ? "+" : "") + (v / 10).toLocaleString("it-IT", { minimumFractionDigits: 1 }) + "°";

  /* ------------------------------------------------------------------ */
  /* Luce e colore                                                       */
  /* ------------------------------------------------------------------ */
  /* Ogni banco è un gruppo di comandi con il proprio azzeramento. Le chiavi
     sono quelle di Develop.blank(); intervalli e valori neutri vengono da lì. */
  const BENCHES = {
    tone: [["exposure", "Esposizione", ev], ["contrast", "Contrasto"], ["high", "Alte luci"], ["shadow", "Ombre"], ["white", "Bianchi"], ["black", "Neri"]],
    curve: [["curve"]],
    presence: [["texture", "Trama"], ["clarity", "Chiarezza"], ["dehaze", "Rimuovi foschia"]],
    detail: [["sharp", "Nitidezza", pct], ["sharpRadius", "Raggio della nitidezza", pct], ["sharpMask", "Soglia della nitidezza", pct], ["noise", "Riduzione del rumore", pct], ["blur", "Sfocatura", pct]],
    balance: [["temp", "Temperatura", null, "linear-gradient(to right, #4f7fc4, #8b8a86 50%, #d99a3c)"], ["tint", "Tinta", null, "linear-gradient(to right, #5fa05a, #8b8a86 50%, #b765a8)"]],
    intensity: [["vibrance", "Vividezza"], ["saturation", "Saturazione"]],
    mix: [["mix"]], grade: [["grade"]]
  };
  const LIGHT = ["tone", "curve", "presence", "detail"], COLOUR = ["balance", "intensity", "mix", "grade"], neutralLight = Develop.blank();
  const benchKeys = id => BENCHES[id].map(c => c[0]), touched = k => JSON.stringify(state.light[k]) !== JSON.stringify(neutralLight[k]);
  const zeroBenches = ids => mutate(() => { const b = Develop.blank(); ids.flatMap(benchKeys).forEach(k => (state.light[k] = b[k])); });
  function syncBenches() { for (const id in BENCHES) document.querySelector(`[data-bench=${id}]`).classList.toggle("moved", benchKeys(id).some(touched)); }
  for (const id in BENCHES) {
    const el = document.querySelector(`[data-bench=${id}]`), host = $("set-" + id);
    el.open = !(prefs.closed || []).includes(id);
    el.addEventListener("toggle", () => { prefs.closed = Object.keys(BENCHES).filter(k => !document.querySelector(`[data-bench=${k}]`).open); savePrefs(); if (id === "curve") drawCurve(); });
    el.querySelector(".bench-reset").onclick = e => { e.preventDefault(); zeroBenches([id]); };
    for (const [k, label, format, track] of BENCHES[id]) if (label) {
      const [min, max, def] = Develop.RANGE[k];
      slider(host, { label, min, max, def, format: format || signed, unit: k === "exposure" ? 100 : 1, track }, { get: () => state.light[k], set: v => (state.light[k] = v), update: syncBenches });
    }
  }
  $("zero").onclick = () => zeroBenches(LIGHT); $("zero-colour").onclick = () => zeroBenches(COLOUR);
  $("auto").onclick = () => { if (img) { mutate(() => Object.assign(state.light, D.auto(img, state))); announce("Base automatica: ritoccala come preferisci"); } };

  // Miscelatore: si sceglie una famiglia di colore, poi se ne regolano tinta, saturazione e luminosità.
  const hsl = (h, s = 58, l = 50) => `hsl(${(h + 360) % 360} ${s}% ${l}%)`;
  let band = 0;
  Develop.BANDS.forEach(([label, hue], i) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "band"; b.title = label; b.setAttribute("aria-label", label); b.style.setProperty("--ink", hsl(hue)); b.onclick = () => setBand(i); $("bands").append(b);
  });
  const bandName = document.createElement("p"); bandName.className = "band-name"; $("set-mix").before(bandName);
  const mixTracks = { h: h => `linear-gradient(to right, ${hsl(h - 32)}, ${hsl(h)}, ${hsl(h + 32)})`, s: h => `linear-gradient(to right, ${hsl(h, 0, 48)}, ${hsl(h, 45)}, ${hsl(h, 90)})`, l: h => `linear-gradient(to right, ${hsl(h, 60, 16)}, ${hsl(h, 60, 46)}, ${hsl(h, 60, 78)})` };
  const mixInputs = [["h", "Tinta"], ["s", "Saturazione"], ["l", "Luminosità"]].map(([m, label]) => [m, slider($("set-mix"), { label, full: label + " della famiglia scelta", min: -100, max: 100, format: signed, track: "none" }, { get: () => state.light.mix[m][band], set: v => (state.light.mix[m][band] = v), update: () => { syncBenches(); syncBands(); } })]);
  function syncBands() {
    [...$("bands").children].forEach((b, i) => { b.setAttribute("aria-pressed", i === band); b.classList.toggle("moved", ["h", "s", "l"].some(m => state.light.mix[m][i])); });
    bandName.textContent = Develop.BANDS[band][0]; mixInputs.forEach(([m, input]) => input.style.setProperty("--track", mixTracks[m](Develop.BANDS[band][1])));
  }
  function setBand(i) { band = i; controls.forEach(fn => fn()); syncBands(); }

  // Viraggio: tinta e intensità separate per ombre, mezzitoni e luci.
  const RAINBOW = "linear-gradient(to right, " + Array.from({ length: 13 }, (_, i) => hsl(i * 30, 70, 52)).join(", ") + ")";
  const zoneSwatches = [["shadow", "Ombre"], ["mid", "Mezzitoni"], ["high", "Luci"]].map(([z, label]) => {
    const zone = document.createElement("div"); zone.className = "zone"; const head = document.createElement("p"), swatch = document.createElement("i"); head.append(swatch, label); zone.append(head); $("set-grade").append(zone);
    const at = i => ({ get: () => state.light.grade[z][i], set: v => (state.light.grade[z][i] = v), update: () => { syncBenches(); syncZones(); } });
    slider(zone, { label: "Tinta", full: label + ", tinta", min: 0, max: 360, def: neutralLight.grade[z][0], format: v => v + "°", track: RAINBOW }, at(0));
    slider(zone, { label: "Intensità", full: label + ", intensità", min: 0, max: 100, format: pct }, at(1));
    return () => { const [h, s] = state.light.grade[z]; swatch.style.background = hsl(h, s ? 30 + s * 0.6 : 0, 50); };
  });
  slider($("set-grade"), { label: "Bilanciamento fra ombre e luci", min: -100, max: 100, format: signed }, { get: () => state.light.grade.balance, set: v => (state.light.grade.balance = v), update: syncBenches });
  function syncZones() { zoneSwatches.forEach(fn => fn()); }

  /* ---------- Curva tonale ---------- */
  /* Il grafico ha i toni di partenza in orizzontale e quelli d'arrivo in
     verticale; sullo sfondo c'è l'istogramma. La curva è la stessa cubica
     monotona usata dal motore, quindi ciò che si vede è ciò che si applica. */
  const CHANNELS = [["rgb", "RGB", "#ece7dc"], ["r", "Rosso", "#dd6455"], ["g", "Verde", "#76b36c"], ["b", "Blu", "#6a9be0"]], curveBox = $("curve"), CURVE_PAD = 8;
  let channel = "rgb", point = 1, pull = null, counts = null;
  const points = () => state.light.curve[channel];
  CHANNELS.forEach(([k, label, ink]) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.dataset.channel = k; b.style.setProperty("--ink", ink);
    b.onclick = () => { channel = k; point = points().length - 1; drawCurve(); }; $("curve-channels").append(b);
  });
  function drawCurve() {
    if (tab !== "light" || !curveBox.clientWidth) return;
    const k = Math.min(devicePixelRatio || 1, 2), w = Math.round(curveBox.clientWidth * k), h = Math.round(curveBox.clientHeight * k); if (curveBox.width !== w || curveBox.height !== h) { curveBox.width = w; curveBox.height = h; }
    const g = curveBox.getContext("2d"), pts = points(), ink = CHANNELS.find(c => c[0] === channel)[2]; point = Math.min(point, pts.length - 1);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); const edge = CURVE_PAD * k; g.setTransform((w - 2 * edge) / w, 0, 0, (h - 2 * edge) / h, edge, edge); if (counts) paintCounts(g, w, h, channel === "rgb" ? [0, 1, 2] : ["r", "g", "b"].indexOf(channel) === -1 ? [] : [["r", "g", "b"].indexOf(channel)], 0.3);
    g.strokeStyle = "#ffffff1c"; g.lineWidth = k; g.beginPath(); for (let i = 1; i < 4; i++) { g.moveTo(w * i / 4, 0); g.lineTo(w * i / 4, h); g.moveTo(0, h * i / 4); g.lineTo(w, h * i / 4); } g.moveTo(0, h); g.lineTo(w, 0); g.stroke();
    // le altre curve già modificate restano visibili in trasparenza
    for (const [c, , color] of CHANNELS) if (c === channel || !Develop.isFlat(state.light.curve[c])) {
      const t = Core.curve(state.light.curve[c]); g.globalAlpha = c === channel ? 1 : 0.35; g.strokeStyle = color; g.lineWidth = (c === channel ? 1.8 : 1.2) * k; g.beginPath(); for (let i = 0; i < 256; i++) g.lineTo(i / 255 * w, h - t[i] * h); g.stroke();
    }
    g.globalAlpha = 1; g.setTransform(1, 0, 0, 1, 0, 0); pts.forEach(([x, y], i) => { g.beginPath(); g.arc(edge + x * (w - 2 * edge), h - edge - y * (h - 2 * edge), (i === point ? 5.5 : 4) * k, 0, 7); g.fillStyle = i === point ? ink : "#1e1e1e"; g.fill(); g.strokeStyle = ink; g.lineWidth = 1.5 * k; g.stroke(); });
    [...$("curve-channels").children].forEach(b => { b.setAttribute("aria-pressed", b.dataset.channel === channel); b.classList.toggle("moved", !Develop.isFlat(state.light.curve[b.dataset.channel])); });
    for (const [id, axis] of [["curve-in", 0], ["curve-out", 1]]) if (document.activeElement !== $(id)) $(id).value = Math.round(pts[point][axis] * 255);
    $("curve-drop").disabled = point === 0 || point === pts.length - 1;
  }
  function curveChanged(draft) { if (view === "before") { view = "after"; syncView(); } syncBenches(); drawCurve(); schedule(draft); }
  function placePoint(i, x, y) { // un punto resta sempre fra i due vicini
    const pts = points(), lo = i ? pts[i - 1][0] + 0.012 : 0, hi = i < pts.length - 1 ? pts[i + 1][0] - 0.012 : 1;
    pts[i] = [Math.max(lo, Math.min(hi, x)), Math.max(0, Math.min(1, y))];
  }
  function dropPoint(i) { const pts = points(); if (i > 0 && i < pts.length - 1) { pts.splice(i, 1); point = Math.max(0, i - 1); return true; } return false; }
  const curveAt = e => { const r = curveBox.getBoundingClientRect(), w = r.width - 2 * CURVE_PAD, h = r.height - 2 * CURVE_PAD; return [(e.clientX - r.left - CURVE_PAD) / w, 1 - (e.clientY - r.top - CURVE_PAD) / h, { width: w, height: h }]; };
  let curveTap = null;
  curveBox.addEventListener("pointerdown", e => {
    if (e.button || !img) return; e.preventDefault(); curveBox.focus({ preventScroll: true }); curveBox.setPointerCapture(e.pointerId);
    const [x, y, r] = curveAt(e), reach = e.pointerType === "mouse" ? 13 : 24, far = p => Math.hypot((p[0] - x) * r.width, (p[1] - y) * r.height), near = points().reduce((b, p, i) => (far(p) < far(points()[b]) ? i : b), 0);
    if (curveTap && e.timeStamp - curveTap.t < 340 && curveTap.i === near && far(points()[near]) < reach) { curveTap = null; remember(); if (dropPoint(near)) curveChanged(false); return; }
    if (far(points()[near]) < reach) { point = near; pull = { fresh: false, dx: points()[near][0] - x, dy: points()[near][1] - y }; curveTap = { t: e.timeStamp, i: near }; drawCurve(); return; }
    if (points().length >= 16) { announce("Sedici punti bastano: toglierne uno per aggiungerne un altro."); return; }
    remember(); const i = points().findIndex(p => p[0] > x), at = i < 0 ? points().length - 1 : Math.max(1, i); points().splice(at, 0, [x, y]); point = at; placePoint(at, x, y);
    pull = { fresh: true, dx: 0, dy: 0 }; curveTap = null; curveChanged(true);
  });
  curveBox.addEventListener("pointermove", e => {
    if (!pull) return; const [x, y] = curveAt(e);
    if (!pull.fresh) { remember(); pull.fresh = true; }
    curveTap = null; const outside = x < -0.09 || x > 1.09 || y < -0.16 || y > 1.16;
    if (pull.lost) { if (outside) return; const [px, py] = pull.lost; points().splice(point = pull.at, 0, [px, py]); pull.lost = null; } // rientrato: il punto torna
    if (outside && point > 0 && point < points().length - 1) { pull.at = point; pull.lost = points()[point]; dropPoint(point); curveChanged(true); return; }
    placePoint(point, x + pull.dx, y + pull.dy); curveChanged(true);
  });
  for (const type of ["pointerup", "pointercancel"]) curveBox.addEventListener(type, () => { if (pull) { const moved = pull.fresh; pull = null; if (moved) schedule(false); } });
  curveBox.addEventListener("keydown", e => {
    const d = (e.shiftKey ? 10 : 1) / 255, p = points()[point], go = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] }[e.key];
    if (go) { remember(); placePoint(point, p[0] + go[0], p[1] + go[1]); curveChanged(true); }
    else if (e.key === "PageUp" || e.key === "PageDown") { point = (point + (e.key === "PageUp" ? 1 : points().length - 1)) % points().length; drawCurve(); }
    else if (e.key === "Delete" || e.key === "Backspace") { remember(); if (dropPoint(point)) curveChanged(false); else before.pop(); }
    else return;
    e.preventDefault();
  });
  for (const [id, axis] of [["curve-in", 0], ["curve-out", 1]]) {
    const el = $(id), put = v => { const p = [...points()[point]]; p[axis] = v / 255; remember(); placePoint(point, ...p); curveChanged(false); el.value = Math.round(points()[point][axis] * 255); };
    el.onfocus = () => el.select(); el.onchange = () => { const v = parseFloat(el.value.replace(",", ".")); if (Number.isFinite(v)) put(v); else drawCurve(); };
    el.onkeydown = e => { if (e.key === "Enter") el.blur(); if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); put(Math.round(points()[point][axis] * 255) + (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1)); el.select(); } };
  }
  $("curve-drop").onclick = () => { remember(); dropPoint(point); curveChanged(false); };

  /* ---------- Contagocce e avviso sulle estremità ---------- */
  let picking = null, warning = false;
  function setPicking(kind) {
    picking = picking === kind ? null : kind; area.classList.toggle("picking", !!picking);
    $("pick-neutral").setAttribute("aria-pressed", picking === "neutral"); $("pick-band").setAttribute("aria-pressed", picking === "band");
    if (picking) announce({ neutral: "Tocca nella foto qualcosa che dovrebbe essere grigio", band: "Tocca nella foto il colore da regolare", focus: "Tocca il soggetto, o trascina il segno", bright: "Tocca la sorgente di luce, o trascina il segno" }[picking]);
    if (tab === "sheet" || tab === "layers") syncLayers(); retouch.frame();
  }
  $("pick-neutral").onclick = () => setPicking("neutral"); $("pick-band").onclick = () => setPicking("band");
  // Punto della stampa sotto il dito, in frazioni di larghezza e altezza.
  function printAt(e) { const r = $("photo").getBoundingClientRect(); return turned ? [(e.clientY - r.top) / r.height, (r.right - e.clientX) / r.width] : [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; }
  // Soggetto o luce indicati a mano: il segno segue il dito, l'effetto si ridisegna con lui.
  function aimAt(e) { const [u, v] = printAt(e), k = n => Math.max(0, Math.min(1, n)); state.aim[picking] = D.toSource(img, state, k(u), k(v)); schedule(true); retouch.frame(); }
  function pickAt(e) {
    const [u, v] = printAt(e), kind = picking;
    if (kind === "neutral") {
      const c = D.sample(img, state, u, v); if (!c) { announce("Tocca un punto dentro la foto."); return; }
      if (Math.max(...c) > 252 || Math.max(...c) < 10) { announce("Troppo chiaro o troppo scuro: scegli un grigio medio."); return; }
      setPicking(null); mutate(() => Object.assign(state.light, Develop.neutral(c))); announce("Bilanciamento preso dalla foto");
    } else {
      const c = D.sample(img, state, u, v, { ...clone(state.light), mix: neutralLight.mix, grade: neutralLight.grade }), i = c ? Develop.bandOf(c) : -1;
      if (i < 0) { announce("Qui il colore è quasi grigio: scegli un punto più saturo."); return; }
      setPicking(null); setBand(i); announce("Famiglia scelta: " + Develop.BANDS[i][0]);
    }
  }
  function setWarning(on) { warning = on; $("warn").setAttribute("aria-pressed", on); schedule(); }
  $("warn").onclick = () => setWarning(!warning);

  // Pellicola: finitura applicata dopo tutti i livelli
  [["grain", "Grana", 0, 100, pct], ["grainSize", "Dimensione della grana", 0, 100, pct, 50], ["grainDeep", "Grana nelle ombre", 0, 100, pct], ["halation", "Alonatura", 0, 100, pct], ["bloom", "Diffusione", 0, 100, pct],
   ["fade", "Dissolvenza", 0, 100, pct], ["leak", "Infiltrazioni di luce", 0, 100, pct], ["dust", "Polvere e graffi", 0, 100, pct], ["vignette", "Vignettatura", 0, 100, pct]
  ].forEach(([k, label, min, max, format, def]) => slider($("film-sliders"), { label, min, max, format, def }, { get: () => state.film[k], set: v => (state.film[k] = v) }));
  for (const [value, label] of Core.FRAMES) $("frame").add(new Option(label, value));
  $("reseed").onclick = () => mutate(() => (state.film.seed = seed()));
  // Ogni cornice scelta è un esemplare nuovo, su un piano adatto; «Un'altra cornice» ne pesca uno diverso.
  $("frame").onchange = () => mutate(() => Object.assign(state.film, { frame: $("frame").value, frameSeed: seed(), bed: Frames.defaultBed($("frame").value) }));
  $("bed").onchange = () => mutate(() => (state.film.bed = $("bed").value));
  $("reframe").onclick = () => mutate(() => (state.film.frameSeed = seed()));
  slider($("wear-field"), { label: "Usura", full: "Usura della cornice", min: 0, max: 100, format: pct, def: 45 }, { get: () => state.film.wear, set: v => (state.film.wear = v) });
  $("edge").onchange = () => mutate(() => { state.film.edge = prefs.edge = $("edge").value.trim(); savePrefs(); });
  $("signature").onchange = () => mutate(() => { state.film.signature = prefs.signature = $("signature").value.trim(); savePrefs(); });
  $("sign-on").onchange = () => mutate(() => { state.film.sign = prefs.sign = $("sign-on").checked; savePrefs(); });
  $("zero-film").onclick = () => mutate(() => { const f = D.blank().film; state.film = { ...f, edge: state.film.edge, signature: state.film.signature, sign: state.film.sign }; });

  // Formato
  const cropInputs = {};
  [["zoom", "Ingrandimento", 100, 300, pct], ["x", "Posizione orizzontale", 0, 100, pct, 50], ["y", "Posizione verticale", 0, 100, pct, 50]]
    .forEach(([k, label, min, max, format, def]) => { cropInputs[k] = slider($("crop-sliders"), { label, min, max, format, def }, { get: () => state.crop[k], set: v => (state.crop[k] = v), update: syncCrop }); });
  // Raddrizzamento in decimi di grado, perché il cursore lavora su interi.
  slider($("crop-sliders"), { label: "Raddrizza", min: -150, max: 150, format: degrees, unit: 10 }, { get: () => Math.round(state.crop.angle * 10), set: v => (state.crop.angle = v / 10) });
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

  const TABS = ["sheet", "light", "colour", "zones", "film", "crop", "layers"];
  function selectTab(name) {
    tab = name;
    document.querySelectorAll("[data-tab]").forEach(b => b.setAttribute("aria-pressed", b.dataset.tab === name));
    for (const n of TABS) $("panel-" + n).hidden = n !== name;
    if (name === "sheet" || name === "layers") syncLayers(); // i due pannelli mostrano gli stessi cursori
    if (picking) setPicking(null);
    retouch.enter();
    if (name === "light") { if (img && !counts) measure($("photo")); histogram(); drawCurve(); }
  }
  document.querySelectorAll("[data-tab]").forEach(b => (b.onclick = () => selectTab(b.dataset.tab)));

  /* ------------------------------------------------------------------ */
  /* Zone, maschere e soggetto (retouch.js)                              */
  /* ------------------------------------------------------------------ */
  function showAfter() { if (view === "before") { view = "after"; syncView(); } }
  const retouch = Retouch.init({
    D, $, slider, button, icon, prefs, savePrefs, signed, pct, ev, announce, seed, mutate, remember, forget, schedule, showAfter,
    state: () => state, img: () => img, tab: () => tab, at: e => printAt(e),
    editable: () => view !== "split" && !solo && !peek, aiming: () => (picking === "focus" || picking === "bright" ? picking : null), aim: kind => setPicking(kind),
    relayer: () => { syncLayers(); retouch.sync(); }, repaintControls: () => controls.forEach(fn => fn())
  });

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
        retouch.mountLayer(l, wrap);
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
    if (def.aim) { const b = button(def.aim === "focus" ? "Indica il soggetto sulla foto" : "Indica la luce sulla foto", "target", () => setPicking(def.aim)); b.setAttribute("aria-pressed", picking === def.aim); host.append(b); }
  }
  $("purge").onclick = () => mutate(() => (state.layers = activeLayers()));
  $("restart").onclick = () => mutate(() => {
    const s = freshState(); state.light = s.light; state.layers = []; state.zones = [];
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
    s.transform = turned ? "translate(-50%, -50%) rotate(90deg)" : "translate(-50%, -50%)"; retouch.frame();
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
  // Con una zona o una maschera aperta, un dito solo dipinge o sposta le maniglie (retouch.js); la barra spaziatrice restituisce lo spostamento.
  let spaceDown = false;
  const fingers = new Map(); let drag = null, holdTimer = 0, lastTap = null;
  const span = () => { const [p, q] = [...fingers.values()]; return { d: Math.max(1, Math.hypot(p.x - q.x, p.y - q.y)), x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; };
  const splitAt = e => { const r = $("photo").getBoundingClientRect(); return turned ? (e.clientY - r.top) / r.height * 100 : (e.clientX - r.left) / r.width * 100; };
  function moveSplit(e) { split = Math.max(0, Math.min(100, splitAt(e))); syncView(); }
  area.addEventListener("pointerdown", e => {
    if (e.button || !img) return;
    const aiming = picking === "focus" || picking === "bright";
    if (picking && !aiming) { e.preventDefault(); pickAt(e); return; }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { area.setPointerCapture(e.pointerId); } catch (err) { /* puntatore già rilasciato */ }
    clearTimeout(holdTimer);
    if (fingers.size === 1 && aiming) { showAfter(); remember(); drag = { kind: "aim" }; aimAt(e); return; }
    if (fingers.size === 1 && !spaceDown && retouch.active()) { e.preventDefault(); drag = { kind: "retouch" }; retouch.down(e); return; }
    if (fingers.size === 2) { if (drag && drag.kind === "retouch") retouch.cancel(); setPeek(false); drag = { kind: "pinch", zoom, ...span() }; return; }
    if (fingers.size > 2) return;
    const r = $("photo").getBoundingClientRect(), near = Math.abs(splitAt(e) - split) / 100 * (turned ? r.height : r.width) < 30;
    if (view === "split" && (zoom === 1 || near)) { drag = { kind: "split", x: e.clientX, y: e.clientY, t: e.timeStamp }; moveSplit(e); }
    else { drag = { kind: "hold", x: e.clientX, y: e.clientY, t: e.timeStamp }; holdTimer = setTimeout(() => setPeek(true), e.pointerType === "mouse" ? 200 : 280); }
  });
  area.addEventListener("pointermove", e => {
    retouch.hover(e);
    const f = fingers.get(e.pointerId); if (!f || !drag) return;
    if (drag.kind === "retouch") { f.x = e.clientX; f.y = e.clientY; retouch.move(e); return; }
    if (drag.kind === "aim") { aimAt(e); return; }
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
    if (drag && drag.kind === "retouch") { if (e.type === "pointercancel") retouch.cancel(); else retouch.up(e); drag = null; return; }
    if (drag && drag.kind === "aim") { const what = picking; drag = null; setPicking(null); schedule(); syncAll(); announce(what === "bright" ? "Luce indicata" : "Soggetto indicato"); return; }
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
  /* I conteggi si prendono dalla stampa finita, prima dell'avviso a colori;
     li usano sia l'istogramma sia lo sfondo della curva. */
  function measure(c) {
    const s = D.surface(240, 140), g = D.ctx(s); g.drawImage(c, 0, 0, s.width, s.height);
    const data = g.getImageData(0, 0, s.width, s.height).data, bins = 128, n = data.length / 4; let lost = 0, blown = 0;
    counts = [0, 1, 2].map(() => new Float32Array(bins));
    for (let i = 0; i < data.length; i += 4) {
      for (let ch = 0; ch < 3; ch++) counts[ch][data[i + ch] >> 1]++;
      if (data[i] < 3 && data[i + 1] < 3 && data[i + 2] < 3) lost++; else if (data[i] > 252 && data[i + 1] > 252 && data[i + 2] > 252) blown++;
    }
    counts.lost = lost / n; counts.blown = blown / n; D.release(s);
  }
  function paintCounts(g, w, h, channels, alpha = 1) {
    // radice quadrata: le code sottili restano visibili senza appiattire i picchi; gli estremi non fissano la scala
    const bins = counts[0].length, peak = Math.sqrt(Math.max(1, ...counts.flatMap(a => [...a.subarray(2, bins - 2)])));
    g.save(); g.globalCompositeOperation = "screen"; g.globalAlpha = alpha;
    for (const ch of channels) {
      g.fillStyle = ["#c8473a", "#5f9c5a", "#4a7fc0"][ch]; g.beginPath(); g.moveTo(0, h);
      counts[ch].forEach((v, i) => g.lineTo(i * w / (bins - 1), h - h * 0.96 * Math.min(1, Math.sqrt(v) / peak)));
      g.lineTo(w, h); g.fill();
    }
    g.restore();
  }
  function histogram() {
    if (!counts || tab !== "light") return;
    const target = $("hist"), g = D.ctx(target), w = target.width, h = target.height; g.clearRect(0, 0, w, h); paintCounts(g, w, h, [0, 1, 2]);
    // due tacche ai bordi: neri chiusi e luci bruciate oltre lo 0,3 % dell'immagine
    if (counts.lost > 0.003) { g.fillStyle = "#4f86ff"; g.fillRect(0, 0, 7, h); }
    if (counts.blown > 0.003) { g.fillStyle = "#ff4a3d"; g.fillRect(w - 7, 0, 7, h); }
  }

  /* Le richieste di ridisegno si accumulano in un solo fotogramma. Con
     draft = true (cursore in movimento) l'anteprima è calcolata a risoluzione
     ridotta; un quarto di secondo dopo l'ultima bozza arriva quella piena.
     L'attesa parte a bozza finita: su un dispositivo lento le due rese non si
     alternano mai durante il trascinamento. */
  function schedule(draft = false) {
    if (!img) return;
    clearTimeout(settleTimer); draftPending = draft;
    if (!raf) raf = requestAnimationFrame(paintPreview);
  }
  let beforeKey = "", draftSide = 1100; // la bozza si adatta alla velocità del dispositivo: circa dieci fotogrammi al secondo
  function paintPreview() {
    raf = 0; const draft = draftPending;
    try {
      const shown = Math.max($("turn").offsetWidth, $("turn").offsetHeight) * Math.min(devicePixelRatio || 1, 2);
      const full = Math.round(Math.min(2600, Math.max(850, shown))), max = draftPending ? Math.min(full, draftSide) : full, p = $("photo"), started = performance.now();
      const c = D.render(img, state, max, view === "before");
      if (draftPending) { const want = Math.max(520, Math.min(1100, max * Math.sqrt(95 / Math.max(20, performance.now() - started)))); if (Math.abs(want / draftSide - 1) > 0.25) draftSide = Math.round(want / 20) * 20; }
      p.width = c.width; p.height = c.height; D.ctx(p).drawImage(c, 0, 0); D.release(c);
      if (view === "split" || peek) { // l'originale si ricalcola solo se cambiano ritaglio, cornice o scala
        const f = state.film, key = max + "|" + JSON.stringify([state.crop, f.frame, f.bed, f.frameSeed, f.wear, f.edge]), b = $("before");
        if (key !== beforeKey || b.width !== p.width) { const o = D.render(img, state, max, true); b.width = o.width; b.height = o.height; D.ctx(b).drawImage(o, 0, 0); D.release(o); beforeKey = key; }
      }
      if (tab === "light") { measure(p); histogram(); if (!pull) drawCurve(); } else counts = null;
      if (warning && view !== "before") D.warn(p);
    } catch (e) { console.error(e); announce("Anteprima non disponibile per questa immagine."); }
    if (draft) { clearTimeout(settleTimer); settleTimer = setTimeout(() => schedule(false), 260); }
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
  const FILM_KEYS = ["grain", "grainSize", "grainDeep", "halation", "bloom", "fade", "leak", "dust", "vignette", "wear"];
  // Ricostruisce una ricetta da dati esterni tenendo solo ciò che il motore conosce.
  function cleanRecipe(raw) {
    if (!raw || typeof raw.name !== "string" || !Array.isArray(raw.layers)) return null;
    const b = D.blank(), num = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Number(v))) : d);
    const light = Develop.clean(raw.light), film = b.film;
    // Fino alla 2.2 l'esposizione moltiplicava i valori codificati: la si converte in diaframmi.
    if (raw.light && !raw.light.mix) light.exposure = Math.round(num(light.exposure * 2.2, -300, 300, 0));
    for (const k of FILM_KEYS) film[k] = num(raw.film && raw.film[k], 0, 100, b.film[k]);
    if (raw.film && Core.FRAMES.some(f => f[0] === raw.film.frame)) film.frame = raw.film.frame;
    film.frameSeed = num(raw.film && raw.film.frameSeed, 0, 4294967295, 1) >>> 0; film.bed = raw.film && ["light", "dark", "none"].includes(raw.film.bed) ? raw.film.bed : Frames.defaultBed(film.frame);
    film.seed = num(raw.film && raw.film.seed, 0, 4294967295, film.seed) >>> 0;
    const cleanAscii = a => ({ palette: ["color", "mono", "amber", "green"].includes(a && a.palette) ? a.palette : "color", set: ["classic", "fine", "binary"].includes(a && a.set) ? a.set : "classic", cols: num(a && a.cols, 24, 300, 175), light: !!(a && a.light) });
    const layers = raw.layers.filter(l => l && D.byId[l.id]).slice(0, 24).map(l => {
      const out = { id: l.id, strength: num(l.strength, 0, 100, D.byId[l.id].strength), variation: num(l.variation, 0, 100, 70), seed: num(l.seed, 0, 4294967295, 1) >>> 0 };
      if (l.id === "ascii") out.ascii = cleanAscii(l.ascii || raw.ascii);
      return out;
    });
    return { name: raw.name.trim().slice(0, 40) || "Ricetta", light, film, ascii: cleanAscii(raw.ascii), layers };
  }
  if (prefs.recipes.some(r => !r || !r.light || !r.light.mix)) { prefs.recipes = prefs.recipes.map(cleanRecipe).filter(Boolean); savePrefs(); }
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
    const entries = [...prefs.recipes.map((r, i) => ({ recipe: r, mine: i })), ...randomRecipes.map(r => ({ recipe: r })), ...Recipes.ready().map(r => ({ recipe: r, ready: true }))], jobs = [];
    entries.forEach(({ recipe, mine, ready }, i) => {
      const list = recipe.layers.map(l => D.byId[l.id] && D.byId[l.id].name).filter(Boolean).join(", ") || "solo regolazioni";
      const card = shot(i, recipe.name, (ready ? "Ricetta pronta: " : mine === undefined ? "Ricetta casuale: " : "Tua ricetta: ") + list, () => applyRecipe(recipe, recipe.name));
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
    const local = state.zones.length || activeLayers().some(l => l.mask && !Zones.isEmpty(l.mask));
    $("recipe-dialog").close(); buildCards(); announce("Ricetta salvata: " + recipe.name + (local ? ". Zone e maschere restano su questa foto" : ""));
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
    historyButtons(); syncView(); controls.forEach(fn => fn()); syncBenches(); syncBands(); syncZones(); drawCurve(); syncCrop();
    const a = asciiSettings(), f = state.film;
    $("ratio").value = state.crop.ratio; $("ascii-palette").value = a.palette; $("ascii-set").value = a.set; $("ascii-light").checked = a.light;
    $("ascii-options").hidden = !activeLayers().some(l => l.id === "ascii");
    $("frame").value = f.frame; $("edge").value = f.edge; $("edge-field").hidden = !["135", "120"].includes(f.frame); $("bed").value = f.bed; for (const id of ["bed-field", "wear-field", "reframe"]) $(id).hidden = f.frame === "none";
    $("sign-on").checked = f.sign; $("signature").value = f.signature; $("sign-field").hidden = !f.sign;
    syncLayers(); retouch.sync(); syncCardStatus(); refreshRecipes(); arrange(); schedule();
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
      img = pic; fileName = name; state = freshState(); retouch.forgetAll(); if (picking) setPicking(null);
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
  window.addEventListener("drop", e => { e.preventDefault(); app.classList.remove("dragging"); const files = [...e.dataTransfer.files]; if (desk.isOpen()) desk.addFiles(files); else openFile(files[0]); });
  // Si può anche incollare un'immagine copiata da un'altra applicazione.
  window.addEventListener("paste", e => { const f = [...(e.clipboardData ? e.clipboardData.files : [])].find(x => x.type.startsWith("image/")); if (f) { if (desk.isOpen()) desk.addFiles([f]); else openFile(f); } });

  /* ------------------------------------------------------------------ */
  /* Tastiera e finestre di dialogo                                      */
  /* ------------------------------------------------------------------ */
  document.querySelectorAll("dialog").forEach(d => {
    d.querySelectorAll("[data-close]").forEach(b => (b.onclick = () => d.close()));
    d.addEventListener("click", e => { if (e.target === d && d.id !== "desk") d.close(); }); // clic sullo sfondo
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
    if (e.key === " " && ((retouch.active() && area.matches(":hover")) || (!/^(BUTTON|SUMMARY|A)$/.test(e.target.tagName) && e.target.type !== "checkbox"))) { spaceDown = true; e.preventDefault(); return; }
    if (e.key === "Escape" && picking) setPicking(null);
    else if (!/^(range|checkbox)$/.test(e.target.type || "") && e.target !== curveBox && retouch.key(e)) e.preventDefault();
    else if (e.key === "Escape" && solo) setSolo(false);
    else if (key === "o") setPeek(true);
    else if (key === "c") toggleSplit();
    else if (key === "f") setSolo(!solo);
    else if (key === "j") setWarning(!warning);
    else if (e.key === "+" || e.key === "=") zoomTo(zoom * 1.5);
    else if (e.key === "-") zoomTo(zoom / 1.5);
    else if (e.key === "0") zoomTo(1);
    else if (e.key === "?") $("help-dialog").showModal();
  });
  document.addEventListener("keyup", e => { if (e.key === " ") spaceDown = false; });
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
  /* Impaginazione (desk.js)                                             */
  /* ------------------------------------------------------------------ */
  const desk = Desk.init({
    D, $, slider, button, icon, prefs, savePrefs, pct, announce, repaintControls: () => controls.forEach(fn => fn()),
    ready: () => !!img, print: max => D.render(img, state, max), name: () => fileName.replace(/\.[^.]*$/, ""),
    key: () => loadSequence + JSON.stringify([state.crop, state.light, state.film, state.aim]) + state.zones.map(Zones.key).join() + activeLayers().map(l => [l.id, l.strength, l.variation, l.seed, JSON.stringify(l.ascii || 0), l.mask ? Zones.key(l.mask) : ""].join()).join("/"),
    edge: () => (state.film.edge || "").toUpperCase(), signature: () => (state.film.signature || "").trim() || "Biagio Raucci"
  });
  $("desk-open").onclick = desk.open; $("desk-open-2").onclick = () => { $("dialog").close(); desk.open(); };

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
