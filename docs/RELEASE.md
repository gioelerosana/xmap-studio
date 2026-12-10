# Release

## Versioning

Le versioni sono nel formato **`vYY.MAJOR.MINOR`** (calendario + contatori),
per esempio `v26.1.0`, `v26.1.1`, `v26.2.0`:

| Parte | Significato |
|---|---|
| `YY` | anno del rilascio a due cifre (data del lancio della release, UTC) |
| `MAJOR` | numero della release di funzionalità nell'anno; riparte da 1 a ogni anno nuovo |
| `MINOR` | numero della release di sole correzioni dopo l'ultima `MAJOR`; riparte da 0 a ogni `MAJOR` |

La prima release di un anno è sempre `vYY.1.0`, di qualunque tipo sia. `MAJOR`
qui non vuol dire "rompe la compatibilità" come in SemVer: è una release che
porta funzionalità nuove. La sintassi resta però quella di SemVer (`X.Y.Z`),
quindi `package.json`, electron-builder e `pkgver` di Arch la accettano senza
adattamenti, e `26.1.0` è più recente di `0.0.x`.

La versione è scritta nel campo `version` di tutti i `package.json` del
workspace (root, `packages/core`, `packages/ui-kit`, `apps/web`,
`apps/desktop`) e in `pkgver` di `packaging/arch/aur/PKGBUILD`; li allinea
`node scripts/release-version.mjs set <versione>`.
Nessun altro punto la ripete a mano: la pagina "Informazioni" dell'app la legge
da `apps/web/package.json` al build (`__APP_VERSION__` in
`apps/web/vite.config.ts`), Electron da `apps/desktop/package.json`, i nomi
degli artefatti da electron-builder.

### Release a richiesta

Un merge in `main` **non** rilascia nulla. Il flusso delle PR (una per task,
unite in fretta) è separato dalla release, che si lancia a mano quando l'utente
decide di pubblicare ([`release-manual.yml`](../.github/workflows/release-manual.yml)).

Il tipo di release si ricava dai **subject dei commit su `main` dall'ultimo tag
`v*`**, in [Conventional Commits](https://www.conventionalcommits.org/) (`tipo(ambito):
descrizione`, descrizione in italiano). Con lo squash merge il subject è il
titolo della PR; con un merge commit contano i commit del branch.

| Commit dall'ultimo tag | Release |
|---|---|
| almeno un `feat(...)`, o qualunque tipo con `!` (`fix(core)!: …`) | `MAJOR`: `v26.2.0` → `v26.3.0` |
| altrimenti almeno un `fix`, `perf`, `refactor`, `style`, `revert`, `build` | `MINOR`: `v26.2.0` → `v26.2.1` |
| solo `docs`, `ci`, `chore`, `test`, o nessun commit | niente da rilasciare |

Non contano i merge commit (`Merge pull request …`, `Merge branch …`) e i
`chore(release): …`. I subject non conformi a Conventional Commits sono
ignorati, ma il riepilogo del run li elenca. Il controllo
[`pr-title.yml`](../.github/workflows/pr-title.yml) verifica solo il formato del
titolo della PR, perché è quello che il calcolo leggerà; il suo riepilogo dice
anche che il merge non rilascia.

Per lanciare la release:

```bash
gh workflow run release-manual.yml --ref main -f bump=auto   # auto | major | minor
gh run list --workflow release-manual.yml --limit 1
gh run watch <id>
```

Oppure da GitHub: Actions › Release manuale › Run workflow, branch `main`. Il
workflow rifiuta qualunque altro branch. L'input `bump` è `auto` (default: dai
commit) oppure `major`/`minor` per forzare il tipo; con `auto` e solo commit
`docs`/`ci`/`chore`/`test` il run termina con «niente da rilasciare», senza
errore. Se serve, `bump` = `major`/`minor` pubblica comunque.

Il lancio è in due tempi, perché `main` è protetto e il bot non ci committa
direttamente:

1. [`release-manual.yml`](../.github/workflows/release-manual.yml) calcola il
   tipo e la versione dai tag esistenti (`scripts/release-version.mjs commits`
   e `next`) e li scrive nel riepilogo, con l'elenco dei commit inclusi. Poi
   apre il branch `release/vYY.MAJOR.MINOR`, aggiorna `package.json` e PKGBUILD,
   builda e testa il commit, e apre la PR `chore(release): vYY.MAJOR.MINOR`
   verso `main`. Sulla PR registra gli status `CI` e `title`, perché i workflow
   non partono da un push del bot.
2. L'utente unisce la PR di release, **con squash**. Il merge fa partire
   [`release-tag.yml`](../.github/workflows/release-tag.yml): trova il commit
   `chore(release): vX` nel push, ci mette il tag annotato, poi richiama il
   workflow di release (build, test, artefatti, GitHub Release). Il mirror
   GitLab parte con il push a `main`.

Le release sono serializzate (un solo `release-manual` alla volta). Nei branch
di lavoro **non** si tocca la versione: la scrive solo il workflow.

## Checklist

Per ogni PR:

1. Titolo in Conventional Commits con il tipo giusto (tabella sopra); il check
   "Titolo PR" deve essere verde.
2. Aggiorna `README.md` (cosa fa l'app) e `docs/OVERVIEW.md` (stack,
   architettura, limiti noti) se cambiano.
3. `pnpm build` e `pnpm test` verdi;
   `node --test scripts/*.test.mjs` se tocchi gli script di repo o di release.
4. Collauda l'app con `pnpm dev:desktop` e apri in XMind un file generato
   (vedi [`TESTING.md`](TESTING.md)) se hai toccato formato o salvataggio.

Per rilasciare, quando l'utente lo chiede:

1. `git fetch origin`: `main` locale allineato, CI di `main` verde.
2. `gh workflow run release-manual.yml --ref main -f bump=auto`.
3. Segui il run (`gh run watch`): il riepilogo mostra i commit inclusi, la
   versione calcolata e il link della PR di release.
4. L'utente unisce la PR `chore(release): vX` con squash. Dopo il merge,
   `release-tag.yml` tagga e pubblica: a fine run gli artefatti sono allegati
   alla GitHub Release del tag.
5. `git pull` su `main` in locale: il commit di release è quello della PR.

### Release a mano

Serve solo per casi eccezionali (ripubblicare una versione, `release-manual.yml`
fallito a metà). Stesse regole di numerazione:

```bash
node scripts/release-version.mjs next --bump minor   # stampa la prossima, es. 26.2.1
node scripts/release-version.mjs set 26.2.1
git commit -am "chore(release): v26.2.1"
git tag -a v26.2.1 -m "v26.2.1"
git push origin HEAD v26.2.1                           # il push del tag avvia release.yml
```

## Workflow di release (GitHub Actions)

[`.github/workflows/release.yml`](../.github/workflows/release.yml) gira quando
lo richiama `release-tag.yml` dopo il merge della PR di release, sul push
manuale di un tag `vYY.MAJOR.MINOR` e **a mano** da GitHub (Actions › Release ›
Run workflow, scegliendo branch o tag, per provare la build senza pubblicare).
Sulle pull request girano il controllo del titolo (`pr-title.yml`) e il build macOS (`macos.yml`);
l'anteprima la compila e la commenta Cloudflare Workers Builds. I passi comuni (pnpm, cache dello store, `pnpm install`) sono
nell'azione locale [`.github/actions/setup`](../.github/actions/setup/action.yml).
Job:

| Job | Stage | Cosa fa |
|---|---|---|
| `verify` | verify | `scripts/check-release-version.mjs`: il tag deve coincidere con la `version` di tutti i `package.json` e con `pkgver` del PKGBUILD di release; poi `pnpm build` e `pnpm test` |
| `build (windows)` | build | `pnpm dist:win` → `XMap-Studio-<versione>-portable-x64.exe` (+ `SHA256SUMS-windows.txt`) |
| `build (linux)` | build | `pnpm dist:linux` → `XMap-Studio-<versione>-x86_64.AppImage`, poi `appimage-zsync.mjs` (update information + `.AppImage.zsync`, `zsync` installato nel job) (+ `SHA256SUMS-linux.txt`, calcolato dopo) |
| `build (arch)` | build | `pnpm dist:arch` → `xmap-studio-<versione>-linux-x86_64.tar.gz`, app precompilata senza Electron per Arch (+ `SHA256SUMS-arch.txt`) |
| `macos` | build | richiama [`macos.yml`](../.github/workflows/macos.yml) su runner macOS (`macos-15` arm64, `macos-15-intel` x64): `pnpm test`, `pnpm dist:mac` → `XMap-Studio-<versione>-<arch>.dmg` e `.zip`, smoke test dell'app (`apps/desktop/scripts/smoke-macos.sh`), `SHA256SUMS-macos-<arch>.txt` |
| `release` | release | solo sui tag: crea la GitHub Release del tag (note generate dai commit) e allega gli artefatti e i checksum |
| `aur` | aur | solo sui tag: pubblica `xmap-studio-bin` su AUR (`packaging/arch/aur-publish.sh`, container `archlinux:base-devel`); senza il secret `AUR_SSH_PRIVATE_KEY` emette un warning e non pubblica |

In un lancio manuale su un branch non c'è un tag: il controllo tag/versione si
salta, build e test girano comunque (su un tag viene eseguito normalmente). I
due build partono solo se `verify` è verde. `verify` e i build girano nel
container `electronuserland/builder:wine` (Node, Wine per icona e metadati
dell'exe, cross-build da Linux) con la versione di pnpm fissata nella variabile
`PNPM_VERSION` del workflow (da tenere allineata a quella che genera
`pnpm-lock.yaml`). Gli artefatti restano per sempre nella GitHub Release del
tag; nei lanci manuali si scaricano dalla pagina del run (scadono dopo 90
giorni). Non c'è firma del codice: Windows SmartScreen può mostrare un
avviso al primo avvio.

Se `verify` fallisce per versioni disallineate, correggi, poi sposta il tag:
`git tag -d v<v> && git push origin :refs/tags/v<v>` e ripeti come in
§"Release a mano". Se la Release del tag era già stata creata, cancellala prima
(`gh release delete v<v>`). Se invece fallisce la build dopo che
`release-manual.yml` ha già creato commit e tag, correggi con una nuova PR e
rilancia la release: uscirà la versione successiva.

### Build in locale

```bash
pnpm dist:linux     # apps/desktop/release/XMap-Studio-<v>-x86_64.AppImage
pnpm dist:win       # apps/desktop/release/XMap-Studio-<v>-portable-x64.exe
pnpm dist:mac       # su macOS: apps/desktop/release/XMap-Studio-<v>-<arm64|x64>.{dmg,zip}
```

Entrambi eseguono `pnpm build`, preparano una cartella di staging con
`pnpm deploy --prod --legacy` (come il PKGBUILD) ed eseguono electron-builder
(`apps/desktop/electron-builder.yml`, risorse in `apps/desktop/build/`). Nel
pacchetto di ogni piattaforma finisce solo il binario nativo di `resvg` della
piattaforma giusta. `dist:win` da Linux senza Wine produce un exe senza icona
né metadati; per l'artefatto di release usa l'immagine Docker del CI:

```bash
docker run --rm -v "$PWD":/project -w /project electronuserland/builder:wine \
  bash -c 'npm i -g pnpm@12.16.1 && pnpm install --frozen-lockfile && pnpm dist:win'
```

Le icone dei pacchetti in `apps/desktop/build/` (`icon.svg`, `icon.png`,
`icon.ico`, `icons/<n>x<n>.png`) sono copie derivate da `assets/icon.svg`:
quando cambia l'icona vanno rigenerate, altrimenti AppImage ed exe escono con
quella vecchia:

```bash
B=apps/desktop/build
cp assets/icon.svg $B/icon.svg
rsvg-convert -w 512 -h 512 assets/icon.svg -o $B/icon.png
for s in 16 32 48 64 128 256 512; do
  rsvg-convert -w $s -h $s assets/icon.svg -o $B/icons/${s}x${s}.png
done
magick $B/icons/{16x16,32x32,48x48,64x64,128x128,256x256}.png $B/icon.ico
```

L'AppImage usa il runtime statico di AppImage (`toolsets.appimage` in
`electron-builder.yml`) con lo squashfs compresso in zstd: sull'host serve FUSE
(`fusermount` o `fusermount3`, versione 2 o 3), non `libfuse2`; senza FUSE si
avvia con `--appimage-extract-and-run`. Rispetto al runtime FUSE 2 legacy con
gzip il binario Electron si legge dal mount in circa metà tempo, e la finestra
è pronta ~30% prima. Il lancio aggiunge da sé `--no-sandbox` dove
i user namespace non privilegiati non sono disponibili.

### macOS

`pnpm dist:mac` builda l'architettura del Mac su cui gira (`arm64` o `x64`, mai
universal): il binario `resvg` della piattaforma lo installa pnpm, quindi ogni
build è nativa. Il workflow `macos.yml` fa lo stesso su due runner, uno per
architettura, a ogni PR verso `main` e nelle release.

Senza firma Apple l'app è firmata **ad hoc** dall'hook
`apps/desktop/scripts/mac-adhoc-sign.cjs` (Apple Silicon non avvia un bundle
con firma non valida). Gatekeeper però blocca al primo avvio ogni app scaricata
dal web, con un avviso di sviluppatore non identificato. Per aprirla:

```bash
xattr -dr com.apple.quarantine "/Applications/XMap Studio.app"
```

oppure tasto destro sull'app › Apri, poi di nuovo Apri nella finestra di
avviso. La via normale è il dmg: trascina l'app in Applicazioni e usa il
comando sopra.

Firma e notarizzazione si attivano solo se il repository ha questi secret
(altrimenti il workflow stampa un notice e builda non firmato):

| Secret | Contenuto |
|---|---|
| `MAC_CERT_P12` | certificato *Developer ID Application* esportato in `.p12`, in base64 |
| `MAC_CERT_PASSWORD` | password del `.p12` |
| `APPLE_ID` | Apple ID dell'account sviluppatore |
| `APPLE_APP_SPECIFIC_PASSWORD` | password specifica per app generata su appleid.apple.com |
| `APPLE_TEAM_ID` | Team ID dell'account sviluppatore |

Serve un account Apple Developer a pagamento. Senza, non c'è nulla da fare: la
build non firmata funziona come descritto sopra. La firma e la notarizzazione
non sono ancora state provate: la prima prova richiede i secret.

L'aggiornamento automatico su macOS non sostituisce l'app (serve la firma):
l'app segnala la nuova versione e rimanda alla pagina della Release, come per
le installazioni manuali.

## Aggiornamenti automatici

Li gestisce il main process (`apps/desktop/src/updater.ts`); la UI è la sezione
**Impostazioni › Aggiornamenti** (`apps/web/src/components/UpdatesSection.tsx`),
che riceve lo stato via IPC (`update:status`) e mostra un pallino sul pulsante
delle impostazioni e un toast quando c'è una versione nuova.

- **Controllo:** `GET /repos/gioelerosana/xmap-studio/releases/latest` 10 s dopo
  l'avvio e poi ogni 6 ore, se il controllo automatico è attivo (preferenza in
  `<userData>/updates.json`); a mano con "Controlla ora". Una versione è nuova se
  il tag supera `app.getVersion()` (`compareVersions` in `@xmap/core/update`). Si
  accettano solo asset con URL `https://github.com/gioelerosana/xmap-studio/releases/download/…`.
- **Linux (AppImage avviata da `$APPIMAGE`):** "Aggiorna ora" scarica
  `XMap-Studio-<v>-x86_64.AppImage.zsync`, confronta i blocchi con l'AppImage in
  uso (client zsync in TypeScript, `packages/core/src/update/zsync.ts`) e scarica
  solo gli intervalli mancanti con richieste HTTP Range (sopra 400 richieste o
  l'85% del file scarica il file intero). Il file ricostruito, in un temp nella
  stessa cartella, deve combaciare con lo SHA-1 del `.zsync` e con lo SHA-256 di
  `SHA256SUMS-linux.txt`; poi prende i permessi del vecchio e lo sostituisce con
  un `rename` (l'istanza aperta continua sul vecchio inode). Se la cartella non è
  scrivibile si segnala l'errore e si rimanda alla pagina della release.
  "Riavvia ora" chiude le finestre (con la conferma per le modifiche non salvate)
  e riapre l'AppImage. Non con `app.relaunch`: il relauncher di Electron gira
  dentro il mount FUSE della vecchia versione e muore quando il runtime lo
  smonta. Si avvia invece un `bash` staccato (`relaunchAppImage`), con le
  variabili dell'AppImage tolte dall'ambiente, che chiude i descrittori ereditati
  (altrimenti il vecchio mount resterebbe montato), aspetta l'uscita del vecchio
  main process e avvia la nuova AppImage. I gestori esterni (es. AppManager)
  non vedono l'aggiornamento fatto dall'app: il file è giusto, ma la versione nel
  loro registro resta quella che hanno installato. Lo stesso `.zsync` e l'update information scritta da
  `apps/desktop/scripts/appimage-zsync.mjs` nella sezione ELF `.upd_info`
  (`gh-releases-zsync|gioelerosana|xmap-studio|latest|XMap-Studio-*-x86_64.AppImage.zsync`)
  servono anche ai gestori esterni (AppImageUpdate, Gear Lever, …). Lo script va
  eseguito prima del checksum, perché modifica l'AppImage.
- **Windows (exe portable, `PORTABLE_EXECUTABLE_FILE`):** "Scarica" salva il nuovo
  exe accanto a quello in uso (o nei Download se la cartella non è scrivibile),
  verificato con `SHA256SUMS-windows.txt`; "Chiudi e avvia la nuova versione"
  riavvia su quel file. Il vecchio exe resta: l'utente lo elimina quando vuole.
- **Altre installazioni** (pacchetto Arch, sviluppo): solo la segnalazione, con il
  link alla release.

## Artefatti

| Artefatto | Percorso | Distribuito |
|---|---|---|
| Web app (build Vite) | `apps/web/dist/` | no (inclusa nei pacchetti) |
| Processo Electron compilato | `apps/desktop/dist/` | no |
| AppImage Linux (+ `.zsync`) | `apps/desktop/release/` | sì (GitHub Release del tag) |
| Exe portable Windows | `apps/desktop/release/` | sì (GitHub Release del tag) |
| Tarball Arch (`xmap-studio-bin`) | `apps/desktop/release/` | sì (GitHub Release del tag, e AUR) |
| dmg e zip macOS (arm64 e x64) | `apps/desktop/release/` | sì (GitHub Release del tag) |

## Pacchetto Arch Linux

Su AUR c'è **`xmap-studio-bin`**: scarica il tarball precompilato della GitHub
Release e lo installa, senza compilare nulla sulla macchina dell'utente. Lo
pubblica il job `aur` a ogni release; a mano si usa
`packaging/arch/aur-publish.sh`. Per sviluppo resta il `PKGBUILD` nella root del
repository (`xmap-studio-git`, si lancia con `makepkg -si` dalla root e compila il
clone locale). Entrambi usano l'Electron di
sistema (`electron44`) e installano l'app in `/usr/lib/xmap-studio`, il comando
`xmap-studio`, la voce di menu, le icone `hicolor` e il tipo MIME
`application/xmind`. Dettagli, chiave SSH del CI e regole di `pkgrel` in
[`packaging/arch/README.md`](../packaging/arch/README.md). `dist/` e `release/`
degli artefatti sono in `.gitignore`.
