import type { LayoutNode, Point } from '@xmap/core';
import type { MenuItem } from '@xmap/ui-kit';
import {
  Braces,
  ClipboardPaste,
  Copy,
  CopyPlus,
  CornerDownLeft,
  Edit3,
  Eraser,
  ImagePlus,
  ListTree,
  Maximize2,
  Network,
  Scissors,
  Sigma,
  SpellCheck,
  SquarePlus,
  Trash2,
} from 'lucide-react';
import type { MapHandlers } from './types.js';

/** Dipendenze dei menu: i callback sono letti da `handlers` al clic, così i menu restano aggiornati. */
export interface MenuContext {
  handlers: { readonly current: MapHandlers };
  canPaste: boolean;
  canAddSummary: boolean;
  /** Parole del titolo non trovate nei dizionari: il menu propone di ignorarle. */
  misspelled?: readonly string[];
  onIgnoreWord?: (word: string) => void;
}

/** Oltre questo numero di parole il menu diventerebbe un elenco: si rivede il resto dopo. */
const MAX_SPELL_ITEMS = 3;

/** Voci del menu contestuale di un blocco. */
export function nodeMenuItems(
  node: LayoutNode,
  { handlers, canPaste, canAddSummary, misspelled = [], onIgnoreWord }: MenuContext
): MenuItem[] {
  const isRoot = node.depth === 0;
  // I blocchi liberi non hanno fratelli: si affiancano solo trascinandoli.
  const noSiblings = isRoot || Boolean(node.floating);
  const isText = node.kind === 'text';

  const spellItems: MenuItem[] = onIgnoreWord
    ? misspelled.slice(0, MAX_SPELL_ITEMS).map((word) => ({
        id: `spell-ignore-${word}`,
        label: `Ignora «${word}»`,
        icon: <SpellCheck className="size-4" />,
        onSelect: () => onIgnoreWord(word),
      }))
    : [];

  const items: MenuItem[] = [
    ...spellItems,
    {
      id: 'add-child',
      label: 'Aggiungi sotto-blocco',
      shortcut: 'Tab',
      separatorBefore: spellItems.length > 0,
      icon: <CornerDownLeft className="size-4" />,
      onSelect: () => handlers.current.onAddChild?.(node.id),
    },
    {
      id: 'add-sibling',
      label: 'Aggiungi blocco fratello',
      shortcut: 'Invio',
      icon: <ListTree className="size-4" />,
      disabled: noSiblings,
      onSelect: () => handlers.current.onAddSibling?.(node.id, 'after'),
    },
    {
      id: 'add-sibling-before',
      label: 'Aggiungi fratello prima',
      shortcut: 'Maiusc+Invio',
      icon: <ListTree className="size-4" />,
      disabled: noSiblings,
      onSelect: () => handlers.current.onAddSibling?.(node.id, 'before'),
    },
    {
      id: 'edit-text',
      label: 'Modifica testo',
      shortcut: 'F2',
      separatorBefore: true,
      disabled: node.kind === 'image',
      icon: <Edit3 className="size-4" />,
      onSelect: () => {
        if (isText && handlers.current.onStartEdit) {
          handlers.current.onStartEdit(node.id);
        } else {
          handlers.current.onOpenLatex(node.id);
        }
      },
    },
    {
      id: 'latex',
      label: 'Formula LaTeX',
      shortcut: 'Ctrl+Maiusc+L',
      icon: <Sigma className="size-4" />,
      onSelect: () => handlers.current.onOpenLatex(node.id),
    },
    {
      id: 'connect-arrow',
      label: 'Collega con freccia…',
      separatorBefore: true,
      icon: <Network className="size-4" />,
      onSelect: () => handlers.current.onStartConnectRelationship?.(node.id),
    },
    {
      id: 'copy',
      label: 'Copia',
      shortcut: 'Ctrl+C',
      icon: <Copy className="size-4" />,
      onSelect: () => handlers.current.onCopyTopic?.(node.id),
    },
    {
      id: 'cut',
      label: 'Taglia',
      shortcut: 'Ctrl+X',
      icon: <Scissors className="size-4" />,
      disabled: isRoot,
      onSelect: () => handlers.current.onCutTopic?.(node.id),
    },
    {
      id: 'paste',
      label: 'Incolla',
      shortcut: 'Ctrl+V',
      icon: <ClipboardPaste className="size-4" />,
      disabled: !canPaste,
      onSelect: () => handlers.current.onPasteTopic?.(node.id),
    },
    {
      id: 'duplicate',
      label: 'Duplica',
      shortcut: 'Ctrl+D',
      icon: <CopyPlus className="size-4" />,
      disabled: isRoot,
      onSelect: () => handlers.current.onDuplicateTopic?.(node.id),
    },
    {
      id: 'summary',
      label: 'Sommario',
      shortcut: 'Ctrl+]',
      separatorBefore: true,
      icon: <Braces className="size-4" />,
      disabled: !canAddSummary,
      onSelect: () => handlers.current.onAddSummary?.(),
    },
    {
      id: 'remove-keep-children',
      label: 'Rimuovi solo questo blocco',
      separatorBefore: true,
      icon: <Eraser className="size-4" />,
      disabled: isRoot,
      onSelect: () => handlers.current.onRemoveTopicKeepChildren?.(node.id),
    },
    {
      id: 'delete',
      label: 'Elimina',
      shortcut: 'Canc',
      icon: <Trash2 className="size-4" />,
      danger: true,
      disabled: isRoot,
      onSelect: () => handlers.current.onDeleteTopic?.(node.id),
    },
  ];

  return items;
}

/**
 * Voci del menu contestuale dello sfondo; `onFit` adatta la mappa alla finestra. `anchor` è il punto
 * cliccato (radice del foglio e posizione relativa al suo centro), dove nascono blocchi e immagini liberi.
 */
export function backgroundMenuItems(
  { handlers, canPaste }: MenuContext,
  onFit: () => void,
  anchor: { rootId: string; position: Point } | null
): MenuItem[] {
  return [
    {
      id: 'bg-floating-topic',
      label: 'Blocco libero qui',
      icon: <SquarePlus className="size-4" />,
      disabled: !anchor || !handlers.current.onAddFloatingTopic,
      onSelect: () => anchor && handlers.current.onAddFloatingTopic?.(anchor.rootId, anchor.position),
    },
    {
      id: 'bg-floating-image',
      label: 'Immagine libera qui…',
      icon: <ImagePlus className="size-4" />,
      disabled: !anchor || !handlers.current.onAddFloatingImage,
      onSelect: () => anchor && handlers.current.onAddFloatingImage?.(anchor.rootId, anchor.position),
    },
    {
      id: 'bg-paste',
      label: 'Incolla',
      separatorBefore: true,
      shortcut: 'Ctrl+V',
      icon: <ClipboardPaste className="size-4" />,
      disabled: !canPaste,
      onSelect: () => handlers.current.onPasteTopic?.(undefined, anchor ?? undefined),
    },
    {
      id: 'bg-fit',
      label: 'Adatta alla finestra',
      icon: <Maximize2 className="size-4" />,
      onSelect: () => onFit(),
    },
  ];
}
