<p align="center">
  <img src="assets/icon-512.png" width="160" alt="Icona di XMap Studio">
</p>

<h1 align="center">XMap Studio</h1>

<p align="center">
  <strong>Mappe mentali belle, accurate e libere. Open source, compatibili con XMind.</strong>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licenza-MIT-3b6cf6" alt="Licenza MIT"></a>
  <img src="https://img.shields.io/badge/piattaforme-Linux%20%C2%B7%20Windows%20%C2%B7%20Web-24252b" alt="Linux, Windows, Web">
</p>

---

XMap Studio è un'alternativa libera e open source a XMind, pensata per creare
mappe curate: belle da vedere, precise nel contenuto, sicure da salvare. Usa il
formato `.xmind`, quindi le tue mappe XMind si aprono qui e quelle create qui si
aprono anche in XMind. Niente account, niente telemetria.

- **Mappe curate.** Temi, colori, forme e tipografia per mappe gradevoli, con
  un layout ordinato.
- **Formule LaTeX native.** Trasformi un blocco in una formula, resa con
  MathJax; anche in XMind appare renderizzata e resta modificabile.
- **Modifichi sulla mappa.** Testo nel blocco, `Tab` e `Invio` per nuovi
  blocchi, trascinamento, relazioni, sommari, note e immagini.
- **Mappe a più fogli.** Una mappa può avere fogli extra, come le linguette di un
  foglio di calcolo: dal pulsante accanto alle impostazioni ne aggiungi uno; la
  barra in basso compare solo con più fogli e permette di rinominare, duplicare,
  spostare ed eliminare.
- **Stampi e salvi in PDF.** Su A4 o A3 a capo pagina tra un ramo e l'altro, così
  anche le mappe lunghe restano leggibili; oppure su più fogli da affiancare, o in
  una pagina PDF grande quanto la mappa. Nel desktop il PDF si salva direttamente,
  sul web dal dialogo di stampa.
- **Non perdi niente.** Ogni salvataggio viene controllato prima di scrivere su
  disco e lascia un backup; se XMind ha il file aperto, il salvataggio si ferma.

## Provala online

Sito del progetto: **[xmap-studio.jshep.xyz](https://xmap-studio.jshep.xyz)**.

La versione web è su **[xmap.jshep.xyz](https://xmap.jshep.xyz)**: gira tutta nel
browser, i file restano sul tuo dispositivo, e si può installare come app (PWA) e
usare offline.
Installata su Android, compare in **Condividi**: un file `.xmind` condiviso da
un'altra app (file manager, mail, chat) si apre direttamente in XMap Studio.

Se vuoi, in **Impostazioni › Nextcloud** puoi collegare il tuo account Nextcloud
(facoltativo): le mappe si aprono e si salvano direttamente lì, anche da iPhone e
iPad, senza scaricare un file a ogni salvataggio. Dettagli in
[`docs/NEXTCLOUD.md`](docs/NEXTCLOUD.md).

## Installa

Per il desktop scarica l'**AppImage** (Linux), l'**exe portable** (Windows) o il
**dmg** (macOS: `arm64` per Mac con Apple Silicon, `x64` per Mac Intel) dalle
[Release](https://github.com/gioelerosana/xmap-studio/releases). Il dmg non è
ancora firmato da Apple: al primo avvio, da Terminale,
`xattr -dr com.apple.quarantine "/Applications/XMap Studio.app"` (dettagli in
[`docs/RELEASE.md`](docs/RELEASE.md) §"macOS").

L'app si aggiorna da **Impostazioni › Aggiornamenti**: controlla GitHub all'avvio
e ogni 6 ore (si può disattivare; la richiesta è l'unico traffico verso l'esterno)
e segnala la nuova versione. L'AppImage si aggiorna da sé scaricando solo le
parti cambiate (zsync); su Windows la nuova versione si scarica accanto all'exe e
si avvia al riavvio.

Su Arch Linux, da [AUR](https://aur.archlinux.org/packages/xmap-studio-bin)
(precompilato, non si compila nulla):

```bash
yay -S xmap-studio-bin
```

### Claude accanto alla mappa

Sul desktop puoi far lavorare Claude (Claude Desktop o Claude Code) sulla mappa che
hai aperto: la legge, aggiunge e modifica blocchi e formule, e tu vedi ogni
modifica subito e la annulli con Ctrl+Z. In Impostazioni › Integrazioni,
**Aggiungi a Claude Desktop** installa l'estensione con un clic; per Claude Code
c'è il comando pronto da copiare. Dettagli in [`docs/MCP.md`](docs/MCP.md).

## Sviluppo

```bash
pnpm install
pnpm dev:desktop    # app desktop
pnpm dev:web        # versione web su http://localhost:3000
pnpm test
```

Documentazione tecnica in [`docs/`](docs/README.md), regole per chi contribuisce
in [`AGENTS.md`](AGENTS.md).

## Licenza

[MIT](LICENSE). I dizionari del controllo ortografico in
`apps/web/public/dictionaries/` hanno le loro licenze: italiano GPL-3.0,
inglese MIT/BSD (file `LICENSE-*.txt` accanto ai dizionari).
