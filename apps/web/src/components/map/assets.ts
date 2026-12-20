import { LruCache, inlineMathFontSize, renderLatexToSvg, titleBaseFontPx, type Layout } from '@xmap/core';
import { FORMULA_COLOR, nodeLook, TEXT_ON_DARK, TEXT_ON_LIGHT } from './nodeLook.js';

const MIME_BY_EXTENSION = new Map<string, string>([
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['gif', 'image/gif'],
  ['webp', 'image/webp'],
  ['svg', 'image/svg+xml'],
]);

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

// Le risorse dell'archivio sono immutabili: la stessa istanza di byte dà lo stesso base64,
// così ogni modifica al layout non ricodifica le immagini già viste.
const base64Cache = new WeakMap<Uint8Array, string>();

function base64Of(bytes: Uint8Array): string {
  const cached = base64Cache.get(bytes);
  if (cached !== undefined) return cached;
  const encoded = bytesToBase64(bytes);
  base64Cache.set(bytes, encoded);
  return encoded;
}

function mimeTypeOf(src: string): string {
  const dot = src.lastIndexOf('.');
  const extension = dot === -1 ? '' : src.slice(dot + 1).toLowerCase();
  return MIME_BY_EXTENSION.get(extension) ?? 'image/png';
}

/**
 * Data URL già costruiti per risorsa, con i byte da cui derivano: tra un layout e
 * il successivo l'archivio è immutabile, quindi si riusa la stringa invece di
 * riconcatenare tutto il base64. Il confronto per riferimento sui byte evita di
 * riusare l'URL di una risorsa omonima di un altro file aperto.
 */
const resourceUrlCache = new LruCache<string, { bytes: Uint8Array; url: string }>(200);

/** Data URL delle risorse immagine / PNG referenziate dai blocchi, una volta per `imageSrc`. */
export function buildResourceUrls(
  layout: Layout | null,
  resourceResolver: (src: string) => Uint8Array | null,
): Map<string, string> {
  const map = new Map<string, string>();
  if (!layout) return map;
  for (const node of layout.nodes) {
    const src = node.imageSrc;
    if (!src || map.has(src)) continue;
    const bytes = resourceResolver(src);
    if (!bytes) continue;
    const cached = resourceUrlCache.get(src);
    if (cached && cached.bytes === bytes) {
      map.set(src, cached.url);
      continue;
    }
    const url = `data:${mimeTypeOf(src)};base64,${base64Of(bytes)}`;
    resourceUrlCache.set(src, { bytes, url });
    map.set(src, url);
  }
  return map;
}

/**
 * SVG delle formule già colorati, per sorgente+dimensione+colore: a ogni modifica
 * il layout ricostruisce la mappa dei blocchi, ma le formule invariate non vanno
 * ri-renderizzate né ri-colorate (un replaceAll su SVG anche grandi).
 */
const coloredFormulaCache = new LruCache<string, string>(500);

/** SVG vettoriali delle formule LaTeX, per blocco, colorati in base al tema e al riempimento. */
export function buildFormulaSvgCache(layout: Layout | null, darkMode: boolean): Map<string, string> {
  const cache = new Map<string, string>();
  if (!layout) return cache;

  const theme = darkMode ? 'dark' : 'light';
  for (const node of layout.nodes) {
    const latex = node.latex;
    if (!latex) continue;
    const emPx = inlineMathFontSize(titleBaseFontPx(node.depth, node.textStyle));
    const look = nodeLook(node, darkMode);
    const color = !look.solid ? FORMULA_COLOR[theme] : look.textLight ? TEXT_ON_DARK : TEXT_ON_LIGHT;
    const key = `${latex}::${emPx.toFixed(2)}::${color}`;
    const cached = coloredFormulaCache.get(key);
    if (cached !== undefined) {
      cache.set(node.id, cached);
      continue;
    }
    try {
      const res = renderLatexToSvg(latex, emPx);
      if (!res.error && res.svg) {
        const coloredSvg = res.svg.replaceAll('currentColor', color);
        coloredFormulaCache.set(key, coloredSvg);
        cache.set(node.id, coloredSvg);
      }
    } catch {
      // Glifi ancora in caricamento: la formula resta sorgente finché il chiamante non ricalcola con la nuova versione di MathJax.
    }
  }
  return cache;
}
