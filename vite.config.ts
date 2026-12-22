import type { Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { inRem } from './scripts/rem.ts';
import { hasCustomTarget, relay } from './server/relay.ts';
import { saves } from './server/saves.ts';

// The same relay is mounted by `server/standalone.ts` when the built game is played without Vite.
const llmRelay: Plugin = {
  name: 'llm-relay',
  configureServer: (server) => void server.middlewares.use('/llm', relay).use('/save', saves),
  configurePreviewServer: (server) => void server.middlewares.use('/llm', relay).use('/save', saves),
};

export default defineConfig({
  plugins: [llmRelay],
  css: { postcss: { plugins: [inRem] } },
  define: {
    __LLM_CUSTOM__: JSON.stringify(hasCustomTarget),
    __APP_VERSION__: JSON.stringify(
      process.env.APP_VERSION ?? JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version,
    ),
  },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
});
