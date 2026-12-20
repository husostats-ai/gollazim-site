// Admin'in kendi CSV ayrıştırıcısını ve analiz motorunu (src/, değiştirilmeden) Node'da çalıştırır.
// TypeScript kaynakları Vite'ın SSR yükleyicisiyle okunur; derleme ya da dosya yazımı yapılmaz.

import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))

/** importer, engine, kategori ayarı ve hesaplayıcıları yükler; iş bitince close() çağrılmalı. */
export async function loadEngine() {
  const server = await createServer({
    root: ROOT,
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    define: { __APP_COMMIT__: '"api-gun"', __MEMBER_BUILD_DIGEST__: '"api-gun"' },
  })
  try {
    const [parser, importer, engine, categories, calculators] = await Promise.all([
      server.ssrLoadModule('/src/services/csv/parser.ts'),
      server.ssrLoadModule('/src/services/csv/importer.ts'),
      server.ssrLoadModule('/src/services/analysis/engine.ts'),
      server.ssrLoadModule('/src/config/categories.ts'),
      server.ssrLoadModule('/src/services/analysis/calculators/index.ts'),
    ])
    return { parser, importer, engine, categories, calculators: calculators.CALCULATORS, close: () => server.close() }
  } catch (e) {
    await server.close()
    throw e
  }
}

/**
 * Bir CSV metnini admin ayrıştırıcısıyla okur, hedef günün maçlarını alır ve AppContext'teki liste kuralıyla
 * (analyzeDay, 'percent', varsayılan eşikler ve piyasa çelişkisi sınırı) kategori listelerini çıkarır.
 */
export function analyzeCsv(eng, text, date, uploadId) {
  const parsed = eng.importer.importCsv(text, uploadId)
  const dayMatches = parsed.matches.filter((m) => m.date === date)
  const thresholds = eng.categories.defaultThresholds()
  const analysis = eng.engine.analyzeDay(dayMatches, thresholds, 'percent')
  const listed = eng.engine.listedCategoriesByMatch(analysis)
  return { parsed, dayMatches, thresholds, analysis, listed }
}

/** Bir maçın kategori yüzdesi (eşik ve sıralama öncesi); veri yoksa eksik alanlar. */
export function percentOf(eng, match, categoryId) {
  const r = eng.calculators[categoryId].calculate(match)
  return r.ok ? { percent: Math.round(r.percent * 10) / 10 } : { eksik: r.missing }
}
