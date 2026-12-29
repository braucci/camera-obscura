"use strict";
/*
 * Camera Obscura — pages.js
 * Geometria delle pagine con più foto, e il file PDF che le contiene.
 * Solo funzioni pure, nessun accesso al DOM: si collauda con Node (vedi
 * test/pages.test.js). Il disegno e i comandi stanno in desk.js.
 *
 * Una disposizione è una funzione della larghezza: dati i rapporti w/h delle
 * foto restituisce le caselle e l'altezza che ne risulta. L'altezza cresce
 * con la larghezza, quindi la misura più grande che entra nella pagina si
 * trova per bisezione, senza un caso particolare per ogni formato.
 */
const Pages = (() => {
  const TEMPLATES = [["row", "Affiancate"], ["column", "In colonna"], ["lead", "Una e le altre"], ["grid", "Griglia"], ["contact", "Provini"]];
  // Formati di stampa in millimetri (lato corto, lato lungo) e formati da schermo in pixel.
  const FORMATS = {
    free: { label: "Su misura delle foto", side: 2400 }, a4: { label: "A4", mm: [210, 297] }, a3: { label: "A3", mm: [297, 420] },
    s10: { label: "10 × 15 cm", mm: [100, 150] }, s13: { label: "13 × 18 cm", mm: [130, 180] }, s20: { label: "20 × 30 cm", mm: [200, 300] },
    square: { label: "Quadrata 1:1", px: [2160, 2160] }, four: { label: "Schermo 4:5", px: [2160, 2700] }, wide: { label: "Schermo 16:9", px: [2160, 3840] }
  };
  // Safari su iPhone rifiuta i canvas oltre 16,7 milioni di pixel: l'A3 scende da 300 a 293 punti per pollice.
  const MAX_AREA = 16700000;
  function sheet(format, landscape) {
    const f = FORMATS[format]; if (f.side) return null;
    if (f.px) { const [a, b] = f.px; return landscape ? { W: b, H: a, mm: null, dpi: 0 } : { W: a, H: b, mm: null, dpi: 0 }; }
    const [a, b] = landscape ? [f.mm[1], f.mm[0]] : f.mm, dpi = Math.min(300, Math.floor(Math.sqrt(MAX_AREA / (a * b / 645.16))));
    return { W: Math.round(a / 25.4 * dpi), H: Math.round(b / 25.4 * dpi), mm: [a, b], dpi };
  }

  const sum = a => a.reduce((s, v) => s + v, 0);
  // Quante foto per riga, se non si sceglie: griglia quasi quadrata, strisce di provini più lunghe.
  const perRow = (template, n, asked) => Math.min(n, asked || (template === "contact" ? Math.min(6, Math.max(n < 3 ? n : 3, Math.ceil(Math.sqrt(n * 1.4)))) : Math.ceil(Math.sqrt(n))));
  function chunks(n, per) { const out = []; for (let i = 0; i < n; i += per) out.push(Array.from({ length: Math.min(per, n - i) }, (_, k) => i + k)); return out; }

  /* Foto intere: stessa altezza sulla riga, stessa larghezza sulla colonna,
     nessun ritaglio. «cap» è lo spazio della didascalia sotto ogni foto. */
  function whole(template, W, a, gap, cap, per) {
    const cells = [], put = (i, x, y, w, h) => cells.push({ i, x, y, w, h }), n = a.length;
    if (template === "contact") {
      /* Pellicola 35 mm in scala: fotogrammi 36 × 24 mm a passo 38 mm su
         strisce alte 35 mm. L'unità è il millimetro di pellicola. */
      const mm = W / (38 * per + 2), strips = []; let y = 0;
      for (const row of chunks(n, per)) { strips.push({ x: 0, y, w: (38 * row.length + 2) * mm, h: 35 * mm, mm, first: row[0] }); row.forEach((i, k) => put(i, (2 + 38 * k) * mm, y + 5.5 * mm, 36 * mm, 24 * mm)); y += 35 * mm + Math.max(gap, 1.5 * mm); }
      return { cells, strips, H: y - Math.max(gap, 1.5 * mm) };
    }
    if (template === "column") { let y = 0; a.forEach((r, i) => { const h = W / r; put(i, 0, y, W, h); y += h + cap + gap; }); return { cells, H: y - gap }; }
    if (template === "lead" && n > 2) {
      // La prima a sinistra, le altre impilate a destra: le due altezze coincidono risolvendo un'equazione lineare.
      const rest = a.slice(1), m = rest.length, k = sum(rest.map(r => 1 / r)), extra = (m - 1) * (cap + gap), w = (W - gap - a[0] * extra) / (1 + a[0] * k), lead = W - gap - w; let y = 0;
      put(0, 0, 0, lead, lead / a[0]); rest.forEach((r, j) => { put(j + 1, lead + gap, y, w, w / r); y += w / r + cap + gap; }); return { cells, H: y - gap };
    }
    if (template === "banner" && n > 2) { // come sopra, ma con le altre in riga sotto la prima
      const rest = a.slice(1), h = (W - gap * (rest.length - 1)) / sum(rest); let x = 0; const y = W / a[0] + cap + gap; put(0, 0, 0, W, W / a[0]);
      rest.forEach((r, j) => { put(j + 1, x, y, r * h, h); x += r * h + gap; }); return { cells, H: y + h + cap };
    }
    let y = 0; const heights = [];
    for (const row of template === "grid" ? chunks(n, per) : [a.map((_, i) => i)]) {
      const ratios = row.map(i => a[i]); let h = (W - gap * (row.length - 1)) / sum(ratios);
      if (heights.length && row.length < per) h = Math.min(h, sum(heights) / heights.length); // l'ultima riga, se incompleta, non si gonfia
      let x = (W - sum(ratios) * h - gap * (row.length - 1)) / 2; row.forEach(i => { put(i, x, y, a[i] * h, h); x += a[i] * h + gap; }); heights.push(h); y += h + cap + gap;
    }
    return { cells, H: y - gap };
  }

  /* Caselle uguali, riempite ritagliando le foto. */
  function filled(template, W, H, n, gap, cap, per) {
    const cells = [], put = (i, x, y, w, h) => cells.push({ i, x, y, w, h: h - cap });
    if (template === "lead" && n > 1) {
      const m = n - 1, wide = W >= H, main = (wide ? W : H) * (m === 1 ? 0.5 : 0.64) - gap / 2, side = (wide ? W : H) - main - gap, part = ((wide ? H : W) - gap * (m - 1)) / m;
      if (wide) { put(0, 0, 0, main, H); for (let j = 0; j < m; j++) put(j + 1, main + gap, j * (part + gap), side, part); } else { put(0, 0, 0, W, main); for (let j = 0; j < m; j++) put(j + 1, j * (part + gap), main + gap, part, side); }
      return cells;
    }
    const cols = template === "column" ? 1 : template === "grid" ? per : n, rows = Math.ceil(n / cols), w = (W - gap * (cols - 1)) / cols, h = (H - gap * (rows - 1)) / rows;
    for (let i = 0; i < n; i++) put(i, (i % cols) * (w + gap), Math.floor(i / cols) * (h + gap), w, h);
    return cells;
  }

  /* Pagina completa. Margine, spazio, didascalie e piè di pagina sono
     percentuali del lato corto, o della larghezza del contenuto quando la
     pagina è su misura. Restituisce caselle in pixel della pagina. */
  function plan({ template, format = "free", landscape = false, aspects, margin = 6, gap = 3, caption = false, foot = false, fill = false, per = 0 }) {
    const n = aspects.length, page = sheet(format, landscape), S = page ? Math.min(page.W, page.H) : 1000, m = margin / 100 * S, base = foot ? 0.06 * S : 0, count = perRow(template, Math.max(1, n), per);
    let g = gap / 100 * S, cap = caption && template !== "contact" ? 0.036 * S : 0;
    // Con molte foto si riducono prima gli spazi e le didascalie: insieme non superano il 45 % della pagina.
    const across = { row: n, column: 1, lead: n - 1 }[template] || count, down = { row: 1, column: n, lead: n - 1 }[template] || Math.ceil(n / count), wide = page ? page.W - 2 * m : S, tall = page ? page.H - 2 * m - base : Infinity;
    g = Math.min(g, 0.45 * wide / Math.max(1, across - 1)); const taken = (g + cap) * down; if (taken > 0.45 * tall) { g *= 0.45 * tall / taken; cap *= 0.45 * tall / taken; }
    const cover = fill && template !== "contact";
    if (!n) { const s = page || { W: 2400, H: 1600, mm: null, dpi: 0 }; return { ...s, cells: [], strips: [], margin: m, foot: null }; }
    let W, H, cells, strips = [], mm = null, dpi = 0;
    if (!page) {
      const width = 1000; let content;
      if (cover) { const r = Math.exp(sum(aspects.map(Math.log)) / n), cols = template === "column" ? 1 : template === "grid" ? count : n, rows = template === "column" ? n : template === "grid" ? Math.ceil(n / count) : 1; // caselle con la proporzione media delle foto
        const h = template === "lead" && n > 1 ? Math.max(0.64 * width / r, (n - 1) * (0.16 * width / r + g + cap)) : ((width - g * (cols - 1)) / cols / r + cap) * rows + g * (rows - 1);
        content = { cells: filled(template, width, h, n, g, cap, count), H: h }; }
      else content = whole(template === "lead" && n > 4 ? "banner" : template, width, aspects, g, cap, count);
      const k = FORMATS.free.side / Math.max(width + 2 * m, content.H + 2 * m + base), box = c => ({ ...c, x: (c.x + m) * k, y: (c.y + m) * k, w: c.w * k, h: c.h * k });
      W = Math.round((width + 2 * m) * k); H = Math.round((content.H + 2 * m + base) * k); cells = content.cells.map(box); strips = (content.strips || []).map(s => ({ ...box(s), mm: s.mm * k }));
      return { W, H, mm, dpi, cells, strips, cap: cap * k, margin: m * k, foot: foot ? { x: m * k, y: H - m * k - base * k * 0.62, w: width * k, h: base * k * 0.62 } : null };
    }
    ({ W, H, mm, dpi } = page); const CW = W - 2 * m, CH = H - 2 * m - base;
    if (cover) cells = filled(template, CW, CH, n, g, cap, count).map(c => ({ ...c, x: c.x + m, y: c.y + m }));
    else {
      const fitted = kind => { let lo = 0, hi = CW; const at = w => whole(kind, w, aspects, g, cap, count); if (at(CW).H <= CH) lo = CW; else for (let i = 0; i < 46; i++) { const mid = (lo + hi) / 2; if (at(mid).H <= CH) lo = mid; else hi = mid; } const r = at(lo); return { ...r, W: lo, area: sum(r.cells.map(c => (c.w > 0 && c.h > 0 ? c.w * c.h : -1e9))) }; };
      let best = fitted(template); if (template === "lead") { const other = fitted("banner"); if (other.area > best.area) best = other; } // fra le due composizioni vince quella con le foto più grandi
      const dx = m + (CW - best.W) / 2, dy = m + (template === "contact" ? 0 : (CH - best.H) / 2), shift = c => ({ ...c, x: c.x + dx, y: c.y + dy }); cells = best.cells.map(shift); strips = (best.strips || []).map(shift);
    }
    return { W, H, mm, dpi, cells, strips, cap, margin: m, foot: foot ? { x: m, y: H - m - base * 0.62, w: CW, h: base * 0.62 } : null };
  }

  // Parte della foto da copiare nella casella: intera, oppure ritagliata attorno a (ox, oy).
  function window(w, h, cell, fill, ox = 0.5, oy = 0.5) {
    const k = fill ? Math.max(cell.w / w, cell.h / h) : Math.min(cell.w / w, cell.h / h);
    if (!fill) return { sx: 0, sy: 0, sw: w, sh: h, dx: cell.x + (cell.w - w * k) / 2, dy: cell.y + (cell.h - h * k) / 2, dw: w * k, dh: h * k };
    const sw = Math.min(w, cell.w / k), sh = Math.min(h, cell.h / k); return { sx: (w - sw) * ox, sy: (h - sh) * oy, sw, sh, dx: cell.x, dy: cell.y, dw: cell.w, dh: cell.h };
  }

  /* PDF di una pagina con una sola immagine JPEG, incorporata così com'è
     (filtro DCTDecode): nessuna ricompressione e misura fisica esatta. */
  function pdf(jpeg, W, H, mm, title = "") {
    const enc = new TextEncoder(), parts = [], offsets = []; let length = 0;
    const add = v => { const b = typeof v === "string" ? enc.encode(v) : v; parts.push(b); length += b.length; }, object = (n, ...body) => { offsets[n] = length; add(n + " 0 obj\n"); body.forEach(add); add("\nendobj\n"); };
    const [w, h] = (mm || [W / 300 * 25.4, H / 300 * 25.4]).map(v => +(v * 72 / 25.4).toFixed(3)), content = `q ${w} 0 0 ${h} 0 0 cm /Foto Do Q`;
    const text = s => "<FEFF" + [...s].flatMap(c => Array.from({ length: c.length }, (_, i) => c.charCodeAt(i).toString(16).padStart(4, "0"))).join("").toUpperCase() + ">"; // UTF-16: accenti compresi
    add("%PDF-1.4\n"); add(new Uint8Array([37, 226, 227, 207, 211, 10]));
    object(1, "<< /Type /Catalog /Pages 2 0 R >>"); object(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
    object(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Foto 5 0 R >> >> /Contents 4 0 R >>`);
    object(4, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    object(5, `<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, "\nendstream");
    object(6, `<< /Title ${text(title)} /Creator ${text("Camera Obscura")} >>`);
    const start = length; add("xref\n0 7\n0000000000 65535 f \n" + [1, 2, 3, 4, 5, 6].map(n => String(offsets[n]).padStart(10, "0") + " 00000 n \n").join("")); add(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${start}\n%%EOF\n`);
    const out = new Uint8Array(length); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
  }
  /* Scrive la densità di stampa nell'intestazione JFIF di un JPEG: i
     programmi di stampa propongono così la misura giusta. */
  function density(bytes, dpi) {
    if (dpi && bytes[2] === 0xff && bytes[3] === 0xe0 && String.fromCharCode(...bytes.subarray(6, 10)) === "JFIF") { bytes[13] = 1; bytes[14] = bytes[16] = dpi >> 8; bytes[15] = bytes[17] = dpi & 255; }
    return bytes;
  }

  return { TEMPLATES, FORMATS, MAX_AREA, sheet, plan, window, perRow, pdf, density };
})();

if (typeof module !== "undefined") module.exports = Pages;
