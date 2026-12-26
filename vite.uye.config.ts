import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { MEMBER_VERSION_FILE, memberBuildDigest } from './scripts/lib/uye-derleme-ozeti.mjs'

// AYRI ÜYE SİTESİNİN derlemesi: https://husostats-ai.github.io/gollazim-uye/
// Giriş uye.html -> src/member/main.tsx; çıktıda yalnızca üye uygulaması bulunur.
// `npm run build:uye` ile derlenir, `npm run uye-yayinla` ile yayınlanır.
const REPO_NAME = 'gollazim-uye'

/** Derlemenin yapıldığı commit'in kısa kimliği; git yoksa 'bilinmiyor' */
function buildCommit(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || 'bilinmiyor'
  } catch {
    return 'bilinmiyor'
  }
}

/** Üye sitesine kopyalanan statik dosyalar. Story görsellerinin kullandığı büyük logo.png buraya girmez. */
const STATIC_FILES = ['favicon.png', 'logo-256.png', 'robots.txt']

/**
 * Yalnızca üye sitesine giren PWA dosyaları (uye-statik/; admin'in public/ klasörüne girmez).
 * Simgeler public/logo.png'den (GOL LAZIM logosu) üretilmiştir: 192, 512, maskeli 512, iOS 180.
 */
const PWA_FILES = ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']

/** Service worker'ın kaynağı ve çıktıdaki adı; derleme bilgisi bu yer tutucunun yerine yazılır */
const SW_ENTRY = 'src/member/pwa/sw.ts'
const SW_FILE = 'sw.js'
const SW_PLACEHOLDER = '__UYE_SW__'
/** Service worker'ın önbelleğe almadığı çıktı dosyaları (her zaman ağdan) */
const SW_SKIP = [SW_FILE, 'robots.txt']

const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex')

/** Üye uygulamasının açabildiği en yüksek paket sürümü (src/services/member/payload.ts ile aynı olmalı; testle denetlenir) */
export const MEMBER_SITE_PAYLOAD_VERSION = 20

const memberSite = (commit: string): Plugin => ({
  name: 'gollazim-uye-sitesi',
  // Sayfa çıktıya Vite'ın kendi eklentisiyle girer; ondan sonra çalışmalıdır.
  enforce: 'post',
  buildStart() {
    // Service worker ayrı bir parça olarak kökte derlenir (yalnızca swCore.ts'yi içe aktarır; uygulamayla ortak kodu yoktur).
    this.emitFile({ type: 'chunk', id: resolve(SW_ENTRY), fileName: SW_FILE })
  },
  generateBundle(_, bundle) {
    // Sayfa, sitenin kökünde index.html olarak sunulur.
    const page = bundle['uye.html']
    if (!page) this.error('uye.html çıktıda bulunamadı')
    page.fileName = 'index.html'
    for (const name of STATIC_FILES) this.emitFile({ type: 'asset', fileName: name, source: readFileSync(`public/${name}`) })
    for (const name of PWA_FILES) this.emitFile({ type: 'asset', fileName: name, source: readFileSync(`uye-statik/${name}`) })

    // Service worker'a derleme bilgisini yaz: önbellek adı (dosya içeriklerinin özeti), uygulama dosyası, dosya listesi.
    const worker = bundle[SW_FILE]
    if (!worker || worker.type !== 'chunk') this.error('sw.js çıktıda bulunamadı')
    // Paket anahtarları değil, her çıktının son dosya adı esas alınır (sayfanın adı yukarıda değişti).
    // emitFile ile eklenen statik dosyalar bu kancada pakete henüz girmediği için diskten okunur.
    const outputs = new Map<string, string | Uint8Array>(Object.values(bundle).map((item) => [item.fileName, item.type === 'chunk' ? item.code : item.source]))
    for (const name of STATIC_FILES) outputs.set(name, readFileSync(`public/${name}`))
    for (const name of PWA_FILES) outputs.set(name, readFileSync(`uye-statik/${name}`))
    const content = (name: string): string | Uint8Array => outputs.get(name)!
    const files = [...outputs.keys()].filter((name) => !SW_SKIP.includes(name)).sort()
    const scripts = files.filter((name) => /^assets\/uye-[A-Za-z0-9_-]+\.js$/.test(name))
    if (scripts.length !== 1) this.error(`üye uygulaması dosyası bulunamadı: ${scripts.join(', ')}`)
    const build = sha256(files.map((name) => `${name}\t${sha256(content(name))}\n`).join('')).slice(0, 16)
    const config = JSON.stringify({ build, script: scripts[0].slice('assets/'.length), files })
    if (!worker.code.includes(SW_PLACEHOLDER)) this.error('sw.js içinde derleme bilgisi yer tutucusu yok')
    worker.code = worker.code.split(SW_PLACEHOLDER).join(`(${config})`)
  },
  // Sürüm bilgisi: Admin'in "Yayınla" ekranı üye sitesinin güncel olup olmadığını buradan okur.
  // buildDigest, diske yazılmış son çıktının özetidir (scripts/lib/uye-derleme-ozeti.mjs); admin
  // derlemesine gömülen üye derleme özetiyle karşılaştırılır. Bellekte (write: false) yapılan
  // derlemede bu adım çalışmaz; surum.json zaten özete girmez.
  writeBundle(options) {
    const dir = options.dir!
    const files = readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => ({ path: relative(dir, join(entry.parentPath, entry.name)).split('\\').join('/'), content: readFileSync(join(entry.parentPath, entry.name)) }))
    const buildDigest = memberBuildDigest(files)
    writeFileSync(join(dir, MEMBER_VERSION_FILE), `${JSON.stringify({ commit, payloadVersion: MEMBER_SITE_PAYLOAD_VERSION, buildDigest })}\n`)
  },
})

export default defineConfig(() => {
  const commit = buildCommit()
  return {
    base: `/${REPO_NAME}/`,
    // public/ klasörü olduğu gibi kopyalanmaz; yalnızca yukarıdaki dosyalar eklenir.
    publicDir: false as const,
    define: { __APP_COMMIT__: JSON.stringify(commit) },
    plugins: [react(), tailwindcss(), memberSite(commit)],
    build: {
      outDir: 'dist-uye',
      emptyOutDir: true,
      // Lisans yorumları (bayraklar: flag-icons, MIT) küçültülmüş pakette korunur.
      rollupOptions: { input: 'uye.html', output: { comments: { legal: true } } },
    },
  }
})
