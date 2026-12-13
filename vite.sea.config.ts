import { defineConfig } from 'vite';

// Bundles the game's server into the one CommonJS file a single executable runs (see scripts/package-windows.mjs).
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: 'server/sea.ts',
    outDir: 'release/sea',
    emptyOutDir: true,
    target: 'node24',
    minify: false,
    rollupOptions: { output: { format: 'cjs', entryFileNames: 'main.cjs', inlineDynamicImports: true } },
  },
});
