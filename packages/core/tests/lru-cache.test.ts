import { describe, expect, it } from 'vitest';
import { LruCache } from '../src/index.js';

describe('LruCache', () => {
  it('restituisce i valori inseriti e undefined per le chiavi assenti', () => {
    const cache = new LruCache<string, number>(3);
    cache.set('a', 1);
    expect(cache.get('a')).toBe(1);
    expect(cache.get('manca')).toBeUndefined();
    expect(cache.size).toBe(1);
  });

  it('oltre la soglia evince solo le voci più vecchie, non svuota tutto', () => {
    const cache = new LruCache<string, number>(4, 2);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    cache.set('d', 4);
    cache.set('e', 5);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('c')).toBe(3);
    expect(cache.get('d')).toBe(4);
    expect(cache.get('e')).toBe(5);
    expect(cache.size).toBe(3);
  });

  it('un hit rinfresca la recenza della voce', () => {
    const cache = new LruCache<string, number>(3, 1);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    cache.get('a');
    cache.set('d', 4);
    expect(cache.get('a')).toBe(1);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('c')).toBe(3);
    expect(cache.get('d')).toBe(4);
  });

  it('aggiornare una chiave esistente non evince e ne sposta la posizione', () => {
    const cache = new LruCache<string, number>(3, 1);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    cache.set('a', 10);
    expect(cache.size).toBe(3);
    cache.set('d', 4);
    expect(cache.get('a')).toBe(10);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('c')).toBe(3);
  });

  it('il batch di evasione predefinito è proporzionale alla soglia', () => {
    const cache = new LruCache<number, number>(100);
    for (let i = 0; i < 100; i++) cache.set(i, i);
    cache.set(100, 100);
    expect(cache.size).toBe(91);
    expect(cache.get(0)).toBeUndefined();
    expect(cache.get(9)).toBeUndefined();
    expect(cache.get(10)).toBe(10);
    expect(cache.get(100)).toBe(100);
  });

  it('clear svuota la cache', () => {
    const cache = new LruCache<string, number>(2);
    cache.set('a', 1);
    cache.clear();
    expect(cache.size).toBe(0);
    expect(cache.get('a')).toBeUndefined();
  });
});
