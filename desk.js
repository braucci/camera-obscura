"use strict";
/*
 * Camera Obscura — desk.js
 * Tavolo d'impaginazione: raccoglie gli sviluppi (e altre foto dal
 * dispositivo), li dispone in dittici, trittici, griglie o fogli di provini
 * e salva la pagina in PDF, JPEG o PNG. La geometria è in pages.js.
 *
 * Ogni foto raccolta è conservata come file JPEG o come il file originale:
 * occupa pochi megabyte e si decodifica soltanto quando si salva. Sul tavolo
 * si lavora con copie piccole.
 */
const Desk = (() => {
  function init(app) {
    const { D, $, slider, button, icon, prefs, savePrefs, pct, announce } = app, dialog = $("desk"), sheet = $("desk-page");
    const saved = prefs.desk || {}, opts = Object.assign({ template: "row", format: "a4", landscape: true, margin: 7, gap: 3, paper: "white", fill: false, per: 0, captions: false, sign: false, type: "pdf" }, saved);
    if (!Pages.FORMATS[opts.format]) opts.format = "a4"; if (!Pages.TEMPLATES.some(t => t[0] === opts.template)) opts.template = "row"; prefs.desk = opts;
    const PAPERS = { white: ["Bianco", "#ffffff", "#2a2622"], ivory: ["Avorio", "#f3efe6", "#2a2622"], grey: ["Grigio", "#8b8883", "#161616"], black: ["Nero", "#0d0d0d", "#ece7dc"] };
    const LIMIT = 36; let items = [], chosen = null, title = "", raf = 0, url = null, busy = false, serial = 0, drag = null, laid = null;
    if (!PAPERS[opts.paper]) opts.paper = "white";
    const now = () => items.find(i => i.id === chosen) || null;

    /* ---------- Raccolta ---------- */
    const picture = blob => new Promise((ok, no) => { const u = URL.createObjectURL(blob), i = new Image(); i.onload = () => { URL.revokeObjectURL(u); ok(i); }; i.onerror = () => { URL.revokeObjectURL(u); no(Error("Immagine non leggibile")); }; i.src = u; });
    async function collect(blob, name, key = null) {
      if (items.length >= LIMIT) { announce("La pagina contiene al massimo " + LIMIT + " foto."); return false; }
      const pic = await picture(blob), w = pic.naturalWidth, h = pic.naturalHeight; if (!w) throw Error("vuota");
      const k = Math.min(1, 720 / Math.max(w, h)), thumb = D.surface(w * k, h * k), g = D.ctx(thumb); g.imageSmoothingQuality = "high"; g.drawImage(pic, 0, 0, thumb.width, thumb.height);
      const item = { id: ++serial, blob, key, thumb, w, h, caption: name, ox: 0.5, oy: 0.5, mark: false }; items.push(item); chosen = item.id; return true;
    }
    async function addCurrent() { // lo sviluppo sul tavolo di lavoro, cornice e firma comprese
      if (!app.ready() || busy) return;
      const twin = items.find(i => i.key === app.key()); if (twin) { chosen = twin.id; sync(); announce("Questo sviluppo è già nella pagina."); return; }
      busy = true; $("desk-now").disabled = true;
      try {
        const c = app.print(3600), key = app.key(), flat = D.surface(c.width, c.height), g = D.ctx(flat); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(c, 0, 0); D.release(c);
        const blob = await new Promise((ok, no) => flat.toBlob(b => (b ? ok(b) : no(Error("codifica"))), "image/jpeg", 0.95)); D.release(flat); await collect(blob, app.name(), key); sync();
      } catch (e) { console.error(e); announce("Memoria non sufficiente per aggiungere questa foto."); } finally { busy = false; sync(); }
    }
    async function addFiles(files) {
      let added = 0, bad = 0; for (const f of files) if (f.type.startsWith("image/") || !f.type) { try { if (!(await collect(f, f.name.replace(/\.[^.]*$/, "")))) break; added++; } catch (e) { bad++; } }
      sync(); if (bad) announce(bad === 1 ? "Un file non è leggibile come immagine." : bad + " file non sono leggibili come immagini."); else if (added) announce(added === 1 ? "Una foto aggiunta" : added + " foto aggiunte");
    }

    /* ---------- Disegno ---------- */
    const layout = () => Pages.plan({ template: opts.template, format: opts.format, landscape: opts.landscape, aspects: items.map(i => i.w / i.h), margin: opts.margin, gap: opts.gap, caption: opts.captions, foot: !!title.trim() || opts.sign, fill: opts.fill, per: opts.per });
    const PENCIL = "M34 92C22 44 92 12 150 13c52 1 82 30 78 70-4 44-58 68-118 66C58 147 18 122 20 84c2-30 34-54 82-64";
    function paper(g, p) {
      g.fillStyle = PAPERS[opts.paper][1]; g.fillRect(0, 0, p.W, p.H);
      for (const s of p.strips) { // strisce di pellicola, con le stesse perforazioni della cornice 35 mm
        g.save(); g.translate(s.x, s.y); g.fillStyle = "#0b0b0b"; g.fillRect(0, 0, s.w, s.h); g.beginPath(); g.rect(0, 0, s.w, s.h); g.clip(); D.perforations(g, s.w, s.mm, app.edge(), s.first + 1, true); g.translate(0, 29.5 * s.mm); D.perforations(g, s.w, s.mm, app.edge(), s.first + 1, false); g.restore();
      }
    }
    function place(g, p, cell, item, source, w, h) {
      // Sui provini una foto verticale resta intera, sul nero del fotogramma.
      const cover = opts.template === "contact" ? w / h > 1.15 : opts.fill, q = Pages.window(w, h, cell, cover, item.ox, item.oy); g.imageSmoothingQuality = "high"; g.drawImage(source, q.sx, q.sy, q.sw, q.sh, q.dx, q.dy, q.dw, q.dh);
    }
    const ellipsis = (g, text, width) => { if (g.measureText(text).width <= width) return text; let t = text; while (t.length > 1 && g.measureText(t + "…").width > width) t = t.slice(0, -1); return t.trimEnd() + "…"; };
    function ink(g, p) { // didascalie, titolo, firma e segni a matita, sopra le foto
      const color = PAPERS[opts.paper][2]; g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillStyle = color;
      if (opts.captions && opts.template !== "contact") { const size = p.cap * 0.48; g.font = "400 " + size + "px 'Space Grotesk', Arial, sans-serif"; g.globalAlpha = 0.78; for (const c of p.cells) if (items[c.i].caption) g.fillText(ellipsis(g, items[c.i].caption, c.w), c.x, c.y + c.h + p.cap * 0.68); g.globalAlpha = 1; }
      if (p.foot) {
        const f = p.foot, size = f.h * 0.66, y = f.y + f.h * 0.86; let room = f.w;
        if (opts.sign) { g.font = "italic 400 " + size * 0.8 + "px Fraunces, Palatino, Georgia, serif"; g.textAlign = "right"; g.fillText(app.signature(), f.x + f.w, y); room -= g.measureText(app.signature()).width + size; g.textAlign = "left"; }
        if (title.trim()) { g.font = "400 " + size + "px Fraunces, Palatino, Georgia, serif"; g.fillText(ellipsis(g, title.trim(), room), f.x, y); }
      }
      if (opts.template === "contact") for (const c of p.cells) if (items[c.i].mark) { g.save(); g.translate(c.x - c.w * 0.03, c.y - c.h * 0.04); g.scale(c.w * 1.06 / 240, c.h * 1.08 / 160); g.strokeStyle = "#e2412e"; g.lineWidth = 6; g.lineCap = g.lineJoin = "round"; g.stroke(new Path2D(PENCIL)); g.restore(); }
    }
    function draw() {
      raf = 0; if (!dialog.open) return; const p = laid = layout(), host = sheet.parentElement, aw = host.clientWidth - 32, ah = host.clientHeight - 32, k = Math.min(aw / p.W, ah / p.H), dpr = Math.min(devicePixelRatio || 1, 2);
      sheet.width = Math.max(1, Math.round(p.W * k * dpr)); sheet.height = Math.max(1, Math.round(p.H * k * dpr)); sheet.style.width = p.W * k + "px"; sheet.style.height = p.H * k + "px";
      const g = sheet.getContext("2d"); g.setTransform(k * dpr, 0, 0, k * dpr, 0, 0); paper(g, p); for (const c of p.cells) { const i = items[c.i]; place(g, p, c, i, i.thumb, i.thumb.width, i.thumb.height); }
      ink(g, p); const c = p.cells.find(q => items[q.i].id === chosen); if (c && items.length > 1) { g.strokeStyle = "#e3a43a"; g.lineWidth = 2 / k; g.strokeRect(c.x, c.y, c.w, c.h); }
    }
    const redraw = () => { if (!raf) raf = requestAnimationFrame(draw); };

    /* ---------- Comandi ---------- */
    const TILES = { row: '<path d="M3 7h8v10H3zM13 7h8v10h-8z"/>', column: '<path d="M6 3h12v8H6zM6 13h12v8H6z"/>', lead: '<path d="M3 5h11v14H3zM16 5h5v6h-5zM16 13h5v6h-5z"/>', grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>', contact: '<path d="M2 4h20v7H2zM2 13h20v7H2z"/><path d="M8.500 4v7m7-7v7M8.500 13v7m7-7v7"/>' };
    for (const [k, label] of Pages.TEMPLATES) { const b = document.createElement("button"); b.type = "button"; b.dataset.template = k; b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + TILES[k].replace(/\.500/g, ".5") + "</svg>"; b.append(label); b.onclick = () => change({ template: k }); $("desk-templates").append(b); }
    for (const k in Pages.FORMATS) $("desk-format").append(new Option(Pages.FORMATS[k].label, k));
    for (const k in PAPERS) { const b = document.createElement("button"); b.type = "button"; b.className = "paper"; b.dataset.paper = k; b.title = PAPERS[k][0]; b.setAttribute("aria-label", "Fondo " + PAPERS[k][0].toLowerCase()); b.style.setProperty("--ink", PAPERS[k][1]); b.onclick = () => change({ paper: k }); $("desk-papers").append(b); }
    function change(o) { Object.assign(opts, o); savePrefs(); sync(); }
    $("desk-format").onchange = () => change({ format: $("desk-format").value });
    document.querySelectorAll("[data-orient]").forEach(b => (b.onclick = () => change({ landscape: b.dataset.orient === "wide" })));
    document.querySelectorAll("[data-fill]").forEach(b => (b.onclick = () => change({ fill: b.dataset.fill === "yes" })));
    const later = () => { savePrefs(); clearFeedback(); redraw(); };
    slider($("desk-sliders"), { label: "Margine", min: 0, max: 20, def: 7, format: pct }, { get: () => opts.margin, set: v => (opts.margin = v), history: false, update: later });
    slider($("desk-sliders"), { label: "Spazio fra le foto", min: 0, max: 15, def: 3, format: pct }, { get: () => opts.gap, set: v => (opts.gap = v), history: false, update: later });
    slider($("desk-per"), { label: "Foto per riga", min: 0, max: 8, def: 0, format: v => (v ? String(v) : "auto") }, { get: () => opts.per, set: v => (opts.per = v), history: false, update: later });
    $("desk-title").oninput = () => { title = $("desk-title").value; clearFeedback(); redraw(); };
    $("desk-captions").onchange = () => change({ captions: $("desk-captions").checked }); $("desk-sign").onchange = () => change({ sign: $("desk-sign").checked });
    $("desk-type").onchange = () => change({ type: $("desk-type").value });
    $("desk-now").onclick = addCurrent; $("desk-more").onclick = () => $("desk-files").click(); $("desk-files").onchange = e => { const f = [...e.target.files]; e.target.value = ""; addFiles(f); };
    $("desk-caption").oninput = () => { const i = now(); if (i) { i.caption = $("desk-caption").value; clearFeedback(); redraw(); } };
    function shift(d) { const at = items.findIndex(i => i.id === chosen), to = at + d; if (at < 0 || to < 0 || to >= items.length) return; [items[at], items[to]] = [items[to], items[at]]; sync(); }
    const back = button("Sposta prima", "left", () => shift(-1)), forth = button("Sposta dopo", "right", () => shift(1)), mark = button("Segna a matita", "pencil", () => { const i = now(); if (i) { i.mark = !i.mark; sync(); } });
    const drop = button("Togli dalla pagina", "trash", () => { const at = items.findIndex(i => i.id === chosen); if (at < 0) return; D.release(items[at].thumb); items.splice(at, 1); const near = items[Math.min(at, items.length - 1)]; chosen = near ? near.id : null; sync(); }); $("desk-item-tools").append(back, forth, mark, drop);

    function clearFeedback() { $("desk-feedback").textContent = ""; $("desk-link").hidden = true; }
    function sync() {
      const tray = $("desk-tray"), n = items.length; tray.replaceChildren();
      items.forEach((i, at) => { const b = document.createElement("button"); b.type = "button"; b.className = "tray-item"; b.setAttribute("aria-pressed", i.id === chosen); b.setAttribute("aria-label", "Foto " + (at + 1) + ": " + i.caption); const c = document.createElement("canvas"), s = 112 / Math.max(i.thumb.width, i.thumb.height); c.width = i.thumb.width * s; c.height = i.thumb.height * s; c.getContext("2d").drawImage(i.thumb, 0, 0, c.width, c.height); b.append(c); b.onclick = () => { chosen = i.id; sync(); }; tray.append(b); });
      const i = now(), at = items.indexOf(i), f = Pages.FORMATS[opts.format]; $("desk-item").hidden = !i; if (i) { back.disabled = at === 0; forth.disabled = at === n - 1; mark.hidden = opts.template !== "contact"; mark.setAttribute("aria-pressed", i.mark); $("desk-caption-field").hidden = !opts.captions || opts.template === "contact"; if (document.activeElement !== $("desk-caption")) $("desk-caption").value = i.caption; }
      $("desk-empty").hidden = !!n; $("desk-now").disabled = !app.ready() || busy; $("desk-now").classList.toggle("done", items.some(q => q.key === app.key()));
      document.querySelectorAll("[data-template]").forEach(b => b.setAttribute("aria-pressed", b.dataset.template === opts.template)); document.querySelectorAll("[data-paper]").forEach(b => b.setAttribute("aria-pressed", b.dataset.paper === opts.paper));
      document.querySelectorAll("[data-orient]").forEach(b => b.setAttribute("aria-pressed", (b.dataset.orient === "wide") === opts.landscape)); document.querySelectorAll("[data-fill]").forEach(b => b.setAttribute("aria-pressed", (b.dataset.fill === "yes") === opts.fill));
      $("desk-format").value = opts.format; $("desk-orient").hidden = opts.format === "free" || (f.px && f.px[0] === f.px[1]); $("desk-fill").hidden = opts.template === "contact"; $("desk-per").hidden = !["grid", "contact"].includes(opts.template);
      $("desk-captions").checked = opts.captions; $("desk-captions-field").hidden = opts.template === "contact"; $("desk-sign").checked = opts.sign; $("desk-type").value = opts.type; $("desk-save").disabled = !n || busy;
      const p = layout(), kind = opts.template === "row" || opts.template === "column" ? { 2: "Dittico, ", 3: "Trittico, " }[n] || "" : ""; $("desk-size").textContent = n ? kind + (n === 1 ? "una foto" : n + " foto") + ". " + (p.mm ? p.mm.map(v => String(v / 10).replace(".", ",")).join(" × ") + " cm, " : "") + p.W + " × " + p.H + " px" : "";
      $("desk-hint").hidden = !(opts.fill && opts.template !== "contact" && n); app.repaintControls(); clearFeedback(); redraw();
    }

    /* ---------- Gesti sulla pagina: scegliere una foto e, se riempie la casella, inquadrarla ---------- */
    const hit = e => { if (!laid) return null; const r = sheet.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * laid.W, y = (e.clientY - r.top) / r.height * laid.H, c = laid.cells.find(q => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h); return c ? { c, x, y } : null; };
    sheet.addEventListener("pointerdown", e => { const h = hit(e); if (!h || e.button) return; const i = items[h.c.i]; if (chosen !== i.id) { chosen = i.id; sync(); } sheet.setPointerCapture(e.pointerId); drag = { i, c: h.c, x: e.clientX, y: e.clientY, ox: i.ox, oy: i.oy }; });
    sheet.addEventListener("pointermove", e => {
      if (!drag || !opts.fill || opts.template === "contact") return; const { i, c } = drag, k = sheet.getBoundingClientRect().width / laid.W, z = Math.max(c.w / i.w, c.h / i.h), rx = i.w * z - c.w, ry = i.h * z - c.h, lim = v => Math.max(0, Math.min(1, v));
      if (rx > 1) i.ox = lim(drag.ox - (e.clientX - drag.x) / k / rx); if (ry > 1) i.oy = lim(drag.oy - (e.clientY - drag.y) / k / ry); clearFeedback(); redraw();
    });
    for (const t of ["pointerup", "pointercancel"]) sheet.addEventListener(t, () => (drag = null));

    /* ---------- Salvataggio ---------- */
    $("desk-form").addEventListener("submit", async e => {
      e.preventDefault(); if (busy || !items.length) return; busy = true; $("desk-save").disabled = true; $("desk-feedback").textContent = "Composizione della pagina…"; $("desk-link").hidden = true;
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); let c = null; const type = opts.type, p = layout(), list = [...items];
      try {
        c = document.createElement("canvas"); c.width = p.W; c.height = p.H; const g = c.getContext("2d"); paper(g, p);
        for (const cell of p.cells) { const i = list[cell.i], pic = await picture(i.blob); place(g, p, cell, i, pic, pic.naturalWidth, pic.naturalHeight); } // una foto alla volta: la memoria resta contenuta
        ink(g, p); let blob = await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(Error("codifica"))), type === "png" ? "image/png" : "image/jpeg", 0.95));
        if (type !== "png") { const bytes = new Uint8Array(await blob.arrayBuffer()); blob = type === "pdf" ? new Blob([Pages.pdf(bytes, p.W, p.H, p.mm, title.trim() || "Camera Obscura")], { type: "application/pdf" }) : new Blob([Pages.density(bytes, p.dpi)], { type: "image/jpeg" }); }
        if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob); const a = $("desk-link"); a.href = url; a.download = (title.trim().replace(/[\\/:*?"<>|]/g, "-") || "pagina") + "." + { pdf: "pdf", jpeg: "jpg", png: "png" }[type]; a.hidden = false; a.click();
        $("desk-feedback").textContent = "Pagina pronta, " + (blob.size / 1048576).toFixed(1).replace(".", ",") + " MB";
      } catch (err) { console.error(err); $("desk-feedback").textContent = "Memoria non sufficiente. Prova con un formato più piccolo o con meno foto."; }
      finally { if (c) D.release(c); busy = false; $("desk-save").disabled = !items.length; $("desk-now").disabled = !app.ready(); }
    });

    function open() { dialog.showModal(); sync(); if (!items.length) addCurrent(); }
    window.addEventListener("resize", () => { if (dialog.open) redraw(); });
    return { open, isOpen: () => dialog.open, addFiles };
  }
  return { init };
})();
