"use strict";
/*
 * Camera Obscura — looks.js
 * Catalogo dei trattamenti. È un file di soli dati: per aggiungere una
 * pellicola basta una nuova riga in FILM, senza toccare il motore.
 *
 * Campi di una pellicola (tutti facoltativi tranne id, name, group):
 *   curve     curva generale, punti [x, y] in 0…1 (oppure una funzione)
 *   r, g, b   curve dei singoli canali, applicate dopo quella generale
 *   sat       saturazione (1 = invariata)
 *   reds      saturazione dei soli rossi, se diversa dal resto
 *   cool      spostamento [ΔR, ΔG, ΔB] riservato agli azzurri, che in cambio
 *             non ricevono il viraggio di ombre e luci
 *   mono      pesi [R, G, B] del bianco e nero (somma 1)
 *   matrix    matrice 3×3 per incrociare i canali, per righe
 *   develop   regolazioni di develop.js applicate prima delle curve; serve
 *             soprattutto il miscelatore, mix: { h, s, l } con otto valori
 *             (rossi, aranci, gialli, verdi, acqua, blu, viola, magenta)
 *   shadows   viraggio delle ombre  [ΔR, ΔG, ΔB] su scala 0…255
 *   highs     viraggio delle luci   [ΔR, ΔG, ΔB]
 *   fx        resa ottica e chimica: grain, grainSize, chroma, halation,
 *             bloom, soft, edgeBlur, fringe, mottle, mottleColor, leak,
 *             dust, vignette, detail, deep, deepSize (grana densa, viva
 *             anche nelle ombre)  (valori 0…1 circa)
 *   strength  intensità predefinita del livello, in percentuale
 *   scene     true se l'effetto avviene davanti all'obiettivo: il livello si
 *             inserisce sotto le pellicole, così la grana resta in superficie
 *   variable  true se l'effetto ha parti casuali governate da un seme
 */
const Looks = (() => {
  /* Trattamenti che ruotano attorno a un punto della foto: il soggetto da
     lasciare libero o la sorgente di luce. L'app permette di indicarlo. */
  const AIM = {
    focus: ["chase", "wingbeat", "wings", "reeds", "flight", "flock", "condensation", "shopwindow", "peephole", "snowfall", "focus"],
    bright: ["oldflare", "glow", "flare", "backlight"]
  };
  const GROUPS = ["Colore", "Scadute", "Anni ’50", "B/N", "Onirico", "Astratto", "Materia", "Luce", "ASCII"];

  /* Trattamenti della prima versione. «ref» è la posizione nel catalogo
     originale: fissa la disposizione di riferimento degli effetti casuali,
     che così restano identici a quelli già usati. */
  const LEGACY = [
    ["amber", "Ambra e petrolio", "Colore", 82, false, "tone", 0, "Luci ambrate, ombre petrolio"],
    ["red", "Rosso urbano", "Colore", 90, false, "tone", 5, "Isola i rossi, spegne il resto"],
    ["blue", "Ora blu", "Colore", 85, false, "tone", 8, "Dominante fredda del crepuscolo"],
    ["muted", "Colore velato", "Colore", 85, false, "tone", 15, "Colori trattenuti, neri sollevati"],
    ["silver", "Carta baritata", "B/N", 100, false, "tone", 1, "Bianco e nero pieno, da stampa"],
    ["street", "Grana di strada", "B/N", 100, true, "tone", 14, "Contrasto deciso e grana evidente"],
    ["moon", "Silver Silence", "B/N", 100, false, "tone", 10, "Mezzitoni aperti, microcontrasto"],
    ["rain", "Vetro bagnato", "Materia", 72, true, "optic", 2, "Gocce che rifrangono la scena"],
    ["mist", "Nebbia", "Materia", 62, true, "optic", 6, "Banchi di foschia fredda"],
    ["steam", "Vetro appannato", "Materia", 68, true, "optic", 11, "Condensa calda sul vetro"],
    ["echo", "Riflessi sovrapposti", "Materia", 62, true, "optic", 13, "Una seconda immagine traslata"],
    ["paper", "Stampa materica", "Materia", 80, true, "tone", 18, "Carta opaca, colore asciutto"],
    ["focus", "Fuoco selettivo", "Materia", 78, true, "optic", 19, "Un solo punto resta nitido"],
    ["sweep", "Mosso pittorico", "Astratto", 65, true, "optic", 16, "Scia del movimento intenzionale"],
    ["glow", "Luci calde", "Luce", 65, true, "optic", 4, "Aloni tungsteno diffusi"],
    ["flare", "Flare ottico", "Luce", 60, true, "optic", 7, "Riflessi interni dell'obiettivo"],
    ["bokeh", "Bokeh notturno", "Luce", 65, true, "optic", 9, "Dischi di luce sulle alte luci"],
    ["baroque", "Luce caravaggesca", "Luce", 80, false, "tone", 12, "Chiaroscuro caldo e profondo"],
    ["backlight", "Controluce", "Luce", 72, true, "optic", 17, "Sorgente ampia che invade il campo"],
    ["ascii", "Stampa ASCII", "ASCII", 100, false, "ascii", 3, "La foto riscritta in caratteri"]
  ].map(([id, name, group, strength, variable, kind, ref, note]) => ({ id, name, group, strength, variable, kind, ref, note }));

  const FILM = [
    /* ---------- Negativi e invertibili a colori ---------- */
    { id: "gentle", name: "Negativo gentile", group: "Colore", strength: 90, note: "Negativo da ritratto: contrasto basso, incarnati caldi",
      curve: [[0, .035], [.22, .21], [.5, .52], [.78, .8], [1, .965]], r: [[0, 0], [.5, .52], [1, 1]], b: [[0, .02], [.5, .48], [1, .97]],
      sat: .9, shadows: [-2, 3, 5], highs: [6, 3, -5], fx: { grain: .2, grainSize: 1.1, halation: .12, bloom: .12 } },
    { id: "pastel", name: "Pastello d’agosto", group: "Colore", strength: 88, note: "Negativo sovraesposto: aria, menta nelle ombre, luci crema",
      curve: [[0, .09], [.25, .36], [.5, .64], [.75, .85], [1, .985]], g: [[0, .01], [.5, .515], [1, 1]],
      sat: .78, shadows: [-4, 6, 8], highs: [8, 2, -6], fx: { grain: .17, grainSize: 1.1, bloom: .3, halation: .1 } },
    { id: "slide", name: "Invertibile satura", group: "Colore", strength: 85, note: "Diapositiva: neri profondi, colore pieno",
      curve: [[0, 0], [.12, .06], [.3, .24], [.5, .52], [.72, .8], [.9, .95], [1, 1]], b: [[0, 0], [.5, .52], [1, 1]],
      sat: 1.28, shadows: [-4, -2, 8], highs: [3, 0, -3], fx: { grain: .1, grainSize: .8, vignette: .12 } },
    { id: "tungsten", name: "Tungsteno notturno", group: "Colore", strength: 88, note: "Pellicola cinema per luce artificiale, con alone rosso sulle lampade",
      curve: [[0, .02], [.3, .27], [.6, .64], [1, .98]], r: [[0, 0], [.5, .44], [1, .94]], g: [[0, .01], [.5, .5], [1, .98]], b: [[0, .05], [.5, .56], [1, 1]],
      sat: .95, shadows: [-6, 4, 10], highs: [6, -2, -8], fx: { halation: .75, bloom: .25, grain: .3, grainSize: 1.3, chroma: .6 } },
    { id: "cinema", name: "Cinema sbiadito", group: "Colore", strength: 85, note: "Copia da proiezione consumata: ombre verde acqua, luci aranciate",
      curve: [[0, .07], [.25, .26], [.5, .5], [.75, .75], [1, .93]], sat: .8, shadows: [-10, 4, 10], highs: [12, 5, -10],
      fx: { grain: .28, grainSize: 1.3 } },
    { id: "instant", name: "Istantanea", group: "Colore", strength: 88, note: "Sviluppo immediato: luci crema, ombre ciano, nitidezza morbida",
      curve: [[0, .08], [.2, .2], [.5, .53], [.8, .84], [1, .95]], r: [[0, .02], [.5, .5], [1, .98]], g: [[0, .03], [.5, .52], [1, 1]], b: [[0, .07], [.5, .47], [1, .9]],
      sat: .82, shadows: [-8, 6, 6], highs: [8, 6, -10], fx: { soft: .22, bloom: .2, vignette: .2, grain: .12 } },
    { id: "cross", name: "Sviluppo incrociato", group: "Colore", strength: 80, note: "Invertibile in bagno da negativo: gialli acidi, ombre blu",
      curve: [[0, 0], [.25, .18], [.5, .5], [.75, .84], [1, 1]], r: [[0, 0], [.3, .2], [.6, .68], [1, 1]],
      g: [[0, 0], [.25, .24], [.5, .6], [.8, .92], [1, 1]], b: [[0, .12], [.5, .43], [1, .86]],
      sat: 1.2, highs: [6, 8, -10], fx: { grain: .3, grainSize: 1.3, vignette: .2 } },
    { id: "bleach", name: "Salto di sbianca", group: "Colore", strength: 85, note: "L'argento resta nell'emulsione: colore scarno, contrasto duro",
      curve: [[0, 0], [.2, .1], [.5, .5], [.8, .9], [1, 1]], sat: .45, shadows: [-2, 2, 4], fx: { grain: .4, grainSize: 1.2, chroma: .2 } },
    { id: "redscale", name: "Scala rossa", group: "Colore", strength: 90, note: "Pellicola esposta dal dorso: dal rosso cupo al giallo",
      mono: [.5, .4, .1], curve: [[0, 0], [.5, .47], [1, 1]], r: [[0, .04], [.35, .6], [.7, .9], [1, .98]],
      g: [[0, 0], [.4, .24], [.75, .58], [1, .84]], b: [[0, 0], [.6, .05], [1, .24]], fx: { grain: .35, grainSize: 1.4, halation: .2 } },

    /* ---------- Pellicole scadute o maltrattate ---------- */
    { id: "expired98", name: "Scaduta nel 1998", group: "Scadute", strength: 85, variable: true, note: "Ombre magenta, neri velati, grana grossa e colorata",
      curve: [[0, .1], [.25, .3], [.5, .52], [.75, .74], [1, .92]], r: [[0, .03], [.5, .53], [1, 1]], g: [[0, 0], [.5, .46], [1, .95]], b: [[0, .04], [.5, .52], [1, .94]],
      sat: .72, shadows: [10, -6, 10], highs: [8, 4, -8],
      fx: { grain: .55, grainSize: 1.7, chroma: .8, mottle: .5, mottleColor: "190,90,160", dust: .3, leak: .15 } },
    { id: "attic", name: "Dimenticata in soffitta", group: "Scadute", strength: 85, variable: true, note: "Il caldo ha ingiallito il supporto e velato l'emulsione",
      curve: [[0, .14], [.3, .36], [.6, .62], [1, .9]], r: [[0, .02], [.5, .5], [1, .98]], g: [[0, .04], [.5, .54], [1, 1]], b: [[0, 0], [.5, .4], [1, .8]],
      sat: .65, shadows: [4, 8, -6], highs: [10, 8, -12],
      fx: { grain: .6, grainSize: 1.9, chroma: .7, mottle: .7, mottleColor: "205,180,90", leak: .35, dust: .45, vignette: .2 } },
    { id: "found", name: "Rullino ritrovato", group: "Scadute", strength: 85, variable: true, note: "Decenni in un cassetto: colore quasi svanito, deriva verso il ciano",
      curve: [[0, .12], [.3, .33], [.6, .6], [1, .9]], r: [[0, 0], [.5, .44], [1, .92]], b: [[0, .08], [.5, .55], [1, 1]],
      sat: .55, shadows: [-8, 4, 12], highs: [-2, 4, 6],
      fx: { grain: .65, grainSize: 2, chroma: .5, mottle: .6, mottleColor: "110,170,190", dust: .6, bloom: .15 } },
    { id: "fadedslide", name: "Diapositiva virata", group: "Scadute", strength: 85, variable: true, note: "Il colorante ciano è svanito: tutto scivola verso il rosso",
      curve: [[0, .04], [.5, .5], [1, .94]], r: [[0, .1], [.5, .62], [1, 1]], g: [[0, .02], [.5, .47], [1, .93]], b: [[0, .05], [.5, .5], [1, .92]],
      sat: .8, fx: { grain: .25, dust: .5, vignette: .15, mottle: .25, mottleColor: "200,110,90" } },
    { id: "exhausted", name: "Rivelatore esausto", group: "Scadute", strength: 85, variable: true, note: "Bagno stanco: negativo sottile, toni fangosi e disuguali",
      curve: [[0, .16], [.5, .5], [1, .84]], sat: .5, shadows: [2, 6, -4], highs: [6, 4, -6],
      fx: { grain: .5, grainSize: 1.6, chroma: .4, mottle: .8, mottleColor: "150,150,110" } },

    /* ---------- Anni ’50: diapositive a colori, spesso scadute, dietro un vetro ---------- */
    { id: "reversal52", name: "Invertibile ’52", group: "Anni ’50", strength: 95, note: "Diapositiva d’epoca: rossi pieni, gialli ocra, blu densi, neri profondi",
      develop: { mix: { h: [2, -8, -30, -26, 22, -14, 0, 24], s: [34, 10, 4, -40, -20, 12, -10, 14], l: [-24, -8, -10, -26, -26, -34, -20, -12] } },
      curve: [[0, 0], [.12, .06], [.35, .3], [.62, .655], [.85, .885], [1, .965]], b: [[0, 0], [.5, .488], [1, .955]], shadows: [3, 0, 1], highs: [4, 2, -4],
      fx: { detail: .18, grain: .16, grainSize: .9, halation: .1 } },
    { id: "reversalold", name: "Invertibile scaduta", group: "Anni ’50", strength: 95, variable: true, note: "Rullo comprato fuori data: neri bruni, dominante magenta, rossi ancora vivi",
      develop: { mix: { h: [4, -6, -22, -40, -10, 18, 10, 14], s: [24, 0, -18, -58, -50, -34, -10, 10], l: [-14, 0, 0, -12, -8, -14, -8, 0] } },
      curve: [[0, .07], [.12, .115], [.32, .285], [.6, .605], [.85, .82], [1, .915]], g: [[0, 0], [.45, .418], [1, .965]], b: [[0, .012], [.5, .5], [1, .87]], shadows: [10, -1, 2], highs: [8, 3, -9],
      fx: { grain: .4, grainSize: 1.5, chroma: .7, mottle: .3, mottleColor: "196,116,112", bloom: .12, halation: .18, vignette: .18 } },
    { id: "bottlegreen", name: "Verde bottiglia", group: "Anni ’50", strength: 95, variable: true, note: "Emulsione passata: aria verde e gialla, rossi color mattone",
      develop: { mix: { h: [18, 6, -6, 10, -20, -46, -20, -30], s: [6, -14, -10, -24, -34, -48, -50, -20], l: [-16, -6, 0, -10, -10, -12, 0, 0] } },
      curve: [[0, .05], [.14, .11], [.36, .3], [.62, .6], [.86, .82], [1, .92]], r: [[0, 0], [.5, .472], [1, .985]], b: [[0, .01], [.5, .43], [1, .82]], shadows: [-7, 7, 2], highs: [3, 5, -6],
      fx: { grain: .38, grainSize: 1.4, chroma: .6, mottle: .3, mottleColor: "138,158,104", vignette: .22, bloom: .08 } },
    { id: "umbrella", name: "Ombrello rosso", group: "Anni ’50", strength: 95, note: "La città tace in grigio caldo; rossi e gialli restano a piena voce",
      develop: { mix: { h: [-2, -10, -16, 0, 0, 0, 0, 20], s: [42, -22, 26, -78, -70, -66, -70, 20], l: [-14, -4, 4, -14, -10, -20, -10, -6] } },
      curve: [[0, .022], [.18, .13], [.42, .37], [.7, .7], [1, .95]], shadows: [1, 1, 3], highs: [5, 2, -7], fx: { grain: .28, grainSize: 1.3, soft: .1, halation: .08, vignette: .12 } },
    { id: "bricksnow", name: "Neve e mattoni", group: "Anni ’50", strength: 95, note: "Grigi freddi e lattiginosi, soltanto i mattoni tengono il colore",
      develop: { high: -18, shadow: 14, mix: { h: [10, -6, -10, 0, 0, 8, 0, 10], s: [8, -20, -26, -70, -56, -48, -66, -20], l: [-16, -6, 6, 0, 6, -4, 0, 0] } },
      curve: [[0, .055], [.2, .19], [.48, .5], [.78, .83], [1, .97]], b: [[0, .015], [.5, .515], [1, 1]], shadows: [-4, 0, 6], highs: [-2, 0, 2], fx: { grain: .34, grainSize: 1.5, soft: .16, bloom: .16 } },
    { id: "neonsign", name: "Insegna al neon", group: "Anni ’50", strength: 95, note: "Notte di vetrine: saturazione piena, neri blu petrolio, aloni rossi",
      develop: { vibrance: 34, mix: { h: [0, -6, -10, 16, 8, -12, 0, 14], s: [30, 22, 22, 4, 14, 24, 6, 26], l: [-6, -2, 4, -16, -20, -28, -16, -4] } },
      curve: [[0, 0], [.15, .07], [.4, .345], [.68, .72], [.88, .92], [1, .98]], shadows: [-8, 2, 9], highs: [9, 3, -8], fx: { grain: .3, grainSize: 1.3, chroma: .7, halation: .55, bloom: .28, vignette: .2 } },
    { id: "condensation", name: "Vetrina appannata", group: "Anni ’50", strength: 100, variable: true, kind: "optic", scene: true, note: "Condensa sul vetro, colature d’acqua e una passata di mano sul soggetto" },
    { id: "shopwindow", name: "Riflesso di vetrina", group: "Anni ’50", strength: 90, variable: true, kind: "optic", scene: true, note: "La strada alle spalle si specchia nelle fasce scure del vetro" },
    { id: "peephole", name: "Spiraglio", group: "Anni ’50", strength: 100, variable: true, kind: "optic", scene: true, note: "Grandi piani scuri e sfocati: si guarda fra due assi o sotto una tenda" },
    { id: "oldflare", name: "Flare d’epoca", group: "Anni ’50", strength: 85, variable: true, kind: "optic", scene: true, note: "Lente non trattata: velo, raggi e anello iridato dalla luce più forte" },
    { id: "snowfall", name: "Nevicata", group: "Anni ’50", strength: 95, variable: true, kind: "optic", scene: true, note: "Fiocchi su tre piani, i più vicini larghi e fuori fuoco" },

    /* ---------- Bianco e nero ---------- */
    { id: "slow", name: "Lastra lenta", group: "B/N", strength: 100, note: "Bassa sensibilità: scala tonale lunga, grana impercettibile",
      mono: [.25, .6, .15], curve: [[0, 0], [.15, .11], [.5, .5], [.85, .89], [1, 1]], shadows: [0, 0, 2],
      fx: { detail: .5, grain: .12, grainSize: .7 } },
    { id: "pushed", name: "Tirata a 3200", group: "B/N", strength: 100, variable: true, note: "Sviluppo spinto: ombre chiuse, grana a ciottoli",
      mono: [.3, .55, .15], curve: [[0, 0], [.1, .03], [.28, .27], [.52, .68], [.8, .94], [1, 1]],
      fx: { grain: 1, grainSize: 2.2, vignette: .25, bloom: .1 } },
    { id: "ortho", name: "Ortocromatica", group: "B/N", strength: 100, note: "Cieca al rosso: labbra e mattoni scuri, cieli chiari",
      mono: [-.08, .6, .48], curve: [[0, 0], [.25, .2], [.5, .5], [.75, .82], [1, 1]], fx: { grain: .35, grainSize: 1.2, bloom: .15 } },
    { id: "infrared", name: "Infrarosso", group: "B/N", strength: 100, note: "Fogliame candido, cieli neri, alone lattiginoso",
      mono: [.3, 1.4, -.7], curve: [[0, 0], [.25, .16], [.5, .5], [.75, .86], [1, 1]], fx: { bloom: .6, grain: .55, grainSize: 1.6 } },
    { id: "sepia", name: "Viraggio seppia", group: "B/N", strength: 100, note: "Argento convertito in solfuro: bruni caldi",
      mono: [.3, .59, .11], curve: [[0, .02], [.5, .5], [1, .97]], r: [[0, .03], [.5, .56], [1, 1]], g: [[0, .02], [.5, .49], [1, .96]], b: [[0, 0], [.5, .38], [1, .84]],
      fx: { grain: .2 } },
    { id: "selenium", name: "Viraggio al selenio", group: "B/N", strength: 100, note: "Ombre melanzana, luci neutre, neri più densi",
      mono: [.3, .59, .11], curve: [[0, 0], [.25, .21], [.5, .5], [.75, .79], [1, 1]], shadows: [12, -3, 14], highs: [0, 0, -2], fx: { grain: .18 } },
    { id: "cyanotype", name: "Cianotipia", group: "B/N", strength: 100, note: "Stampa ai sali di ferro: blu di Prussia su carta",
      mono: [.3, .59, .11], r: [[0, .02], [.5, .2], [1, .9]], g: [[0, .1], [.5, .42], [1, .95]], b: [[0, .22], [.5, .62], [1, .98]], fx: { grain: .22, grainSize: 1.4 } },
    { id: "lith", name: "Stampa lith", group: "B/N", strength: 100, variable: true, note: "Sviluppo infettivo: neri duri, luci color pesca, grana aspra",
      mono: [.3, .59, .11], curve: [[0, 0], [.3, .06], [.45, .4], [.6, .66], [1, .94]], r: [[0, 0], [.5, .56], [1, 1]], g: [[0, 0], [.5, .5], [1, .93]], b: [[0, 0], [.5, .42], [1, .8]],
      fx: { grain: .8, grainSize: 1.8 } },

    /* ---------- Onirico: colore petrolio e crema, mosso, forme in primo piano ---------- */
    { id: "plume", name: "Cielo e piuma", group: "Onirico", strength: 92, note: "Azzurri che scivolano nel petrolio, bianchi color crema",
      matrix: [.86, .06, .06, .02, .96, .04, .02, .1, .88], curve: [[0, .012], [.25, .2], [.5, .46], [.78, .71], [1, .85]], sat: .95, reds: 1.25,
      shadows: [-5, 1, 4], highs: [15, 5, -25], cool: [-30, -3, 8], fx: { soft: .16, bloom: .1, deep: .95, dust: .08 } },
    { id: "powder", name: "Crepuscolo cipria", group: "Onirico", strength: 92, note: "Aria grigio malva, soltanto i rossi restano accesi",
      curve: [[0, .06], [.25, .22], [.5, .42], [.78, .6], [1, .73]], r: [[0, 0], [.5, .515], [1, 1]], b: [[0, .015], [.5, .5], [1, .98]], sat: .5, reds: 1.3,
      shadows: [6, -3, 3], highs: [10, 0, -4], cool: [-5, -1, 8], fx: { soft: .18, bloom: .08, deep: 1 } },
    { id: "lagoon", name: "Laguna", group: "Onirico", strength: 92, note: "Tutto affonda nel verde petrolio, i chiari diventano avorio",
      curve: [[0, .02], [.25, .16], [.5, .38], [.78, .6], [1, .74]], r: [[0, 0], [.4, .35], [1, 1]], sat: .55, reds: .95,
      shadows: [-14, 5, 9], highs: [10, 4, -20], cool: [-20, 3, 6], fx: { soft: .12, vignette: .22, deep: 1, deepSize: 1.1 } },
    { id: "lastlight", name: "Ultima luce", group: "Onirico", strength: 92, note: "Neri profondi, pelle d'ambra, cielo ciano sbiadito",
      curve: [[0, 0], [.2, .1], [.45, .35], [.7, .63], [1, .82]], r: [[0, 0], [.35, .385], [.7, .69], [1, .96]], b: [[0, 0], [.35, .3], [.7, .68], [1, 1]], sat: 1, reds: 1.2,
      shadows: [2, 0, -2], highs: [12, 4, -14], cool: [-20, 4, 4], fx: { soft: .1, halation: .14, vignette: .2, deep: .9 } },
    { id: "chase", name: "Inseguimento", group: "Onirico", strength: 100, variable: true, kind: "optic", scene: true, note: "La macchina segue il soggetto: lui resta leggibile, il mondo scorre" },
    { id: "wingbeat", name: "Battito d’ali", group: "Onirico", strength: 100, variable: true, kind: "optic", scene: true, note: "Mosso circolare: fermo nel perno, sempre più veloce verso i bordi" },
    { id: "wings", name: "Quinte sfocate", group: "Onirico", strength: 95, variable: true, kind: "optic", scene: true, note: "Grandi forme scure e fuori fuoco passano davanti all’obiettivo" },
    { id: "reeds", name: "Canneto", group: "Onirico", strength: 90, variable: true, kind: "optic", scene: true, note: "Steli sfocati in primo piano, come spiando fra le canne" },
    { id: "flight", name: "Ombra in volo", group: "Onirico", strength: 90, variable: true, kind: "optic", scene: true, note: "L’ombra petrolio di un grande uccello attraversa la scena" },
    { id: "flock", name: "Stormo", group: "Onirico", strength: 95, variable: true, kind: "optic", scene: true, note: "Uccelli mossi, neri, con un filo di luce arancio sul ventre" },
    { id: "redveil", name: "Velo rosso", group: "Onirico", strength: 85, variable: true, kind: "optic", scene: true, note: "Brace di luce rossa che sale da un angolo" },
    { id: "stillwater", name: "Specchio d’acqua", group: "Onirico", strength: 100, variable: true, kind: "optic", scene: true, note: "La parte bassa diventa acqua scura e riflette la scena" },

    /* ---------- Astratti e delicati ---------- */
    { id: "solar", name: "Solarizzazione", group: "Astratto", strength: 100, note: "Effetto Sabattier: le alte luci si invertono",
      mono: [.3, .59, .11], curve: x => Math.pow(x < .55 ? x / .55 : (1 - x) / .45 * .88, .9), fx: { grain: .25 } },
    { id: "aero", name: "Infrarosso a colori", group: "Astratto", strength: 90, note: "Falsi colori: il verde delle piante diventa rosso",
      matrix: [-.3, 1.9, -.6, .9, 0, .1, 0, .35, .65], curve: [[0, 0], [.25, .22], [.5, .5], [.75, .8], [1, 1]], sat: 1.2,
      fx: { bloom: .25, grain: .25, grainSize: 1.3 } },
    { id: "double", name: "Doppia esposizione", group: "Astratto", strength: 85, variable: true, kind: "optic", note: "Due scatti sullo stesso fotogramma" },
    { id: "pinhole", name: "Foro stenopeico", group: "Astratto", strength: 85, note: "Senza obiettivo: tutto morbido, tutto a fuoco, bordi bui",
      curve: [[0, .04], [.5, .5], [1, .95]], sat: .9, fx: { soft: .5, bloom: .3, vignette: .55, grain: .3, grainSize: 1.4 } },
    { id: "plastic", name: "Lente di plastica", group: "Astratto", strength: 85, variable: true, note: "Macchina giocattolo: centro nitido, bordi che si sfaldano",
      curve: [[0, 0], [.25, .2], [.5, .5], [.75, .82], [1, 1]], sat: 1.22, shadows: [-4, 2, 8],
      fx: { edgeBlur: .9, fringe: .7, vignette: .6, leak: .2, grain: .3, grainSize: 1.4 } },
    { id: "veil", name: "Velo di diffusione", group: "Astratto", strength: 80, note: "Filtro diffusore: le luci si allargano, i contorni respirano",
      curve: [[0, .03], [.5, .51], [1, .98]], fx: { soft: .3, bloom: .6 } },
    { id: "fringe", name: "Frange cromatiche", group: "Astratto", strength: 80, note: "Aberrazione laterale di un vecchio obiettivo", fx: { fringe: 1 } },

    /* ---------- Difetti di luce e di materia ---------- */
    { id: "leak", name: "Infiltrazione di luce", group: "Luce", strength: 75, variable: true, note: "Il dorso non tiene: lingue arancio dai bordi", fx: { leak: 1 } },
    { id: "halation", name: "Alone rosso", group: "Luce", strength: 80, note: "La luce attraversa l'emulsione e torna indietro arrossata", fx: { halation: 1 } },
    { id: "dense", name: "Grana densa", group: "Materia", strength: 90, note: "Granuli morbidi e visibili anche nei neri, su qualsiasi foto", fx: { deep: 1.15 } },
    { id: "dust", name: "Polvere e graffi", group: "Materia", strength: 80, variable: true, note: "Negativo mai spolverato, passato troppe volte nel proiettore", fx: { dust: 1 } }
  ].map(look => ({ strength: 100, variable: false, kind: "film", ...look }));

  /* Ordine di presentazione: prima le pellicole nuove, poi i trattamenti
     storici, dentro ciascuna famiglia. */
  const catalog = [...FILM, ...LEGACY].sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group));
  for (const point in AIM) for (const p of catalog) if (AIM[point].includes(p.id)) p.aim = point;
  const byId = Object.fromEntries(catalog.map(p => [p.id, p]));
  // Trattamenti che producono un'immagine monocromatica: la grana finale si adegua.
  const isMono = id => !!byId[id] && (!!byId[id].mono && byId[id].id !== "redscale" || ["silver", "street", "moon"].includes(id));

  return { GROUPS, AIM, catalog, byId, isMono };
})();

if (typeof module !== "undefined") module.exports = Looks;
