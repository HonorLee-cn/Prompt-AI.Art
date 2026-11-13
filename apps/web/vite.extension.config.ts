import path from 'node:path';
import { defineConfig } from 'vite';

const extensionDir = path.resolve(
  import.meta.dirname,
  '../../../Chrome-Extension/Prompt-AI.Art Collector',
);
const sourceDir = path.join(extensionDir, 'src');

export default defineConfig({
  root: sourceDir,
  publicDir: path.join(extensionDir, 'public'),
  base: './',
  build: {
    outDir: path.join(extensionDir, 'dist'),
    emptyOutDir: true,
    target: 'chrome116',
    rollupOptions: {
      input: {
        sidepanel: path.join(sourceDir, 'sidepanel.html'),
        options: path.join(sourceDir, 'options.html'),
        background: path.join(sourceDir, 'background.ts'),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
