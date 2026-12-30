# Camera Obscura

Atelier fotografico di Biagio Raucci. Una camera oscura nel browser: si apre una fotografia, la si sviluppa come su pellicola e la si esporta. Tutti i calcoli avvengono sul dispositivo; nessuna immagine lascia il computer, il tablet o il telefono.

Versione 2.6.0 · [novità](CHANGELOG.md) · [documentazione tecnica](README-progetto.md)

## Avvio

Estrai l’archivio e apri `index.html` in un browser moderno. Per usarla dalla rete locale (per esempio dall’iPad) esegui nella cartella `python3 -m http.server 8000` e apri `http://localhost:8000`.

Non servono compilazione, librerie esterne, credenziali o un server applicativo.

## Una prima stampa

1. **Apri foto**, oppure trascina o incolla un’immagine sulla pagina.
2. Nel pannello **Provini** tocca un fotogramma: il trattamento diventa un livello e il provino viene cerchiato a matita rossa. Un secondo tocco lo spegne. Ogni provino mostra l’effetto sulla foto caricata; sotto i provini resta il cursore d’intensità dell’ultimo livello acceso.
3. In **Livelli** regoli intensità e ordine; la casella accende o spegne il livello senza perderne le regolazioni, il cestino lo elimina. Per gli effetti con parti casuali, **Variabilità** e **Nuova variante** cambiano la disposizione.
4. **Luce** e **Colore** sviluppano la foto (vedi sotto). **Pellicola** aggiunge la resa dell’emulsione a tutto lo sviluppo: grana, alonatura, diffusione, dissolvenza, infiltrazioni di luce, polvere, vignettatura, cornice e firma.
5. **Zone** ritocca solo una parte della foto; **Taglio** ritaglia, raddrizza, ruota e specchia.
6. **Solo foto** (tasto F) toglie ogni comando e riempie lo schermo. Sul telefono una foto orizzontale viene girata: basta ruotare il telefono. Doppio tocco o due dita per ingrandire un dettaglio.
7. **Confronto** affianca originale e sviluppo con un divisore da trascinare; tenendo premuto sulla foto ricompare l’originale.
8. **Esporta** salva in JPEG, PNG o WebP, alla risoluzione nativa del ritaglio o con un lato lungo a scelta.

La guida (pulsante **?**, oppure **Guida** nel pannello Livelli) elenca gesti e scorciatoie, e permette di disattivare l’ingrandimento della foto mentre si muove un cursore.

## Luce e colore

Il pannello **Luce** si apre con l’istogramma, il pulsante **Automatico** (una base di partenza prudente) e **Luci e neri persi** (tasto J), che segna in rosso le luci bruciate e in blu i neri chiusi, solo sullo schermo.

| Banco | Comandi |
| --- | --- |
| Tono | Esposizione (±3 EV a passi di 0,01), Contrasto, Alte luci, Ombre, Bianchi, Neri |
| Curva | Curva per punti, generale e dei canali rosso, verde e blu, con i valori di entrata e uscita da scrivere |
| Presenza | Trama, Chiarezza, Rimuovi foschia (verso sinistra la aggiunge) |
| Dettaglio | Nitidezza con raggio e soglia, Riduzione del rumore, Sfocatura |
| Bilanciamento | Temperatura, Tinta, contagocce per prendere il grigio dalla foto |
| Intensità | Vividezza, che risparmia colori già pieni e incarnati, e Saturazione |
| Miscelatore | Tinta, saturazione e luminosità di otto famiglie di colore; si può toccare il colore nella foto |
| Viraggio | Tinta e intensità separate per ombre, mezzitoni e luci, con bilanciamento |

**Alte luci e Ombre** recuperano le zone chiare e scure senza appiattirne il dettaglio; **Bianchi e Neri** spostano gli estremi della scala. Di solito si regolano prima gli estremi, poi le zone intermedie.

Ogni cursore ha tre gradi di finezza: la manopola; il nome, che trascinato la muove quattro volte più piano; il numero, che si può scrivere o spostare con le frecce (con Maiusc a passi di dieci). Doppio clic sul nome per azzerare.

## Zone, maschere e soggetto

Una **zona** è una parte della foto con regolazioni sue: esposizione, contrasto, luci, ombre, temperatura, tinta, saturazione, chiarezza, foschia, nitidezza e sfocatura. Serve a scurire un cielo, schiarire un volto, sfocare lo sfondo.

- **Pennello**: si dipinge sulla foto. Sullo schermo resta della stessa grandezza, quindi ingrandendo la foto diventa più fine.
- **Sfumatura**: effetto pieno a un estremo, nullo all’altro. Si trascinano gli estremi; trascinando sul vuoto se ne traccia una nuova.
- **Ellisse**: con bordo sfumato, inclinabile. *Inverti* la fa agire all’esterno.

Sfumature ed ellissi si completano a pennello, aggiungendo o cancellando. *Solo colori simili* limita la zona ai toni che stanno sotto il pennello, o sotto il lato pieno della sfumatura: il cielo si scurisce e i rami no. La *Tolleranza* decide quanto simili.

Le zone sono agganciate alla foto: se poi si ritaglia o si raddrizza, restano sul loro soggetto. Per spostarsi mentre si dipinge si usano due dita, oppure la barra spaziatrice con il mouse.

Ogni livello ha una **Maschera**, con gli stessi attrezzi: si dipinge dove il trattamento deve sparire, per esempio la condensa davanti a un volto.

Negli effetti che ruotano attorno a un punto (Vetrina appannata, Condensa fitta, Piano basculante, Flare d’epoca e altri diciotto) il pulsante a mirino permette di **indicare il soggetto** o la sorgente di luce; *Automatico* torna alla stima dell’app.

## Una pagina con più foto

**Pagina**, nella barra in alto o dentro *Esporta* sul telefono, compone più foto in un solo foglio.

1. Si aggiunge lo sviluppo attuale, si torna alla foto, se ne apre un’altra e si aggiunge anche quella. Dal dispositivo se ne possono prendere molte insieme.
2. Si sceglie la disposizione: affiancate (dittico, trittico), in colonna, una grande e le altre, griglia, foglio di provini su strisce 35 mm, dove le foto migliori si cerchiano a matita.
3. Si regolano formato, margini, fondo, didascalie, titolo e firma.
4. Si salva in **PDF** alla misura esatta di stampa, in JPEG o in PNG.

I formati di carta sono composti a 300 punti per pollice (A3 a 293). *Su misura delle foto* serve per il web: la pagina prende la forma del contenuto. La raccolta resta finché l’app è aperta, poi si svuota.

## I trattamenti

| Famiglia | Trattamenti |
| --- | --- |
| Colore | Negativo gentile, Pastello d’agosto, Invertibile satura, Tungsteno notturno, Cinema sbiadito, Istantanea, Sviluppo incrociato, Salto di sbianca, Scala rossa, Ambra e petrolio, Rosso urbano, Ora blu, Colore velato |
| Scadute | Scaduta nel 1998, Dimenticata in soffitta, Rullino ritrovato, Diapositiva virata, Rivelatore esausto |
| Anni ’50 | Invertibile ’52, Invertibile scaduta, Verde bottiglia, Ombrello rosso, Neve e mattoni, Insegna al neon, Vetrina appannata, Riflesso di vetrina, Spiraglio, Flare d’epoca, Nevicata |
| Pioggia | Gocce sul parabrezza, Condensa fitta, Tergicristallo, Fanali nella pioggia, Parabrezza d’inverno, Colore bagnato, Vetro fumé |
| Lastra | Lastra turchese, Lastra nel gelo, Cielo color tè, Cielo di brace, Muro rosso, Tela dorata, Ombrellone, Emulsione sollevata, Selciato bagnato, Rosa e inchiostro, Lastra graffiata, Macchie d’umidità, Trama di tela, Setole |
| B/N | Lastra lenta, Tirata a 3200, Ortocromatica, Infrarosso, Viraggio seppia, Viraggio al selenio, Cianotipia, Stampa lith, Carta baritata, Grana di strada, Silver Silence |
| Onirico | Cielo e piuma, Crepuscolo cipria, Laguna, Ultima luce, Inseguimento, Battito d’ali, Quinte sfocate, Canneto, Ombra in volo, Stormo, Velo rosso, Specchio d’acqua, Pulviscolo, Fumo, Nuvole di passaggio, Gabbiani, Nevischio |
| Astratto | Pittura a olio, Solarizzazione, Infrarosso a colori, Doppia esposizione, Foro stenopeico, Lente di plastica, Velo di diffusione, Frange cromatiche, Mosso pittorico |
| Materia | Piano basculante, Grana densa, Polvere e graffi, Vetro bagnato, Nebbia, Vetro appannato, Riflessi sovrapposti, Stampa materica, Fuoco selettivo |
| Luce | Infiltrazione di luce, Alone rosso, Luci calde, Flare ottico, Bokeh notturno, Luce caravaggesca, Controluce |
| ASCII | Stampa ASCII |

### La famiglia Anni ’50

Un omaggio alla prima fotografia di strada a colori, quella delle diapositive degli anni Quaranta e Cinquanta, spesso scadute, scattate dietro un vetro bagnato. Sei pellicole trattano ogni famiglia di colore per conto proprio: rossi pieni e gialli ocra, dominanti da rullo fuori data, città in grigio con un solo colore acceso. Cinque effetti avvengono davanti all’obiettivo: condensa e colature, riflessi, grandi piani scuri fuori fuoco, neve, un flare che parte dalla luce più forte della scena.

Un buon punto di partenza: *Vetrina appannata* con *Invertibile ’52*, *Spiraglio* con *Ombrello rosso*, *Nevicata* con *Neve e mattoni*, *Flare d’epoca* con *Invertibile scaduta*.

### Le famiglie Pioggia e Lastra

**Pioggia** guarda la scena attraverso un vetro bagnato. L’acqua è calcolata come una lente: nelle gocce la scena si capovolge, la condensa scompone le luci in migliaia di punti, il tergicristallo lascia strappi e un bordo netto. Quattro pellicole ne completano il colore.

**Lastra** lavora sul supporto: graffi a ciuffi, macchie d’umidità, bordi consumati, emulsione che si solleva, trama di tela, segni di pennello. Le ultime quattro voci danno la sola superficie, senza toccare i colori, e si possono aggiungere a qualsiasi sviluppo.

Un buon punto di partenza: *Condensa fitta* con *Fanali nella pioggia*, *Gocce sul parabrezza* con *Parabrezza d’inverno*, *Tergicristallo* con *Colore bagnato*, *Piano basculante* con *Lastra nel gelo*, *Fumo* con *Tela dorata*. Sono già pronte in **Ricette**.

### La famiglia Onirico

Quattro pellicole (azzurri petrolio, bianchi crema, rossi che restano accesi, grana viva anche nei neri) e tredici effetti che accadono davanti all’obiettivo: mossi, forme fuori fuoco in primo piano, ombre e uccelli in volo, luce rossa, acqua, fumo, nuvole, nevischio, pulviscolo. Gli effetti di scena si inseriscono da soli sotto le pellicole già accese, così la grana resta in superficie; l’ordine si può sempre cambiare in **Livelli**. L’app cerca da sé il soggetto e lo lascia leggibile: se sceglie male, **Nuova variante** cambia la disposizione.

Un buon punto di partenza: *Inseguimento* con *Cielo e piuma*, *Quinte sfocate* con *Ultima luce*, *Specchio d’acqua* con *Laguna*.

Le pellicole sono interpretazioni di famiglie di emulsioni e di processi, non riproduzioni misurate di prodotti commerciali.

## Ricette

La famiglia **Ricette**, nel pannello Provini, raccoglie le tue ricette, tre proposte estratte a caso fra trentotto famiglie e quindici **ricette pronte**, sempre uguali: Semaforo rosso, Parabrezza, Telone bagnato, Vetrina dipinta, Lampo dal finestrino, Passo sotto la pioggia, Ombrello a fiori, Rami e brace, Mollette al sole, Lungomare, Gabbiani e nevischio, Sotto l’ombrellone, Fumo d’oro, Il viaggiatore, Torre nel gelo. **Salva sviluppo** conserva livelli, luce e pellicola con un nome; la ricetta resta nel browser e si applica a qualsiasi foto. Le frecce accanto esportano e importano le ricette in un file `camera-obscura-ricette.json`, utile per portarle dal Mac all’iPad.

## Cornici e firma

In **Pellicola** si sceglie la cornice: margine bianco, portanegativi limato, striscia 35 mm, medio formato, istantanea. Non sono bordi disegnati sempre uguali ma oggetti, e ogni volta ne esce un esemplare diverso:

- **Istantanea**: cartoncino con la sua grana, serbatoio dei reagenti in basso, segni dei rulli, sviluppo che non arriva ai margini, angoli vissuti, impronte. Con il ritaglio 1:1 ha le proporzioni più vicine al vero.
- **Striscia 35 mm** e **Medio formato**: base scura, perforazioni, scritte di bordo impresse a luce, numeri e codice a barre, pezzi dei fotogrammi vicini, righe di trascinamento, qualche infiltrazione. A volte la striscia finisce con un taglio di forbici.
- **Margine bianco**: carta fotografica, a volte dentellata come negli anni Cinquanta.
- **Portanegativi limato**: bordo nero irregolare con i colpi di lima.

**Un’altra cornice** pesca un esemplare diverso dello stesso tipo. **Usura** va dall’oggetto appena uscito dalla scatola a quello dimenticato in un cassetto. **Piano d’appoggio** lo posa su un fondo chiaro o scuro, che si vede anche dai fori della pellicola; *Nessuno, a filo* rifila la cornice al bordo del file.

La scritta di bordo della pellicola è personalizzabile (in partenza `RAUCCI 400`); la firma, in corsivo, va sul margine della carta o nell’angolo dell’immagine. Scritta, firma e formato di esportazione preferito restano memorizzati.

## Pubblicazione su GitHub Pages

1. Su github.com crea un repository, per esempio `camera-obscura`.
2. Nella pagina del repository scegli **Add file → Upload files** e trascina nella finestra tutto il contenuto della cartella estratta, comprese le cartelle `fonts`, `icons` e `test`. Conferma con **Commit changes**.
3. Apri **Settings → Pages**, in **Build and deployment** scegli **Deploy from a branch**, ramo `main`, cartella **/ (root)**, poi **Save**.
4. Dopo un minuto l’app risponde all’indirizzo indicato nella stessa pagina. Su iPad o iPhone, da Safari, **Condividi → Aggiungi alla schermata Home** la installa come app.

I file che iniziano con un punto (`.nojekyll`, `.gitignore`) sono facoltativi: se il sistema li nasconde durante il trascinamento, l’app funziona comunque.

## Licenza

Codice con licenza MIT, © 2026 B. Raucci. I caratteri in `fonts/` sono distribuiti con licenza SIL Open Font License 1.1. La foto dimostrativa del bar è un’immagine originale generata per l’app.
