# Camera Obscura — documentazione tecnica

Versione 2.0.0. Questo documento descrive l’architettura, i modelli numerici dei trattamenti, i loro limiti di validità e il modo di estendere il catalogo.

## 1. Struttura

| File | Compito | Dipende dal browser |
| --- | --- | --- |
| `core.js` | Nucleo matematico: curve tonali, compilazione e applicazione delle pellicole, geometria di ritaglio e cornici, generatore casuale | no |
| `looks.js` | Catalogo dei trattamenti, soli dati | no |
| `recipes.js` | Famiglie delle ricette casuali | solo `crypto` per i semi |
| `engine.js` | Motore su canvas 2D: sfocature, grana, aloni, effetti ottici, cornici, resa completa | sì |
| `app.js` | Interfaccia: stato, cronologia, pannelli, anteprima, esportazione, ricette personali | sì |
| `demo.js` | Foto dimostrativa incorporata (funziona anche aprendo il file da disco) | — |
| `style.css`, `index.html` | Aspetto e struttura della pagina | — |
| `test/core.test.js` | Prove automatiche del nucleo | no |

La separazione fra `core.js` e `engine.js` segue la stessa disciplina degli altri progetti: il nucleo si collauda senza schermo.

```
node test/core.test.js
```

Le dodici prove verificano, fra l’altro, che una curva per punti crescenti resti crescente, che una pellicola neutra non alteri i pixel, che ogni voce del catalogo si compili, che le ricette citino solo trattamenti esistenti e che nessuna cornice superi il lato lungo richiesto.

I file sono script classici e non moduli ES: i moduli non si caricano da `file://`, e l’app deve aprirsi anche con un doppio clic.

## 2. La catena di sviluppo

```
sorgente → ritaglio → luce e colore → livelli (dal basso all’alto) → finitura «Pellicola» → cornice e firma
```

Anteprima ed esportazione chiamano la stessa funzione `Darkroom.render(img, stato, latoLungo)`. Cambia soltanto il lato lungo: 0 significa pixel nativi dell’area ritagliata. Tutte le grandezze geometriche degli effetti (raggi di sfocatura, dimensione della grana, margini delle cornici) sono espresse come frazione del lato dell’immagine, perciò il file esportato corrisponde all’anteprima.

Durante il trascinamento di un cursore l’anteprima è calcolata con lato lungo 1000 px; 260 ms dopo l’ultimo movimento viene ricalcolata alla risoluzione dello schermo. Il ritaglio della sorgente è conservato in memoria finché non cambia.

Tempi misurati in Chrome su una sorgente simulata di 6000 × 4000 px, con due livelli, grana, alonatura e cornice 35 mm: bozza 87 ms, anteprima a 1900 px 265 ms, esportazione a piena risoluzione (6466 × 5834 px) 2,6 s. Sono valori indicativi: dipendono dal dispositivo.

## 3. Modello di una pellicola

Ogni pellicola di `looks.js` è compilata da `Core.compile` in tre tabelle a 8 bit, una per canale, e applicata pixel per pixel da `Core.applyLook` in quest’ordine.

1. **Matrice** 3 × 3 facoltativa, per incrociare i canali (infrarosso a colori).
2. **Bianco e nero** con pesi `mono = [wR, wG, wB]`, oppure **saturazione** attorno alla luminanza Y = 0,2126 R + 0,7152 G + 0,0722 B (Rec. 709): C′ = Y + s (C − Y).
3. **Curve**: la curva generale e poi quella del canale, C″ = f_canale(f_generale(C′)).
4. **Viraggio** di ombre e luci: ΔC = Δ_ombre (1 − t)² + Δ_luci t², con t la luminanza normalizzata dopo le curve.

### Curve tonali

Le curve sono definite per punti (x, y) in [0, 1] e interpolate con una cubica di Hermite monotona (metodo di Fritsch–Carlson). Ipotesi: ascisse strettamente crescenti. Se le ordinate sono crescenti, lo è anche la curva: non compaiono le oscillazioni di una spline naturale, che fra due punti vicini potrebbero invertire i toni. Dove serve una curva non monotona (solarizzazione) si passa una funzione al posto dei punti.

Esempio, *Negativo gentile*: punti (0; 0,035), (0,22; 0,21), (0,5; 0,52), (0,78; 0,80), (1; 0,965). Il nero di ingresso esce a 0,035 · 255 ≈ 9 e il bianco a 0,965 · 255 ≈ 246: il contrasto complessivo scende del 7 % e i neri restano sollevati, come su una stampa da negativo a basso contrasto.

### Limiti di validità

Le operazioni lavorano sui valori sRGB codificati (non lineari) a 8 bit per canale. È una scelta di semplicità e velocità: i risultati sono credibili all’occhio ma non sono una simulazione colorimetrica. In particolare la somma di luce di aloni e doppie esposizioni è approssimata con la fusione «screen», e le pellicole non derivano da misure densitometriche di emulsioni reali. L’infrarosso è una ricombinazione dei canali visibili: una fotocamera normale non registra la banda infrarossa.

## 4. Resa dell’emulsione

**Grana.** Una piastrella di rumore 512 × 512, generata dal seme, è ripetuta e fusa in «overlay». Con questa fusione lo scostamento è massimo ai mezzitoni e nullo sul nero e sul bianco puri, come sull’emulsione. Il rumore è la somma di due variabili uniformi (distribuzione triangolare). La piastrella è scalata di s = d · L / 1800, con L il lato lungo in pixel e d la dimensione relativa; una seconda ottava a 2,6 s aggiunge gli addensamenti. Esempio: con *Dimensione della grana* al 50 % si ha d = 0,6 + 0,5 · 2 = 1,6; su un file di 6000 px, s = 1,6 · 6000 / 1800 ≈ 5,3 px per granulo. Sotto s = 1 l’ampiezza è ridotta, perché i granuli più piccoli di un pixel si mediano. Se un livello in bianco e nero è acceso con intensità di almeno il 60 %, la grana finale diventa monocromatica.

**Alonatura.** Si estraggono le alte luci sopra una soglia, pesate con il quadrato dell’eccedenza, si colorano di rosso-arancio, si sfocano con raggio 0,024 L e si sommano in «screen». Riproduce la luce che attraversa l’emulsione, rimbalza sul dorso e torna a impressionare lo strato sensibile al rosso.

**Diffusione.** Stesso procedimento senza colorazione e con raggio 0,03 L.

**Infiltrazioni, polvere, velo.** Da una a tre macchie radiali calde dai bordi; puntini, peli e righe verticali; chiazze ampie e leggere per il velo chimico delle pellicole scadute. Posizioni e dimensioni dipendono dal seme.

**Sfocatura.** Media mobile separabile ripetuta due volte, eseguita su una copia ridotta quando il raggio è ampio. Non usa `ctx.filter`, che Safari non offre.

### Effetti a disposizione variabile

Ogni effetto ha una disposizione di riferimento (seme fisso) e una casuale (seme del livello). *Variabilità* sposta ciascuna estrazione dalla prima verso la seconda; a zero l’effetto è sempre identico. Il seme è salvato nel livello, quindi anteprima, annullamento ed esportazione coincidono.

## 5. Ritaglio e cornici

Il raddrizzamento ruota l’immagine di un angolo α attorno al centro del ritaglio e la ingrandisce del fattore

k = cos α + sin α · max(w/h, h/w)

che è il minimo per cui il rettangolo ruotato copre ancora il riquadro w × h. Esempio: formato 3:2 e α = 5°, k = 0,9962 + 0,0872 · 1,5 ≈ 1,127: il campo inquadrato si riduce a 1/k ≈ 88,7 % per lato.

Le cornici ampliano l’immagine. La striscia 35 mm è in scala con il formato reale: il lato corto vale 24 mm, la pellicola 35 mm, quindi 5,5 mm di margine per parte con fori di 1,98 × 2,79 mm a passo 4,75 mm. Esempio: ritaglio di 6000 × 4000 px, 1 mm = 4000 / 24 ≈ 166,7 px, margine 917 px, stampa finale 6466 × 5834 px. Il lato lungo scelto in esportazione comprende la cornice.

## 6. Aggiungere una pellicola

Basta una voce nell’elenco `FILM` di `looks.js`. Esempio di negativo freddo e poco saturo:

```js
{ id: "nordica", name: "Luce del nord", group: "Colore", strength: 85,
  note: "Negativo freddo, ombre azzurre",
  curve: [[0, .03], [.5, .5], [1, .97]],        // contrasto ridotto, neri sollevati
  b: [[0, .04], [.5, .53], [1, 1]],             // più blu nelle ombre e nei mezzitoni
  sat: .85, shadows: [-4, 0, 8], highs: [2, 2, -2],
  fx: { grain: .25, grainSize: 1.2, halation: .1 } }
```

`id` deve essere unico; `group` è una delle famiglie esistenti. Dopo la modifica conviene eseguire `node test/core.test.js`, che controlla la nuova voce. Per usarla in una ricetta casuale si aggiunge una famiglia in `recipes.js`.

## 7. Dati conservati nel browser

La chiave `camera-obscura` di `localStorage` contiene: scritta di bordo, firma, formato, risoluzione e qualità di esportazione, ricette personali. Le fotografie non vengono mai memorizzate. Le ricette importate da file sono ricostruite campo per campo: valori fuori intervallo o trattamenti sconosciuti vengono scartati.

## 8. Compatibilità

Servono canvas 2D con metodi di fusione (`overlay`, `screen`, `multiply`, `lighter`), `<dialog>` e `clip-path`: Chrome, Edge, Firefox e Safari recenti. Su iPad e iPhone la memoria dei canvas è limitata: se l’esportazione alla risoluzione nativa fallisce, l’app lo segnala e basta scegliere un lato lungo minore. L’immagine esportata è ridisegnata e non conserva i metadati EXIF.
