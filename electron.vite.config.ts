import { cpSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * A página que desenha o PDF no telão não passa pelo Vite: é servida tal como
 * está pelo protocolo `visorpdf://`. Vão para `out/visor-pdf/` só ela e o que
 * ela usa do pdf.js (pdf, worker, cmaps, fontes padrão).
 */
function copiarVisorPdf(): Plugin {
  return {
    name: 'copiar-visor-pdf',
    closeBundle() {
      const destino = resolve('out/visor-pdf')
      const pdfjs = resolve('node_modules/pdfjs-dist')
      mkdirSync(destino, { recursive: true })
      cpSync(resolve('src/visor-pdf'), destino, { recursive: true })
      for (const nome of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
        cpSync(resolve(pdfjs, 'build', nome), resolve(destino, nome))
      }
      for (const pasta of ['cmaps', 'standard_fonts']) {
        cpSync(resolve(pdfjs, pasta), resolve(destino, pasta), { recursive: true })
      }
    }
  }
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin(), copiarVisorPdf()],
    build: { rollupOptions: { input: { index: resolve('src/main/index.ts') } } }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: { rollupOptions: { input: { index: resolve('src/preload/index.ts') } } }
  },
  renderer: {
    root: resolve('src/renderer'),
    resolve: {
      alias: {
        '@': resolve('src/renderer'),
        '@comum': resolve('src/comum')
      }
    },
    plugins: [react()],
    build: {
      rollupOptions: { input: { index: resolve('src/renderer/index.html') } }
    }
  }
})
