import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// HERKESE AÇIK, SÜRELİ ÖRNEK SAYFANIN derlemesi: https://husostats-ai.github.io/gollazim-ornek/
// Giriş ornek.html -> src/sample/main.tsx. Çıktıda veri YOKTUR: günün verisi (ornek.json) yayın
// komutuyla (npm run ornek-yayinla) ayrıca eklenir. `npm run build:ornek` ile derlenir.
const REPO_NAME = 'gollazim-ornek'

/** Kopyalanan statik dosyalar */
const STATIC_FILES = ['favicon.png', 'logo-256.png']

const samplePage = (): Plugin => ({
  name: 'gollazim-ornek-sayfasi',
  enforce: 'post',
  generateBundle(_, bundle) {
    const page = bundle['ornek.html']
    if (!page) this.error('ornek.html çıktıda bulunamadı')
    page.fileName = 'index.html'
    for (const name of STATIC_FILES) this.emitFile({ type: 'asset', fileName: name, source: readFileSync(`public/${name}`) })
  },
})

export default defineConfig({
  base: `/${REPO_NAME}/`,
  publicDir: false,
  plugins: [react(), tailwindcss(), samplePage()],
  build: {
    outDir: 'dist-ornek',
    emptyOutDir: true,
    rollupOptions: { input: 'ornek.html' },
  },
})
