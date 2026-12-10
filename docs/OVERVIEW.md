# Panoramica tecnica — XMap Studio

Stack, architettura, formato e note di implementazione in sintesi. Il dettaglio
è negli altri documenti di questa cartella (vedi [`README.md`](README.md)).

XMap Studio è un'app di mappe mentali libera e open source: l'obiettivo sono
mappe belle, accurate e affidabili create nell'app. Usa il formato `.xmind` per
restare compatibile con XMind, ma la compatibilità è un mezzo e non l'obiettivo:
non si insegue la feature parity (vedi [`AGENTS.md`](../AGENTS.md) §"Visione").

## 1. Stack

| Livello | Scelta | Perché |
|---|---|---|
| Kernel | **TypeScript** (`@xmap/core`) | ZIP/JSON sicuri, round-trip lossless, testabile headless |
| UI | **React 19 + Vite + Tailwind** (`@xmap/web`) | componente riusabile web/desktop, design system in `@xmap/ui-kit` |
| Desktop | **Electron** (`@xmap/desktop`) | ornate system, CSD GNOME, dialogo file nativi, IPC atomico |
| Rasterizzazione | **@resvg/resvg-js** (Node) / Canvas (browser) | SVG → PNG, nessun binario esterno |
| Rendering LaTeX | **MathJax 4** (`@mathjax/src`, font New Computer Modern) dentro `@xmap/core` | l'equazione è salvata come LaTeX + PNG secondo lo schema XMind: XMind la apre e la modifica, ma il PNG può differire un po' da quello di XMind (che usa MathJax 3) |

Prerequisiti: **Node ≥ 20** e **pnpm**. Il pacchetto core non dipende dalla UI
(regola storica mantenuta: backend testabile senza display).

Stack monorepo:

```
xmap-studio/
├── apps/web/          # UI React (Vite) — gira anche da sola nel browser
├── apps/desktop/      # Electron: finestra nativa + dialogo file + scrittura atomica
├── packages/core/     # modello, archive, salvataggio, renderer LaTeX, export/import, task
└── packages/ui-kit/   # design system (Button, Menu, Modal, Toast, tema)
```

---

## 2. Architettura

```
packages/core/src/
  model/         # struct Topic/Sheet con campi extra preservati (round-trip)
  archive/       # lettura/scrittura ZIP + atomic write + backup nascosti
  safety/        # validazione, manifest, rilevamento XMind aperto
  latex/         # MathJax 4 (SVG) + rasterizzazione PNG
  layout/        # tidy tree puro per la vista mappa
  markers/       # catalogo marker di XMind
  task/          # extension org.xmind.ui.task (solo chiavi scalari)
  exporters/     # Markdown, OPML, outliner, import
  review/        # percorso della modalità Ripasso su tutti i fogli (puro)
  state/         # workbook aperto, undo/redo, DTO verso la UI
  controller.ts  # API unica verso la UI
apps/web/src/
  components/    # MapView (+ map/: editor, menu contestuale), toolbar/ (barra flottante), latex/ (editor formule), review/ (Ripasso), modali
  adapters/      # dialogo file web / Electron
apps/desktop/src # main (finestra, IPC, scrittura atomica) + preload
```

Il componente `AppController` resta l'unico punto di accesso ai dati: la UI non
conosce il formato se non tramite i DTO (`WorkbookDto`, `TopicView`). Questo
mantiene la logica testabile senza display (i test in `packages/core/tests`).

### Flusso dati

```
open(bytes)
  → readArchive               (tutte le entry, risorse separate)
  → Sheet[]                   (campi noti tipizzati + campi sconosciuti preservati)
  → OpenWorkbook              (cronologia undo/redo, manifest)

apply(topicId, latex)
  → renderLatexToSvgAsync     (MathJax 4 → SVG + dimensioni + errori)
  → svgToPng                  (@resvg/resvg-js / Canvas, 3×)
  → sha256(png) → resources/<sha>.png
  → aggiorna extensions[] + image{} annidato, titolo
  → pushHistory()             (snapshot per undo/redo; nulla tocca il disco)

preview(latex)
  → renderLatexToSvg          (SVG mostrato nell'editor LaTeX, debounce 220 ms)

save()
  → xmindProcesses            (blocca se XMind è aperto)
  → prepareArchiveBytes       (content.json + manifest + thumbnail rimossa)
  → validateArchiveBytes      (in memoria, PRIMA di scrivere)
  → scrittura atomica         (desktop: IPC su fs; web: File System Access)
  → markSaved(path, hash)
```

L'anteprima della formula è **debounced** (~220 ms). Chiudendo la finestra con
modifiche non salvate l'app chiede se salvare, scartare o annullare.

---

## 3. Formato `.xmind` (verificato su XMind 26.03.04129)

`content.json` viene letto come `Sheet[]`; ogni interfaccia cattura i campi ignoti:

```ts
interface Topic {
  id?: string; title?: string;
  image?: Image; extensions?: Extension[];
  children?: Children;
  [key: string]: unknown;   // ← obbligatorio: campi sconosciuti preservati
}
```

Un topic con equazione, su disco:

```json
{
  "id": "…",
  "title": "",
  "image": {
    "src": "xap:resources/<sha256>.png",
    "width": 246, "height": 20,
    "isMathJaxImage": true
  },
  "extensions": [
    { "provider": "org.xmind.ui.mathJax",
      "content": { "content": "A \\cup B = B \\iff A \\subseteq B" } }
  ]
}
```

Regole rispettate (ognuna è una trappola già incontrata):

1. `image` è un **oggetto annidato**, non `imageSource`/`imageIsMathJaxImage` flat.
2. `extensions` è un **array** di `{provider, content}`.
3. provider esatto: `org.xmind.ui.mathJax`.
4. il riferimento usa `xap:resources/…`, la entry nello ZIP è `resources/…`.
5. la PNG è **registrata in `manifest.json` → `file-entries`**.
6. `title: ""` nasconde la vista testo (equazione centrata da sola).
7. `titleUnedited` rimosso quando si scrive un titolo/equazione.
8. nessun clamp 200×200 sulle equazioni.
9. `em = 1.25 × fontSizePx` (default 23.33px = 1.25 × 14pt).
10. nome file = **SHA-256 dei byte del PNG**.
11. `Thumbnails/thumbnail.png` rimossa (e la sua entry dal manifest) → rigenerata da XMind.
12. `content.xml`, `metadata.json`, `revisionId` non vengono toccati.

---

## 4. Requisiti di robustezza

- **Round-trip preservation** — test che serializza senza modifiche e confronta i
  JSON: i campi sconosciuti restano intatti.
- **Scrittura atomica** — temp nella stessa directory → `fsync` → **backup datato**
  in una cartella nascosta (`.xmap-studio/backups/`, ultimi 5 per file)
  → `rename()` → `fsync` della directory.
- **XMind aperto** — rilevato via `/proc`; il salvataggio è **bloccato** (non un
  semplice avviso), con possibilità esplicita di forzare.
- **Conflitti** — hash del file confrontato con quello d'apertura (utile con
  Nextcloud): avviso e forzatura consapevole.
- **Validazione** — lo ZIP viene riaperto in memoria e controllato prima di
  sovrascrivere: CRC di ogni entry, JSON validi, ogni `xap:resources/X` esiste e
  è nel manifest, ogni `resources/*` è registrata. Se fallisce, il file originale
  non viene toccato.
- **Errori LaTeX** — mostrati in modo leggibile (MathJax riporta
  `data-mjx-error`), mai un crash.
- **Undo/Redo** di sessione.
- **Multi-formula**: "Applica" modifica solo in memoria; puoi applicare più
  equazioni prima di salvare (esiste anche `apply_batch`).

---

## 5. Build e avvio

```bash
pnpm install
pnpm dev:web        # UI nel browser su http://localhost:3000
pnpm dev:desktop    # app Electron (richiede la build web)
pnpm build          # build di core + ui-kit + web + desktop
pnpm test           # test core, round-trip e regressioni
```

`pnpm build` compila nell'ordine corretto: `@xmap/core` e `@xmap/ui-kit`
(typescript), poi `@xmap/web` (Vite) e `@xmap/desktop` (Electron).

Per aprire i `.xmind` dal file manager con la versione desktop, associa il MIME
`application/xmind` all'eseguibile prodotto dal pacchetto Electron.

### Scorciatoie

`Ctrl+O` apri · `Ctrl+S` salva · `Ctrl+Shift+S` salva con nome · `Ctrl+Z` annulla ·
`Ctrl+Shift+Z`/`Ctrl+Y` ripeti · `Ctrl+Shift+N` aggiungi
sotto-blocco · `Ctrl+P` stampa / PDF · `Ctrl+,` impostazioni · `F5` ripasso.

Sulla mappa: `Tab` nuovo sotto-blocco · `Invio` nuovo blocco fratello
(`Maiusc+Invio` prima) · `F2`, `Spazio` o doppio clic per modificare il testo nel
blocco (o inizia a scrivere) · `Canc` elimina (si annulla con `Ctrl+Z`) · frecce per
spostarsi · `Ctrl+B`/`Ctrl+I`/`Ctrl+U` grassetto, corsivo, sottolineato (sulla selezione
se stai scrivendo nel blocco) · `Ctrl+Maiusc+L` editor della formula · `Esc` deseleziona.
La barra flottante sul blocco compare solo su touch. I blocchi liberi si trascinano dove vuoi.
Clic destro (o pressione lunga su touch) sullo sfondo crea nel punto scelto un **blocco libero** o
un'**immagine libera**; un'immagine trascinata da file sullo sfondo vuoto diventa anch'essa
un'immagine libera. Si collegano agli altri blocchi con **Collega con freccia…** (relazioni).
Nel file sono blocchi `detached` della radice con `position`, come in XMind.
Su touch un blocco si sposta solo se è già selezionato (tocco breve, poi trascina); trascinando un blocco non selezionato si sposta la mappa.
Selezione multipla: `Maiusc`/`Ctrl`+clic aggiunge o toglie un blocco; `Maiusc`+trascina sullo
sfondo disegna un'area che aggiunge i blocchi che tocca. Il pulsante **Seleziona più blocchi** (primo
della barra flottante) attiva la modalità selezione: clic o tap alternano un blocco e trascinando
sullo sfondo si seleziona un'area, come in un file manager (su touch la mappa si sposta con due dita).
**Copia** e **Taglia** (`Ctrl+C`/`Ctrl+X` o menu contestuale) agiscono su tutta la selezione:
ogni blocco viaggia con il suo sottoalbero (un blocco già dentro un altro selezionato non si
duplica), insieme alle relazioni tra i blocchi copiati. **Incolla** li inserisce tutti come
sotto-blocchi del blocco scelto, nell'ordine della mappa, in un solo passo di undo.

Nell'albero a sinistra puoi **cercare**, filtrare per tipo (**Testo/Formule/
Immagini**) e **trascinare un blocco** su un altro: rilasciando al centro diventa
un sotto-blocco, sui bordi superiore/inferiore si riordina tra i fratelli.

La barra flottante (in alto al centro; trascinandola da un punto qualsiasi si aggancia
alla posizione più vicina tra alto, basso, lato sinistro e lato destro, dove diventa
verticale; durante il trascinamento sagome tratteggiate blu mostrano le quattro posizioni,
con evidenziata quella di arrivo; la scelta è ricordata; fissa in basso sugli schermi stretti) raccoglie l'editing del blocco
selezionato: grassetto (gli altri stili e il colore del testo in un sottomenu), colore
del ramo con i pallini sempre visibili, formula LaTeX, note, frecce e struttura
(relazioni, cornici, sommari), link e il pannello marker ed etichette (marker per
categoria in una griglia, con ricerca).
La formula si scrive in un editor al centro dello schermo con anteprima dal vivo,
suggerimenti dei comandi e tavolozza di simboli. Il menu **⋮** in alto raccoglie
**Esporta…** (`Ctrl+Maiusc+E`), stampa, import Markdown/OPML, allega
file, unisci mappa, estrai ramo e informazioni.

**Ripasso** (`F5` o menu **⋮**, `components/review/`): percorre **tutto il file**, foglio dopo
foglio, un blocco alla volta in ordine di lettura (blocco, poi i suoi figli; dopo l'albero
principale i blocchi liberi). La mappa resta intera: il riflettore tiene in luce il blocco
corrente, i suoi figli e la catena fino alla radice e attenua il resto, la camera inquadra il
passo, la radice di ogni foglio mostra il foglio intero. Briciole in alto, indice per fogli a
sinistra (foglio dal basso sul telefono), avanzamento in basso. Due modi (`P`): *Presenta*
mostra tutto, anche i rami chiusi nel file; *Mettiti alla prova* mostra i figli come segnaposto
«?» finché non li scopri (`Spazio`), poi segni *Lo sapevo* (`1`) o *Da ripassare* (`2`); a fine
file un riepilogo elenca i blocchi da ripassare. Tasti: `→`/`←` (anche `PagGiù`/`PagSu`) passo
successivo e precedente, `↑`/`↓` fratello, `Maiusc+→`/`Maiusc+←` foglio, `Home` inizio del
foglio, `Esc` esce sul blocco raggiunto. Sola lettura: il file non cambia, i segni valgono per
la sessione. Il percorso è in `packages/core/src/review/` (`buildReviewPath`, `reviewCollapsed`).

**Esporta** (`ExportModal`): un'unica finestra con il formato a sinistra e le opzioni a destra.
*XMind* (salva con nome; `Ctrl+Maiusc+S` resta valido), *Markdown*, *OPML* e *Testo* (con la scelta di cosa
esportare: tutti i fogli, il foglio attivo o il ramo selezionato, via `controller.export(format, scope)`),
*Immagine PNG/SVG*, *PDF* (le stesse opzioni della stampa) ed *Equazione* (il blocco selezionato, SVG o PNG).

**Stampa e PDF** (`Ctrl+P`, `PrintModal`; le opzioni stanno in `PrintPanel`, condiviso con «Esporta»): quattro adattamenti più uno su misura.
*Per rami* (predefinito) porta la mappa alla larghezza del foglio, allineata a sinistra,
e va a capo pagina solo tra rami fratelli (prima i rami principali, poi i sotto-rami se
un ramo da solo supera la pagina); ogni pagina ha in cima titolo e ramo da cui riparte
(«… (continua)») e il numero. Per la stampa la mappa si ridispone ad albero compatto
anche se a schermo è un Logic Chart (la scelta «Struttura» nella finestra; lo schermo
non cambia). *Una pagina*, *In larghezza* e *Scala fissa* restano i fogli da
affiancare con sovrapposizione; *Come la mappa* produce una sola pagina PDF grande
quanto la mappa (scala 1, ridotta oltre 5 m di lato). Il desktop salva il PDF
(`printToPDF`); sul web si usa «Salva come PDF» del dialogo di stampa del browser. La
logica pura è in `packages/core/src/print/` (`paginate.ts`, `branches.ts`).

---

## 6. Prova end-to-end

`packages/core/tests/e2e.test.ts` apre il file reale `demo/Relazioni.xmap-studio.xmind`,
applica un'equazione a una foglia, salva, **valida**, riapre e verifica:

- la forma JSON esatta (image annidata, `isMathJaxImage`, extension MathJax);
- il nome risorsa = SHA-256 del PNG, presente nello ZIP e nel manifest;
- la thumbnail rimossa;
- **tutti gli altri topic e i campi sconosciuti invariati** (`revisionId`, `theme`, …);
- il round-trip senza modifiche è semanticamente identico.

`packages/core/tests/task.test.ts` verifica che le chiavi scalari del task
sopravvivano al round-trip e che `dependencies`/`creator` non vengano toccati.

```bash
pnpm test
```

Per la conferma finale in XMind: apri `demo/Relazioni.xmap-studio.xmind`,
l'equazione appare renderizzata; cliccandoci sopra si riapre l'editor equazioni
nativo con il LaTeX corretto.

---

## 7. Note di implementazione (motivate)

1. **MathJax 4 dentro `@xmap/core`**: lo stesso SVG alimenta sia il PNG
   scritto nel file sia l'anteprima a schermo, quindi coincidono per costruzione.
2. **Ordine delle chiavi JSON non rilevante** per XMind; i tipi numerici di
   `width`/`height` sono preservati.
3. **Risorse orfane non eliminate**: rimuovere un'equazione non cancella la PNG
   dallo ZIP (potrebbe servire all'undo e non è referenziata da nessuno).
4. **Anteprima con em di default (23.33px)** salvo che il topic dichiari
   `fo:font-size`; all'atto di "Applica" si usa l'em effettivo del topic.
5. **Riunione di mappe con rimappatura degli id** (`remapIds`): due file creati in
   modo indipendente possono condividere gli stessi UUID; l'unione li riscrive per
   non rompere i riferimenti.
6. **Inchiostro delle equazioni**: il PNG salvato resta nero (compatibilità con il
   tema chiaro di XMind); in tema scuro la vista mappa lo tinta solo a schermo.

7. **Controllo ortografico solo a schermo** (`packages/core/src/spell/`,
   `apps/web/src/spell/`): dizionari Hunspell italiano e inglese in
   `apps/web/public/dictionaries/`, caricati a pezzi solo se il controllo è
   attivo. Non si espandono le forme (l'italiano ne avrebbe milioni): si tolgono
   prefissi e suffissi dalla parola e si cerca la radice, come fa Hunspell.
   Una parola è corretta se lo è in almeno una lingua attiva. Si sottolineano i
   titoli dei blocchi; le parole delle note si elencano nel loro pannello. Si
   saltano formule, link, sigle, nomi con maiuscole interne e parole con cifre.
   Niente suggerimenti di correzione: è un segnale da rivedere, non un
   correttore. Le parole ignorate (clic destro sul blocco → «Ignora») stanno
   nelle impostazioni locali, valgono per tutte le mappe e sopravvivono a
   «Ripristina impostazioni»; si tolgono da Impostazioni → Ortografia. La
   sottolineatura non entra mai nel file né nelle esportazioni (`data-spell`,
   tolto da `print/mapClone.ts`). Licenze dei dizionari: italiano GPL-3.0
   (`LICENSE-it.txt`, dal pacchetto `dictionary-it`), inglese MIT/BSD
   (`LICENSE-en.txt`, da `dictionary-en`); sono file di dati distribuiti
   accanto all'app, non codice collegato.

## 8. Limiti noti

- Solo formato moderno (`content.json`); il legacy XMind 8 (`content.xml`) non è
  supportato e viene segnalato.
- Editing supportato: testo, note, etichette, marker e link dei blocchi (i task
  presenti nel file si leggono e si conservano, ma non si modificano più);
  aggiunta, eliminazione (con i figli), spostamento (riordino/riannidamento) e
  struttura (relazioni, cornici, sommari). Restano fuori scope il rich text e la
  registrazione audio. Il tema del foglio si modifica dall'editor «Tema del
  foglio…» (colori, font, forme, linee); il colore del ramo è supportato.
- Il desktop Electron confronta l'hash del file prima di sovrascriverlo e
  richiede conferma se XMind è aperto. Il browser non può ispezionare i processi
  del sistema; con un `FileSystemFileHandle` confronta comunque l'hash del file.
- MathJax e parte del layout vengono calcolati nel renderer React: mappe grandi
  o formule pesanti possono causare pause. Non sono ancora spostati in un
  worker.
- La build web non segnala avvisi di dimensione. Il bundle principale pesa circa
  218 kB; MathJax e i glifi sono chunk separati tra 0,5 e 1,5 MB, caricati solo
  quando servono.
