import { useCallback } from 'react';
import type { AppController, Point, TopicView } from '@xmap/core';
import type { SelectionState } from './useSelection.js';
import type { AddToast } from './useToasts.js';
import { readImageBlob } from './readImageBlob.js';
import { isPlaceholderTitle } from './constants.js';

/** Da dove arriva l'immagine: cambia solo il messaggio di conferma. */
export type ImageInsertSource = 'paste' | 'drop' | 'picker';

interface ImageInsertOptions {
  controller: AppController;
  selectedTopic: TopicView | null;
  allTopics: TopicView[];
  refreshState: () => void;
  addToast: AddToast;
  selection: SelectionState;
}

type DecodedImage = Awaited<ReturnType<typeof readImageBlob>>;

/**
 * Blocco appena creato e ancora vuoto (titolo segnaposto, niente figli né immagine): l'immagine
 * incollata ne prende il posto invece di finirgli sotto come figlio. La radice resta esclusa.
 */
function isPlaceholderTopic(topic: TopicView): boolean {
  return topic.depth > 0 && topic.kind === 'text' && topic.childCount === 0 && isPlaceholderTitle(topic.title);
}

/**
 * Inserimento di immagini da incolla, trascinamento o selettore file. Una sola funzione
 * decide dove va l'immagine, così i tre canali si comportano allo stesso modo.
 */
export function useImageInsert({
  controller,
  selectedTopic,
  allTopics,
  refreshState,
  addToast,
  selection,
}: ImageInsertOptions) {
  const { selectedTopicIds, setSelectedTopicId, selectSingle, exitSelectionMode } = selection;

  const insertImage = useCallback(
    async (file: Blob, source: ImageInsertSource, opts?: { replaceTopicId?: string; targetTopicId?: string; keepPlaceholder?: boolean }) => {
      try {
        const image: DecodedImage = await readImageBlob(file);
        const size = { width: image.width, height: image.height };

        // Rilasciata su un blocco preciso: conta quel blocco, non la selezione. Se è un blocco
        // appena creato e vuoto ne prende il posto, altrimenti diventa un suo sotto-blocco.
        if (opts?.targetTopicId) {
          const target = allTopics.find((t) => t.id === opts.targetTopicId);
          if (target && !opts.keepPlaceholder && isPlaceholderTopic(target)) {
            controller.setTopicImage(target.id, image.bytes, image.mimeType, size, { clearTitle: true });
            selectSingle(target.id);
          } else {
            const { newId } = controller.addImageTopic(opts.targetTopicId, image.bytes, image.mimeType, size);
            selectSingle(newId);
          }
          exitSelectionMode();
          refreshState();
          addToast('success', 'Immagine aggiunta al blocco');
          return;
        }

        // Blocco vuoto da sostituire: indicato da chi chiama (incolla nell'editor del titolo, che
        // ha già controllato il testo scritto) o selezionato da solo.
        const replaceId =
          opts?.replaceTopicId ??
          (selectedTopic && selectedTopicIds.length <= 1 && isPlaceholderTopic(selectedTopic)
            ? selectedTopic.id
            : undefined);
        if (replaceId) {
          controller.setTopicImage(replaceId, image.bytes, image.mimeType, size, { clearTitle: true });
          selectSingle(replaceId);
          exitSelectionMode();
          refreshState();
          addToast('success', source === 'paste' ? 'Immagine incollata nel blocco' : 'Immagine inserita nel blocco');
          return;
        }

        // Un solo sommario selezionato: l'immagine diventa il contenuto del sommario stesso.
        if (selectedTopic?.group === 'summary' && selectedTopicIds.length === 1) {
          controller.setTopicImage(selectedTopic.id, image.bytes, image.mimeType, size);
          refreshState();
          addToast('success', 'Immagine inserita nel sommario');
          return;
        }

        // Più fratelli selezionati: l'immagine diventa il sommario di quell'intervallo.
        if (selectedTopicIds.length > 1 && controller.siblingRange(selectedTopicIds)) {
          const { summaryTopicId } = controller.addSummaryImageForSiblings(
            selectedTopicIds,
            image.bytes,
            image.mimeType,
            size
          );
          selectSingle(summaryTopicId);
          exitSelectionMode();
          refreshState();
          addToast('success', source === 'paste' ? 'Immagine incollata come sommario' : 'Immagine aggiunta come sommario');
          return;
        }

        // Altrimenti è un nuovo sotto-blocco immagine del blocco selezionato (o della radice).
        const targetParentId =
          selectedTopic?.id ?? allTopics.find((t) => t.depth === 0)?.id ?? allTopics[0]?.id;
        if (!targetParentId) return;

        const { newId } = controller.addImageTopic(targetParentId, image.bytes, image.mimeType, size);
        setSelectedTopicId(newId);
        exitSelectionMode();
        refreshState();
        addToast(
          'success',
          source === 'paste' ? 'Immagine incollata sulla mappa' : 'Immagine aggiunta alla mappa'
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        addToast('error', `Impossibile aggiungere l'immagine: ${msg}`, err);
      }
    },
    [
      controller,
      selectedTopic,
      selectedTopicIds,
      allTopics,
      refreshState,
      addToast,
      setSelectedTopicId,
      selectSingle,
      exitSelectionMode,
    ]
  );

  /**
   * Immagine libera (blocco `detached` con la sola immagine) nel punto della mappa: da `file`
   * se c'è (trascinata sullo sfondo), altrimenti dal selettore di file.
   */
  const insertFloatingImage = useCallback(
    (rootId: string, position: Point, file?: Blob) => {
      const insert = async (blob: Blob) => {
        try {
          const image: DecodedImage = await readImageBlob(blob);
          const size = { width: image.width, height: image.height };
          const { newId } = controller.addFloatingImageTopic(rootId, position, image.bytes, image.mimeType, size);
          selectSingle(newId);
          exitSelectionMode();
          refreshState();
          addToast('success', 'Immagine libera aggiunta: collegala con «Collega con freccia…»');
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          addToast('error', `Impossibile aggiungere l'immagine: ${msg}`, err);
        }
      };
      if (file) {
        void insert(file);
        return;
      }
      // Il selettore si apre nello stesso gesto del clic sul menu, come richiedono i browser.
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.addEventListener('change', () => {
        const chosen = input.files?.[0];
        if (chosen) void insert(chosen);
      });
      input.click();
    },
    [controller, refreshState, addToast, selectSingle, exitSelectionMode]
  );

  return { insertImage, insertFloatingImage };
}
