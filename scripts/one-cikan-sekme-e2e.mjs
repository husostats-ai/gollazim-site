// Geliştirme aracı: üst çubuktaki ÖNE ÇIKAN VERİLER sekmesini DERLENMİŞ admin sitesinde, gerçek tarayıcıda dener.
//
//   npm run build && OCV_GUN=<günün CSV'si> OCV_TAKIM=<takım verisi JSON'u> OCV_LIG=<lig özeti JSON'u> npm run one-cikan:e2e
//
// CSV bugünün maçlarını içermelidir (sekme bugünü açar). Girdiler repoya girmez.
// Tarayıcı geçici bir profille açılır; kullanıcının tarayıcı verisine dokunulmaz.
// Çıktı: OCV_OUT (varsayılan samples/one-cikan-sekme): ekran/*.png ve rapor.json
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
const outDir = resolve(process.env.OCV_OUT ?? 'samples/one-cikan-sekme')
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
const TAB = 'ÖNE ÇIKAN VERİLER'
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
    await page.goto(`${site}#/one-cikan-veriler`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector(sel('stat-lines-panel'), { timeout: 20000 })
    await sleep(400)
  }
  const clickTab = async (label) => {
    await page.$$eval('nav a', (as, l) => as.find((el) => el.textContent.trim() === l).click(), label)
    // İlk geçiş 1 sn'yi aşabilir: sekme etkinleşmeden ve renk geçişi bitmeden stil okunmasın
    await page.waitForFunction((l) => [...document.querySelectorAll('nav a')].find((el) => el.textContent.trim() === l)?.getAttribute('aria-current') === 'page', { timeout: 10000 }, label)
    await sleep(400)
    await page.waitForFunction(() => document.querySelector('nav').getAnimations({ subtree: true }).length === 0, { timeout: 5000 })
  }
  const tabStyle = (label) => page.$$eval('nav a', (as, l) => ['color', 'backgroundColor', 'fontWeight', 'padding'].map((k) => getComputedStyle(as.find((el) => el.textContent.trim() === l))[k]).join(' '), label)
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
  const nav = await page.$$eval('nav a', (as) => as.map((el) => ({ label: el.textContent.trim(), top: Math.round(el.getBoundingClientRect().top) })))
  const at = nav.findIndex((t) => t.label === TAB)
  step('sekme TARAF & GOL ile AI ANALİZİ arasında', nav[at - 1]?.label === 'TARAF & GOL' && nav[at + 1]?.label === 'AI ANALİZİ', nav.map((t) => t.label).join(' · '))
  step('1280 px: bütün kategorilerle aynı satırda', nav.slice(0, at + 1).every((t) => t.top === nav[0].top), nav.map((t) => t.top).join())
  await clickTab('TARAF & GOL')
  const other = await tabStyle('TARAF & GOL')
  const idle = [await tabStyle(TAB), await tabStyle('KART')]
  await clickTab(TAB)
  const mine = await tabStyle(TAB)
  step('tıklayınca sekme açılıyor; etkin ve etkin olmayan stil kategorilerle aynı', (await page.evaluate(() => location.hash)) === '#/one-cikan-veriler' && (await page.$eval('h1', (el) => el.textContent.trim())) === TAB && mine === other && idle[0] === idle[1] && idle[0] !== mine, mine)
  await page.goto(`${site}#/`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector(sel('date-picker'))
  await sleep(300)
  step('ana sayfada bölüm yok, 9 kategori kartı duruyor', (await n('stat-lines-panel')) === 0 && (await page.$$eval('main .grid > section', (els) => els.length)) === 9)
  await home()
  step('sekmede tek gün seçici', (await n('date-picker')) === 1)
  step('lig özeti yüklü değilken mevcut uyarı çıkıyor', (await text('stat-lines-summary-state')).startsWith('Lig özeti yüklenmedi'), await text('stat-lines-badge'))
  await (await page.$(sel('stat-lines-summary-input'))).uploadFile(leagueFile)
  await page.waitForFunction((s) => /^Lig özeti: \d+ lig/.test(document.querySelector(s).textContent), { timeout: 10000 }, sel('stat-lines-summary-state'))
  const lines = await n('stat-lines-line')
  const matches = await n('stat-lines-match')
  step('lig özeti sekmeden yüklendi; rozet satır ve maç sayısıyla aynı', lines > 0 && (await text('stat-lines-badge')) === `${lines} satır · ${matches} maç`, await text('stat-lines-badge'))
  const times = await page.$$eval(`${sel('stat-lines-match')} p span:first-child`, (els) => els.map((el) => el.textContent.trim()).filter((t) => /^\d\d:\d\d$/.test(t)))
  step('maçlar saate göre sıralı', times.length === matches && times.join() === [...times].sort().join(), times.join(' '))

  // ───────── Kopyalama ─────────
  const firstLine = await page.$eval(`${sel('stat-lines-line')} label span`, (el) => el.textContent.trim())
  await tap('stat-lines-copy-line')
  await tap('stat-lines-copy-match')
  await sleep(150)
  const copied = await page.evaluate(() => window.__copied)
  step('Kopyala (satır ve maç) satır metnini panoya veriyor', copied.length === 2 && copied.every((t) => t.includes(firstLine)) && (await text('stat-lines-copy-line')) === 'Kopyalandı', firstLine)

  // ───────── Seçim, görsel ─────────
  step('seçim yokken "Seçilenlerden görsel oluştur" kapalı', await page.$eval(sel('stat-story-selected'), (el) => el.disabled))
  await page.$$eval(sel('stat-lines-select'), (els) => els.slice(0, 2).forEach((el) => el.click()))
  const picked = Math.min(2, lines)
  step('seçilen satır sayısı yazıyor', (await text('stat-story-count')).startsWith(`${picked} satır seçili`))
  const chosen = await makeImage('stat-story-selected')
  step('seçilenlerden görsel oluşuyor, indirme bağlantısı hazır', goodImages(chosen), chosen.map((p) => `${p.name} ${p.w}×${p.h}`).join(', '))
  await page.screenshot({ path: join(shots, 'masaustu-1280-gorsel-onizleme.png') })
  await tap('stat-story-close')
  const single = await makeImage('stat-story-match')
  step('"Bu maçtan görsel oluştur" çalışıyor', goodImages(single), single.map((p) => p.name).join(', '))
  await tap('stat-story-close')
  await sleep(100)
  step('önizleme kapanıyor', (await n('stat-story-preview')) === 0)

  // ───────── Varsayılan tümü / İlk 12 satırı göster ─────────
  if ((await n('stat-lines-show-all')) === 0) step('12 satır aşılmadı: görünüm geçişi yok (bölüm denenmedi)', lines <= 12, `${lines} satır`)
  else {
    const lineTexts = () => page.$$eval(sel('stat-lines-line'), (els) => els.map((el) => `${el.closest('[data-match]').dataset.match} ${el.querySelector('label span').textContent}`))
    const NOTE = 'Ekranda ilk 12 satır görünüyor. Üyeye giden satırlar bundan bağımsız: listelenen maçların tüm satırları gider.'
    const all = await lineTexts()
    step('varsayılan: uyarı yok, düğme "İlk 12 satırı göster"', all.length > 12 && (await n('stat-lines-limit')) === 0 && (await text('stat-lines-show-all')) === 'İlk 12 satırı göster', `${all.length} satır`)
    await tap('stat-lines-show-all')
    await sleep(200)
    const first = await lineTexts()
    const total = Number(/^Tümünü göster \((\d+)\)$/.exec(await text('stat-lines-show-all'))?.[1])
    step('ilk 12 görünümü: 12 satır, uyarı metni, düğmede toplam', first.length === 12 && total === all.length && (await text('stat-lines-limit')) === NOTE, await text('stat-lines-show-all'))
    await page.screenshot({ path: join(shots, 'masaustu-1280-ilk-12.png') })
    await tap('stat-lines-show-all')
    await sleep(200)
    step('"Tümünü göster": varsayılan görünümle aynı, uyarı yok', (await lineTexts()).join() === all.join() && (await n('stat-lines-limit')) === 0)
    const perMatch = await page.$$eval(sel('stat-lines-match'), (els) => els.map((el) => el.querySelectorAll('[data-testid="stat-lines-line"]').length))
    const allTimes = await page.$$eval(`${sel('stat-lines-match')} p span:first-child`, (els) => els.map((el) => el.textContent.trim()).filter((t) => /^\d\d:\d\d$/.test(t)))
    step('tümü: bütün satırlar, ilk 12 aynı, maç başına en çok 3, saat sıralı', all.length === total && all.slice(0, 12).join() === first.join() && Math.max(...perMatch) <= 3 && allTimes.join() === [...allTimes].sort().join(), `${await text('stat-lines-badge')}`)
    await page.screenshot({ path: join(shots, 'masaustu-1280-tumu.png') })
    // Son satır: kopyalama ve seçim
    const last = (id) => page.$$eval(sel(id), (els) => els.at(-1).click())
    const lastText = await page.$$eval(`${sel('stat-lines-line')} label span`, (els) => els.at(-1).textContent.trim())
    await last('stat-lines-copy-line')
    await last('stat-lines-copy-match')
    await sleep(150)
    const lateCopies = (await page.evaluate(() => window.__copied)).slice(-2)
    step('sonuncu satırda ve maçta Kopyala çalışıyor', lateCopies.length === 2 && lateCopies.every((t) => t.includes(lastText)), lastText)
    // Önceki bölümde seçilen satırlar kaldırılır; sınırın dışındaki son 4 maçın bütün satırları seçilir
    await page.$$eval(sel('stat-lines-select'), (els) => els.filter((el) => el.checked).forEach((el) => el.click()))
    const late = await page.$$eval(sel('stat-lines-match'), (els) => els.slice(-4).flatMap((el) => [...el.querySelectorAll('input[type=checkbox]')].map((box) => box.click())).length)
    step('sınırın dışındaki satırlar seçiliyor', (await text('stat-story-count')).startsWith(`${late} satır seçili ·`), await text('stat-story-count'))
    const latePages = await makeImage('stat-story-selected')
    step('4 maç seçilince görsel başına en çok 3 maç: birden çok görsel', goodImages(latePages) && latePages.length >= 2, latePages.map((p) => p.name).join(', '))
    await tap('stat-story-close')
    await tap('stat-lines-show-all')
    await sleep(200)
    step("yeniden ilk 12: aynı satırlar, seçim korunuyor ve yazıyor", (await lineTexts()).join() === first.join() && (await text('stat-lines-show-all')) === `Tümünü göster (${total})` && /^\d+ satır seçili \(\d+ tanesi bu görünümde yok\)/.test(await text('stat-story-count')), await text('stat-story-count'))
  }

  // ───────── Düzen ─────────
  for (const [name, width, height, mobile] of [['masaustu-1280', 1280, 900, false], ['mobil-390', 390, 844, true], ['mobil-360', 360, 740, true]]) {
    await page.setViewport({ width, height, isMobile: mobile, hasTouch: mobile })
    await home()
    if (await n('stat-lines-show-all')) {
      // İlk 12 görünümü (uyarı metni) de taşmamalı
      await tap('stat-lines-show-all')
      await sleep(200)
      const short = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
      step(`${width} px: ilk 12 görünümünde yatay taşma yok`, (await n('stat-lines-limit')) === 1 && short[0] <= short[1], short.join('/'))
      await tap('stat-lines-show-all')
      await sleep(200)
    }
    const size = await page.evaluate(() => {
      const panel = document.querySelector('[data-testid="stat-lines-panel"]')
      const right = panel.getBoundingClientRect().right
      const out = [...panel.querySelectorAll('*')].filter((el) => el.getClientRects().length > 0 && el.getBoundingClientRect().right > right + 0.5).length
      return { scroll: document.documentElement.scrollWidth, inner: window.innerWidth, out }
    })
    step(`${width} px: yatay taşma yok, bölümden dışarı taşan öğe yok`, size.scroll <= size.inner && size.out === 0, `${size.scroll}/${size.inner} · ${size.out}`)
    const bar = await page.evaluate(() => {
      const box = document.querySelector('nav')
      const link = box.querySelector('a[aria-current="page"]')
      const scrolls = box.scrollWidth > box.clientWidth
      link.scrollIntoView({ inline: 'center', block: 'nearest' })
      const r = link.getBoundingClientRect()
      return { scrolls, rows: new Set([...box.children].map((el) => el.offsetTop)).size, seen: r.left >= 0 && r.right <= window.innerWidth }
    })
    step(`${width} px: sekme çubuğu ${mobile ? 'tek satır, yana kayıyor' : 'iki satır, kaymıyor'}; sekmeye erişiliyor`, bar.seen && (mobile ? bar.scrolls && bar.rows === 1 : !bar.scrolls && bar.rows === 2), JSON.stringify(bar))
    const full = await page.evaluate(() => {
      document.querySelector('header').style.position = 'static'
      return document.documentElement.scrollHeight
    })
    await page.setViewport({ width, height: full, isMobile: mobile, hasTouch: mobile })
    await sleep(300)
    await page.screenshot({ path: join(shots, `${name}-sekme.png`) })
    await (await page.$('header')).screenshot({ path: join(shots, `${name}-cubuk.png`) })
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
