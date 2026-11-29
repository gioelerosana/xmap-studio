/** Campi di testo: le scorciatoie della mappa non si attivano dentro di essi. */
export const TEXT_FIELD = 'input,textarea,select,[contenteditable=""],[contenteditable="true"]';
export const INTERACTIVE = `${TEXT_FIELD},button,a,[role="button"],[role="menuitem"],[role="dialog"]`;

export const COMPACT_QUERY = '(max-width: 639px)';

/** Titoli con cui nascono i blocchi creati dall'app (Tab/Invio, «Blocco libero qui»). */
export const NEW_TOPIC_TITLE = 'Nuovo blocco';
export const NEW_FLOATING_TOPIC_TITLE = 'Blocco libero';

/** Titolo ancora da segnaposto: vuoto o quello con cui il blocco è nato. */
export function isPlaceholderTitle(title: string): boolean {
  const t = title.trim();
  return t === '' || t === NEW_TOPIC_TITLE || t === NEW_FLOATING_TOPIC_TITLE;
}
