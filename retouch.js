"use strict";
/*
 * Camera Obscura — retouch.js
 * Ritocchi locali: pannello Zone, maschere dei livelli, maniglie e pennello
 * sulla foto, soggetto indicato con un tocco. Riceve da app.js gli attrezzi
 * comuni (cursori, cronologia, ridisegno) e non tocca altro.
 *
 * Le stesse mani servono a due cose: una zona ha regolazioni proprie, la
 * maschera di un livello dice dove quel livello si vede. In entrambi i casi
 * l'oggetto modificato è una forma di zones.js.
 */
const Retouch = (() => {
  function init(app) {
    const { D, $, slider, button, icon, prefs, savePrefs, signed, pct, ev } = app, S = () => app.state(), stage = $("stage"), area = $("viewarea");
    const brush = Object.assign({ size: 34, soft: 70, flow: 100 }, prefs.brush); prefs.brush = brush;
    let zoneId = null, layerId = null, tool = "paint", show = false, grab = null, veilKey = "";

    /* ---------- Che cosa si sta modificando ---------- */
    const zoneNow = () => S().zones.find(z => z.id === zoneId) || null;
    const layerNow = () => S().layers.find(l => l.sequence === layerId && l.enabled !== false) || null;
    function current() {
      if (app.tab() === "zones") return zoneNow();
      if (app.tab() === "layers") { const l = layerNow(); return l ? l.mask || null : null; }
      return null;
    }
    const active = () => !!(app.img() && app.editable() && current());
    const nameOf = z => Zones.KINDS.find(k => k[0] === z.kind)[1] + " " + z.id;

    /* ---------- Fra schermo e foto ---------- */
    const photo = () => D.sourceSize(app.img());
    const under = e => { const [u, v] = app.at(e); return D.toSource(app.img(), S(), u, v); }; // frazioni della foto originale
    function perPixel() { // pixel della foto per ogni pixel dello schermo
      const [W, H] = photo(), r = stage.getBoundingClientRect(), a = D.toSource(app.img(), S(), 0.5, 0.5), b = D.toSource(app.img(), S(), 0.5 + 1 / Math.max(1, r.width), 0.5);
      return Math.hypot((b[0] - a[0]) * W, (b[1] - a[1]) * H);
    }
    // Il diametro si sceglie sullo schermo: ingrandendo la foto il pennello diventa più fine.
    const brushPx = () => 5 + (brush.size / 100) ** 1.8 * 0.62 * Math.min(area.clientWidth, area.clientHeight);

    /* ---------- Pannello Zone ---------- */
    function place(kind, z) { // posizione di partenza visibile nel ritaglio corrente
      const img = app.img(), at = (u, v) => D.toSource(img, S(), u, v), [bx, by, bw, bh] = D.imageBox(img, S()), [W, H] = photo(), L = Math.max(W, H);
      if (kind === "linear") { z.from = at(bx + bw / 2, by + bh * 0.06); z.to = at(bx + bw / 2, by + bh * 0.5); }
      if (kind === "radial") {
        const [u, v] = D.aims(img, S()).focus, c = at(u, v), e = at(u + bw * 0.2, v), n = at(u, v + bh * 0.26);
        z.at = c; z.rx = Math.hypot((e[0] - c[0]) * W, (e[1] - c[1]) * H) / L; z.ry = Math.hypot((n[0] - c[0]) * W, (n[1] - c[1]) * H) / L; z.angle = Math.atan2((e[1] - c[1]) * H, (e[0] - c[0]) * W);
      }
      return z;
    }
    const toolFor = kind => (kind === "brush" ? "paint" : "move");
    document.querySelectorAll("[data-new-zone]").forEach(b => (b.onclick = () => {
      if (!app.img()) return;
      if (S().zones.length >= Zones.MAX_ZONES) { app.announce("Sedici zone sono il massimo."); return; }
      const kind = b.dataset.newZone;
      app.mutate(() => { const s = S(), z = place(kind, Zones.zone(kind, ++s.lastZone)); s.zones.push(z); zoneId = z.id; tool = toolFor(kind); });
      app.announce(kind === "brush" ? "Dipingi sulla foto, poi regola la zona" : kind === "linear" ? "Trascina gli estremi, poi regola la zona" : "Trascina centro e bordi, poi regola la zona");
    }));
    function summary(z) {
      const names = { exposure: "esposizione", contrast: "contrasto", high: "alte luci", shadow: "ombre", temp: "temperatura", tint: "tinta", saturation: "saturazione", clarity: "chiarezza", dehaze: "foschia", sharp: "nitidezza", blur: "sfocatura" };
      const used = Zones.ADJUST.filter(k => z.adjust[k]).map(k => names[k]); return used.length ? used.slice(0, 3).join(", ") + (used.length > 3 ? "…" : "") : "nessuna regolazione";
    }
    function syncList() {
      const host = $("zone-list"); host.replaceChildren();
      S().zones.forEach((z, i) => {
        const row = document.createElement("div"), on = z.enabled !== false; row.className = "zone-row" + (on ? "" : " off") + (z.id === zoneId ? " chosen" : "");
        const eye = document.createElement("input"); eye.type = "checkbox"; eye.checked = on; eye.title = on ? "Spegni la zona" : "Accendi la zona"; eye.setAttribute("aria-label", (on ? "Spegni " : "Accendi ") + nameOf(z)); eye.onchange = () => app.mutate(() => (z.enabled = eye.checked));
        const pick = document.createElement("button"); pick.type = "button"; pick.className = "zone-pick"; pick.setAttribute("aria-pressed", z.id === zoneId); pick.innerHTML = icon(z.kind) + "<span><strong></strong><small></small></span>";
        pick.querySelector("strong").textContent = nameOf(z); pick.querySelector("small").textContent = summary(z);
        pick.onclick = () => { zoneId = zoneId === z.id ? null : z.id; tool = toolFor(z.kind); sync(); };
        row.append(eye, pick, button("Duplica " + nameOf(z), "copy", () => app.mutate(() => { const s = S(), twin = JSON.parse(JSON.stringify(z)); twin.id = ++s.lastZone; twin.strokes.forEach(t => (t.k = app.seed())); s.zones.splice(i + 1, 0, twin); zoneId = twin.id; tool = toolFor(z.kind); })),
          button("Elimina " + nameOf(z), "trash", () => remove(z.id)));
        host.append(row);
      });
      $("zones-empty").hidden = !!S().zones.length;
    }
    function remove(id) { app.mutate(() => { const s = S(); s.zones = s.zones.filter(z => z.id !== id); if (zoneId === id) zoneId = null; }); }

    const ADJUST = [["exposure", "Esposizione", ev], ["contrast", "Contrasto"], ["high", "Alte luci"], ["shadow", "Ombre"], ["temp", "Temperatura", null, "linear-gradient(to right, #4f7fc4, #8b8a86 50%, #d99a3c)"], ["tint", "Tinta", null, "linear-gradient(to right, #5fa05a, #8b8a86 50%, #b765a8)"],
      ["saturation", "Saturazione"], ["clarity", "Chiarezza"], ["dehaze", "Rimuovi foschia"], ["sharp", "Nitidezza", pct], ["blur", "Sfocatura", pct]];
    for (const [k, label, format, track] of ADJUST) {
      const [min, max] = Develop.RANGE[k];
      slider($("zone-adjust"), { label, full: label + " della zona", min, max, format: format || signed, unit: k === "exposure" ? 100 : 1, track }, { get: () => { const z = zoneNow(); return z ? z.adjust[k] : 0; }, set: v => { const z = zoneNow(); if (z) z.adjust[k] = v; }, update: () => { syncBench(); frame(); } });
    }
    function syncBench() {
      const z = zoneNow(), bench = $("zone-bench"); bench.classList.toggle("moved", !!z && Zones.ADJUST.some(k => z.adjust[k]));
      const row = document.querySelector(".zone-row.chosen small"); if (row && z) row.textContent = summary(z);
    }
    $("zone-bench").querySelector(".bench-reset").onclick = e => { e.preventDefault(); app.mutate(() => { const z = zoneNow(); if (z) z.adjust = Zones.blankAdjust(); }); };

    /* ---------- Attrezzi della maschera, comuni a zone e livelli ---------- */
    const editor = $("mask-editor");
    slider($("mask-brush"), { label: "Grandezza", full: "Grandezza del pennello", min: 1, max: 100, def: 34 }, { get: () => brush.size, set: v => (brush.size = v), history: false, update: () => { savePrefs(); preview(); } });
    slider($("mask-brush"), { label: "Morbidezza", full: "Morbidezza del pennello", min: 0, max: 100, def: 70, format: pct }, { get: () => brush.soft, set: v => (brush.soft = v), history: false, update: () => { savePrefs(); preview(); } });
    slider($("mask-brush"), { label: "Forza", full: "Forza del pennello", min: 1, max: 100, def: 100, format: pct }, { get: () => brush.flow, set: v => (brush.flow = v), history: false, update: savePrefs });
    slider($("mask-feather"), { label: "Sfumatura del bordo", min: 0, max: 100, def: 55, format: pct }, { get: () => { const z = current(); return z && z.kind === "radial" ? z.feather : 55; }, set: v => { const z = current(); if (z && z.kind === "radial") z.feather = v; }, update: frame });
    document.querySelectorAll("[data-tool]").forEach(b => (b.onclick = () => { tool = b.dataset.tool; syncEditor(); frame(); }));
    document.querySelectorAll("[data-mask-kind]").forEach(b => (b.onclick = () => app.mutate(() => {
      const l = layerNow(), kind = b.dataset.maskKind; if (!l || l.mask.kind === kind) return;
      l.mask = { ...place(kind, Zones.shape(kind)), strokes: l.mask.strokes, invert: l.mask.invert, similar: l.mask.similar }; tool = toolFor(kind);
    })));
    $("mask-invert").onclick = () => app.mutate(() => { const z = current(); if (z) z.invert = !z.invert; });
    $("mask-similar").onclick = () => app.mutate(() => { const z = current(); if (z) z.similar = z.similar ? 0 : 35; });
    slider($("mask-tolerance"), { label: "Tolleranza sui colori", min: 1, max: 100, def: 35 }, { get: () => { const z = current(); return (z && z.similar) || 35; }, set: v => { const z = current(); if (z && z.similar) z.similar = v; }, update: () => frame() });
    $("mask-show").onclick = () => { show = !show; syncEditor(); frame(); };
    function syncEditor() {
      const z = current(), onLayer = app.tab() === "layers"; if (!z) return;
      if (z.kind === "brush" && tool === "move") tool = "paint";
      // Le parole seguono ciò che succede davvero: su un livello invertito si dipinge per toglierlo.
      const words = onLayer ? (z.invert ? ["Sposta", "Togli il livello", "Rimettilo"] : ["Sposta", "Mostra il livello", "Nascondilo"]) : ["Sposta", "Dipingi", "Cancella"];
      ["move", "paint", "erase"].forEach((t, i) => { const b = editor.querySelector(`[data-tool=${t}]`); b.textContent = words[i]; b.hidden = t === "move" && z.kind === "brush"; b.setAttribute("aria-pressed", t === tool); });
      $("mask-kinds").hidden = !onLayer; editor.querySelectorAll("[data-mask-kind]").forEach(b => b.setAttribute("aria-pressed", b.dataset.maskKind === z.kind));
      $("mask-brush").hidden = tool === "move"; $("mask-feather").hidden = z.kind !== "radial" || tool !== "move";
      $("mask-invert").setAttribute("aria-pressed", z.invert); $("mask-similar").setAttribute("aria-pressed", !!z.similar); $("mask-tolerance").hidden = !z.similar; $("mask-show").setAttribute("aria-pressed", show);
    }

    /* ---------- Maschere e soggetto nelle schede dei livelli ---------- */
    function mountLayer(l, wrap) {
      const def = D.byId[l.id], row = document.createElement("div"); row.className = "row layer-extra";
      const subtle = (label, glyph, title, fn) => { const b = document.createElement("button"); b.type = "button"; b.className = "subtle"; b.innerHTML = icon(glyph) + label; b.title = title; b.onclick = fn; return b; };
      if (def.aim) {
        const what = def.aim === "focus" ? "soggetto" : "luce", b = subtle(def.aim === "focus" ? "Indica il soggetto" : "Indica la luce", "target", "Poi tocca o trascina sulla foto", () => app.aim(def.aim)); b.setAttribute("aria-pressed", app.aiming() === def.aim); row.append(b);
        if (S().aim[def.aim]) row.append(subtle("Automatico", "wand", "Torna a " + (what === "luce" ? "cercare da sé la luce più forte" : "stimare da sé il soggetto"), () => app.mutate(() => (S().aim[def.aim] = null))));
      }
      const open = layerId === l.sequence, has = l.mask && !Zones.isEmpty(l.mask);
      const mask = subtle("Maschera", "brush", "Scegli dove questo livello si vede", () => { if (open) layerId = null; else { layerId = l.sequence; if (!l.mask) l.mask = { ...Zones.shape("brush"), invert: true }; tool = toolFor(l.mask.kind); } app.relayer(); });
      mask.setAttribute("aria-pressed", open); mask.classList.toggle("used", !!has); row.append(mask);
      if (has) row.append(subtle("Senza maschera", "close", "Il livello torna su tutta la foto", () => app.mutate(() => { delete l.mask; if (open) layerId = null; })));
      wrap.append(row); if (open) wrap.append(editor);
    }

    /* ---------- Segni sopra la foto ---------- */
    const svg = $("marks"), veil = $("veil"), ring = $("ring");
    const el = (name, attrs) => { const n = document.createElementNS("http://www.w3.org/2000/svg", name); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
    function marks() {
      const w = stage.clientWidth, h = stage.clientHeight; svg.setAttribute("viewBox", `0 0 ${w} ${h}`); svg.replaceChildren();
      if (!app.img()) return;
      const lines = el("svg", { x: 0, y: 0, width: w, height: h, viewBox: `0 0 ${w} ${h}`, overflow: "hidden" }), knobs = el("g", {}); svg.append(lines, knobs);
      const [W, H] = photo(), P = (x, y) => { const [u, v] = D.toPrint(app.img(), S(), x / W, y / H); return [u * w, v * h]; };
      const line = (a, b, cls) => { for (const c of ["under", cls]) lines.append(el("path", { d: `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`, class: c })); };
      const knob = ([x, y], cls = "") => knobs.append(el("circle", { cx: x, cy: y, r: matchMedia("(pointer: coarse)").matches ? 9 : 6.5, class: "knob " + cls }));
      if (app.aiming()) {
        const [u, v] = D.aims(app.img(), S())[app.aiming()], x = u * w, y = v * h;
        for (const c of ["under", "main"]) lines.append(el("path", { d: `M${x - 34} ${y}h20M${x + 14} ${y}h20M${x} ${y - 34}v20M${x} ${y + 14}v20M${x - 14} ${y}a14 14 0 1 0 28 0a14 14 0 1 0 -28 0`, class: c })); return;
      }
      const z = active() ? current() : null; if (!z || z.kind === "brush") return;
      const a = Zones.handles(z, W, H), p = Object.fromEntries(Object.entries(a).map(([k, q]) => [k, P(...q)]));
      if (z.kind === "linear") {
        const dx = p.to[0] - p.from[0], dy = p.to[1] - p.from[1], d = Math.hypot(dx, dy) || 1, n = [-dy / d * 4000, dx / d * 4000];
        for (const [k, c] of [["from", "main"], ["move", "thin"], ["to", "dash"]]) line([p[k][0] - n[0], p[k][1] - n[1]], [p[k][0] + n[0], p[k][1] + n[1]], c);
        line(p.from, p.to, "thin"); knob(p.from, "full"); knob(p.to); knob(p.move, "centre");
      } else {
        const L = Math.max(W, H), ellipse = f => { let s = ""; for (let i = 0; i <= 72; i++) { const t = i / 72 * 2 * Math.PI, x = Math.cos(t) * z.rx * L * f, y = Math.sin(t) * z.ry * L * f, q = P(a.move[0] + x * Math.cos(z.angle) - y * Math.sin(z.angle), a.move[1] + x * Math.sin(z.angle) + y * Math.cos(z.angle)); s += (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); } return s; };
        for (const c of ["under", "main"]) lines.append(el("path", { d: ellipse(1), class: c })); if (z.feather > 3 && z.feather < 97) lines.append(el("path", { d: ellipse(1 - z.feather / 100), class: "dash" }));
        knob(p.move, "centre"); knob(p.rx); knob(p.ry);
      }
    }
    // Il velo rosso compare a richiesta e finché la zona non ha regolazioni: prima di allora non si vedrebbe nulla.
    function shade() {
      const z = active() ? current() : null, wanted = z && !Zones.isEmpty(z) && (show || (z.adjust && !Zones.ADJUST.some(k => z.adjust[k])));
      veil.hidden = !wanted; if (!wanted) { veilKey = ""; return; }
      const side = Math.min(700, Math.round(Math.max(stage.clientWidth, stage.clientHeight))), k = side + JSON.stringify(S().crop) + S().film.frame + S().film.bed + Zones.key({ ...z, adjust: null }); if (k === veilKey) return; veilKey = k;
      const c = D.veil(z, app.img(), S(), side), [x, y, w, h] = D.imageBox(app.img(), S()); veil.width = c.width; veil.height = c.height; veil.getContext("2d").drawImage(c, 0, 0); D.release(c);
      Object.assign(veil.style, { left: x * 100 + "%", top: y * 100 + "%", width: w * 100 + "%", height: h * 100 + "%" });
    }
    function frame() { marks(); shade(); area.classList.toggle("painting", active() && tool !== "move"); area.classList.toggle("shaping", active() && tool === "move"); if (!active() || tool === "move") ring.hidden = true; }

    function circle(x, y) { // contorno del pennello sotto il cursore; il cerchio interno è la parte piena
      const d = brushPx(); ring.hidden = false; Object.assign(ring.style, { left: x + "px", top: y + "px", width: d + "px", height: d + "px" }); ring.style.setProperty("--core", 100 - brush.soft + "%");
      ring.classList.toggle("minus", tool === "erase");
    }
    let previewTimer = 0;
    function preview() { // mentre si regola il pennello se ne mostra la misura al centro della foto
      if (!active()) return; const r = area.getBoundingClientRect(); circle(r.left + r.width / 2, r.top + r.height / 2); clearTimeout(previewTimer); previewTimer = setTimeout(() => (ring.hidden = true), 900);
    }

    /* ---------- Gesti sulla foto ---------- */
    function nearest(e) { // maniglia sotto il dito, se c'è
      const z = current(), [W, H] = photo(), r = stage.getBoundingClientRect(), reach = e.pointerType === "mouse" ? 15 : 32, x = e.clientX - r.left, y = e.clientY - r.top; let best = null, far = reach;
      for (const [k, q] of Object.entries(Zones.handles(z, W, H))) { const [u, v] = D.toPrint(app.img(), S(), q[0] / W, q[1] / H), d = Math.hypot(u * r.width - x, v * r.height - y); if (d < far || (d === far && k === "move")) { far = d; best = k; } }
      return best;
    }
    function down(e) {
      app.showAfter(); const z = current(), [x, y] = under(e), [W, H] = photo();
      if (tool === "move") { grab = { kind: "handle", handle: nearest(e), start: [x, y], sx: e.clientX, sy: e.clientY, saved: false }; return; }
      if (z.strokes.length >= Zones.MAX_STROKES) { app.announce("Questa zona ha già molte pennellate: creane un’altra."); return; }
      app.remember(); const size = brushPx() * perPixel() / Math.max(W, H);
      const stroke = { k: app.seed(), size: +size.toFixed(5), soft: brush.soft, flow: brush.flow, erase: (tool === "erase") !== e.altKey, points: [] };
      z.strokes.push(stroke); Zones.extend(stroke.points, x, y, 0); grab = { kind: "stroke", k: stroke.k, saved: true }; if (e.pointerType === "mouse") circle(e.clientX, e.clientY); app.schedule(true); frame();
    }
    function move(e) {
      if (!grab) return; const z = current(); if (!z) return;
      if (grab.kind === "stroke") {
        const s = z.strokes[z.strokes.length - 1]; if (!s || s.k !== grab.k) return; let grown = false;
        const events = e.getCoalescedEvents ? e.getCoalescedEvents() : []; for (const q of events.length ? events : [e]) { const [x, y] = under(q); grown = Zones.extend(s.points, x, y, s.size * 0.08) || grown; }
        if (e.pointerType === "mouse") circle(e.clientX, e.clientY); if (grown) { app.schedule(true); shade(); } return;
      }
      if (!grab.saved) { if (Math.hypot(e.clientX - grab.sx, e.clientY - grab.sy) < (grab.handle ? 2 : 12)) return; app.remember(); grab.saved = true; }
      const [x, y] = under(e), [W, H] = photo(), L = Math.max(W, H);
      if (grab.handle) Zones.drag(z, grab.handle, x * W, y * H, W, H);
      else if (z.kind === "linear") { z.from = [...grab.start]; Zones.drag(z, "to", x * W, y * H, W, H); } // sul vuoto si traccia una forma nuova
      else { z.at = [...grab.start]; z.angle = 0; z.rx = z.ry = Math.max(0.01, Math.hypot((x - z.at[0]) * W, (y - z.at[1]) * H) / L); }
      app.schedule(true); frame();
    }
    function up() { if (!grab) return; const saved = grab.saved; grab = null; if (saved) { app.schedule(false); syncBench(); frame(); if (app.tab() === "layers") app.relayer(); } }
    // Il secondo dito trasforma il gesto in uno zoom: ciò che il primo ha iniziato si annulla.
    function cancel() { if (!grab) return; const saved = grab.saved; grab = null; if (saved) app.forget(); }
    function hover(e) { if (e.pointerType !== "mouse" || grab || !active() || tool === "move") return; circle(e.clientX, e.clientY); }
    area.addEventListener("pointerleave", () => { if (!grab) ring.hidden = true; });
    function key(e) {
      if (!active()) return false; const z = current(), k = e.key.toLowerCase();
      if (tool !== "move" && (k === "," || k === "[" || k === "." || k === "]")) { brush.size = Math.max(1, Math.min(100, brush.size + (k === "," || k === "[" ? -4 : 4))); savePrefs(); app.repaintControls(); preview(); return true; }
      if (k === "x") { tool = tool === "paint" ? "erase" : "paint"; syncEditor(); frame(); return true; }
      if (tool === "move" && /^Arrow/.test(e.key)) {
        const [W, H] = photo(), d = perPixel() * (e.shiftKey ? 10 : 1), a = D.toSource(app.img(), S(), 0.5, 0.5), dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], b = D.toSource(app.img(), S(), 0.5 + dirs[0] * 0.1, 0.5 + dirs[1] * 0.1);
        const vx = (b[0] - a[0]) * W, vy = (b[1] - a[1]) * H, n = Math.hypot(vx, vy) || 1, m = Zones.handles(z, W, H).move; app.remember(); Zones.drag(z, "move", m[0] + vx / n * d, m[1] + vy / n * d, W, H); app.schedule(false); frame(); return true;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && app.tab() === "zones") { remove(z.id); return true; }
      if (e.key === "Escape") { zoneId = layerId = null; app.relayer(); sync(); return true; }
      return false;
    }

    /* ---------- Sincronizzazione ---------- */
    function sync() {
      if (zoneId !== null && !zoneNow()) zoneId = null;
      if (app.tab() !== "layers" || !layerNow()) { if (app.tab() !== "layers") layerId = null; $("zone-editor").append(editor); }
      const z = zoneNow(); $("zone-edit").hidden = !z; syncList(); syncEditor(); syncBench(); app.repaintControls(); frame();
    }
    // Entrando nel pannello si riprende l'ultima zona, se ce n'è una.
    function enter() { if (app.tab() === "zones" && !zoneNow() && S().zones.length) { const z = S().zones[S().zones.length - 1]; zoneId = z.id; tool = toolFor(z.kind); } sync(); }
    function forgetAll() { zoneId = layerId = null; grab = null; veilKey = ""; }
    return { active, down, move, up, cancel, hover, key, sync, enter, frame, mountLayer, forgetAll, busy: () => !!grab };
  }
  return { init };
})();
