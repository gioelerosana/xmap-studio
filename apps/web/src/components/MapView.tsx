import React, { useCallback, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { titleBaseFontPx, type BoundaryFrame, type Layout, type LayoutNode, type Point, type TitleRun } from '@xmap/core';
import { Braces, CornerDownLeft, Edit3, Network, Plus, Trash2 } from 'lucide-react';
import { Button, IconButton, Separator, cn } from '@xmap/ui-kit';
import { BoundaryLayer } from './map/BoundaryLayer.js';
import { ContextMenu } from './map/ContextMenu.js';
import { NodeEditor } from './map/NodeEditor.js';
import { RelationshipLayer } from './map/RelationshipLayer.js';
import { buildDragIndex } from './map/dragTarget.js';
import { backgroundMenuItems, nodeMenuItems } from './map/menus.js';
import { MapEdges } from './map/MapEdges.js';
import { ZoomControls } from './map/MapControls.js';
import { COMPACT_QUERY } from '../app/constants.js';
import { NodeCard } from './map/NodeCard.js';
import { TopicDragOverlay } from './map/TopicDragOverlay.js';
import { useMathJaxVersion } from '../mathReady.js';
import { buildFormulaSvgCache, buildResourceUrls } from './map/assets.js';
import { nodeLook } from './map/nodeLook.js';
import { useAutoFit } from './map/useAutoFit.js';
import { useMapGestures } from './map/useMapGestures.js';
import { useMapShortcuts } from './map/useMapShortcuts.js';
import { useMediaQuery } from './map/useMediaQuery.js';
import { useRevealNode } from './map/useRevealNode.js';
import { useTopicResize } from './map/useTopicResize.js';
import { useImageDrop } from './map/useImageDrop.js';
import { useViewport } from './map/useViewport.js';
import type { ContextMenuState, DragOverlay, MapHandlers, MapViewProps } from './map/types.js';
import { SpellContext } from '../spell/SpellContext.js';
import { ignoreWord, misspelledWords, useSpellChecker } from '../spell/spellcheck.js';

export type { MapEditing, MapViewProps } from './map/types.js';

const NO_BOUNDARIES: readonly BoundaryFrame[] = [];

export const MapView: React.FC<MapViewProps> = ({
  layout,
  boundaries = NO_BOUNDARIES,
  viewKey,
  selectedTopicId,
  selectedTopicIds,
  onSelectTopic,
  onSelectTopics,
  onClearSelection,
  selectionMode,
  onOpenLatex,
  onAddChild,
  onAddSibling,
  onDeleteTopic,
  onRemoveTopicKeepChildren,
  onToggleCollapse,
  resourceResolver,
  darkMode = true,
  zen = false,
  structure,
  onStructureChange,
  onMoveTopic,
  onMoveTopics,
  onMoveFloatingTopic,
  onAddFloatingTopic,
  onAddFloatingImage,
  onDropImageOnTopic,
  onRelationshipControlPointsChange,
  onResizeTopicWidth,
  onResizeTopicImage,
  editing = null,
  onStartEdit,
  onCommitEdit,
  onCancelEdit,
  onPasteImageInEdit,
  onAddSummary,
  canAddSummary = false,
  onCopyTopic,
  onCutTopic,
  onPasteTopic,
  onDuplicateTopic,
  onStartConnectRelationship,
  canPaste = false,
  isConnectingRelationship = false,
  onConnectRelationshipTarget,
  mapControlsSlot = null,
}) => {
  const isCoarse = useMediaQuery('(pointer: coarse)');
  const compact = useMediaQuery(COMPACT_QUERY);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const viewport = useViewport(layout);
  const spell = useSpellChecker();
  const { view, containerRef, svgRef, viewportGroupRef, toolbarRef, editorLayerRef, selectedNodeRef, toWorld, zoomByButton, fitToView, fitAnimated } = viewport;
  const [selectedRelationshipId, setSelectedRelationshipId] = useState<string | undefined>();
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [dragOverlay, setDragOverlay] = useState<DragOverlay | null>(null);
  // Rettangolo della selezione ad area: posizionato dai gesti direttamente nel DOM.
  const marqueeRef = useRef<HTMLDivElement>(null);
  const layoutRef = useRef<Layout | null>(layout);
  layoutRef.current = layout;
  const dragIndex = useMemo(() => (layout ? buildDragIndex(layout) : null), [layout]);
  const dragIndexRef = useRef(dragIndex);
  dragIndexRef.current = dragIndex;
  const selectedTopicIdRef = useRef(selectedTopicId);
  selectedTopicIdRef.current = selectedTopicId;
  const selectedTopicIdsRef = useRef(selectedTopicIds);
  selectedTopicIdsRef.current = selectedTopicIds;
  const hasContent = Boolean(layout && layout.nodes.length > 0);

  // Callback in un ref: il contenuto memoizzato non si ricostruisce se il genitore le ricrea.
  const handlersValue: MapHandlers = {
    onSelectTopic,
    onSelectTopics,
    selectionMode,
    onOpenLatex,
    onAddChild,
    onAddSibling,
    onDeleteTopic,
    onRemoveTopicKeepChildren,
    onToggleCollapse,
    onMoveTopic,
    onMoveTopics,
    onMoveFloatingTopic,
    onAddFloatingTopic,
    onAddFloatingImage,
    onRelationshipControlPointsChange,
    onStartEdit,
    onAddSummary,
    onResizeTopicWidth,
    onResizeTopicImage,
    onCopyTopic,
    onCutTopic,
    onPasteTopic,
    onDuplicateTopic,
    onStartConnectRelationship,
    isConnectingRelationship,
    onConnectRelationshipTarget,
  };
  const handlers = useRef(handlersValue);
  handlers.current = handlersValue;
  const onCommitEditRef = useRef(onCommitEdit);
  onCommitEditRef.current = onCommitEdit;

  // Editor smontato senza blur (il blocco è sparito dal layout) con il testo cambiato: si conferma
  // sul blocco aperto all'inizio, con le callback dell'ultimo render (il genitore cerca il blocco
  // tra i topic correnti e, se non c'è più, non scrive nulla; non chiude un editing nel frattempo
  // passato a un altro blocco).
  const commitUnmountedEdit = useCallback((topicId: string, text: string, runs?: TitleRun[]) => {
    onCommitEditRef.current?.(topicId, text, 'blur', runs);
  }, []);

  const { effectiveLayout, startResize } = useTopicResize({ layout, toWorld, handlers });
  useAutoFit({ layout, viewKey, selectedTopicId, viewport });
  useMapGestures(viewport, {
    hasContent,
    layoutRef,
    dragIndexRef,
    handlers,
    editingRef,
    selectedTopicIdRef,
    selectedTopicIdsRef,
    setContextMenu,
    setSelectedRelationshipId,
    setDragOverlay,
    marqueeRef,
  });

  const selectedNode = useMemo(() => {
    if (!effectiveLayout || !selectedTopicId) return null;
    return effectiveLayout.nodes.find((n) => n.id === selectedTopicId) || null;
  }, [effectiveLayout, selectedTopicId]);

  selectedNodeRef.current = selectedNode;

  const editingNode = useMemo(() => {
    if (!effectiveLayout || !editing) return null;
    return effectiveLayout.nodes.find((n) => n.id === editing.id) || null;
  }, [effectiveLayout, editing]);
  const editingId = editing?.id;

  useRevealNode({ viewport, editing, editingNode });
  useMapShortcuts({ selectedTopicId, editing, handlers });

  const menuContext = { handlers, canPaste, canAddSummary };
  const buildNodeMenuItems = (nodeId: string) => {
    const node = layout?.nodes.find((n) => n.id === nodeId);
    if (!node) return [];
    const title = node.titleRuns?.map((run) => run.text).join('') || node.displayTitle || node.title || '';
    return nodeMenuItems(node, { ...menuContext, misspelled: misspelledWords(spell, title), onIgnoreWord: ignoreWord });
  };
  // Punto dello sfondo (coordinate client) → radice più vicina e posizione relativa al suo centro,
  // nella stessa convenzione di `position` dei blocchi liberi.
  const floatAnchorAt = useCallback(
    (clientX: number, clientY: number): { rootId: string; position: Point } | null => {
      const l = layoutRef.current;
      if (!l) return null;
      const wp = toWorld(clientX, clientY);
      let best: { rootId: string; position: Point; dist: number } | null = null;
      for (const n of l.nodes) {
        if (n.depth !== 0 || n.floating) continue;
        const position = { x: wp.x - (n.x + n.w / 2), y: wp.y - (n.y + n.h / 2) };
        const dist = Math.hypot(position.x, position.y);
        if (!best || dist < best.dist) best = { rootId: n.id, position, dist };
      }
      return best && { rootId: best.rootId, position: best.position };
    },
    [toWorld]
  );
  const topicLabel = useCallback(
    (topicId: string) => {
      const node = layoutRef.current?.nodes.find((n) => n.id === topicId);
      if (!node) return 'blocco';
      if (node.kind === 'image' && !node.title.trim()) return 'immagine';
      return node.displayTitle.trim() || node.title.trim() || 'blocco senza titolo';
    },
    []
  );
  const imageDrop = useImageDrop({ containerRef, floatAnchorAt, topicLabel, onAddFloatingImage, onDropImageOnTopic });
  const buildBackgroundMenuItems = (x: number, y: number) =>
    backgroundMenuItems(menuContext, fitToView, floatAnchorAt(x, y));

  const resourceUrls = useMemo(() => buildResourceUrls(layout, resourceResolver), [layout, resourceResolver]);
  // Le formule in caricamento (glifi non ancora arrivati) si disegnano alla nuova versione di MathJax.
  const mathVersion = useMathJaxVersion();
  const formulaSvgCache = useMemo(() => buildFormulaSvgCache(layout, darkMode), [layout, darkMode, mathVersion]);

  // Callback stabili (solo ref e setter): i NodeCard memoizzati non si ri-renderizzano a ogni cambio di selezione.
  const selectNode = useCallback((node: LayoutNode, e: React.MouseEvent<SVGGElement>) => {
    e.stopPropagation();
    if (handlers.current.isConnectingRelationship) {
      handlers.current.onConnectRelationshipTarget?.(node.id);
      return;
    }
    setSelectedRelationshipId(undefined);
    const isMulti = e.shiftKey || e.ctrlKey || e.metaKey;
    handlers.current.onSelectTopic(
      node.id,
      isMulti ? { shiftKey: e.shiftKey, ctrlKey: e.ctrlKey || e.metaKey } : undefined
    );
  }, []);
  const activateNode = useCallback((node: LayoutNode, e: React.MouseEvent<SVGGElement>) => {
    e.stopPropagation();
    // I blocchi di testo si modificano in place (anche su touch), le formule nell'editor LaTeX.
    if (editingRef.current?.id === node.id) return;
    // In modalità selezione il doppio tap alterna solo la selezione, non apre editor.
    if (handlers.current.selectionMode) return;
    if (node.kind === 'text' && handlers.current.onStartEdit) {
      handlers.current.onStartEdit(node.id);
    } else if (node.kind === 'equation') {
      handlers.current.onOpenLatex(node.id);
    }
  }, []);
  const toggleCollapse = useCallback((topicId: string) => handlers.current.onToggleCollapse(topicId), []);
  const resetWidth = useCallback(
    (topicId: string) => handlers.current.onResizeTopicWidth?.(topicId, null),
    []
  );

  // Contenuto pesante dell'SVG: dipende solo da layout/selezione/tema, non da zoom
  // e pan, così durante i gesti React non lo ricostruisce.
  const content = useMemo(() => {
    const l = effectiveLayout;
    if (!l) return null;
    const selectedSet = new Set(selectedTopicIds && selectedTopicIds.length > 0 ? selectedTopicIds : []);
    if (selectedTopicId) selectedSet.add(selectedTopicId);

    return (
      <>
        <defs>
          <pattern
            id="map-dot-grid"
            x="0"
            y="0"
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="2" cy="2" r="1" fill="var(--map-grid-dot)" />
          </pattern>

        </defs>

        <rect
          id="map-bg"
          data-print-hide
          x={-15000}
          y={-15000}
          width={45000}
          height={45000}
          fill="url(#map-dot-grid)"
        />

        <BoundaryLayer boundaries={boundaries} />

        <MapEdges layout={l} />

        {l.nodes.map((node) => (
          <NodeCard
            key={node.id}
            node={node}
            look={nodeLook(node, darkMode)}
            isSelected={selectedSet.has(node.id)}
            isPrimary={node.id === selectedTopicId}
            isEditing={editingId === node.id}
            formulaSvg={formulaSvgCache.get(node.id)}
            imageUrl={node.imageSrc ? resourceUrls.get(node.imageSrc) : undefined}
            isCoarse={isCoarse}
            onSelect={selectNode}
            onActivate={activateNode}
            onToggleCollapse={toggleCollapse}
            onResetWidth={resetWidth}
            onStartResize={startResize}
          />
        ))}

        {/* Relazioni dopo i blocchi: le maniglie di piegatura devono restare cliccabili anche
            sopra i blocchi. `data-map-ui` esclude il layer da pan e drag del contenitore. */}
        <g data-map-ui>
          <RelationshipLayer
            relationships={l.relationships}
            nodes={l.nodes}
            selectedRelationshipId={selectedRelationshipId}
            onSelectRelationship={setSelectedRelationshipId}
            onControlPointsChange={(relId, points) =>
              handlers.current.onRelationshipControlPointsChange?.(relId, points)
            }
            toWorld={toWorld}
            darkMode={darkMode}
          />
        </g>
      </>
    );
  }, [effectiveLayout, boundaries, selectedTopicId, selectedTopicIds, selectedRelationshipId, darkMode, resourceUrls, formulaSvgCache, toWorld, isCoarse, startResize, selectNode, activateNode, toggleCollapse, resetWidth, editingId]);

  if (!layout || layout.nodes.length === 0) {
    return (
      <div className="flex-1 h-full flex flex-col items-center justify-center gap-3 p-8 text-center select-none bg-background">
        <div className="flex size-10 items-center justify-center rounded-lg bg-muted">
          <Network className="size-5 text-muted-foreground" />
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium text-foreground">Nessuna mappa da visualizzare.</p>
          <p className="text-xs text-muted-foreground">Apri un file .xmind o creane uno nuovo per iniziare.</p>
        </div>
      </div>
    );
  }

  return (
    <SpellContext.Provider value={spell}>
    <div
      ref={containerRef}
      className={cn(
        'relative flex-1 h-full w-full overflow-clip bg-(--map-canvas) select-none touch-none [-webkit-touch-callout:none] [-webkit-tap-highlight-color:transparent] cursor-grab active:cursor-grabbing transition-colors duration-150',
        dragOverlay && 'cursor-grabbing!',
        (isConnectingRelationship || selectionMode) && 'cursor-crosshair!'
      )}
      onClick={(e) => {
        // Click o tap sullo sfondo: deseleziona relazione e blocchi (con Maiusc/Ctrl o in modalità selezione la selezione resta).
        const t = e.target as Element;
        if (t !== e.currentTarget && t.tagName !== 'svg' && t.id !== 'map-bg') return;
        setSelectedRelationshipId(undefined);
        if (isConnectingRelationship || selectionMode || e.shiftKey || e.ctrlKey || e.metaKey) return;
        onClearSelection?.();
      }}
      // Immagini rilasciate: su un blocco ne diventano sotto-blocchi, sullo sfondo immagini libere.
      // Il gestore globale (`useClipboardEvents`) resta per i rilasci fuori dalla mappa.
      onDragOver={imageDrop.onDragOver}
      onDragLeave={imageDrop.onDragLeave}
      onDrop={imageDrop.onDrop}
    >
      {imageDrop.overlay}
      {/* Controlli di vista e zoom (nascosti in modalità Zen): flottanti in basso a destra; sotto `sm`
          stanno nel pannello "Vista e zoom" della barra degli strumenti, solo mentre è aperto. */}
      {!zen &&
        (compact ? (
          mapControlsSlot &&
          createPortal(
            <ZoomControls
              embedded
              structure={structure}
              onStructureChange={onStructureChange}
              zoom={view.k}
              onZoom={zoomByButton}
              onFit={fitAnimated}
            />,
            mapControlsSlot,
          )
        ) : (
          <ZoomControls
            structure={structure}
            onStructureChange={onStructureChange}
            zoom={view.k}
            onZoom={zoomByButton}
            onFit={fitAnimated}
          />
        ))}

      {/* Barra contestuale flottante sul nodo selezionato: visibile solo su dispositivi touch (pointer: coarse), nascosta in modalità Zen */}
      {!zen && isCoarse && selectedNode && (
        <div
          ref={toolbarRef}
          data-map-ui
          // Niente focus sui pulsanti: le scorciatoie da tastiera sulla mappa restano attive.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute z-20 pointer-events-auto flex items-center gap-0.5 p-1 surface-glass border rounded-xl shadow-composer max-w-[calc(100%-16px)]"
          style={{ transform: 'translateY(-100%)' }}
        >
          {onAddChild && (
            <Button
              variant="ghost"
              size="sm"
              className="px-2 sm:px-[9px] text-xs sm:text-sm"
              icon={<Plus className="size-4" />}
              onClick={() => onAddChild(selectedNode.id)}
              title="Aggiungi sotto-blocco"
            >
              <span className="hidden min-[380px]:inline">Sotto-blocco</span>
              <span className="min-[380px]:hidden">Sotto</span>
            </Button>
          )}
          {onAddSibling && selectedNode.depth > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="px-2 sm:px-[9px] text-xs sm:text-sm"
              icon={<CornerDownLeft className="size-4" />}
              onClick={() => onAddSibling(selectedNode.id)}
              title="Aggiungi blocco fratello"
            >
              Fratello
            </Button>
          )}
          {onAddSummary && canAddSummary && (
            <Button
              variant="ghost"
              size="sm"
              className="px-2 sm:px-[9px] text-xs sm:text-sm"
              icon={<Braces className="size-4" />}
              onClick={onAddSummary}
              title="Crea sommario (Ctrl+])"
            >
              Sommario
            </Button>
          )}
          {selectedNode.kind !== 'image' && (
            <Button
              variant="ghost"
              size="sm"
              className="px-2 sm:px-[9px] text-xs sm:text-sm"
              icon={<Edit3 className="size-4" />}
              onClick={() =>
                selectedNode.kind === 'text' && onStartEdit
                  ? onStartEdit(selectedNode.id)
                  : onOpenLatex(selectedNode.id)
              }
              title={selectedNode.kind === 'text' ? 'Modifica il testo' : 'Modifica la formula'}
            >
              Modifica
            </Button>
          )}
          {selectedNode.depth > 0 && onDeleteTopic && (
            <>
              <Separator orientation="vertical" className="h-4 mx-0.5" />
              <IconButton
                size="sm"
                variant="ghost-destructive"
                label="Elimina blocco"
                onClick={() => onDeleteTopic(selectedNode.id)}
              >
                <Trash2 className="size-4" />
              </IconButton>
            </>
          )}
        </div>
      )}

      {/* Editor in place del titolo: stesso sistema di coordinate dell'SVG, quindi segue pan e zoom. */}
      {editingNode && editing && onCommitEdit && (
        <div
          ref={editorLayerRef}
          data-map-ui
          className="absolute left-0 top-0 z-10 size-0"
          style={{ transformOrigin: '0 0' }}
        >
          <NodeEditor
            key={editing.id}
            x={editingNode.x}
            y={editingNode.y}
            w={editingNode.w}
            h={editingNode.h}
            isRoot={editingNode.depth === 0}
            fontPx={titleBaseFontPx(editingNode.depth, editingNode.textStyle)}
            initialText={editing.mode === 'text' ? editing.text ?? '' : editingNode.title}
            initialRuns={editing.mode === 'text' ? undefined : editingNode.titleRuns}
            selectAll={editing.mode === 'all'}
            onCommit={(text, exit, runs) => onCommitEdit(editing.id, text, exit, runs)}
            onCancel={() => onCancelEdit?.()}
            topicId={editing.id}
            onUnmountCommit={commitUnmountedEdit}
            onPasteImage={onPasteImageInEdit && ((file) => onPasteImageInEdit(editing.id, file))}
          />
        </div>
      )}
      {/* Canvas SVG principale */}
      {/* overflow-visible: l'SVG ritaglia prima della trasformazione, quindi senza
          questa classe a zoom < 1 la mappa verrebbe tagliata a una frazione del canvas.
          Pan e zoom sono applicati imperativamente (useViewport), non da React: attributo
          `transform` del gruppo a riposo, trasformazione CSS dell'SVG solo durante i gesti. */}
      <svg
        ref={svgRef}
        data-map-canvas
        className="w-full h-full overflow-visible"
        style={{ transformOrigin: '0 0', textRendering: 'geometricPrecision' }}
      >
        <g ref={viewportGroupRef} data-map-viewport>
          <g data-map-content>
            {content}
          </g>
          <TopicDragOverlay dragOverlay={dragOverlay} layout={layout} darkMode={darkMode} />
        </g>
      </svg>

      <div
        ref={marqueeRef}
        aria-hidden
        className="pointer-events-none absolute left-0 top-0 z-10 hidden rounded-xs border border-primary bg-primary/10"
      />

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={
            contextMenu.target.type === 'node'
              ? buildNodeMenuItems(contextMenu.target.topicId)
              : buildBackgroundMenuItems(contextMenu.x, contextMenu.y)
          }
          onClose={() => setContextMenu(null)}
          ariaLabel={
            contextMenu.target.type === 'node'
              ? 'Menu contestuale blocco'
              : 'Menu contestuale mappa'
          }
        />
      )}
    </div>
    </SpellContext.Provider>
  );
};
