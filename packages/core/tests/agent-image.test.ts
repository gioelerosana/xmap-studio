import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { AppController, readImageInfo, runAgentTool, type AgentContext, type WorkbookDto } from '../src/index.js';
import { minimalXmind } from './helpers.js';

const CTX: AgentContext = { activeSheetIndex: 0, selectedTopicIds: [] };

/** PNG 1×1 valido (trasparente). */
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

function bytesOf(base64: string): Uint8Array {
  return Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
}

/** Intestazione PNG con dimensioni arbitrarie: basta per `readImageInfo`. */
function pngHeader(width: number, height: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return b;
}

function base64Of(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

async function openMap(): Promise<AppController> {
  const c = new AppController();
  await c.open(
    await minimalXmind([
      {
        id: 's1',
        class: 'sheet',
        title: 'Foglio',
        rootTopic: {
          id: 'r',
          class: 'topic',
          title: 'Radice',
          children: { attached: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] },
        },
      },
    ])
  );
  return c;
}

function wbOf(c: AppController): WorkbookDto {
  const wb = c.workbook();
  if (!wb) throw new Error('Nessuna mappa aperta nel test');
  return wb;
}

async function archive(c: AppController): Promise<JSZip> {
  const { bytes } = await c.prepareArchiveBytes();
  return JSZip.loadAsync(bytes);
}

describe('readImageInfo', () => {
  it('riconosce PNG, GIF, JPEG, WebP e BMP dalle intestazioni', () => {
    expect(readImageInfo(bytesOf(PNG_1X1))).toEqual({ mimeType: 'image/png', width: 1, height: 1 });
    expect(readImageInfo(pngHeader(640, 480))).toEqual({ mimeType: 'image/png', width: 640, height: 480 });

    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x20, 0x00, 0x10, 0x00]);
    expect(readImageInfo(gif)).toEqual({ mimeType: 'image/gif', width: 32, height: 16 });

    // SOI, APP0 di 16 byte, SOF0 con altezza 200 e larghezza 300.
    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, ...new Array(14).fill(0), 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0xc8, 0x01, 0x2c, 0x03,
    ]);
    expect(readImageInfo(jpeg)).toEqual({ mimeType: 'image/jpeg', width: 300, height: 200 });

    const webp = new Uint8Array(30);
    webp.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0);
    webp.set([...'WEBPVP8X'].map((c) => c.charCodeAt(0)), 8);
    webp.set([99, 0, 0, 49, 0, 0], 24); // larghezza 100, altezza 50 (meno uno)
    expect(readImageInfo(webp)).toEqual({ mimeType: 'image/webp', width: 100, height: 50 });

    const bmp = new Uint8Array(26);
    bmp.set([0x42, 0x4d]);
    new DataView(bmp.buffer).setInt32(18, 12, true);
    new DataView(bmp.buffer).setInt32(22, -8, true);
    expect(readImageInfo(bmp)).toEqual({ mimeType: 'image/bmp', width: 12, height: 8 });
  });

  it('rifiuta byte che non sono un\'immagine o dimensioni nulle', () => {
    expect(readImageInfo(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(readImageInfo(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(readImageInfo(pngHeader(0, 10))).toBeNull();
  });
});

describe('add_image', () => {
  it('aggiunge un sotto-blocco immagine con la risorsa nell\'archivio e si annulla in un passo', async () => {
    const c = await openMap();
    const result = await runAgentTool(c, 'add_image', { topicId: 'a', data: `data:image/png;base64,${PNG_1X1}` }, CTX);
    expect(result.changed).toBe(true);
    const image = wbOf(c).sheets[0].topics.find((t) => t.parentId === 'a');
    expect(image?.kind).toBe('image');
    expect(result.focusTopicId).toBe(image?.id);

    const zip = await archive(c);
    const resource = image?.imageSrc?.replace('xap:', '') ?? '';
    expect(resource).toMatch(/^resources\/[0-9a-f]{64}\.png$/);
    expect(zip.file(resource)).not.toBeNull();
    expect(await zip.file('manifest.json')?.async('string')).toContain(resource);

    c.undo();
    expect(wbOf(c).sheets[0].topics.some((t) => t.parentId === 'a')).toBe(false);
  });

  it('crea un\'immagine libera accanto al blocco, collegata con la forma di freccia preferita, in un passo', async () => {
    const c = await openMap();
    const before = wbOf(c).sheets[0].topics.length;
    const result = await runAgentTool(
      c,
      'add_image',
      { topicId: 'b', data: base64Of(pngHeader(200, 100)), placement: 'floating', connect: true, maxSize: 100 },
      { ...CTX, relationshipShape: 'zigzag' }
    );
    const sheet = wbOf(c).sheets[0];
    const image = sheet.topics.find((t) => t.id === result.focusTopicId);
    expect(image?.group).toBe('detached');
    // A destra della radice, dove si trova B nel layout ad albero.
    expect(image?.position?.x).toBeGreaterThan(0);
    expect(sheet.relationships).toHaveLength(1);
    expect(sheet.relationships[0]).toMatchObject({ end1Id: 'b', end2Id: image?.id });
    expect(sheet.relationships[0].style.shape).toBe('zigzag');

    c.undo();
    expect(wbOf(c).sheets[0].topics).toHaveLength(before);
    expect(wbOf(c).sheets[0].relationships).toHaveLength(0);
  });

  it('con dx/dy mette il centro dell\'immagine spostato dal centro del blocco', async () => {
    const c = await openMap();
    const near = await runAgentTool(c, 'add_image', { topicId: 'r', data: PNG_1X1, placement: 'floating', dx: 0, dy: 300 }, CTX);
    const image = wbOf(c).sheets[0].topics.find((t) => t.id === near.focusTopicId);
    expect(image?.position).toEqual({ x: 0, y: 300 });
  });

  it('replace mette l\'immagine nel blocco stesso, che tiene il titolo', async () => {
    const c = await openMap();
    await runAgentTool(c, 'add_image', { topicId: 'a', data: PNG_1X1, placement: 'replace' }, CTX);
    const a = wbOf(c).sheets[0].topics.find((t) => t.id === 'a');
    expect(a?.imageSrc).toMatch(/^xap:resources\//);
    expect(a?.title).toBe('A');
  });

  it('rifiuta dati che non sono un\'immagine, path senza app desktop e argomenti sbagliati senza toccare la mappa', async () => {
    const c = await openMap();
    const before = JSON.stringify(wbOf(c).sheets);
    const svg = btoa('<svg xmlns="http://www.w3.org/2000/svg"/>');
    await expect(runAgentTool(c, 'add_image', { topicId: 'a', data: svg }, CTX)).rejects.toThrow(/Formato non riconosciuto/);
    await expect(runAgentTool(c, 'add_image', { topicId: 'a', data: '***' }, CTX)).rejects.toThrow(/base64/);
    await expect(runAgentTool(c, 'add_image', { topicId: 'a', path: '/tmp/x.png' }, CTX)).rejects.toThrow(/app desktop/);
    await expect(runAgentTool(c, 'add_image', { topicId: 'a' }, CTX)).rejects.toThrow(/Manca l'immagine/);
    await expect(runAgentTool(c, 'add_image', { topicId: 'zzz', data: PNG_1X1 }, CTX)).rejects.toThrow(/non trovato/);
    await expect(runAgentTool(c, 'add_image', { topicId: 'a', data: PNG_1X1, placement: 'sopra' }, CTX)).rejects.toThrow(/placement/);
    expect(JSON.stringify(wbOf(c).sheets)).toBe(before);
  });
});

describe('add_relationship', () => {
  it('usa shape se indicata, altrimenti la preferenza, altrimenti il tema', async () => {
    const c = await openMap();
    await runAgentTool(c, 'add_relationship', { fromId: 'a', toId: 'b', shape: 'straight' }, { ...CTX, relationshipShape: 'zigzag' });
    await runAgentTool(c, 'add_relationship', { fromId: 'b', toId: 'a' }, { ...CTX, relationshipShape: 'zigzag' });
    await runAgentTool(c, 'add_relationship', { fromId: 'r', toId: 'a' }, CTX);
    expect(wbOf(c).sheets[0].relationships.map((r) => r.style.shape)).toEqual(['straight', 'zigzag', 'curved']);
    await expect(runAgentTool(c, 'add_relationship', { fromId: 'a', toId: 'b', shape: 'storta' }, CTX)).rejects.toThrow(/shape/);
  });
});
