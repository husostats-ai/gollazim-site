/// <reference types="vitest/config" />
import { build, defineConfig, type Rolldown } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { execFileSync } from 'node:child_process'
import { memberBuildDigest } from './scripts/lib/uye-derleme-ozeti.mjs'

// GitHub Pages proje sitesi https://<kullanıcı>.github.io/<repo>/ altında
// yayınlanır; derlemede base yolu repo adıdır. Repo adı değişirse burası da
// değişmelidir. Geliştirmede (npm run dev) site kökten açılır; derleme ve
// önizleme (npm run preview) yayındaki gibi alt dizini kullanır.
const REPO_NAME = 'gollazim-site'

/** Derlemenin yapıldığı commit'in kısa kimliği; git yoksa 'bilinmiyor' */
function buildCommit(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || 'bilinmiyor'
  } catch {
    return 'bilinmiyor'
  }
}

/**
 * Bu sürümün üreteceği ÜYE DERLEMESİNİN içerik özeti: üye sitesi bellekte (diske yazmadan)
 * vite.uye.config.ts ile derlenir ve çıktısının özeti alınır (scripts/lib/uye-derleme-ozeti.mjs).
 * Yayındaki üye sitesinin surum.json'undaki buildDigest ile karşılaştırılır.
 */
async function memberSiteDigest(): Promise<string> {
  const result = await build({ configFile: 'vite.uye.config.ts', logLevel: 'silent', build: { write: false, emptyOutDir: false } })
  const outputs = (Array.isArray(result) ? result : [result as Rolldown.RolldownOutput]).flatMap((r) => r.output)
  return memberBuildDigest(outputs.map((item) => ({ path: item.fileName, content: item.type === 'chunk' ? item.code : item.source })))
}

export default defineConfig(async ({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? `/${REPO_NAME}/` : '/',
  plugins: [react(), tailwindcss()],
  // Derlemenin commit'i ve üye derleme özeti: Admin'in "Yayınla" ekranı üye sitesinin sürümüyle karşılaştırır.
  // Geliştirmede ve testlerde üye derlemesi yapılmaz: özet 'bilinmiyor' olur (karşılaştırma commit'e düşer).
  define: {
    __APP_COMMIT__: JSON.stringify(buildCommit()),
    __MEMBER_BUILD_DIGEST__: JSON.stringify(command === 'build' && !isPreview ? await memberSiteDigest() : 'bilinmiyor'),
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
}))
