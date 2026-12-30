# Camera Obscura — documentazione tecnica

Versione 2.6.0. Questo documento descrive l’architettura, i modelli numerici dei trattamenti, i loro limiti di validità e il modo di estendere il catalogo.

## 1. Struttura

| File | Compito | Dipende dal browser |
| --- | --- | --- |
| `core.js` | Nucleo matematico: curve tonali, compilazione e applicazione delle pellicole, geometria di ritaglio e cornici, generatore casuale | no |
| `develop.js` | Sviluppo: esposizione, luci e ombre, curva, colore, mappe locali, regolazione automatica | no |
| `zones.js` | Zone e maschere: forme, pennello, colori simili, maniglie | no |
| `pages.js` | Impaginazione: disposizioni, formati, file PDF | no |
| `matter.js` | Superfici: rumore, acqua sul vetro, macchie, scaglie, setole, nuvole, fumo, pittura, sfocatura a disco | no |
| `looks.js` | Catalogo dei trattamenti, soli dati | no |
| `recipes.js` | Famiglie delle ricette casuali e ricette pronte | solo `crypto` per i semi |
| `frames.js` | Cornici: carta, istantanea, pellicola, bordo limato, firma | sì, tranne la geometria |
| `engine.js` | Motore su canvas 2D: sfocature, grana, aloni, effetti ottici, resa completa | sì |
| `app.js` | Interfaccia: stato, cronologia, pannelli, anteprima, esportazione, ricette personali | sì |
| `retouch.js` | Pannello Zone, maschere dei livelli, gesti sulla foto, soggetto | sì |
| `desk.js` | Tavolo d’impaginazione | sì |
| `demo.js` | Foto dimostrativa incorporata (funziona anche aprendo il file da disco) | — |
| `style.css`, `index.html` | Aspetto e struttura della pagina | — |
| `test/*.test.js` | Prove automatiche di nucleo, superfici, cornici, sviluppo, zone e impaginazione | no |

La separazione fra i moduli puri e quelli che usano il DOM segue la stessa disciplina degli altri progetti: la matematica si collauda senza schermo.

```
node test/core.test.js
node test/matter.test.js
node test/frames.test.js
node test/develop.test.js
node test/zones.test.js
node test/pages.test.js
```

Le sedici prove del nucleo verificano, fra l’altro, che una curva per punti crescenti resti crescente, che una pellicola neutra non alteri i pixel, che ogni voce del catalogo si compili, che le ricette citino solo trattamenti esistenti e che nessuna cornice superi il lato lungo richiesto. Le otto delle superfici controllano che lo stesso seme dia lo stesso disegno, che il disegno non dipenda dalla risoluzione e che una goccia capovolga la scena. Le cinque delle cornici controllano che il contorno resti vicino al rettangolo, che le perforazioni abbiano il passo giusto e che la foto non cambi proporzioni. Le quattordici dello sviluppo controllano che lo stato neutro restituisca la foto di partenza, che nessun comando inverta la scala dei grigi, che i comandi di colore non tingano i grigi, che +1 EV raddoppi la luce lineare e che una ricetta guasta torni neutra. Le dieci delle zone controllano che la trasformazione foto → ritaglio si inverta, che il pennello raggiunga la copertura dichiarata e che le maniglie seguano il dito; le dieci dell’impaginazione, che su 2160 combinazioni nessuna foto esca dalla pagina, si sovrapponga o si deformi.

I file sono script classici e non moduli ES: i moduli non si caricano da `file://`, e l’app deve aprirsi anche con un doppio clic.

## 2. La catena di sviluppo

```
sorgente → ritaglio → sviluppo «Luce» e «Colore» → zone → livelli (dal basso all’alto) → finitura «Pellicola» → cornice e firma
```

Anteprima ed esportazione chiamano la stessa funzione `Darkroom.render(img, stato, latoLungo)`. Cambia soltanto il lato lungo: 0 significa pixel nativi dell’area ritagliata. Tutte le grandezze geometriche degli effetti (raggi di sfocatura, dimensione della grana, margini delle cornici) sono espresse come frazione del lato dell’immagine, perciò il file esportato corrisponde all’anteprima.

L’anteprima è calcolata alla dimensione effettiva della foto sullo schermo, tenendo conto della densità dei pixel (fino a 2×) e dello zoom, con un massimo di 2600 px sul lato lungo. Durante il trascinamento di un cursore il lato lungo è limitato a 1100 px e scende fino a 520 px se il dispositivo non regge circa dieci fotogrammi al secondo; 260 ms dopo l’ultima bozza arriva la risoluzione piena. Lo sviluppo già calcolato si conserva, così i cursori dei livelli ripartono da un’immagine pronta. Il ritaglio della sorgente è conservato in memoria finché non cambia.

Tempi misurati in Chrome su una sorgente simulata di 6000 × 4000 px, con due livelli, grana, alonatura e cornice 35 mm: bozza 87 ms, anteprima a 1900 px 265 ms, esportazione a piena risoluzione 2,6 s (misure della 2.4; per le cornici attuali vedi la sezione 8). Sono valori indicativi: dipendono dal dispositivo.

## 3. Lo sviluppo

`Develop.run` esegue tutti i comandi di Luce e Colore in un solo passaggio in virgola mobile: i valori si arrotondano a 8 bit una volta sola, alla fine, con mezzo livello di rumore che evita i gradini nei cieli. Nelle formule x è il valore sRGB codificato in [0, 1], Y la luminanza e S(a; b; x) il raccordo cubico 3t² − 2t³ con t = (x − a)/(b − a) limitato fra 0 e 1. I comandi u vanno da −1 a +1.

**Esposizione e bilanciamento.** Agiscono sulla luce lineare: ogni canale è moltiplicato per 2^EV · g, con g i guadagni di temperatura e tinta, normalizzati a luminanza costante. Esempio: il livello 100 vale 0,127 in luce lineare; con +1 EV diventa 0,255, cioè il livello 138. I valori oltre il bianco non si tagliano: proseguono nella catena, dove Alte luci e Bianchi possono riportarli in scala, e solo alla fine una spalla esponenziale sopra 0,85 li comprime.

**Alte luci e Ombre.** Non lavorano sul singolo pixel ma sulla luminosità locale q, stimata con un filtro guidato (He, Sun, Tang): in ogni intorno di raggio 3,5 % del lato lungo, q = a·Y + b. Dove la zona è uniforme q è la media, dove c’è un contorno netto lo segue. Il pixel è poi moltiplicato per T(q)/q, con T(q) = q + 0,18 u [S(0,35; 0,9; q) + 3 max(0; q − 1)] per le luci negative. Il dettaglio, che sta nella differenza fra Y e q, resta intatto, e attorno ai contorni non compaiono aloni. Esempio: con Alte luci a −100 una zona a q = 0,8 scende a 0,636; una a 1,3, sovraesposta, rientra a 0,958.

**Bianchi e Neri** spostano gli estremi: x + 0,18 u S(0,45; 1; x) e x + 0,13 u [1 − S(0; 0,45; x)]. Esempio: Bianchi a −50 porta 255 a 232 e 200 a 185, e non tocca nulla sotto 0,45 (livello 115); Neri a +40 porta lo zero a 13.

**Chiarezza e Trama** amplificano o attenuano Y − q, con q calcolata su intorni ampi (3,5 %) o stretti (0,45 %). La chiarezza pesa di più i mezzitoni.

**Foschia.** Canale scuro (He, Sun, Tang): in una zona limpida almeno un canale è quasi nullo, nella foschia no. Se d è il canale scuro normalizzato e A il colore dell’aria, stimato dall’1,5 % di pixel più velati, il valore corretto è (C − A)/t + A con t = 1 − 0,6 u d. Ipotesi: foschia uniforme e scena non bianca. Su neve, carta o nebbia fitta il metodo scambia il bianco per foschia.

**Curva.** Stessa cubica monotona delle pellicole; fino a 16 punti per la curva generale e per ciascun canale.

**Miscelatore.** Otto tinte centrali: 0, 30, 58, 120, 180, 222, 275 e 322 gradi. Fra due famiglie vicine il passaggio è a coseno. La tinta ruota fino a ±32° a luminanza costante; la correzione di luminosità cresce con il croma, così i grigi restano fermi. I colori che uscirebbero dalla gamma perdono saturazione invece di essere tagliati su un canale, perché il taglio cambierebbe la tinta.

**Vividezza.** Per u > 0 la saturazione cresce di 1,3 u (1 − s)², con s la saturazione del pixel: i colori spenti guadagnano molto, quelli pieni quasi nulla. Fra 12° e 52°, dove cadono gli incarnati, l’effetto è ridotto al 45 %.

**Viraggio.** Tre pesi sulla luminanza: (1 − p)², 2,4 p(1 − p) e p², con p = Y^(2^−b) e b il bilanciamento.

**Nitidezza e rumore.** La nitidezza è una maschera di contrasto con raggio fra 0,03 % e 0,4 % del lato lungo; la soglia esclude le differenze minute, di solito rumore. La riduzione del rumore attenua le differenze piccole di luminosità, conserva quelle ampie e prende il colore da una copia più sfocata.

Le mappe locali si calcolano su una copia di 480 px di lato lungo, sempre la stessa in anteprima e in esportazione. Differenza media fra le due, su una sorgente simulata di 6000 × 4000 px: fra 1,8 e 2,5 livelli su 255, compreso l’effetto del ridimensionamento.

Tempi in Chrome, anteprima a 1100 px: comandi di tono 26 ms, luci e ombre 73 ms, tredici comandi attivi insieme 0,4 s. A piena risoluzione, 24 megapixel: da 1,7 a 4 s.

**Limiti.** La sorgente è un’immagine a 8 bit già sviluppata dalla fotocamera, non un RAW: ciò che nel file è bianco puro non contiene più dettaglio e nessun comando può recuperarlo. La linearizzazione usa la curva sRGB nominale, mentre le fotocamere applicano una resa propria: gli EV sono quindi esatti rispetto al file, approssimati rispetto alla scena.

## 4. Zone, maschere e soggetto

**Aggancio alla foto.** `Core.matrix` riunisce ritaglio, rotazione, raddrizzamento e specchio in una matrice affine che porta i pixel della foto in quelli del ritaglio. La stessa matrice disegna la foto e le maschere; la sua inversa traduce la posizione del dito in un punto della foto. Le forme sono memorizzate in frazioni della foto originale, quindi un nuovo ritaglio non le sposta rispetto al soggetto.

**Applicazione.** Per ogni zona il motore copia l’immagine già sviluppata, applica le regolazioni locali con lo stesso `develop.js`, ritaglia il risultato sulla maschera e lo sovrappone: C′ = (1 − m) C + m f(C), con m opacità della maschera. Le zone si applicano nell’ordine della lista; dove due si sovrappongono, la seconda lavora sul risultato della prima.

**Pennello.** Il bordo morbido nasce ripetendo lo stesso tracciato con larghezze decrescenti. Se t(i) è la copertura voluta al passo i, la composizione 1 − (1 − a)(1 − b) richiede l’opacità a(i) = [t(i) − t(i − 1)]/[1 − t(i − 1)]. Esempio con tre passi e t = 0,26; 0,74; 1: le opacità sono 0,26, 0,65 e 1. Un solo tracciato non si somma a sé stesso dove si incrocia; due pennellate distinte sì, come con un pennello vero.

**Solo colori simili.** I colori si confrontano in uno spazio opponente, con luminanza pesata 0,55 e crominanza 1,35. I riferimenti sono i colori prevalenti sotto le pennellate, lungo il lato pieno della sfumatura o al centro dell’ellisse; i campioni isolati si scartano. Il peso passa da 1 a 0 fra 0,6 T e 1,4 T, con T = 5 + 0,75 · tolleranza; un filtro guidato dalla foto toglie i puntini e riporta il bordo sui contorni. Limite: il criterio non riconosce gli oggetti. Una camicia azzurra davanti al cielo viene presa con il cielo; si corregge con *Cancella*.

**Risoluzione.** Le maschere si disegnano a 1000 px di lato lungo, sia in anteprima sia nel file. Su una sorgente simulata di 24 megapixel lo scarto medio fra i due è fra 0,1 e 0,6 livelli su 255. Un bordo netto risulta quindi largo circa 1/1000 del lato lungo.

**Soggetto e luce.** `state.aim` contiene i punti indicati a mano; quando mancano si usa la stima statistica. Il catalogo dichiara in `Looks.AIM` quali trattamenti usano un punto e quale.

Ricette: zone, maschere e punti indicati restano fuori, perché appartengono alla singola foto.

Tempi in Chrome, anteprima a 1200 px: una sfumatura 94 ms, sessanta pennellate 239 ms, quattro zone 0,56 s; a 24 megapixel da 1,9 a 8,5 s. Mentre si dipinge la bozza si riduce per restare a circa dieci fotogrammi al secondo.

## 5. Impaginazione

Una disposizione è una funzione della larghezza W: dati i rapporti a = w/h delle foto, restituisce le caselle e l’altezza H(W). H cresce con W, quindi la composizione più grande che entra nella pagina si trova per bisezione.

- **Affiancate**: stessa altezza h = (W − (n − 1) g)/Σa, con g lo spazio. Esempio: due foto 3:2 e 2:3 su 260 mm con g = 6 mm danno Σa = 2,167 e h = 117,2 mm.
- **Una e le altre**: detta w la larghezza della colonna, k = Σ1/a delle foto impilate ed e la somma degli spazi fra loro, le due altezze coincidono per w = (W − g − a₀ e)/(1 + a₀ k). Si prova anche la composizione con la prima in alto e le altre in riga, e si tiene quella con le foto più grandi.
- **Provini**: pellicola 35 mm in scala, fotogrammi 36 × 24 mm a passo 38 mm su strisce alte 35 mm.

Il PDF contiene una pagina con un solo JPEG (filtro DCTDecode), senza librerie: la `MediaBox` è in punti, 1 punto = 25,4/72 mm, quindi un A4 misura 595,276 × 841,890 punti. Nei JPEG la densità di stampa si scrive nell’intestazione JFIF, se presente. L’A3 è composto a 293 punti per pollice perché Safari su iPhone rifiuta i canvas oltre 16,7 milioni di pixel.

Le foto raccolte sono conservate come JPEG con lato lungo fino a 3600 px (qualità 95 %) e si decodificano una alla volta durante il salvataggio. Testi e strisce fanno parte dell’immagine: nel PDF non si possono selezionare.

## 6. Modello di una pellicola

Una pellicola può cominciare con regolazioni di sviluppo (campo `develop`), di solito il miscelatore: è così che le pellicole *Anni ’50* trattano ogni famiglia di colore per conto proprio. Poi ogni pellicola di `looks.js` è compilata da `Core.compile` in tre tabelle a 8 bit, una per canale, e applicata pixel per pixel da `Core.applyLook` in quest’ordine.

1. **Matrice** 3 × 3 facoltativa, per incrociare i canali (infrarosso a colori).
2. **Bianco e nero** con pesi `mono = [wR, wG, wB]`, oppure **saturazione** attorno alla luminanza Y = 0,2126 R + 0,7152 G + 0,0722 B (Rec. 709): C′ = Y + s (C − Y).
3. **Curve**: la curva generale e poi quella del canale, C″ = f_canale(f_generale(C′)).
4. **Rossi e azzurri** (facoltativi). `reds` dà ai pixel rossastri una saturazione propria, con peso m = (R − max(G, B)) / 70 limitato fra 0 e 1: il resto si spegne, i rossi restano accesi. `cool` sposta i soli azzurri, con peso (B − R) / 42 calcolato sui valori di partenza; gli stessi pixel non ricevono il viraggio del punto 5. Così un cielo pallido va verso il petrolio mentre un bianco neutro va verso il crema.
5. **Viraggio** di ombre e luci: ΔC = Δ_ombre (1 − t)² + Δ_luci t², con t la luminanza normalizzata dopo le curve.

### Curve tonali

Le curve sono definite per punti (x, y) in [0, 1] e interpolate con una cubica di Hermite monotona (metodo di Fritsch–Carlson). Ipotesi: ascisse strettamente crescenti. Se le ordinate sono crescenti, lo è anche la curva: non compaiono le oscillazioni di una spline naturale, che fra due punti vicini potrebbero invertire i toni. Dove serve una curva non monotona (solarizzazione) si passa una funzione al posto dei punti.

Esempio, *Negativo gentile*: punti (0; 0,035), (0,22; 0,21), (0,5; 0,52), (0,78; 0,80), (1; 0,965). Il nero di ingresso esce a 0,035 · 255 ≈ 9 e il bianco a 0,965 · 255 ≈ 246: il contrasto complessivo scende del 7 % e i neri restano sollevati, come su una stampa da negativo a basso contrasto.

### Limiti di validità

Le operazioni lavorano sui valori sRGB codificati (non lineari) a 8 bit per canale. È una scelta di semplicità e velocità: i risultati sono credibili all’occhio ma non sono una simulazione colorimetrica. In particolare la somma di luce di aloni e doppie esposizioni è approssimata con la fusione «screen», e le pellicole non derivano da misure densitometriche di emulsioni reali. L’infrarosso è una ricombinazione dei canali visibili: una fotocamera normale non registra la banda infrarossa.

## 7. Resa dell’emulsione

**Grana.** Una piastrella di rumore 512 × 512, generata dal seme, è ripetuta e fusa in «overlay». Con questa fusione lo scostamento è massimo ai mezzitoni e nullo sul nero e sul bianco puri, come sull’emulsione. Il rumore è la somma di due variabili uniformi (distribuzione triangolare). La piastrella è scalata di s = d · L / 1800, con L il lato lungo in pixel e d la dimensione relativa; una seconda ottava a 2,6 s aggiunge gli addensamenti. Esempio: con *Dimensione della grana* al 50 % si ha d = 0,6 + 0,5 · 2 = 1,6; su un file di 6000 px, s = 1,6 · 6000 / 1800 ≈ 5,3 px per granulo. Sotto s = 1 l’ampiezza è ridotta, perché i granuli più piccoli di un pixel si mediano. Se un livello in bianco e nero è acceso con intensità di almeno il 60 %, la grana finale diventa monocromatica.

**Grana densa.** Il modello precedente si annulla sul nero. In quattordici fotografie di riferimento, con lato lungo di 1437 px, la grana misurata nelle zone uniformi ha invece questa deviazione standard (mediana, in livelli su 255):

| Luminanza | 0–25 | 25–60 | 60–100 | 100–140 | 140–180 | 180–215 |
| --- | --- | --- | --- | --- | --- | --- |
| Misurata | 8,1 | 11,5 | 11,9 | 11,2 | 9,9 | 7,7 |
| Simulata | 7,7 | 11,8 | 12,3 | 11,6 | 10,3 | 8,2 |

`denseGrain` somma quindi alla luminosità un rumore quasi privo di colore, la cui ampiezza segue `Core.GRAIN_PROFILE`; i granuli sono ampi 1,35 px alla stessa risoluzione e scalano con l’immagine. Ipotesi: le fotografie erano JPEG, quindi i valori comprendono anche la compressione. I valori simulati sono stati misurati su campiture grigie con granuli di 1,5 px. Il cursore **Grana nelle ombre** del pannello Pellicola passa con continuità da un modello all’altro.

**Alonatura.** Si estraggono le alte luci sopra una soglia, pesate con il quadrato dell’eccedenza, si colorano di rosso-arancio, si sfocano con raggio 0,024 L e si sommano in «screen». Riproduce la luce che attraversa l’emulsione, rimbalza sul dorso e torna a impressionare lo strato sensibile al rosso.

**Diffusione.** Stesso procedimento senza colorazione e con raggio 0,03 L.

**Infiltrazioni, polvere, velo.** Da una a tre macchie radiali calde dai bordi; puntini, peli e righe verticali; chiazze ampie e leggere per il velo chimico delle pellicole scadute. Posizioni e dimensioni dipendono dal seme.

**Sfocatura.** Media mobile separabile ripetuta due volte, eseguita su una copia ridotta quando il raggio è ampio. Non usa `ctx.filter`, che Safari non offre.

### Effetti a disposizione variabile

Ogni effetto ha una disposizione di riferimento (seme fisso) e una casuale (seme del livello). *Variabilità* sposta ciascuna estrazione dalla prima verso la seconda; a zero l’effetto è sempre identico. Il seme è salvato nel livello, quindi anteprima, annullamento ed esportazione coincidono.

### Effetti di scena (famiglie Onirico e Anni ’50)

I trattamenti con `scene: true` avvengono davanti all’obiettivo. Aggiunti dai provini, entrano sotto il primo livello che non è di scena: se il mosso venisse dopo la pellicola, striscerebbe anche la grana.

- **Mosso** (`trail`): media di 2ⁿ copie lungo una traiettoria, ottenuta con n fusioni al 50 % in cui lo spostamento si dimezza ogni volta. Per una scia di 100 px bastano n = ⌈log₂(100 / 1,4)⌉ = 7 fusioni, invece di 128 copie. La traiettoria è rettilinea in *Inseguimento*, circolare in *Battito d’ali*. Oltre 3200 px di lato lungo la parte mossa si calcola su una copia ridotta.
- **Soggetto** (`focusPoint`): su una griglia di 36 × 36 si stima dove si concentrano contrasto e colore, con preferenza per il centro; la zona resta leggibile. Si calcola sulla foto non ancora sviluppata, così la composizione resta ferma mentre si regolano i toni. È una stima statistica, non un riconoscimento di persone o animali: può sbagliare.
- **Forme in primo piano**: sagome disegnate dal codice (`birdPath`, `plume`), tinte con il tono scuro della scena, mosse, sfocate e tenute lontane dal soggetto.
- **Specchio d’acqua**: ogni riga pesca dalla scena capovolta, con uno spostamento orizzontale che cresce verso chi guarda.
- **Vetrina appannata**: una copia sfocata e schiarita copre la scena; una maschera la toglie nelle gocce, nelle colature e nelle passate di quattro dita attorno al soggetto. Il vapore è tanto più chiaro quanto più luminosa è la scena.
- **Riflesso di vetrina**: la scena specchiata, ingrandita e sfocata si somma in «screen» dentro fasce verticali scurite, perché un vetro riflette in modo visibile soltanto dove dietro è buio.
- **Flare d’epoca** (`brightPoint`): la sorgente è la media pesata, su una griglia di 32 × 32, delle zone più luminose. Il punto scelto varia di meno dell’1 % fra 240 e 5000 px. Se la foto ha più luci di pari intensità, può cadere fra due di esse.

Tempi in Chrome su una sorgente simulata di 6000 × 4000 px, per singolo effetto: anteprima a 1100 px fra 3 e 260 ms, piena risoluzione fra 0,1 e 1,9 s.

### Vetro bagnato (famiglia Pioggia)

`matter.js` descrive il vetro con tre matrici: h, spessore dell’acqua; condensa opaca; bordo che prende luce. Il motore (`glass`) legge la scena, un poco sfocata, in un punto spostato secondo la pendenza dell’acqua:

(x′, y′) = (x, y) + b L (∂h/∂x, ∂h/∂y)

con L il lato lungo e b compreso fra 0,034 (condensa) e 0,075 (gocce). È l’approssimazione di una lente sottile: per angoli piccoli la deviazione è proporzionale alla pendenza. In una goccia h diminuisce verso il bordo; nella metà bassa ∂h/∂y è negativa, quindi si legge più in alto, e l’immagine risulta capovolta. Esempio: con b = 0,075 e pendenza −1, su un lato lungo di 2000 px il fondo della goccia mostra ciò che sta 150 px più su. Al bordo la pendenza reale tenderebbe all’infinito; qui è limitata a 1,8.

- **Gocce**: calotte ellittiche h ∝ (1 − d²)^0,8, con contorno perturbato da due armoniche.
- **Condensa fitta**: goccioline su un reticolo a passo 0,43 % o 0,66 % di L, con posizione e raggio casuali, presenti dove lo consente un campo lento; colature e passate le cancellano.
- **Tergicristallo**: rumore in coordinate polari attorno al perno della spazzola, allungato lungo l’arco dentro il settore pulito e lungo il raggio fuori.

Limiti: nessuna dispersione cromatica, nessuna riflessione interna; il chiaroscuro dei bordi è una scelta grafica, legata alla pendenza e ai toni estremi della scena.

### Superfici e aria (famiglie Lastra e Onirico)

Il rumore di base è a reticolo, con raccordo di quinto grado, sommato su più ottave di frequenza doppia e ampiezza circa dimezzata; ogni ottava è ruotata di 37°, così gli allineamenti del reticolo non si sommano.

- **Macchie**: soglia morbida su cinque ottave, più fitta verso i margini, con un orlo scuro dove l’acqua si è fermata.
- **Graffi**: schegge affusolate raccolte in ciuffi paralleli, tacche, righe lunghe, scaglie e bollicine; il centro ne riceve meno.
- **Trama di tela**: due coseni a passo L/205, alternati sopra e sotto cella per cella.
- **Pittura a olio**: filtro di Kuwahara a otto settori. Attorno a ogni punto si confrontano otto macchie e ciascuna pesa 1/(1 + 0,002 σ⁶), con σ² la varianza della luminosità: vincono quelle uniformi, quindi i contorni restano e le sfumature si raccolgono in campiture.
- **Piano basculante**: sfocatura a disco, di raggio crescente con la distanza da una retta che passa per il soggetto. La media si fa sui quadrati dei valori, vicini all’intensità luminosa: i punti chiari diventano dischi netti.
- **Nuvole e fumo**: rumore deformato da altro rumore; le nuvole si sommano alla scena in «screen», come una doppia esposizione.

Le matrici si calcolano a una risoluzione propria, fino a 2200 px di lato lungo, e si interpolano sulla foto; il disegno è espresso in frazioni di L. Si conservano in memoria, a 16 bit, fino a 90 MB: muovere un cursore non le rifà. Su una sorgente simulata di 6000 × 4000 px lo scarto medio fra anteprima e file, ridotti a 350 px, sta fra 0,6 e 2,2 livelli su 255; arriva a 4,5 dove il disegno è più fitto della griglia di confronto (tela, condensa). Tempi in Chrome senza accelerazione grafica, per singolo trattamento: anteprima a 1400 px fra 15 e 890 ms la prima volta, fra 15 e 790 ms le successive; piena risoluzione fra 0,1 e 6,4 s.

## 8. Ritaglio e cornici

Il raddrizzamento ruota l’immagine di un angolo α attorno al centro del ritaglio e la ingrandisce del fattore

k = cos α + sin α · max(w/h, h/w)

che è il minimo per cui il rettangolo ruotato copre ancora il riquadro w × h. Esempio: formato 3:2 e α = 5°, k = 0,9962 + 0,0872 · 1,5 ≈ 1,127: il campo inquadrato si riduce a 1/k ≈ 88,7 % per lato.

Le cornici ampliano l’immagine; il lato lungo scelto in esportazione le comprende. La pellicola è in scala con il formato reale: nel 35 mm il lato corto della foto vale 24 mm e la striscia 35 mm, quindi 5,5 mm di margine per parte, con fori di 1,98 × 2,79 mm a passo 4,75 mm; nel medio formato 56 mm su 61. Il piano d’appoggio aggiunge attorno all’oggetto una striscia pari al 3,4 % del lato corto. Esempio: ritaglio di 6000 × 4000 px, 1 mm = 4000 / 24 ≈ 166,7 px. In altezza 4000 + 2 · (917 + 136) = 6106 px; in lunghezza 6000 + 2 · 3,7 mm ≈ 7234 px, perché ai capi si vede l’inizio dei fotogrammi vicini.

### Cornici come oggetti (`frames.js`)

Una cornice è fatta di due strati, con la foto in mezzo: sotto il piano, l’ombra e l’oggetto; sopra il bordo della finestra, i difetti di sviluppo, i graffi. La foto resta dritta: storti di qualche decimo di grado sono i bordi dell’oggetto, così le coordinate di zone e soggetto non cambiano. `frameSeed` decide l’esemplare, `wear` quanto si notano i danni.

- **Contorno** (`outline`): quattro lati ondulati con due frequenze di rumore, angoli di raggio diverso, spostati fino allo 0,3 % del lato corto; la dentellatura aggiunge un profilo a denti irregolari.
- **Carta** (`stock`): grana, rilievo in luce radente (differenza fra due letture del rumore spostate di poco), disuniformità ampie, ingiallimento che decresce dai margini con legge esponenziale.
- **Sviluppo disuguale** (`chemistry`): la distanza dal margine a cui arriva la pasta dei reagenti è un rumore per lato; oltre quella linea resta la frangia chiara, sulla linea un orlo bruno.
- **Pellicola** (`strip`): si disegna distesa e poi si ruota. Fori e strappi si tolgono da entrambi gli strati, quindi mostrano il piano. Le scritte sono impresse con un alone e densità variabile. La foto sconfina di circa 1 mm nel bordo nero, sfocata e sommata in «screen», come fa la luce nell’emulsione.
- **Fotogrammi vicini**: strisce della stessa foto prese in un altro punto. L’app non conosce gli scatti precedenti: è una finzione dichiarata.

Limiti: nessuna simulazione di materiali reali, i parametri sono scelti a occhio; i codici sul bordo sono casuali e non identificano prodotti.

Gli strati si calcolano al massimo a 3000 px di lato lungo e si ingrandiscono nel file. I due più recenti restano in memoria. Tempi in Chrome senza accelerazione grafica, foto simulata di 6000 × 4000 px: prima anteprima a 1500 px fra 0,4 e 0,9 s, successive fra 4 e 20 ms; piena risoluzione fra 1,2 e 3,4 s. Scarto medio fra anteprima e file, ridotti a 400 px: fra 1,1 e 1,7 livelli su 255.

## 9. Disposizione della pagina

La finestra contiene una barra di 46 px, la foto e una sola colonna di strumenti con sette pannelli, uno visibile alla volta. `arrange()` in `app.js` decide dove mettere la colonna: calcola l’area che la foto avrebbe con gli strumenti a lato e in basso e sceglie la maggiore. Per una foto di rapporto a = larghezza/altezza in uno spazio w × h, la larghezza adattata è k = min(w, h · a) e l’area vale k² / a.

Esempio: finestra di 1512 × 860 px, foto 3:2, barra di 46 px, margini di 12 px. Con gli strumenti a lato (320 px) lo spazio è 1168 × 790 px, k = min(1168; 1185) = 1168 px e l’area è circa 909 000 px². Con gli strumenti in basso (232 px) lo spazio è 1488 × 558 px, k = 837 px e l’area è circa 467 000 px². Si sceglie il lato.

Quota di schermo occupata dalla foto 3:2, misurata in Chrome con gli strumenti aperti:

| Finestra | 2.0.0 | 2.1.0 | Solo foto |
| --- | --- | --- | --- |
| Mac, 1512 × 860 | 15 % | 70 % | 85 % |
| iPad orizzontale, 1180 × 820 | 18 % | 52 % | 96 % |
| iPad verticale, 820 × 1180 | 15 % | 44 % | 96 % |
| iPhone verticale, 390 × 760 | 27 % | 34 % | 77 % (foto girata) |

La scelta si rifà all’apertura di una foto e al cambio di finestra, mai durante il lavoro. In basso gli strumenti occupano solo l’altezza che la foto, a piena larghezza, lascia libera, con un minimo di 232 px.

**Cursore in mano.** Se a tutta finestra la foto guadagnerebbe almeno un terzo di area, durante il trascinamento gli strumenti si dissolvono e resta visibile solo il cursore, che non cambia posizione.

**Solo foto.** Usa lo schermo intero dove il browser lo consente (non su iPhone, dove resta a tutta finestra). Sugli schermi a tocco la foto è girata di 90° se l’area cresce di almeno il 30 %.

I fogli di stile e gli script sono richiamati con `?v=` seguito dalla versione: a ogni rilascio va aggiornato in `index.html`, altrimenti i browser possono usare per qualche minuto file vecchi insieme a quelli nuovi.

## 10. Aggiungere una pellicola

Basta una voce nell’elenco `FILM` di `looks.js`. Esempio di negativo freddo e poco saturo:

```js
{ id: "nordica", name: "Luce del nord", group: "Colore", strength: 85,
  note: "Negativo freddo, ombre azzurre",
  curve: [[0, .03], [.5, .5], [1, .97]],        // contrasto ridotto, neri sollevati
  b: [[0, .04], [.5, .53], [1, 1]],             // più blu nelle ombre e nei mezzitoni
  sat: .85, shadows: [-4, 0, 8], highs: [2, 2, -2],
  fx: { grain: .25, grainSize: 1.2, halation: .1 } }
```

`id` deve essere unico; `group` è una delle famiglie esistenti. Dopo la modifica conviene eseguire le prove della sezione 1, che controllano la nuova voce. Per usarla in una ricetta casuale si aggiunge una famiglia in `recipes.js`, nell’elenco `families`; per una ricetta pronta, una voce in `fixed` con intensità e seme.

Le superfici della lastra si richiamano dallo stesso campo `fx`: `stain` (con `stainTone`), `scrape` (con `scrapeDark`), `peel`, `weave`, `brush`, `oil`, `wash`. Il significato di ciascuna è in testa a `looks.js`.

## 11. Dati conservati nel browser

La chiave `camera-obscura` di `localStorage` contiene: scritta di bordo, firma, formato, risoluzione e qualità di esportazione, preferenza sull’ingrandimento durante la regolazione, banchi chiusi, misura del pennello, ultime scelte d’impaginazione, ricette personali. Le fotografie non vengono mai memorizzate. Le ricette importate da file sono ricostruite campo per campo: valori fuori intervallo o trattamenti sconosciuti vengono scartati. Le ricette salvate fino alla 2.2 si convertono all’avvio: l’esposizione, che allora moltiplicava i valori codificati, diventa in diaframmi con un fattore 2,2; la resa è simile, non identica.

## 12. Compatibilità

Servono canvas 2D con metodi di fusione (`overlay`, `screen`, `multiply`, `lighter`), `<dialog>` e `clip-path`: Chrome, Edge, Firefox e Safari recenti. Su iPad e iPhone la memoria dei canvas è limitata: se l’esportazione alla risoluzione nativa fallisce, l’app lo segnala e basta scegliere un lato lungo minore. L’immagine esportata è ridisegnata e non conserva i metadati EXIF.
