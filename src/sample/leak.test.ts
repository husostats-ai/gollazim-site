import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, normalize, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { memberInput, DAY } from '../services/member/__fixtures__/rawData'
import { buildMemberPayload } from '../services/member/payload'
import { buildSampleData, CLOSED_SAMPLE } from '../services/sample/build'

// Örnek sayfanın sızıntı denetimi (scripts/lib/ornek-denetim.mjs): yayın komutu veri dosyasını ve derleme
// çıktısını göndermeden önce buradan geçirir. Burada denetimin kendisi sınanır; dist-ornek varsa
// (npm run build:ornek) gerçek çıktı da denetlenir. Ayrıca sayfa kodunun içe aktarma sınırı.

interface TextCheck {
  ok: boolean
  problems: string[]
  kind: 'open' | 'closed' | null
  items: number
}
interface BuildCheck {
  ok: boolean
  problems: string[]
}
let checkSampleText: (text: string) => TextCheck
let checkSampleBuild: (dir: string) => BuildCheck
const work = mkdtempSync(join(tmpdir(), 'gollazim-ornek-denetim-'))
beforeAll(async () => {
  // @ts-expect-error: JS modülü (tip bildirimi yok)
  const mod = await import('../../scripts/lib/ornek-denetim.mjs')
  checkSampleText = mod.checkSampleText
  checkSampleBuild = mod.checkSampleBuild
})
afterAll(() => rmSync(work, { recursive: true, force: true }))

const sample = buildSampleData(buildMemberPayload(memberInput()), DAY)
const good = JSON.stringify(sample)
const edit = (change: (d: Record<string, any>) => void): string => {
  const d = JSON.parse(good)
  change(d)
  return JSON.stringify(d)
}

describe('ornek.json denetimi', () => {
  it('kurucunun ürettiği dosya ve kapalı dosya geçer', () => {
    expect(checkSampleText(good)).toMatchObject({ ok: true, kind: 'open', problems: [] })
    expect(checkSampleText(JSON.stringify(CLOSED_SAMPLE))).toMatchObject({ ok: true, kind: 'closed' })
  })

  it('bir kategoride 6 maç reddedilir', () => {
    const r = checkSampleText(edit((d) => d.lists[0].items.push(...d.lists[0].items, ...d.lists[0].items, ...d.lists[0].items, ...d.lists[0].items, ...d.lists[0].items, d.lists[0].items[0])))
    expect(r.ok).toBe(false)
    expect(r.problems.join()).toMatch(/en fazla 5/)
  })

  it.each([
    ['maçta fazla alan (yıldız)', (d: Record<string, any>) => (d.lists[0].items[0].stars = 5)],
    ['maçta fazla alan (sonuç)', (d: Record<string, any>) => (d.lists[0].items[0].outcome = 'won')],
    ['üst düzeyde fazla alan (diğer günler)', (d: Record<string, any>) => (d.days = [])],
    ['üst düzeyde fazla alan (istatistik)', (d: Record<string, any>) => (d.statistics = {})],
    ['listede fazla alan', (d: Record<string, any>) => (d.lists[0].all = [])],
    ['kapanış 08:00 değil', (d: Record<string, any>) => (d.closesAt = '2026-10-06T06:00:00.000Z')],
    ['açılış 10:00 değil', (d: Record<string, any>) => (d.opensAt = '2026-10-05T06:00:00.000Z')],
    ['aynı kategori iki kez', (d: Record<string, any>) => d.lists.push(d.lists[0])],
    ['boş liste', (d: Record<string, any>) => (d.lists[0].items = [])],
    ['kapalı dosyada veri', (d: Record<string, any>) => (d.closed = true)],
  ])('%s reddedilir', (_, change) => {
    expect(checkSampleText(edit(change)).ok).toBe(false)
  })

  it('yayın paketi, yedek ve büyük dosya reddedilir', () => {
    // Metinler parça parça kurulur ki depo temizliği testi (hygiene) bu dosyayı paket / yedek sanmasın.
    expect(checkSampleText(JSON.stringify({ format: ['gollazim', 'uye', 'paket'].join('-'), v: 1 })).ok).toBe(false)
    expect(checkSampleText(JSON.stringify({ app: 'gollazim', version: 1, picks: [] })).ok).toBe(false)
    expect(checkSampleText(`${good}${' '.repeat(50 * 1024)}`).ok).toBe(false)
    expect(checkSampleText('csv,satırı').ok).toBe(false)
  })
})

const PAGE = `<!doctype html><html lang="tr"><head><meta name="robots" content="noindex, nofollow, noarchive" /><title>GOLLAZIM</title><script type="module" crossorigin src="/gollazim-ornek/assets/ornek-AbCd1234.js"></script><link rel="stylesheet" crossorigin href="/gollazim-ornek/assets/ornek-AbCd1234.css"></head><body><div id="root"></div></body></html>`
function site(changes: Record<string, string | null> = {}): string {
  const dir = mkdtempSync(join(work, 'site-'))
  const files: Record<string, string | null> = {
    'index.html': PAGE,
    'favicon.png': 'png',
    'logo-256.png': 'png',
    'assets/ornek-AbCd1234.js': 'console.log("örnek")',
    'assets/ornek-AbCd1234.css': 'body{color:#fff}',
    'assets/inter-latin-wght-normal-Dx4kXJAl.woff2': 'font',
    ...changes,
  }
  for (const [path, content] of Object.entries(files)) {
    if (content === null) continue
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), content)
  }
  return dir
}

describe('derleme çıktısı denetimi', () => {
  it('temiz çıktı geçer', () => expect(checkSampleBuild(site())).toMatchObject({ ok: true, problems: [] }))

  it.each([
    ['çıktıya veri dosyası konmuş', { 'ornek.json': good }],
    ['üye paketi', { 'paket.json': '{}' }],
    ['CSV', { 'veri.csv': 'a,b' }],
    ['kod içinde veri deposu', { 'assets/ornek-AbCd1234.js': 'new Dexie("x")' }],
    ['kod içinde şifre çözme', { 'assets/ornek-AbCd1234.js': 'crypto.subtle.importKey()' }],
    ['kod içinde ham veri alanı', { 'assets/ornek-AbCd1234.js': '"Odds_Over25"' }],
    ['kod içinde maç kaydı kimliği', { 'assets/ornek-AbCd1234.js': '"2026-10-05|galatasaray|fenerbahce"' }],
    ['kod içinde üye paketi alanı', { 'assets/ornek-AbCd1234.js': '{"statistics":{}}' }],
    ['noindex yok', { 'index.html': PAGE.replace('noindex, nofollow, noarchive', 'all') }],
  ])('%s reddedilir', (_, changes) => {
    expect(checkSampleBuild(site(changes)).ok).toBe(false)
  })

  const dist = resolve('dist-ornek')
  it.skipIf(!existsSync(dist))('gerçek dist-ornek denetimden geçer ve içinde veri yoktur', () => {
    const r = checkSampleBuild(dist)
    expect(r.problems).toEqual([])
    expect(existsSync(join(dist, 'ornek.json'))).toBe(false)
    const html = readFileSync(join(dist, 'index.html'), 'utf8')
    expect(html).toMatch(/noindex, nofollow/)
  })
})

/** Dosyanın çalışma zamanı içe aktarmaları (yalnızca tip olanlar sayılmaz) */
function runtimeImports(file: string): string[] {
  const source = readFileSync(file, 'utf8')
  const found: string[] = []
  for (const m of source.matchAll(/^\s*import\s+(type\s+)?([\s\S]*?)\s+from\s+'([^']+)'/gm)) {
    if (m[1]) continue
    const named = /^\{([\s\S]*)\}$/.exec(m[2].trim())
    if (named && named[1].split(',').map((x) => x.trim()).filter(Boolean).every((x) => x.startsWith('type '))) continue
    found.push(m[3])
  }
  for (const m of source.matchAll(/^\s*import\s+'([^']+)'/gm)) found.push(m[1])
  return found
}
function reachable(entry: string): string[] {
  const seen = new Set<string>()
  const queue = [normalize(entry)]
  while (queue.length) {
    const file = queue.pop()!
    if (seen.has(file)) continue
    seen.add(file)
    if (!/\.tsx?$/.test(file)) continue
    for (const spec of runtimeImports(file)) {
      if (!spec.startsWith('.')) continue
      const base = normalize(join(dirname(file), spec))
      const hit = [base, `${base}.ts`, `${base}.tsx`].find((c) => existsSync(c) && /\.(tsx?|css)$/.test(c))
      if (!hit) throw new Error(`Çözülemeyen içe aktarma: ${spec} (${file})`)
      queue.push(hit)
    }
  }
  return [...seen].sort()
}

describe('içe aktarma sınırı', () => {
  it('sayfa kodu yalnızca kendisine, sabitlere, kategori listesine ve üye sitesinin yasal uyarısına ulaşır', () => {
    expect(reachable('src/sample/main.tsx').map((f) => f.replaceAll('\\', '/'))).toEqual(
      [
        'src/config/categories.ts',
        'src/config/samplePage.ts',
        'src/index.css',
        'src/member/MemberLegalNotice.tsx',
        'src/member/legalNotice.ts',
        'src/sample/SampleApp.tsx',
        'src/sample/data.ts',
        'src/sample/main.tsx',
        'src/sample/window.ts',
      ].sort(),
    )
  })
})
