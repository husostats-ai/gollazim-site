// Geliştirme aracı: ana ekrandaki ÖNE ÇIKAN VERİLER bölümünü DERLENMİŞ admin sitesinde, gerçek tarayıcıda dener.
//
//   npm run build && OCV_GUN=<günün CSV'si> OCV_TAKIM=<takım verisi JSON'u> OCV_LIG=<lig özeti JSON'u> npm run one-cikan:e2e
//
// CSV bugünün maçlarını içermelidir (ana ekran bugünü açar). Girdiler repoya girmez.
// Tarayıcı geçici bir profille açılır; kullanıcının tarayıcı verisine dokunulmaz.
// Çıktı: OCV_OUT (varsayılan samples/one-cikan-ana-ekran): ekran/*.png ve rapor.json
import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir, tmpdir } from 'node:os'
import { extname, join, normalize, resolve } from 'node:path'

const [dayFile, teamFile, leagueFile] = ['OCV_GUN', 'OCV_TAKIM', 'OCV_LIG'].map((name) => {
  const file = process.env[name] ? resolve(process.env[name]) : ''
  if (file && existsSync(file)) return file
  console.error(`${name} var olan bir dosyayı göstermeli.`)
  process.exit(1)
})
const dist = resolve('dist')
if (!existsSync(join(dist, 'index.html'))) {
  console.error('dist/ yok: önce npm run build.')
  process.exit(1)
}
const outDir = resolve(process.env.OCV_OUT ?? 'samples/one-cikan-ana-ekran')
const shots = join(outDir, 'ekran')
mkdirSync(shots, { recursive: true })
const puppeteer = createRequire(join(resolve(process.env.PUPPETEER_DIR ?? join(homedir(), 'araclar', 'puppeteer-chrome107')), 'x.js'))('puppeteer-core')

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' }
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname
  const file = path.startsWith('/gollazim-site/') ? normalize(join(dist, path.slice('/gollazim-site/'.length) || 'index.html')) : null
  if (!file || !file.startsWith(dist) || !existsSync(file)) return void res.writeHead(404).end()
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
  res.end(readFileSync(file))
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const site = `http://127.0.0.1:${server.address().port}/gollazim-site/`
const profile = mkdtempSync(join(tmpdir(), 'gollazim-ocv-'))
const steps = []
const step = (name, ok, detail = '') => {
  steps.push({ ad: name, sonuc: ok ? 'TAMAM' : 'HATA', ayrinti: String(detail) })
  console.log(`${ok ? '✓' : '✗'} ${name}${detail !== '' ? ` — ${detail}` : ''}`)
}
const sel = (id) => `[data-testid="${id}"]`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: 'chrome', userDataDir: profile, args: ['--no-sandbox', '--disable-gpu'] })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.evaluateOnNewDocument(() => {
    window.__copied = []
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => void window.__copied.push(t) } })
  })
  await page.setViewport({ width: 1280, height: 900 })
  const text = (id) => page.$eval(sel(id), (el) => el.textContent.replace(/\s+/g, ' ').trim())
  const n = async (id) => (await page.$$(sel(id))).length
  const tap = (id) => page.$eval(sel(id), (el) => el.click())
  const shown = (id) => page.$eval(sel(id), (el) => el.getClientRects().length > 0)
  const home = async () => {
    await page.goto(`${site}#/`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector(sel('stat-lines-panel'), { timeout: 20000 })
    await sleep(400)
  }
  const makeImage = async (button) => {
    await tap(button)
    await page.waitForSelector(sel('stat-story-preview'), { timeout: 20000 })
    const pages = await page.$$eval(sel('stat-story-page'), async (els) =>
      Promise.all(
        els.map(async (el) => {
          const img = el.querySelector('img')
          await img.decode()
          const link = el.querySelector('a')
          return { w: img.naturalWidth, h: img.naturalHeight, name: link.download, size: (await (await fetch(link.href)).blob()).size }
        }),
      ),
    )
    return pages
  }
  const goodImages = (pages) => pages.length > 0 && pages.every((p) => p.w === 1080 && p.h === 1920 && p.size > 10000 && /^gollazim-one-cikan-\d{4}-\d{2}-\d{2}-\d+\.png$/.test(p.name))

  // ───────── Veri yokken; Admin'de eski yer yok ─────────
  await page.goto(`${site}#/admin?sekme=veriler`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector(sel('csv-input'))
  const labels = await page.$$eval('[role=tab][id^="admin-tab-"]', (els) => els.map((el) => el.textContent.trim()))
  step('Admin: ÖNE ÇIKAN VERİLER sekmesi ve bölümü yok; eski adres GÜNLÜK açar', !labels.join().includes('ÖNE ÇIKAN') && (await n('stat-lines-panel')) === 0 && (await shown('admin-panel-gunluk')), labels.join(' / '))

  // ───────── Günün verisi ─────────
  await (await page.$(sel('csv-input'))).uploadFile(dayFile, teamFile)
  await page.waitForSelector(sel('upload-row'), { timeout: 30000 })
  await sleep(1500)
  await home()
  const place = await page.$eval(sel('stat-lines-panel'), (el) => {
    const grid = el.previousElementSibling
    const card = grid.querySelector('section')
    return { cards: [...grid.querySelectorAll('h2')].map((h) => h.textContent.trim()), same: ['backgroundColor', 'borderRadius', 'borderColor', 'padding'].every((k) => getComputedStyle(el)[k] === getComputedStyle(card)[k]) }
  })
  step('bölüm kategori kartlarının hemen altında, aynı kart stilinde', place.cards.length === 9 && place.cards[0] === '2.5 ÜST' && place.same, place.cards.join(' · '))
  step('varsayılan açık (kategoriler gibi)', await shown('stat-lines-body'))
  step('ana ekranda tek gün seçici', (await n('date-picker')) === 1)
  step('lig özeti yüklü değilken mevcut uyarı çıkıyor', (await text('stat-lines-summary-state')).startsWith('Lig özeti yüklenmedi'), await text('stat-lines-badge'))
  await (await page.$(sel('stat-lines-summary-input'))).uploadFile(leagueFile)
  await page.waitForFunction((s) => /^Lig özeti: \d+ lig/.test(document.querySelector(s).textContent), { timeout: 10000 }, sel('stat-lines-summary-state'))
  const lines = await n('stat-lines-line')
  const matches = await n('stat-lines-match')
  step('lig özeti ana ekrandan yüklendi; rozet satır ve maç sayısıyla aynı', lines > 0 && (await text('stat-lines-badge')) === `${lines} satır · ${matches} maç`, await text('stat-lines-badge'))
  const times = await page.$$eval(`${sel('stat-lines-match')} p span:first-child`, (els) => els.map((el) => el.textContent.trim()).filter((t) => /^\d\d:\d\d$/.test(t)))
  step('maçlar saate göre sıralı', times.length === matches && times.join() === [...times].sort().join(), times.join(' '))

  // ───────── Kopyalama ─────────
  const firstLine = await page.$eval(`${sel('stat-lines-line')} label span`, (el) => el.textContent.trim())
  await tap('stat-lines-copy-line')
  await tap('stat-lines-copy-match')
  await sleep(150)
  const copied = await page.evaluate(() => window.__copied)
  step('Kopyala (satır ve maç) satır metnini panoya veriyor', copied.length === 2 && copied.every((t) => t.includes(firstLine)) && (await text('stat-lines-copy-line')) === 'Kopyalandı', firstLine)

  // ───────── Seçim, aç/kapa, görsel ─────────
  step('seçim yokken "Seçilenlerden görsel oluştur" kapalı', await page.$eval(sel('stat-story-selected'), (el) => el.disabled))
  await page.$$eval(sel('stat-lines-select'), (els) => els.slice(0, 2).forEach((el) => el.click()))
  await tap('stat-lines-toggle')
  await sleep(100)
  const closed = { body: await shown('stat-lines-body'), badge: await shown('stat-lines-badge'), aria: await page.$eval(sel('stat-lines-toggle'), (el) => el.getAttribute('aria-expanded')) }
  await tap('stat-lines-toggle')
  await sleep(100)
  const picked = Math.min(2, lines)
  step('başlığa tıklayınca kapanır (rozet kalır), yeniden açılınca seçim durur', !closed.body && closed.badge && closed.aria === 'false' && (await shown('stat-lines-body')) && (await text('stat-story-count')).startsWith(`${picked} satır seçili`))
  const chosen = await makeImage('stat-story-selected')
  step('seçilenlerden görsel oluşuyor, indirme bağlantısı hazır', goodImages(chosen), chosen.map((p) => `${p.name} ${p.w}×${p.h}`).join(', '))
  await page.screenshot({ path: join(shots, 'masaustu-1280-gorsel-onizleme.png') })
  await tap('stat-story-close')
  const single = await makeImage('stat-story-match')
  step('"Bu maçtan görsel oluştur" çalışıyor', goodImages(single), single.map((p) => p.name).join(', '))
  await tap('stat-story-close')
  await sleep(100)
  step('önizleme kapanıyor', (await n('stat-story-preview')) === 0)

  // ───────── Düzen ─────────
  for (const [name, width, height, mobile] of [['masaustu-1280', 1280, 900, false], ['mobil-390', 390, 844, true], ['mobil-360', 360, 740, true]]) {
    await page.setViewport({ width, height, isMobile: mobile, hasTouch: mobile })
    await home()
    const size = await page.evaluate(() => {
      const panel = document.querySelector('[data-testid="stat-lines-panel"]')
      const right = panel.getBoundingClientRect().right
      const out = [...panel.querySelectorAll('*')].filter((el) => el.getClientRects().length > 0 && el.getBoundingClientRect().right > right + 0.5).length
      return { scroll: document.documentElement.scrollWidth, inner: window.innerWidth, out }
    })
    step(`${width} px: yatay taşma yok, bölümden dışarı taşan öğe yok`, size.scroll <= size.inner && size.out === 0, `${size.scroll}/${size.inner} · ${size.out}`)
    const full = await page.evaluate(() => {
      document.querySelector('header').style.position = 'static'
      return document.documentElement.scrollHeight
    })
    await page.setViewport({ width, height: full, isMobile: mobile, hasTouch: mobile })
    await sleep(300)
    await page.screenshot({ path: join(shots, `${name}-ana-ekran.png`) })
    await (await page.$(sel('stat-lines-panel'))).screenshot({ path: join(shots, `${name}-bolum.png`) })
  }
  step('sayfa hatası yok', errors.length === 0, errors.slice(0, 2).join(' | '))
} catch (error) {
  step('beklenmeyen hata', false, error?.stack?.split('\n').slice(0, 3).join(' ') ?? String(error))
} finally {
  await browser.close().catch(() => undefined)
  server.close()
  rmSync(profile, { recursive: true, force: true })
}
writeFileSync(join(outDir, 'rapor.json'), JSON.stringify(steps, null, 1) + '\n')
const bad = steps.filter((s) => s.sonuc === 'HATA').length
console.log(`\n${steps.length - bad}/${steps.length} adım tamam`)
process.exit(bad ? 1 : 0)
