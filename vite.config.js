import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function copyAssetsPlugin() {
  return {
    name: 'copy-assets',
    closeBundle() {
      const srcDir = path.resolve(__dirname, 'assets');
      const destDir = path.resolve(__dirname, 'dist', 'assets');
      if (fs.existsSync(srcDir)) {
        fs.cpSync(srcDir, destDir, { recursive: true, force: true });
      }
      const loaderSrc = path.resolve(__dirname, 'src', 'loader.js');
      const loaderDest = path.resolve(__dirname, 'dist', 'src', 'loader.js');
      if (fs.existsSync(loaderSrc)) {
        fs.mkdirSync(path.dirname(loaderDest), { recursive: true });
        fs.copyFileSync(loaderSrc, loaderDest);
      }
      for (const staticFile of ['robots.txt', 'sitemap.xml']) {
        const srcFile = path.resolve(__dirname, staticFile);
        const destFile = path.resolve(__dirname, 'dist', staticFile);
        if (fs.existsSync(srcFile)) {
          fs.copyFileSync(srcFile, destFile);
        }
      }
    },
  };
}

export default defineConfig({
  resolve: {
    alias: {
      'three/addons': path.resolve(__dirname, 'node_modules/three/examples/jsm'),
    },
  },
  server: {
    port: 3000,
    open: false,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          lenis: ['lenis'],
        },
      },
    },
  },
  plugins: [copyAssetsPlugin()],
});
