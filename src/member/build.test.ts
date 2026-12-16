import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { memberBuildDigest } from '../../scripts/lib/uye-derleme-ozeti.mjs'
import { MEMBER_MARKET_LABEL, MEMBER_MARKET_NOTE } from '../services/member/labels'

// AYRI ÜYE SİTESİNİN derleme çıktısı denetimi (scripts/lib/uye-cikti-denetim.mjs).
// Yayın komutu çıktıyı göndermeden önce bu denetimden geçirir. Burada denetimin kendisi
// sınanır; dist-uye varsa (npm run build:uye) gerçek çıktı da denetlenir.

interface Check {
  ok: boolean
  problems: string[]
  files: { path: string; bytes: number; sha256: string }[]
  totalBytes: number
  commit: string | null
  payloadVersion: number | null
  buildDigest: string | null
}
let checkMemberBuild: (dir: string) => Check
let allowedPhrases: string[]
const work = mkdtempSync(join(tmpdir(), 'gollazim-uye-cikti-'))
const PAGE = `<!doctype html><html lang="tr"><head><meta name="robots" content="noindex, nofollow, noarchive" /><link rel="manifest" href="./manifest.webmanifest" /><link rel="apple-touch-icon" href="./apple-touch-icon.png" /><link rel="icon" type="image/png" href="./favicon.png" /><title>GOLLAZIM</title><script type="module" crossorigin src="/gollazim-uye/assets/uye-AbCd1234.js"></script><link rel="stylesheet" crossorigin href="/gollazim-uye/assets/uye-AbCd1234.css"></head><body><div id="root"></div></body></html>`

const MANIFEST = JSON.stringify({ name: 'GOL LAZIM', start_url: './', scope: './', icons: [{ src: 'icon-192.png' }, { src: 'icon-maskable-512.png' }] })
const WORKER = 'var c=({"build":"0123456789abcdef","script":"uye-AbCd1234.js","files":["index.html"]});self.addEventListener("fetch",()=>{})'

/** surum.json yerine konursa: çıktının gerçek derleme özetiyle geçerli sürüm bilgisi yazılır */
const autoVersion = (commit = 'abc1234') => `@@otomatik-surum:${commit}`

/** Geçerli, küçük bir üye sitesi çıktısı kurar; changes ile dosya eklenir, değiştirilir ya da (null) silinir */
function site(changes: Record<string, string | null> = {}): string {
  const dir = mkdtempSync(join(work, 'site-'))
  const files: Record<string, string | null> = {
    'index.html': PAGE,
    'favicon.png': 'png',
    'logo-256.png': 'png',
    'robots.txt': 'User-agent: *\nDisallow: /\n',
    'surum.json': autoVersion(),
    'manifest.webmanifest': MANIFEST,
    'sw.js': WORKER,
    'icon-192.png': 'png',
    'icon-512.png': 'png',
    'icon-maskable-512.png': 'png',
    'apple-touch-icon.png': 'png',
    'assets/uye-AbCd1234.js': 'console.log("üye")',
    'assets/uye-AbCd1234.css': 'body{color:#fff}',
    'assets/inter-latin-wght-normal-Dx4kXJAl.woff2': 'font',
    'assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2': 'font',
    ...changes,
  }
  mkdirSync(join(dir, 'assets'), { recursive: true })
  const auto = files['surum.json']?.startsWith('@@otomatik-surum:') ? files['surum.json'].slice('@@otomatik-surum:'.length) : null
  if (auto !== null) {
    const others = Object.entries(files).flatMap(([path, content]) => (content === null || path === 'surum.json' ? [] : [{ path, content }]))
    files['surum.json'] = `${JSON.stringify({ commit: auto, payloadVersion: 2, buildDigest: memberBuildDigest(others) })}\n`
  }
  for (const [path, content] of Object.entries(files)) {
    if (content === null) continue
    mkdirSync(join(dir, path, '..'), { recursive: true })
    writeFileSync(join(dir, path), content)
  }
  return dir
}
const problems = (changes: Record<string, string | null>): string => {
  const result = checkMemberBuild(site(changes))
  expect(result.ok).toBe(false)
  return result.problems.join(' | ')
}
const inScript = (code: string) => ({ 'assets/uye-AbCd1234.js': `console.log("üye");${code}` })

beforeAll(async () => {
  const module = (await import(/* @vite-ignore */ resolve('scripts/lib/uye-cikti-denetim.mjs'))) as { checkMemberBuild: typeof checkMemberBuild; ALLOWED_PHRASES: string[] }
  checkMemberBuild = module.checkMemberBuild
  allowedPhrases = module.ALLOWED_PHRASES
})
afterAll(() => rmSync(work, { recursive: true, force: true }))

describe('üye sitesi çıktı denetimi', () => {
  it('geçerli çıktı kabul edilir; dosya listesi, boyut ve sürüm döner', () => {
    const result = checkMemberBuild(site())
    expect(result.problems).toEqual([])
    expect(result.ok).toBe(true)
    expect(result.files.map((f) => f.path)).toEqual(['apple-touch-icon.png', 'assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2', 'assets/inter-latin-wght-normal-Dx4kXJAl.woff2', 'assets/uye-AbCd1234.css', 'assets/uye-AbCd1234.js', 'favicon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'index.html', 'logo-256.png', 'manifest.webmanifest', 'robots.txt', 'surum.json', 'sw.js'])
    expect(result).toMatchObject({ commit: 'abc1234', payloadVersion: 2 })
    expect(result.buildDigest).toMatch(/^[0-9a-f]{64}$/)
    expect(result.files.every((f) => /^[0-9a-f]{64}$/.test(f.sha256))).toBe(true)
  })

  it('dosya listesi izinli kümeyle birebir aynı olmalı', () => {
    expect(problems({ 'logo.png': 'büyük logo' })).toContain('izinli olmayan dosya: logo.png')
    expect(problems({ 'paket.json': '{}' })).toContain('izinli olmayan dosya: paket.json')
    expect(problems({ 'assets/AdminKok-AbCd1234.js': 'x' })).toContain('izinli olmayan dosya')
    expect(problems({ 'assets/veri.csv': 'a,b' })).toContain('izinli olmayan dosya')
    expect(problems({ '.env': 'X=1' })).toContain('izinli olmayan dosya: .env')
    expect(problems({ 'surum.json': null })).toContain('eksik dosya: surum.json')
    expect(problems({ 'assets/uye-Baska123.js': 'console.log(1)' })).toContain('JS dosyası sayısı 2')
  })

  it('veri deposu, tarayıcı veritabanı, kalıcı depo ve CSV okuyucu izi reddedilir', () => {
    expect(problems(inScript('import("dex' + 'ie")'))).toContain('veri deposu kitaplığı')
    expect(problems(inScript('indexed' + 'DB.open("gollazim")'))).toContain('tarayıcı veritabanı')
    expect(problems(inScript('local' + 'Storage.getItem("x")'))).toContain('kalıcı tarayıcı deposu')
    expect(problems(inScript('Papa.' + 'parse(t)'))).toContain('CSV okuyucu')
  })

  it('admin parçası, admin sayfası metinleri ve öğeleri reddedilir', () => {
    expect(problems(inScript('lazy(()=>import("./Admin' + 'Root"))'))).toContain('uygulamanın admin parçası')
    expect(problems(inScript('"SKOR Gİ' + 'RİŞİ"'))).toContain('admin sayfası metni')
    expect(problems(inScript('"Veriyi dışa' + ' aktar (JSON)"'))).toContain('admin sayfası metni')
    expect(problems(inScript('"ÜYE SAYFASI: ÜYE' + 'LER"'))).toContain('admin sayfası metni')
    expect(problems(inScript('"data-testid":"csv-in' + 'put"'))).toContain('admin sayfası öğesi')
    expect(problems(inScript('"/gollazim-si' + 'te/"'))).toContain('admin sitesinin adresi')
  })

  it('paket şifreleme ve şifre üretme kodu reddedilir; çözme kodu serbesttir', () => {
    expect(problems(inScript('subtle.wrap' + 'Key("raw",a,b,"AES-KW")'))).toContain('paket şifreleme kodu')
    expect(problems(inScript('subtle.generate' + 'Key(a,true,["enc' + 'rypt"])'))).toContain('paket şifreleme kodu')
    expect(problems(inScript('crypto.getRandom' + 'Values(new Uint8Array(16))'))).toContain('şifre üretme kodu')
    expect(checkMemberBuild(site(inScript('subtle.unwrapKey("raw",a,b,"AES-KW","AES-GCM",false,["decrypt"]);subtle.deriveBits({name:"PBKDF2"},k,256)'))).ok).toBe(true)
  })

  it('analiz motoru, ham veri alanı ve admin kaydı izi reddedilir', () => {
    expect(problems(inScript('analyze' + 'Day(m,t)'))).toContain('analiz motoru')
    expect(problems(inScript('"Odds' + '_BTTS_Yes"'))).toContain('ham veri alanı')
    expect(problems(inScript('stat(m,"home' + 'Xg")'))).toContain('ham veri alanı')
    expect(problems(inScript('db.ai' + 'Verdicts.toArray()'))).toContain('admin kaydı alanı')
    for (const key of ['sampleAt' + 'Freeze', 'rankAt' + 'Freeze', 'statsUploaded' + 'At', 'app' + 'Commit', 'odds' + 'History', 'prompt' + 'Kind']) expect(problems(inScript(`p.${key}`)), key).toContain('admin ölçüm kaydı alanı')
  })

  it('gizli anahtar, yedek, paket ve ham CSV izi reddedilir', () => {
    expect(problems(inScript('"-----BEGIN ' + 'PRIVATE KEY-----"'))).toContain('özel anahtar')
    expect(problems(inScript('"ghp_' + 'A'.repeat(36) + '"'))).toContain('GitHub erişim anahtarı')
    expect(problems(inScript('"/england/kuzey-vs-guney-h2h-' + 'stats"'))).toContain('ham CSV satırı')
    expect(problems(inScript('{"format":"gollazim-' + 'uye-paket"}'))).toContain('yayın paketi ya da anahtar yedeği')
    expect(problems(inScript('{"app":"gollazim",' + '"version":1}'))).toContain('JSON yedek')
  })

  it('yasak terimler reddedilir: üye sayfasının metinlerinde hiç geçmemeli', () => {
    for (const word of ['Başarı or' + 'anı', 'Pi' + 'yasa %64', 'Kay' + 'nak: x', 'Gol orta' + 'laması', 'İnternet bağ' + 'lantınız', 'footy' + 'stats', 'c' + 'sv yükle', 'od' + 'ds']) expect(problems(inScript(`"${word}"`)), word).toContain('yasak terim')
    expect(problems(inScript('"x' + 'G 1,9"'))).toContain('yasak terim "xg"')
    // Küçültülmüş kodda rastgele harf dizisi olarak geçen "xg" sözcük sayılmaz.
    expect(checkMemberBuild(site(inScript('var axgb=1'))).ok).toBe(true)
  })

  it('pakete gömülü Avrupa kupası rozetlerinin base64 metni yasak terim içermez (scripts/turnuva-amblem.py)', () => {
    for (const name of ['ucl', 'uel', 'uecl']) {
      const uri = `data:image/png;base64,${readFileSync(`src/components/emblems/${name}.png`).toString('base64')}`
      expect(checkMemberBuild(site(inScript(`var e=${JSON.stringify(uri)}`))).problems, name).toEqual([])
    }
    // Denetim base64 içinde de arar: yasak bir parça gömülü metinde geçerse reddedilir.
    expect(problems(inScript('var e="data:image/png;base64,iVBORw0KGgoCsVabc"'))).toContain('yasak terim "csv"')
  })

  it('piyasa yüzdesi: yalnızca onaylı etiket ve not, tırnak içinde birebir aynı hâlleriyle geçebilir', () => {
    // İzinli metinler üye kartındaki sabitlerle birebir aynı (biri değişirse bu test kırılır).
    expect(allowedPhrases).toEqual([MEMBER_MARKET_LABEL, MEMBER_MARKET_NOTE])
    const note = MEMBER_MARKET_NOTE
    for (const q of ['"', "'", '`']) expect(checkMemberBuild(site(inScript(`var a=${q}Pi${''}yasa${q},b=${q}${note}${q};f(a,b)`))).ok, q).toBe(true)
    // İstisna dışındaki her "piyasa" yakalanır: başka metin, değiştirilmiş not, daha uzun dizge, tırnaksız geçiş.
    for (const code of [
      '"Pi' + 'yasa çelişkisi"',
      '"pi' + 'yasa"',
      '"Pi' + 'yasa "',
      `"${note.replace('bilgi amaçlıdır', 'fırsat')}"`,
      `"${note} Ek cümle."`,
      `"Not: ${note}"`,
      '// Pi' + 'yasa',
      '`Pi' + 'yasa %${n}`',
    ])
      expect(problems(inScript(code)), code).toContain('yasak terim "piyasa"')
    // "oran" ve diğer terimler hiç gevşemez: izinli metnin yanında da yakalanır.
    expect(problems(inScript(`"${note}";"Başarı or` + `anı"`))).toContain('yasak terim "oran"')
  })

  it('sayfa: noindex, başlık, simge ve taban yol zorunlu; dış adres yasak', () => {
    expect(problems({ 'index.html': PAGE.replace('noindex, nofollow, noarchive', 'index, follow') })).toContain('noindex etiketi yok')
    expect(problems({ 'index.html': PAGE.replace('<title>GOLLAZIM</title>', '<title>Üye</title>') })).toContain('başlık beklenenden farklı')
    expect(problems({ 'index.html': PAGE.replace('<link rel="icon" type="image/png" href="./favicon.png" />', '') })).toContain('simge bağlantısı yok')
    expect(problems({ 'index.html': PAGE.replace('/gollazim-uye/assets/uye-AbCd1234.js', '/assets/uye-AbCd1234.js') })).toContain('beklenmeyen adres')
    expect(problems({ 'index.html': PAGE.replace('uye-AbCd1234.js', 'uye-Yok12345.js') })).toContain('çıktıda olmayan dosyaya işaret ediyor')
    expect(problems({ 'index.html': PAGE.replace('</head>', '<script src="https://ornek.invalid/izle.js"></script></head>') })).toMatch(/beklenmeyen adres|dış adres/)
  })

  it('PWA: manifest, simgeler ve service worker zorunlu; sayfa yalnızca izinli kök dosyalara başvurur', () => {
    for (const file of ['manifest.webmanifest', 'sw.js', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']) expect(problems({ [file]: null })).toContain(`eksik dosya: ${file}`)
    expect(problems({ 'index.html': PAGE.replace('<link rel="manifest" href="./manifest.webmanifest" />', '') })).toContain('manifest bağlantısı yok')
    expect(problems({ 'index.html': PAGE.replace('./apple-touch-icon.png', './logo.png') })).toContain('beklenmeyen adres: ./logo.png')
    expect(problems({ 'icon-1024.png': 'png' })).toContain('izinli olmayan dosya: icon-1024.png')
  })

  it('PWA: manifest kapsam içinde kalır ve yalnızca çıktıdaki simgeleri gösterir', () => {
    expect(problems({ 'manifest.webmanifest': 'bozuk' })).toContain('manifest.webmanifest geçersiz')
    expect(problems({ 'manifest.webmanifest': MANIFEST.replace('"start_url":"./"', '"start_url":"/"') })).toContain('başlangıç adresi ve kapsam')
    expect(problems({ 'manifest.webmanifest': MANIFEST.replace('icon-192.png', 'logo.png') })).toContain('çıktıda olmayan simge: logo.png')
    expect(problems({ 'manifest.webmanifest': MANIFEST.replace('"scope":"./"', '"scope":"./","related":"https://ornek.invalid/"') })).toContain('dış adres içeriyor')
    // Manifest metni de yasak terim taramasından geçer.
    expect(problems({ 'manifest.webmanifest': MANIFEST.replace('GOL LAZIM', 'GOL LAZIM or' + 'anları') })).toContain('manifest.webmanifest: yasak terim "oran"')
  })

  it('PWA: service worker şifreli pakete, oturum deposuna ve dış adrese dokunmaz; derleme bilgisi yazılmış olmalı', () => {
    expect(problems({ 'sw.js': `${WORKER};fetch("/gollazim-yayin/paket.json")` })).toContain('sw.js: şifreli pakete işaret ediyor')
    expect(problems({ 'sw.js': `${WORKER};session` + 'Storage.getItem("x")' })).toContain('sw.js: oturum deposu')
    expect(problems({ 'sw.js': `${WORKER};crypto.subtle.digest()` })).toContain('sw.js: oturum deposu')
    expect(problems({ 'sw.js': 'var c=__UYE_' + 'SW__' })).toContain('sw.js: derleme bilgisi yazılmamış')
  })

  it('sürüm bilgisi geçerli olmalı', () => {
    expect(problems({ 'surum.json': 'bozuk' })).toContain('surum.json geçersiz')
    expect(problems({ 'surum.json': '{"commit":"abc1234"}' })).toContain('surum.json geçersiz')
    expect(problems({ 'surum.json': '{"commit":"abc1234","payloadVersion":2,"ek":1}' })).toContain('surum.json geçersiz')
    expect(checkMemberBuild(site({ 'surum.json': autoVersion('bilinmiyor') })).ok).toBe(true)
  })

  it('surum.json derleme özetini taşır ve özet çıktıdaki dosyalarla tutar', () => {
    // Özetsiz (eski biçim) ya da bozuk özet kabul edilmez.
    expect(problems({ 'surum.json': '{"commit":"abc1234","payloadVersion":2}' })).toContain('surum.json geçersiz (alanlar)')
    expect(problems({ 'surum.json': `{"commit":"abc1234","payloadVersion":2,"buildDigest":"${'g'.repeat(64)}"}` })).toContain('surum.json geçersiz (derleme özeti)')
    // Biçimi doğru ama başka bir derlemenin özeti: reddedilir.
    expect(problems({ 'surum.json': `{"commit":"abc1234","payloadVersion":2,"buildDigest":"${'0'.repeat(64)}"}` })).toContain('derleme özeti dosyalarla tutmuyor')
    // Bir dosyanın içeriği değişince özet de değişir; surum.json özete girmez.
    const a = checkMemberBuild(site()).buildDigest
    expect(checkMemberBuild(site({ 'assets/uye-AbCd1234.css': 'body{color:#000}' })).buildDigest).not.toBe(a)
    expect(checkMemberBuild(site({ 'surum.json': autoVersion('0000000') })).buildDigest).toBe(a)
  })

  it('derleme özeti: yol sırasından bağımsız, yol ve içerik değişince değişir, surum.json hariç', () => {
    const files = [{ path: 'index.html', content: 'a' }, { path: 'assets/x.js', content: Buffer.from('b') }]
    const digest = memberBuildDigest(files)
    expect(digest).toMatch(/^[0-9a-f]{64}$/)
    expect(memberBuildDigest([...files].reverse())).toBe(digest)
    expect(memberBuildDigest([...files, { path: 'surum.json', content: '{}' }])).toBe(digest)
    expect(memberBuildDigest([files[0], { path: 'assets/y.js', content: 'b' }])).not.toBe(digest)
    expect(memberBuildDigest([files[0], { path: 'assets/x.js', content: 'c' }])).not.toBe(digest)
  })

  it('çıktı klasörü yoksa açık hata', () => {
    expect(checkMemberBuild(join(work, 'yok')).problems.join()).toContain('çıktı klasörü yok')
  })
})

// Gerçek derleme çıktısı (npm run build:uye sonrası)
describe.runIf(existsSync('dist-uye'))('üye sitesi: gerçek derleme çıktısı (dist-uye)', () => {
  it('denetimden geçer; yalnızca üye uygulaması vardır', () => {
    const result = checkMemberBuild('dist-uye')
    expect(result.problems).toEqual([])
    expect(result.files).toHaveLength(15)
    // Büyük logo ve admin sitesinin dosyaları çıktıda yoktur.
    expect(result.files.map((f) => f.path)).not.toContain('logo.png')
    // Uygulamanın kendisi (PWA simgeleri hariç) eskisi gibi küçük kalır; simgeler ayrıca sınırlıdır.
    const icons = result.files.filter((f) => /^(icon-.*|apple-touch-icon)\.png$/.test(f.path))
    expect(icons).toHaveLength(4)
    const iconBytes = icons.reduce((sum, f) => sum + f.bytes, 0)
    expect(result.totalBytes - iconBytes).toBeLessThan(700_000)
    expect(iconBytes).toBeLessThan(300_000)
  })

  it('service worker bu derlemenin dosya listesini ve uygulama dosyasını taşır; paket, sürüm bilgisi ve kendisi listede yoktur', () => {
    const result = checkMemberBuild('dist-uye')
    const worker = readFileSync(join('dist-uye', 'sw.js'), 'utf8')
    const config = JSON.parse(/\(\{"build"[\s\S]*?\}\)/.exec(worker)![0].slice(1, -1)) as { build: string; script: string; files: string[] }
    expect(config.build).toMatch(/^[0-9a-f]{16}$/)
    expect(config.files).toEqual(result.files.map((f) => f.path).filter((p) => !['sw.js', 'surum.json', 'robots.txt'].includes(p)))
    expect(`assets/${config.script}`).toBe(result.files.find((f) => /^assets\/uye-.*\.js$/.test(f.path))!.path)
    // Service worker ve uygulama ayrı dosyalardır: service worker uygulamayı içe aktarmaz.
    expect(worker).not.toMatch(/\bimport\b/)
  })

  it('üye uygulamasının metinleri ve çözme kodu çıktıdadır (denetim boş bir dosyayı geçirmiyor)', () => {
    const script = checkMemberBuild('dist-uye').files.find((f) => f.path.endsWith('.js'))!
    const code = readFileSync(join('dist-uye', script.path), 'utf8')
    for (const marker of ['Nasıl okunur?', 'Kullanıcı adı veya şifre hatalı.', 'unwrapKey', 'PBKDF2', '/gollazim-yayin/paket.json', 'gollazim.uye.oturum']) expect(code, marker).toContain(marker)
    expect(script.bytes).toBeGreaterThan(200_000)
  })
})
