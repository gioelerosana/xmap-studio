import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minimize2 } from 'lucide-react';
import { Banner, Button, Modal, ToastContainer } from '@xmap/ui-kit';
import { AppController, DEFAULT_LAYOUT_OPTS, layoutBoundaries, layoutSheets, loadMathJax, type BoundaryFrame, type Layout, type MapStructure, type WorkbookDto } from '@xmap/core';
import { MapView, type MapEditing } from './components/MapView.js';
import { FloatingToolbar } from './components/toolbar/FloatingToolbar.js';
import { EmptyState } from './components/EmptyState.js';
import { AppMark } from './components/AppMark.js';
import { hasPendingUpdate, useUpdateStatus } from './app/useUpdateStatus.js';
import { SheetTabs } from './components/SheetTabs.js';
import { useSettings } from './settings.js';
import { preloadMathJax, useMathJaxVersion, workbookUsesMath } from './mathReady.js';
import { APP_DESCRIPTION, APP_NAME, APP_VERSION_LABEL } from './appInfo.js';
import { UNTITLED_FILE_NAME, sanitizeName } from './app/fileNames.js';
import { useAdaptiveHeader } from './app/useAdaptiveHeader.js';
import { useInstallPrompt } from './app/useInstallPrompt.js';
import { InstallInvite } from './components/InstallInvite.js';
import { useToasts } from './app/useToasts.js';
import { nextTheme } from './app/themeCycle.js';
import { useSelection } from './app/useSelection.js';
import { useTopicActions } from './app/useTopicActions.js';
import { useSheetActions } from './app/useSheetActions.js';
import { useWorkbookSave } from './app/useWorkbookSave.js';
import { useWorkbookFiles } from './app/useWorkbookFiles.js';
import { useElectronWindow } from './app/useElectronWindow.js';
import { useTopicEditing } from './app/useTopicEditing.js';
import { useRelationships } from './app/useRelationships.js';
import { useImageInsert } from './app/useImageInsert.js';
import { useTopicClipboard } from './app/useTopicClipboard.js';
import { useClipboardEvents } from './app/useClipboardEvents.js';
import { useDocumentTools } from './app/useDocumentTools.js';
import { useMcpBridge } from './app/useMcpBridge.js';
import { useMapKeyboard } from './app/useMapKeyboard.js';
import { useGlobalShortcuts } from './app/useGlobalShortcuts.js';
import { buildMenuItems } from './app/buildMenuItems.js';
import { AppHeader } from './app/AppHeader.js';
import { flushInPlaceEdit } from './app/flushInPlaceEdit.js';
import { isDialogOpen } from './app/dialogOpen.js';
import { TEXT_FIELD } from './app/constants.js';
import { NextcloudBrowserModal } from './components/NextcloudBrowserModal.js';
import { nextcloudAvailable, useNextcloudAccount, type NextcloudFileRef } from './adapters/nextcloud.js';
import {
  LazyExportModal,
  LazyImportModal,
  LazyLatexEditorModal,
  LazyPrintModal,
  LazyReviewMode,
  LazySettingsPage,
  LazyThemeEditorModal,
  preloadPanels,
  useMountedOnce,
} from './app/lazyPanels.js';

// Le finestre secondarie sono chunk a parte: si scaricano a browser libero, non all'avvio.
const ExportModal = LazyExportModal.Component;
const PrintModal = LazyPrintModal.Component;
const ThemeEditorModal = LazyThemeEditorModal.Component;
const ImportModal = LazyImportModal.Component;
const SettingsPage = LazySettingsPage.Component;
const LatexEditorModal = LazyLatexEditorModal.Component;
const ReviewMode = LazyReviewMode.Component;

export const App: React.FC = () => {
  const isElectron = typeof window !== 'undefined' && Boolean(window.electronAPI);
  const [controller] = useState(() => new AppController());
  const [workbook, setWorkbook] = useState<WorkbookDto | null>(null);
  const [activeSheetIndex, setActiveSheetIndex] = useState(0);
  // Cresce a ogni documento aperto: la mappa si riadatta solo allora (o al cambio di foglio).
  const [documentKey, setDocumentKey] = useState(0);
  // Spazio della barra degli strumenti agganciata in basso (schermi stretti) per i controlli di zoom.
  const [mapControlsSlot, setMapControlsSlot] = useState<HTMLDivElement | null>(null);
  const { settings, darkMode, update: updateSettings, reset: resetSettings } = useSettings();
  const cycleTheme = useCallback(() => updateSettings({ theme: nextTheme(settings.theme) }), [settings.theme, updateSettings]);

  const selection = useSelection();
  const { selectedTopicId, selectedTopicIds, selectSingle, exitSelectionMode } = selection;
  const { toasts, addToast, removeToast } = useToasts();
  const updateStatus = useUpdateStatus();
  // Versione già annunciata con un toast in questa sessione: il toast non si ripete a ogni controllo.
  const announcedUpdateRef = useRef<string | null>(null);
  useEffect(() => {
    const state = updateStatus?.state;
    if (state?.phase !== 'available') return;
    if (announcedUpdateRef.current === state.release.version) return;
    announcedUpdateRef.current = state.release.version;
    addToast('info', `Disponibile XMap Studio ${state.release.version}: vai in Impostazioni › Aggiornamenti.`);
  }, [updateStatus, addToast]);

  const [fileHandle, setFileHandle] = useState<FileSystemFileHandle | undefined>();
  // Mappa aperta (o salvata) su Nextcloud: percorso ed ETag per riscriverla lì.
  const [cloudFile, setCloudFile] = useState<NextcloudFileRef | undefined>();
  const { account: nextcloudAccount } = useNextcloudAccount();
  const nextcloudEnabled = nextcloudAvailable() && nextcloudAccount !== null;
  const [nextcloudBrowser, setNextcloudBrowser] = useState<'open' | 'save' | null>(null);
  const [busy, setBusy] = useState(false);

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Modalità Zen: solo la mappa, senza header, barra flottante, controlli di navigazione e schede dei fogli. Non persiste.
  const [zenMode, setZenMode] = useState(false);
  // Modalità Ripasso: schermata a tutto schermo in sola lettura su tutti i fogli. Non persiste.
  const [reviewOpen, setReviewOpen] = useState(false);
  // In Zen l'header si smonta: al ritorno va osservato il nuovo elemento.
  const { headerRef, layout: headerLayout } = useAdaptiveHeader(Boolean(workbook), !zenMode);
  const [editing, setEditing] = useState<MapEditing | null>(null);
  // Blocco aperto nell'editor LaTeX centrato; `undefined` = editor chiuso.
  const [latexTopicId, setLatexTopicId] = useState<string | undefined>();

  const refreshState = useCallback(() => {
    setWorkbook(controller.workbook());
  }, [controller]);

  // Mostra una mappa appena caricata: nuovo documento, primo foglio, nessuna selezione.
  const adoptWorkbook = useCallback(
    (dto: WorkbookDto, handle?: FileSystemFileHandle, cloud?: NextcloudFileRef) => {
      setWorkbook(dto);
      setFileHandle(handle);
      setCloudFile(cloud);
      setActiveSheetIndex(0);
      setDocumentKey((k) => k + 1);
      selectSingle(undefined);
      exitSelectionMode();
    },
    [selectSingle, exitSelectionMode]
  );

  // Cambio di foglio: la selezione torna vuota. La vista si riadatta da sola (viewKey cambia con l'indice, la radice con il foglio).
  const selectSheet = useCallback(
    (index: number) => {
      setActiveSheetIndex(index);
      selectSingle(undefined);
    },
    [selectSingle]
  );

  // Undo di un import come nuovo foglio (o di un'unione) può togliere il foglio attivo: si torna all'ultimo rimasto.
  const sheetCount = workbook?.sheets.length ?? 0;
  useEffect(() => {
    if (sheetCount > 0 && activeSheetIndex >= sheetCount) setActiveSheetIndex(sheetCount - 1);
  }, [sheetCount, activeSheetIndex]);

  const currentSheet = workbook?.sheets[activeSheetIndex];
  const allTopics = useMemo(() => currentSheet?.topics || [], [currentSheet]);
  // Rami chiusi = `branch: "folded"` nel modello: la vista ne deriva lo stato, così undo, redo, cambio di foglio e riapertura restano coerenti.
  const collapsedIds = useMemo(() => new Set(allTopics.filter((t) => t.folded).map((t) => t.id)), [allTopics]);
  const selectedTopic = useMemo(
    () => allTopics.find((t) => t.id === selectedTopicId) || null,
    [allTopics, selectedTopicId]
  );

  // Solo visualizzazione: la struttura salvata nel file non cambia.
  const mapStructure: MapStructure = settings.mapStructure;
  const setMapStructure = useCallback((structure: MapStructure) => updateSettings({ mapStructure: structure }), [updateSettings]);

  // Layout dal DTO già in stato: niente seconda ricostruzione del foglio nel controller.
  // `mathVersion`: a ogni arrivo di glifi MathJax le formule, misurate fin lì come sorgente, si rimisurano.
  const mathVersion = useMathJaxVersion();
  const currentLayout = useMemo<Layout | null>(() => {
    if (!currentSheet) return null;
    return layoutSheets([currentSheet], collapsedIds, undefined, { ...DEFAULT_LAYOUT_OPTS, structure: mapStructure });
  }, [currentSheet, collapsedIds, mapStructure, mathVersion]);

  // Cornici del foglio: stesso layout della mappa, così seguono le posizioni dei blocchi (rami chiusi compresi).
  const boundaryFrames = useMemo<BoundaryFrame[]>(
    () => (currentLayout && currentSheet ? layoutBoundaries(currentLayout, [currentSheet]) : []),
    [currentLayout, currentSheet]
  );

  // Per la stampa la mappa si può ridisporre ad albero compatto anche se a schermo è un Logic Chart.
  const printCompactLayout = useMemo<Layout | null>(() => {
    if (!(printModalOpen || exportModalOpen) || !currentSheet) return null;
    if (mapStructure === 'tree') return currentLayout;
    return layoutSheets([currentSheet], collapsedIds, undefined, { ...DEFAULT_LAYOUT_OPTS, structure: 'tree' });
  }, [printModalOpen, exportModalOpen, currentSheet, collapsedIds, mapStructure, currentLayout, mathVersion]);

  const siblingRangeInfo = useMemo(() => {
    const ids = selectedTopicIds.length > 0 ? selectedTopicIds : (selectedTopicId ? [selectedTopicId] : []);
    if (ids.length === 0) return null;
    return controller.siblingRange(ids);
  }, [selectedTopicIds, selectedTopicId, controller, workbook]);

  const canAddSummary = Boolean(siblingRangeInfo);

  // Tema
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // MathJax si carica solo se il foglio usa formule. Il controllo è lineare e preloadMathJax
  // è idempotente: rieseguirlo a ogni nuovo `workbook` (anche per un `$` appena scritto) è sicuro.
  useEffect(() => {
    if (workbook && workbookUsesMath(workbook)) preloadMathJax();
  }, [workbook]);

  // L'editor misura e mostra la formula in modo sincrono: si apre a MathJax caricato
  // (il precaricamento parte solo se il foglio contiene formule).
  const openLatex = useCallback(
    (id: string) => {
      selectSingle(id);
      loadMathJax().then(
        () => setLatexTopicId(id),
        (err: unknown) => addToast('error', `Editor delle formule non disponibile: ${err instanceof Error ? err.message : String(err)}`, err)
      );
    },
    [selectSingle, addToast]
  );
  const latexTopic = useMemo(
    () => (latexTopicId ? allTopics.find((t) => t.id === latexTopicId) ?? null : null),
    [allTopics, latexTopicId]
  );

  // Ogni finestra si monta alla prima apertura e poi resta montata (conserva lo stato).
  const latexMounted = useMountedOnce(latexTopic !== null);
  const exportMounted = useMountedOnce(exportModalOpen);
  const printMounted = useMountedOnce(printModalOpen);
  const themeMounted = useMountedOnce(themeModalOpen && workbook !== null);
  const importMounted = useMountedOnce(importModalOpen);
  useEffect(preloadPanels, []);

  const { writeWorkbook, handleSave, handleSaveAs, saveToNextcloud } = useWorkbookSave({
    controller,
    workbook,
    fileHandle,
    setFileHandle,
    cloudFile,
    setCloudFile,
    nextcloudAccount,
    setBusy,
    isElectron,
    refreshState,
    addToast,
  });

  const {
    openFromPath,
    handleOpenLocalFile,
    openFromNextcloud,
    handleLoadDemo,
    handleNewMap,
    openDroppedFile,
    replacePrompt,
    handleConfirmReplacement,
    closePrompt,
    setClosePrompt,
    handleConfirmClose,
  } = useWorkbookFiles({ controller, isElectron, adoptWorkbook, nextcloudAccount, addToast, writeWorkbook });

  const isWindowMaximized = useElectronWindow({
    isElectron,
    controller,
    openInitialFile: openFromPath,
    setClosePrompt,
  });

  const {
    createTopic,
    createFloatingTopic,
    handleAddChild,
    handleToggleCollapse,
    handleMove,
    handleMoveMany,
    handleResizeTopicWidth,
    handleResizeTopicImage,
    handleMoveFloating,
    handleDeleteSelected,
    handleRemoveTopicKeepChildren,
    handleCreateSummary,
    doUndoRedo,
    handleCommitEdit,
    startEdit,
  } = useTopicEditing({
    controller,
    refreshState,
    addToast,
    selection,
    selectedTopic,
    allTopics,
    activeSheetIndex,
    currentLayout,
    editing,
    setEditing,
    openLatex,
  });

  const {
    connectingTopicId,
    setConnectingTopicId,
    handleConnectRelationshipTarget,
    handleRelationshipControlPoint,
  } = useRelationships({ controller, refreshState, addToast, onDone: exitSelectionMode });

  // Cornice, sommario e relazione dalla barra chiudono la modalità selezione come le altre operazioni sui blocchi;
  // la formattazione no, così si possono applicare più stili di seguito.
  const baseTopicActions = useTopicActions({ controller, refreshState, addToast });
  const topicActions = useMemo<typeof baseTopicActions>(
    () => ({
      ...baseTopicActions,
      addBoundary: (id) => { baseTopicActions.addBoundary(id); exitSelectionMode(); },
      addSummary: (id) => { baseTopicActions.addSummary(id); exitSelectionMode(); },
      addRelationship: (fromId, toId, title) => { baseTopicActions.addRelationship(fromId, toId, title); exitSelectionMode(); },
    }),
    [baseTopicActions, exitSelectionMode]
  );

  const sheetActions = useSheetActions({ controller, refreshState, addToast, activeSheetIndex, selectSheet });

  const { insertImage, insertFloatingImage } = useImageInsert({
    controller,
    selectedTopic,
    allTopics,
    refreshState,
    addToast,
    selection,
  });

  const {
    inMemoryClipboard,
    canPaste,
    handleCopyTopic,
    handleCutTopic,
    handleDuplicateTopic,
    handlePasteTopic,
  } = useTopicClipboard({
    controller,
    selectedTopic,
    allTopics,
    currentLayout,
    refreshState,
    addToast,
    selection,
    setEditing,
    insertImage,
    insertFloatingImage,
  });

  useClipboardEvents({
    controller,
    editing,
    selectedTopic,
    allTopics,
    selection,
    refreshState,
    addToast,
    inMemoryClipboard,
    insertImage,
    handleCopyTopic,
    handleCutTopic,
    suspended: settingsOpen,
  });

  useMcpBridge({
    controller,
    activeSheetIndex,
    selectedTopicIds: selectedTopicIds.length > 0 ? selectedTopicIds : selectedTopicId ? [selectedTopicId] : [],
    setActiveSheetIndex,
    selectSingle,
    refreshState,
    hasCloudFile: Boolean(cloudFile),
    writeWorkbook,
    addToast,
  });

  const { handleExportEquation, handleAttach, handleMerge, handleSplit } = useDocumentTools({
    controller,
    selectedTopic,
    hasWorkbook: Boolean(workbook),
    refreshState,
    addToast,
  });

  // Invito all'installazione come PWA: solo su mobile, mai se già standalone.
  const installPrompt = useInstallPrompt();

  // Scorciatoie della mappa attive solo con una mappa aperta e nessun modale o editing in corso.
  const mapKeysEnabled =
    Boolean(workbook) &&
    !editing &&
    !exportModalOpen &&
    !importModalOpen &&
    !aboutOpen &&
    !settingsOpen &&
    !latexTopic &&
    !replacePrompt &&
    !closePrompt &&
    !busy &&
    !reviewOpen &&
    !installPrompt.open;

  useMapKeyboard({
    enabled: mapKeysEnabled,
    selectedTopic,
    currentLayout,
    selection,
    setEditing,
    startEdit,
    createTopic,
    handleDeleteSelected,
    handleDuplicateTopic,
  });

  useGlobalShortcuts({
    hasWorkbook: Boolean(workbook),
    selectedTopic,
    allTopics,
    editing,
    selection,
    doUndoRedo,
    handleSave,
    handleSaveAs,
    handleOpenLocalFile,
    handleAddChild,
    handleCreateSummary,
    settingsOpen,
    setSettingsOpen,
    setPrintModalOpen,
    setExportModalOpen,
    zenMode,
    setZenMode,
  });

  const zen = zenMode && Boolean(workbook);

  // Ingresso nel ripasso: un titolo in modifica si conferma prima, così il ripasso mostra il testo nuovo.
  const openReview = useCallback(() => {
    if (!workbook) return;
    void flushInPlaceEdit().then(() => {
      setEditing(null);
      setReviewOpen(true);
    });
  }, [workbook]);
  // All'uscita l'editor torna sul foglio e sul blocco dove il ripasso era arrivato.
  const closeReview = useCallback(
    (sheetIndex: number, topicId: string | undefined) => {
      setReviewOpen(false);
      if (sheetIndex !== activeSheetIndex) setActiveSheetIndex(sheetIndex);
      selectSingle(topicId);
    },
    [activeSheetIndex, selectSingle]
  );
  // F5 (come le presentazioni) apre il ripasso; fuori da campi di testo e dialoghi.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'F5' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (!workbook || reviewOpen || settingsOpen || editing || isDialogOpen()) return;
      if ((e.target as Element | null)?.closest?.(TEXT_FIELD)) return;
      e.preventDefault();
      openReview();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [workbook, reviewOpen, settingsOpen, editing, openReview]);

  const resolveResource = useCallback((src: string) => controller.resourceBytes(src), [controller]);

  const menuItems = buildMenuItems(
    { workbook, selectedTopic, selectedTopicId, theme: settings.theme, layout: headerLayout, nextcloud: nextcloudEnabled },
    {
      onNewMap: handleNewMap,
      onOpen: handleOpenLocalFile,
      onOpenNextcloud: () => setNextcloudBrowser('open'),
      onSaveNextcloud: () => setNextcloudBrowser('save'),
      onUndo: () => doUndoRedo('undo'),
      onRedo: () => doUndoRedo('redo'),
      onToggleTheme: cycleTheme,
      onExport: () => setExportModalOpen(true),
      onPrint: () => setPrintModalOpen(true),
      onEditTheme: () => setThemeModalOpen(true),
      onZen: () => setZenMode(true),
      onReview: openReview,
      onImport: () => setImportModalOpen(true),
      onAttach: handleAttach,
      onMerge: handleMerge,
      onSplit: handleSplit,
      onDelete: handleDeleteSelected,
      onAbout: () => setAboutOpen(true),
    }
  );

  return (
    <div className="flex flex-col h-dvh w-screen overflow-hidden bg-background text-foreground select-none">
      {!zen && (
        <AppHeader
          headerRef={headerRef}
          layout={headerLayout}
          title={workbook ? controller.mapTitle() || workbook.fileName : 'XMap Studio'}
          workbook={workbook}
          busy={busy}
          theme={settings.theme}
          settingsOpen={settingsOpen}
          updateAvailable={hasPendingUpdate(updateStatus)}
          isElectron={isElectron}
          isWindowMaximized={isWindowMaximized}
          menuItems={menuItems}
          onNewMap={handleNewMap}
          onAddSheet={sheetActions.addSheet}
          onOpen={handleOpenLocalFile}
          onSave={handleSave}
          onUndo={() => doUndoRedo('undo')}
          onRedo={() => doUndoRedo('redo')}
          onToggleTheme={cycleTheme}
          onToggleSettings={() => setSettingsOpen((open) => !open)}
        />
      )}

      <main className="relative flex flex-1 overflow-hidden pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        {settingsOpen && (
          <Suspense fallback={null}>
            <SettingsPage
              onClose={() => setSettingsOpen(false)}
              settings={settings}
              onUpdate={updateSettings}
              onReset={resetSettings}
              updateStatus={updateStatus}
            />
          </Suspense>
        )}
        {!workbook ? (
          <EmptyState
            onOpenFile={handleOpenLocalFile}
            onOpenNextcloud={nextcloudEnabled ? () => setNextcloudBrowser('open') : undefined}
            onNewFile={handleNewMap}
            onLoadDemo={handleLoadDemo}
            onDropFiles={openDroppedFile}
          />
        ) : (
          <>
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              {/* Area della mappa: la barra flottante si aggancia a questo riquadro, non alle linguette dei fogli. */}
              <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
              {connectingTopicId && (
                <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 pointer-events-auto px-4 w-full max-w-md animate-fade-in">
                  <Banner
                    variant="info"
                    title="Clicca il blocco da collegare — Esc per annullare"
                    action={
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => setConnectingTopicId(null)}
                      >
                        Annulla
                      </Button>
                    }
                  />
                </div>
              )}
              <MapView
                layout={currentLayout}
                boundaries={boundaryFrames}
                viewKey={`${documentKey}:${activeSheetIndex}`}
                selectedTopicId={selectedTopicId}
                selectedTopicIds={selectedTopicIds}
                onSelectTopic={selection.onSelectTopic}
                onSelectTopics={selection.selectMany}
                selectionMode={selection.selectionMode}
                onClearSelection={() => selectSingle(undefined)}
                onAddSummary={handleCreateSummary}
                canAddSummary={canAddSummary}
                onOpenLatex={openLatex}
                onAddChild={(id) => createTopic(id, 'child')}
                onAddSibling={(id, where) => createTopic(id, where ?? 'after')}
                onDeleteTopic={handleDeleteSelected}
                onRemoveTopicKeepChildren={handleRemoveTopicKeepChildren}
                editing={editing}
                onStartEdit={startEdit}
                onCommitEdit={handleCommitEdit}
                onCancelEdit={() => setEditing(null)}
                onPasteImageInEdit={(topicId, file) => {
                  setEditing(null);
                  void insertImage(file, 'paste', { replaceTopicId: topicId });
                }}
                onToggleCollapse={handleToggleCollapse}
                resourceResolver={resolveResource}
                // In stampa e nell'export immagine la mappa si ridisegna in chiaro: colori di formule e testo sono calcolati in JS.
                darkMode={darkMode && !printModalOpen && !exportModalOpen}
                zen={zen}
                structure={mapStructure}
                onStructureChange={setMapStructure}
                onMoveTopic={handleMove}
                onMoveTopics={handleMoveMany}
                onMoveFloatingTopic={handleMoveFloating}
                onAddFloatingTopic={createFloatingTopic}
                onAddFloatingImage={insertFloatingImage}
                onDropImageOnTopic={(topicId, files) => {
                  // In ordine, una alla volta: solo la prima può prendere il posto di un blocco vuoto.
                  void files.reduce<Promise<void>>(
                    (prev, file, i) => prev.then(() => insertImage(file, 'drop', { targetTopicId: topicId, keepPlaceholder: i > 0 })),
                    Promise.resolve()
                  );
                }}
                onRelationshipControlPointsChange={handleRelationshipControlPoint}
                onResizeTopicWidth={handleResizeTopicWidth}
                onResizeTopicImage={handleResizeTopicImage}
                onCopyTopic={handleCopyTopic}
                onCutTopic={handleCutTopic}
                onPasteTopic={handlePasteTopic}
                onDuplicateTopic={handleDuplicateTopic}
                onStartConnectRelationship={(id) => setConnectingTopicId(id)}
                canPaste={canPaste}
                isConnectingRelationship={Boolean(connectingTopicId)}
                onConnectRelationshipTarget={handleConnectRelationshipTarget}
                mapControlsSlot={mapControlsSlot}
              />

              {!zen && (
                <FloatingToolbar
                  topic={selectedTopic}
                  selectedTopicIds={selectedTopicIds}
                  allTopics={allTopics}
                  relationships={currentSheet?.relationships || []}
                  isEditingText={Boolean(editing)}
                  actions={topicActions}
                  canAddSummary={canAddSummary}
                  onAddSummaryForSelection={handleCreateSummary}
                  onOpenLatex={openLatex}
                  onStartConnectRelationship={(id) => setConnectingTopicId(id)}
                  onInsertImage={(file) => void insertImage(file, 'picker')}
                  mapControlsSlotRef={setMapControlsSlot}
                  selectionMode={selection.selectionMode}
                  onToggleSelectionMode={() => selection.setSelectionMode((v) => !v)}
                />
              )}

              {zen && (
                <Button
                  size="xs"
                  variant="ghost-muted"
                  className="absolute right-2 top-2 z-30 opacity-20 hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-150"
                  title="Esci dalla modalità Zen (Esc, Ctrl+Alt+Z)"
                  onClick={() => setZenMode(false)}
                >
                  <Minimize2 className="size-4" /> Esci da Zen
                </Button>
              )}
              </div>

              {/* Con un solo foglio la barra non occupa spazio; smontandosi azzera anche rinomina e menu aperti. */}
              {!zen && workbook.sheets.length > 1 && (
                <SheetTabs
                  sheets={workbook.sheets}
                  activeIndex={activeSheetIndex}
                  onSelect={selectSheet}
                  onRename={sheetActions.renameSheet}
                  onDuplicate={sheetActions.duplicateSheet}
                  onDelete={sheetActions.deleteSheet}
                  onMove={sheetActions.moveSheet}
                />
              )}
            </div>

          </>
        )}
      </main>

      <Suspense fallback={null}>
        {reviewOpen && workbook && (
          <ReviewMode
            sheets={workbook.sheets}
            startSheetIndex={activeSheetIndex}
            startTopicId={selectedTopicId}
            structure={mapStructure}
            darkMode={darkMode}
            resourceResolver={resolveResource}
            onExit={closeReview}
          />
        )}
        {latexMounted && (
          <LatexEditorModal
            // Rimontato a ogni apertura: la bozza riparte dalla formula del blocco.
            key={latexTopic?.id ?? 'closed'}
            topic={latexTopic}
            onClose={() => setLatexTopicId(undefined)}
            controller={controller}
            darkMode={darkMode}
            onChanged={refreshState}
            onToast={addToast}
          />
        )}
        {exportMounted && (
          <ExportModal
            isOpen={exportModalOpen}
            onClose={() => setExportModalOpen(false)}
            getExportContent={(fmt, scope) => controller.export(fmt, scope)}
            layout={currentLayout}
            compactLayout={printCompactLayout}
            screenIsCompact={mapStructure === 'tree'}
            resourceResolver={resolveResource}
            sheetCount={sheetCount}
            activeSheetIndex={activeSheetIndex}
            selection={
              selectedTopic
                ? { id: selectedTopic.id, title: selectedTopic.title, isEquation: selectedTopic.kind === 'equation' }
                : null
            }
            onSaveAs={handleSaveAs}
            onExportEquation={handleExportEquation}
            onImageSaved={(message) => addToast('success', message)}
            suggestedBase={sanitizeName(controller.mapTitle() || 'mappa')}
          />
        )}
        {printMounted && (
          <PrintModal
            isOpen={printModalOpen}
            onClose={() => setPrintModalOpen(false)}
            layout={currentLayout}
            compactLayout={printCompactLayout}
            screenIsCompact={mapStructure === 'tree'}
            resourceResolver={resolveResource}
            suggestedBase={sanitizeName(controller.mapTitle() || 'mappa')}
          />
        )}
        {themeMounted && (
          <ThemeEditorModal
            isOpen={themeModalOpen && workbook !== null}
            onClose={() => setThemeModalOpen(false)}
            sheets={workbook?.sheets ?? []}
            initialSheetIndex={activeSheetIndex}
            onApply={(sheetIndex, patch) => {
              try {
                controller.setSheetTheme(sheetIndex, patch);
                refreshState();
              } catch (err) {
                addToast('error', err instanceof Error ? err.message : String(err), err);
              }
            }}
          />
        )}
        {importMounted && (
          <ImportModal
            isOpen={importModalOpen}
            onClose={() => setImportModalOpen(false)}
            onImport={async (fmt, text, asNewSheet) => {
              try {
                await controller.importOutline(fmt, text, { asNewSheet });
                refreshState();
                addToast('success', 'Outline importato');
              } catch (err: any) {
                addToast('error', `Import non riuscito: ${err.message}`, err);
              }
            }}
          />
        )}

      </Suspense>

      {nextcloudEnabled && nextcloudAccount && nextcloudBrowser && (
        <NextcloudBrowserModal
          isOpen
          onClose={() => setNextcloudBrowser(null)}
          mode={nextcloudBrowser}
          account={nextcloudAccount}
          suggestedName={
            workbook && workbook.fileName !== UNTITLED_FILE_NAME
              ? workbook.fileName
              : `${sanitizeName((workbook && controller.mapTitle()) || 'mappa')}.xmind`
          }
          onOpenFile={(entry) => {
            setNextcloudBrowser(null);
            void openFromNextcloud(entry);
          }}
          onSaveHere={(path, existing) => {
            setNextcloudBrowser(null);
            void saveToNextcloud(path, existing);
          }}
        />
      )}

      <Modal isOpen={aboutOpen} onClose={() => setAboutOpen(false)} title={APP_NAME} size="sm">
        <div className="flex flex-col gap-3">
          <AppMark size={40} />
          <p className="text-sm text-muted-foreground">{APP_DESCRIPTION}</p>
          <p className="text-2xs text-muted-foreground font-mono">{APP_VERSION_LABEL}</p>
        </div>
      </Modal>

      <Modal
        isOpen={closePrompt === 'confirm'}
        onClose={() => void handleConfirmClose('cancel')}
        title="Salvare le modifiche?"
        description="Ci sono modifiche non salvate. Se chiudi senza salvare andranno perse."
        size="sm"
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <Button variant="secondary" onClick={() => handleConfirmClose('cancel')}>Annulla</Button>
            <Button variant="destructive-outline" onClick={() => handleConfirmClose('discard')}>Non salvare</Button>
            <Button variant="default" onClick={() => handleConfirmClose('save')}>Salva</Button>
          </div>
        }
      >
        <span />
      </Modal>

      <Modal
        isOpen={replacePrompt}
        onClose={() => void handleConfirmReplacement('cancel')}
        title="Salvare prima di aprire un’altra mappa?"
        description="Le modifiche non salvate andranno perse se sostituisci la mappa aperta."
        size="sm"
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <Button variant="secondary" onClick={() => void handleConfirmReplacement('cancel')}>Annulla</Button>
            <Button variant="destructive-outline" onClick={() => void handleConfirmReplacement('discard')}>Non salvare</Button>
            <Button variant="default" onClick={() => void handleConfirmReplacement('save')}>Salva</Button>
          </div>
        }
      >
        <span />
      </Modal>

      <InstallInvite prompt={installPrompt} />
      <ToastContainer toasts={toasts} onDismiss={removeToast} />
    </div>
  );
};
