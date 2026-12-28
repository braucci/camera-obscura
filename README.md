# Camera Obscura

Atelier fotografico di Biagio Raucci. Una camera oscura nel browser: si apre una fotografia, la si sviluppa come su pellicola e la si esporta. Tutti i calcoli avvengono sul dispositivo; nessuna immagine lascia il computer, il tablet o il telefono.

Versione 2.2.0 · [novità](CHANGELOG.md) · [documentazione tecnica](README-progetto.md)

## Avvio

Estrai l’archivio e apri `index.html` in un browser moderno. Per usarla dalla rete locale (per esempio dall’iPad) esegui nella cartella `python3 -m http.server 8000` e apri `http://localhost:8000`.

Non servono compilazione, librerie esterne, credenziali o un server applicativo.

## Una prima stampa

1. **Apri foto**, oppure trascina o incolla un’immagine sulla pagina.
2. Nel pannello **Provini** tocca un fotogramma: il trattamento diventa un livello e il provino viene cerchiato a matita rossa. Un secondo tocco lo spegne. Ogni provino mostra l’effetto sulla foto caricata; sotto i provini resta il cursore d’intensità dell’ultimo livello acceso.
3. In **Livelli** regoli intensità e ordine; la casella accende o spegne il livello senza perderne le regolazioni, il cestino lo elimina. Per gli effetti con parti casuali, **Variabilità** e **Nuova variante** cambiano la disposizione.
4. **Luce** corregge esposizione, contrasto, colore. **Pellicola** aggiunge la resa dell’emulsione a tutto lo sviluppo: grana, alonatura, diffusione, dissolvenza, infiltrazioni di luce, polvere, vignettatura, cornice e firma.
5. **Formato** ritaglia, raddrizza, ruota e specchia.
6. **Solo foto** (tasto F) toglie ogni comando e riempie lo schermo. Sul telefono una foto orizzontale viene girata: basta ruotare il telefono. Doppio tocco o due dita per ingrandire un dettaglio.
7. **Confronto** affianca originale e sviluppo con un divisore da trascinare; tenendo premuto sulla foto ricompare l’originale.
8. **Esporta** salva in JPEG, PNG o WebP, alla risoluzione nativa del ritaglio o con un lato lungo a scelta.

La guida (pulsante **?**, oppure **Guida** nel pannello Livelli) elenca gesti e scorciatoie, e permette di disattivare l’ingrandimento della foto mentre si muove un cursore.

## I trattamenti

| Famiglia | Trattamenti |
| --- | --- |
| Colore | Negativo gentile, Pastello d’agosto, Invertibile satura, Tungsteno notturno, Cinema sbiadito, Istantanea, Sviluppo incrociato, Salto di sbianca, Scala rossa, Ambra e petrolio, Rosso urbano, Ora blu, Colore velato |
| Scadute | Scaduta nel 1998, Dimenticata in soffitta, Rullino ritrovato, Diapositiva virata, Rivelatore esausto |
| B/N | Lastra lenta, Tirata a 3200, Ortocromatica, Infrarosso, Viraggio seppia, Viraggio al selenio, Cianotipia, Stampa lith, Carta baritata, Grana di strada, Silver Silence |
| Onirico | Cielo e piuma, Crepuscolo cipria, Laguna, Ultima luce, Inseguimento, Battito d’ali, Quinte sfocate, Canneto, Ombra in volo, Stormo, Velo rosso, Specchio d’acqua |
| Astratto | Solarizzazione, Infrarosso a colori, Doppia esposizione, Foro stenopeico, Lente di plastica, Velo di diffusione, Frange cromatiche, Mosso pittorico |
| Materia | Grana densa, Polvere e graffi, Vetro bagnato, Nebbia, Vetro appannato, Riflessi sovrapposti, Stampa materica, Fuoco selettivo |
| Luce | Infiltrazione di luce, Alone rosso, Luci calde, Flare ottico, Bokeh notturno, Luce caravaggesca, Controluce |
| ASCII | Stampa ASCII |

### La famiglia Onirico

Quattro pellicole (azzurri petrolio, bianchi crema, rossi che restano accesi, grana viva anche nei neri) e otto effetti che accadono davanti all’obiettivo: mossi, forme fuori fuoco in primo piano, ombre e uccelli in volo, luce rossa, acqua. Gli effetti di scena si inseriscono da soli sotto le pellicole già accese, così la grana resta in superficie; l’ordine si può sempre cambiare in **Livelli**. L’app cerca da sé il soggetto e lo lascia leggibile: se sceglie male, **Nuova variante** cambia la disposizione.

Un buon punto di partenza: *Inseguimento* con *Cielo e piuma*, *Quinte sfocate* con *Ultima luce*, *Specchio d’acqua* con *Laguna*.

Le pellicole sono interpretazioni di famiglie di emulsioni e di processi, non riproduzioni misurate di prodotti commerciali.

## Ricette

La famiglia **Ricette**, nel pannello Provini, raccoglie le tue ricette e tre proposte estratte a caso fra trenta famiglie. **Salva sviluppo** conserva livelli, luce e pellicola con un nome; la ricetta resta nel browser e si applica a qualsiasi foto. Le frecce accanto esportano e importano le ricette in un file `camera-obscura-ricette.json`, utile per portarle dal Mac all’iPad.

## Cornici e firma

In **Pellicola** si sceglie la cornice: margine bianco, portanegativi limato, striscia 35 mm con perforazioni, medio formato, istantanea. Le cornici fotografiche portano una scritta di bordo personalizzabile (in partenza `RAUCCI 400`); la firma, in corsivo, va sul margine della carta o nell’angolo dell’immagine. Scritta, firma e formato di esportazione preferito restano memorizzati.

## Pubblicazione su GitHub Pages

1. Su github.com crea un repository, per esempio `camera-obscura`.
2. Nella pagina del repository scegli **Add file → Upload files** e trascina nella finestra tutto il contenuto della cartella estratta, comprese le cartelle `fonts`, `icons` e `test`. Conferma con **Commit changes**.
3. Apri **Settings → Pages**, in **Build and deployment** scegli **Deploy from a branch**, ramo `main`, cartella **/ (root)**, poi **Save**.
4. Dopo un minuto l’app risponde all’indirizzo indicato nella stessa pagina. Su iPad o iPhone, da Safari, **Condividi → Aggiungi alla schermata Home** la installa come app.

I file che iniziano con un punto (`.nojekyll`, `.gitignore`) sono facoltativi: se il sistema li nasconde durante il trascinamento, l’app funziona comunque.

## Licenza

Codice con licenza MIT, © 2026 B. Raucci. I caratteri in `fonts/` sono distribuiti con licenza SIL Open Font License 1.1. La foto dimostrativa del bar è un’immagine originale generata per l’app.
