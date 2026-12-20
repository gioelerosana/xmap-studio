/**
 * Cache con evasione LRU: un hit rinfresca la posizione della voce e, quando la
 * cache è piena, si eliminano le `evictBatch` voci più vecchie invece di svuotarla
 * tutta. Con il vecchio pattern «se piena, clear» una raffica di voci nuove
 * buttava via anche le voci ancora calde, che andavano così ricalcolate.
 *
 * I valori memorizzati non possono essere `undefined` (varrebbe come assenza).
 */
export class LruCache<K, V> {
  private readonly entries = new Map<K, V>();
  private readonly evictBatch: number;

  constructor(
    private readonly maxSize: number,
    evictBatch?: number
  ) {
    this.evictBatch = evictBatch ?? Math.max(1, Math.floor(maxSize / 10));
  }

  get size(): number {
    return this.entries.size;
  }

  get(key: K): V | undefined {
    const value = this.entries.get(key);
    if (value !== undefined) {
      // Rinfresca la recenza: in coda alla prossima evasione.
      this.entries.delete(key);
      this.entries.set(key, value);
    }
    return value;
  }

  set(key: K, value: V): void {
    if (this.entries.has(key)) {
      // Aggiornamento: niente evasione, solo nuova posizione.
      this.entries.delete(key);
      this.entries.set(key, value);
      return;
    }
    if (this.entries.size >= this.maxSize) {
      let evicted = 0;
      for (const oldest of this.entries.keys()) {
        this.entries.delete(oldest);
        if (++evicted >= this.evictBatch) break;
      }
    }
    this.entries.set(key, value);
  }

  clear(): void {
    this.entries.clear();
  }
}
