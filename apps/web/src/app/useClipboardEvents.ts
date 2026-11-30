import { useEffect } from 'react';
import { isDialogOpen } from './dialogOpen.js';
import type { AppController, TopicView } from '@xmap/core';
import type { MapEditing } from '../components/MapView.js';
import type { SelectionState } from './useSelection.js';
import type { ImageInsertSource } from './useImageInsert.js';
import type { AddToast } from './useToasts.js';
import { TEXT_FIELD } from './constants.js';
import { isImageFile } from './readImageBlob.js';

interface ClipboardEventsOptions {
  controller: AppController;
  editing: MapEditing | null;
  selectedTopic: TopicView | null;
  allTopics: TopicView[];
  selection: SelectionState;
  refreshState: () => void;
  addToast: AddToast;
  inMemoryClipboard: { current: string | null };
  insertImage: (file: Blob, source: ImageInsertSource) => Promise<void>;
  handleCopyTopic: (topicId?: string) => void;
  handleCutTopic: (topicId?: string) => void;
  /** true con una pagina sopra la mappa (Impostazioni): la mappa nascosta non riceve incolla, taglia né drop. */
  suspended: boolean;
}

/**
 * Eventi globali di clipboard e trascinamento sulla mappa: Ctrl+V (immagini, blocchi,
 * testo), Ctrl+C, Ctrl+X e drop di immagini. Ignorati dentro campi di testo e modali.
 */
export function useClipboardEvents({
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
  suspended,
}: ClipboardEventsOptions) {
  const { selectSingle, selectMany, exitSelectionMode, selectedTopicIds } = selection;

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || suspended) return;
      if (isDialogOpen()) return;
      if (editing) return;
      const target = e.target as Element | null;
      if (target?.closest?.(TEXT_FIELD)) return;

      // 1. Se c'è un'immagine, usa il flusso immagini esistente
      const items = e.clipboardData?.items;
      if (items) {
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              void insertImage(file, 'paste');
              return;
            }
          }
        }
      }

      // 2. Altrimenti testo / payload blocco XMap Studio
      const text = e.clipboardData?.getData('text/plain') || inMemoryClipboard.current;
      if (!text) return;

      const targetParentId =
        selectedTopic?.id ?? allTopics.find((t) => t.depth === 0)?.id ?? allTopics[0]?.id;
      if (!targetParentId) return;

      if (text.includes('"xmapStudioClipboard"')) {
        e.preventDefault();
        try {
          const { newIds } = controller.pasteTopic(targetParentId, text);
          selectMany(newIds);
          exitSelectionMode();
          refreshState();
          addToast('success', newIds.length > 1 ? `${newIds.length} blocchi incollati` : 'Blocco incollato');
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          addToast('error', `Impossibile incollare il blocco: ${msg}`, err);
        }
        return;
      }

      // Altrimenti se c'è un blocco selezionato e testo semplice, crea un sotto-blocco con quel testo
      const clean = text.trim();
      if (clean.length > 0 && selectedTopic) {
        e.preventDefault();
        try {
          const { newId } = controller.addTopic(selectedTopic.id, clean);
          selectSingle(newId);
          exitSelectionMode();
          refreshState();
          addToast('success', 'Nuovo blocco creato dal testo');
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          addToast('error', `Impossibile creare il blocco: ${msg}`, err);
        }
      }
    };

    // Testo selezionato nella pagina (note, popover, …): copia e taglia restano quelli nativi.
    const hasTextSelection = () => {
      const sel = window.getSelection();
      return Boolean(sel && !sel.isCollapsed && sel.toString().trim().length > 0);
    };

    const onCopy = (e: ClipboardEvent) => {
      if (suspended || editing || hasTextSelection()) return;
      if (isDialogOpen()) return;
      const target = e.target as Element | null;
      if (target?.closest?.(TEXT_FIELD)) return;
      if (!selectedTopic) return;

      e.preventDefault();
      handleCopyTopic(selectedTopic.id);
    };

    const onCut = (e: ClipboardEvent) => {
      if (suspended || editing || hasTextSelection()) return;
      if (isDialogOpen()) return;
      const target = e.target as Element | null;
      if (target?.closest?.(TEXT_FIELD)) return;
      if (!selectedTopic) return;
      // Radice da sola: niente da tagliare. Con altri blocchi selezionati la radice si salta.
      if (selectedTopic.depth === 0 && selectedTopicIds.length <= 1) return;

      e.preventDefault();
      handleCutTopic(selectedTopic.id);
    };

    const onDragOver = (e: DragEvent) => {
      const types = e.dataTransfer?.types;
      if (types && Array.from(types).includes('Files')) {
        e.preventDefault();
      }
    };

    const onDrop = (e: DragEvent) => {
      if (e.defaultPrevented) return;
      if (suspended) {
        // Niente inserimento nella mappa nascosta, ma nemmeno navigazione verso il file trascinato.
        e.preventDefault();
        return;
      }
      if (editing) return;
      const files = e.dataTransfer?.files;
      if (!files || files.length === 0) return;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (isImageFile(file)) {
          e.preventDefault();
          void insertImage(file, 'drop');
          return;
        }
      }
    };

    window.addEventListener('paste', onPaste);
    window.addEventListener('copy', onCopy);
    window.addEventListener('cut', onCut);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('copy', onCopy);
      window.removeEventListener('cut', onCut);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [editing, insertImage, controller, selectedTopic, allTopics, refreshState, addToast, handleCopyTopic, handleCutTopic, selectSingle, selectMany, exitSelectionMode, selectedTopicIds, inMemoryClipboard, suspended]);
}
