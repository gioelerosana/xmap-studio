import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // I runner di CI sono lenti: il primo test con MathJax sforava i 5 s di default.
    testTimeout: 30_000,
    // MathJax si carica su richiesta (import dinamico): i test lo trovano già pronto.
    setupFiles: ['./tests/setup.ts'],
  },
});
