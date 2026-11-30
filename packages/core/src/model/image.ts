import { sha256Hex } from '../archive/archive.js';
import { Image, MATHJAX_PROVIDER, Topic } from './types.js';
import { newTopicId } from './utils.js';

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface AddImageTopicOptions {
  title?: string;
  maxDimension?: number;
}

/**
 * Crea il blocco immagine (titolo vuoto, come in XMind) senza agganciarlo a un genitore:
 * il chiamante decide se è un figlio `attached` o un blocco libero.
 */
export function createImageTopic(
  resourceNameOrSrc: string,
  size: ImageDimensions,
  opts?: AddImageTopicOptions
): Topic & { id: string } {
  const scaled = scaleImageSize(size, opts?.maxDimension ?? 400);
  const src = resourceNameOrSrc.startsWith('xap:') ? resourceNameOrSrc : `xap:${resourceNameOrSrc}`;
  return {
    id: newTopicId(),
    title: opts?.title ?? '',
    image: {
      src,
      width: scaled.width,
      height: scaled.height,
    },
  };
}

/**
 * Deduce l'estensione del file a partire dal tipo MIME o dai magic bytes del contenuto.
 * Supporta i formati immagine comuni (.png, .jpg, .gif, .webp, .svg, .bmp, .ico, .tiff, .avif).
 */
export function mimeToExtension(mimeType?: string, bytes?: Uint8Array): string {
  // Sniffing dei magic bytes se presenti
  if (bytes && bytes.length >= 4) {
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return '.png';
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return '.jpg';
    }
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
      return '.gif';
    }
    if (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return '.webp';
    }
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
      return '.bmp';
    }
  }

  if (!mimeType) return '.png';
  const clean = mimeType.split(';')[0].trim().toLowerCase();
  switch (clean) {
    case 'image/png':
      return '.png';
    case 'image/jpeg':
    case 'image/jpg':
      return '.jpg';
    case 'image/gif':
      return '.gif';
    case 'image/webp':
      return '.webp';
    case 'image/svg+xml':
      return '.svg';
    case 'image/bmp':
      return '.bmp';
    case 'image/x-icon':
    case 'image/vnd.microsoft.icon':
      return '.ico';
    case 'image/tiff':
      return '.tiff';
    case 'image/avif':
      return '.avif';
    default:
      if (clean.startsWith('image/')) {
        const sub = clean.slice(6);
        if (/^[a-z0-9]+$/.test(sub)) return `.${sub}`;
      }
      return '.png';
  }
}

/**
 * Calcola il nome canonico della risorsa immagine in formato XMind:
 * "resources/<sha256-hex>.<ext>"
 */
export function computeImageResourceName(bytes: Uint8Array, mimeType?: string): string {
  const hash = sha256Hex(bytes);
  const ext = mimeToExtension(mimeType, bytes);
  return `resources/${hash}${ext}`;
}

/**
 * Scala le dimensioni naturali dell'immagine in modo che il lato più lungo
 * sia al massimo maxDimension (default: 400 px), preservando le proporzioni.
 * Se entrambi i lati sono <= maxDimension, le dimensioni originali vengono mantenute.
 */
export function scaleImageSize(size: ImageDimensions, maxDimension: number = 400): ImageDimensions {
  const w = Number.isFinite(size.width) && size.width > 0 ? size.width : maxDimension;
  const h = Number.isFinite(size.height) && size.height > 0 ? size.height : maxDimension;
  const longest = Math.max(w, h);

  if (longest > maxDimension) {
    const factor = maxDimension / longest;
    return {
      width: Math.max(1, Math.round(w * factor)),
      height: Math.max(1, Math.round(h * factor)),
    };
  }

  return {
    width: Math.max(1, Math.round(w)),
    height: Math.max(1, Math.round(h)),
  };
}

/**
 * Funzione pura per aggiungere un nuovo sotto-blocco immagine come figlio attached del genitore.
 * Modifica `parent` in place, preservando tutti i campi esistenti.
 */
export function addImageChild(
  parent: Topic,
  resourceNameOrSrc: string,
  size: ImageDimensions,
  opts?: AddImageTopicOptions
): { newId: string; topic: Topic } {
  const child = createImageTopic(resourceNameOrSrc, size, opts);

  if (!parent.children) {
    parent.children = {};
  }
  if (!parent.children.attached) {
    parent.children.attached = [];
  }
  parent.children.attached.push(child);

  return { newId: child.id, topic: child };
}

/**
 * Funzione pura per impostare o sostituire l'immagine su un topic esistente.
 * Modifica `topic` in place, preservando le altre chiavi di `topic.image`
 * e assicurando che `isMathJaxImage` ed eventuali estensioni MathJax non siano presenti.
 */
export function setTopicImage(
  topic: Topic,
  resourceNameOrSrc: string,
  size: ImageDimensions,
  opts?: { maxDimension?: number }
): void {
  const scaled = scaleImageSize(size, opts?.maxDimension ?? 400);
  const src = resourceNameOrSrc.startsWith('xap:') ? resourceNameOrSrc : `xap:${resourceNameOrSrc}`;

  const existingImage = topic.image && typeof topic.image === 'object' ? topic.image : {};
  const updatedImage: Image = {
    ...existingImage,
    src,
    width: scaled.width,
    height: scaled.height,
  };
  delete updatedImage.isMathJaxImage;
  topic.image = updatedImage;

  // Le immagini ordinarie non usano estensioni MathJax
  if (topic.extensions) {
    topic.extensions = topic.extensions.filter((e) => e.provider !== MATHJAX_PROVIDER);
    if (topic.extensions.length === 0) {
      delete topic.extensions;
    }
  }
}

export interface ImageInfo extends ImageDimensions {
  mimeType: string;
}

function u16be(b: Uint8Array, i: number): number {
  return (b[i] << 8) | b[i + 1];
}

function u16le(b: Uint8Array, i: number): number {
  return b[i] | (b[i + 1] << 8);
}

function u24le(b: Uint8Array, i: number): number {
  return b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
}

function u32be(b: Uint8Array, i: number): number {
  return ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);
}

function i32le(b: Uint8Array, i: number): number {
  return b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24);
}

function ascii(b: Uint8Array, i: number, n: number): string {
  return String.fromCharCode(...b.subarray(i, i + n));
}

/** Dimensioni di un JPEG: primo marcatore SOFn (escluse le tabelle DHT/JPG/DAC). */
function jpegSize(b: Uint8Array): ImageDimensions | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    // Riempitivo o marcatori senza lunghezza.
    if (marker === 0xff) {
      i++;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const length = u16be(b, i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: u16be(b, i + 5), width: u16be(b, i + 7) };
    }
    if (length < 2) return null;
    i += 2 + length;
  }
  return null;
}

function webpSize(b: Uint8Array): ImageDimensions | null {
  if (b.length < 30) return null;
  const chunk = ascii(b, 12, 4);
  if (chunk === 'VP8 ') return { width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
  if (chunk === 'VP8L') {
    const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') return { width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
  return null;
}

/**
 * Formato e dimensioni naturali di un'immagine raster dai soli byte (PNG, JPEG, GIF, WebP,
 * BMP), senza decodificarla: serve dove non c'è il DOM, come negli strumenti degli agenti.
 * `null` se i byte non sono un'immagine riconosciuta o le dimensioni non sono valide.
 */
export function readImageInfo(bytes: Uint8Array): ImageInfo | null {
  const b = bytes;
  let info: ImageInfo | null = null;
  if (b.length >= 24 && b[0] === 0x89 && ascii(b, 1, 3) === 'PNG' && ascii(b, 12, 4) === 'IHDR') {
    info = { mimeType: 'image/png', width: u32be(b, 16), height: u32be(b, 20) };
  } else if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    const size = jpegSize(b);
    info = size && { mimeType: 'image/jpeg', ...size };
  } else if (b.length >= 10 && (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a')) {
    info = { mimeType: 'image/gif', width: u16le(b, 6), height: u16le(b, 8) };
  } else if (b.length >= 16 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') {
    const size = webpSize(b);
    info = size && { mimeType: 'image/webp', ...size };
  } else if (b.length >= 26 && b[0] === 0x42 && b[1] === 0x4d) {
    // BITMAPINFOHEADER: l'altezza è negativa per le bitmap dall'alto in basso.
    info = { mimeType: 'image/bmp', width: Math.abs(i32le(b, 18)), height: Math.abs(i32le(b, 22)) };
  }
  if (!info || !(info.width > 0) || !(info.height > 0)) return null;
  return info;
}
