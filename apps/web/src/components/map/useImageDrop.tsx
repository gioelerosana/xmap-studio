import React, { useCallback, useState } from 'react';
import type { Point } from '@xmap/core';
import { isImageFile } from '../../app/readImageBlob.js';

/** Dove andrebbe l'immagine rilasciata ora: su un blocco (sotto-blocco) o sullo sfondo (libera). */
interface DropHint {
  x: number;
  y: number;
  topic?: { id: string; label: string; rect: { left: number; top: number; width: number; height: number } };
}

/** Distanza fra le immagini libere rilasciate insieme, così non si coprono. */
const FLOATING_STEP = 40;

interface ImageDropOptions {
  containerRef: React.RefObject<HTMLDivElement | null>;
  floatAnchorAt: (clientX: number, clientY: number) => { rootId: string; position: Point } | null;
  topicLabel: (topicId: string) => string;
  onAddFloatingImage?: (rootId: string, position: Point, file?: File) => void;
  onDropImageOnTopic?: (topicId: string, files: File[]) => void;
}

/** Il trascinamento porta file? Durante `dragover` i file non si leggono, solo i tipi. */
function carriesFiles(e: React.DragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes('Files');
}

function topicUnder(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? (target.closest('[data-node-id]') as HTMLElement | null) : null;
}

/**
 * Immagini trascinate sulla mappa: rilasciate su un blocco diventano suoi sotto-blocchi,
 * rilasciate sullo sfondo diventano immagini libere in quel punto. Mentre si trascina,
 * un'etichetta accanto al puntatore dice quale delle due succederà.
 */
export function useImageDrop({ containerRef, floatAnchorAt, topicLabel, onAddFloatingImage, onDropImageOnTopic }: ImageDropOptions) {
  const [hint, setHint] = useState<DropHint | null>(null);
  const enabled = Boolean(onAddFloatingImage || onDropImageOnTopic);

  const onDragOver = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (!enabled || !carriesFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      const box = containerRef.current?.getBoundingClientRect();
      if (!box) return;
      const el = onDropImageOnTopic ? topicUnder(e.target) : null;
      const id = el?.getAttribute('data-node-id');
      const x = e.clientX - box.left;
      const y = e.clientY - box.top;
      if (el && id) {
        const r = el.getBoundingClientRect();
        setHint({
          x,
          y,
          topic: {
            id,
            label: topicLabel(id),
            rect: { left: r.left - box.left, top: r.top - box.top, width: r.width, height: r.height },
          },
        });
      } else {
        setHint({ x, y });
      }
    },
    [enabled, containerRef, onDropImageOnTopic, topicLabel]
  );

  const onDragLeave = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      // `dragleave` arriva anche passando da un figlio all'altro: si spegne solo uscendo dalla mappa.
      const next = e.relatedTarget;
      if (next instanceof Node && containerRef.current?.contains(next)) return;
      setHint(null);
    },
    [containerRef]
  );

  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      setHint(null);
      if (!enabled || e.defaultPrevented) return;
      const files = Array.from(e.dataTransfer?.files ?? []).filter(isImageFile);
      if (files.length === 0) return;
      const topicId = onDropImageOnTopic ? topicUnder(e.target)?.getAttribute('data-node-id') : null;
      if (topicId && onDropImageOnTopic) {
        e.preventDefault();
        onDropImageOnTopic(topicId, files);
        return;
      }
      const anchor = onAddFloatingImage && floatAnchorAt(e.clientX, e.clientY);
      if (!anchor || !onAddFloatingImage) return;
      e.preventDefault();
      files.forEach((file, i) => {
        const shift = i * FLOATING_STEP;
        onAddFloatingImage(anchor.rootId, { x: anchor.position.x + shift, y: anchor.position.y + shift }, file);
      });
    },
    [enabled, onDropImageOnTopic, onAddFloatingImage, floatAnchorAt]
  );

  const overlay = hint ? (
    <>
      {hint.topic && (
        <div
          aria-hidden
          className="pointer-events-none absolute z-30 rounded-lg outline-2 outline-offset-4 outline-dashed outline-primary"
          style={{
            left: hint.topic.rect.left,
            top: hint.topic.rect.top,
            width: hint.topic.rect.width,
            height: hint.topic.rect.height,
          }}
        />
      )}
      <div
        aria-hidden
        className="pointer-events-none absolute z-30 max-w-64 truncate rounded-md border surface-glass px-2 py-1 text-xs text-foreground shadow-composer"
        style={{ left: hint.x + 14, top: hint.y + 14 }}
      >
        {hint.topic ? `Sotto-blocco di «${hint.topic.label}»` : 'Immagine libera qui'}
      </div>
    </>
  ) : null;

  return { onDragOver, onDragLeave, onDrop, overlay };
}
