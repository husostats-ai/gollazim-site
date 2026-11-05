// HERKESE AÇIK ÖRNEK SAYFANIN denetimi. Yayın komutu (scripts/ornek-yayinla.mjs) göndermeden önce
// ikisini de çalıştırır; aynı denetimler testlerde de çalışır (src/sample/leak.test.ts).
//
//   checkSampleText(text)  ornek.json: biçim birebir; her kategoride en fazla 5 maç; yalnızca 5 alan;
//                          tek gün; süre penceresi D 10:00 – D+1 08:00 (Europe/Istanbul); boyut sınırı.
//   checkSampleBuild(dir)  dist-ornek: yalnızca izinli dosyalar; veri dosyası yok; veri deposu, analiz,
//                          şifreleme, üye uygulaması, admin ve ham veri izi yok; noindex var.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

export const SAMPLE_SITE_BASE = '/gollazim-ornek/'
export const SAMPLE_LIMIT = 5
/** ornek.json için üst sınır: 17 kategori × 5 maç bile bunun çok altındadır */
export const MAX_SAMPLE_BYTES = 40 * 1024

const OPEN_KEYS = ['closesAt', 'day', 'lists', 'opensAt', 'v']
const LIST_KEYS = ['categoryId', 'items']
const ITEM_KEYS = ['away', 'home', 'league', 'percent', 'time']

const keysOf = (value) => Object.keys(value).sort().join(',')
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

const wall = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
/** Anın İstanbul duvar saati: "YYYY-MM-DD HH:mm" */
export const istanbulWall = (iso) => {
  const p = Object.fromEntries(wall.formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`
}
const nextDay = (day) => {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/**
 * ornek.json denetimi. { ok, problems, kind: 'open' | 'closed' | null, day, opensAt, closesAt, lists, items, bytes }
 */
export function checkSampleText(text) {
  const problems = []
  const bytes = Buffer.byteLength(text, 'utf8')
  const out = (extra = {}) => ({ ok: problems.length === 0, problems, kind: null, day: null, opensAt: null, closesAt: null, lists: 0, items: 0, bytes, ...extra })
  if (bytes > MAX_SAMPLE_BYTES) problems.push(`dosya çok büyük (${bytes} bayt, sınır ${MAX_SAMPLE_BYTES})`)
  let data
  try {
    data = JSON.parse(text)
  } catch {
    problems.push('JSON değil')
    return out()
  }
  if (!isObject(data) || data.v !== 1) {
    problems.push('biçim sürümü 1 değil')
    return out()
  }
  if (data.closed === true) {
    if (keysOf(data) !== 'closed,v') problems.push(`kapalı dosyada fazla alan: ${keysOf(data)}`)
    return out({ kind: 'closed' })
  }
  if (keysOf(data) !== OPEN_KEYS.join(',')) problems.push(`üst düzey alanlar izinli kümeden farklı: ${keysOf(data)}`)
  if (typeof data.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.day)) problems.push('gün YYYY-MM-DD değil')
  for (const key of ['opensAt', 'closesAt']) if (typeof data[key] !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(data[key])) problems.push(`${key} ISO an değil`)
  if (problems.length === 0) {
    if (istanbulWall(data.opensAt) !== `${data.day} 10:00`) problems.push(`açılış ${data.day} 10:00 (İstanbul) değil: ${istanbulWall(data.opensAt)}`)
    if (istanbulWall(data.closesAt) !== `${nextDay(data.day)} 08:00`) problems.push(`kapanış ${nextDay(data.day)} 08:00 (İstanbul) değil: ${istanbulWall(data.closesAt)}`)
  }
  let items = 0
  const lists = Array.isArray(data.lists) ? data.lists : []
  if (!Array.isArray(data.lists)) problems.push('lists dizi değil')
  const seen = new Set()
  lists.forEach((list, i) => {
    if (!isObject(list) || keysOf(list) !== LIST_KEYS.join(',')) return problems.push(`liste ${i + 1}: alanlar izinli kümeden farklı`)
    if (typeof list.categoryId !== 'string' || !/^[a-z0-9]+$/i.test(list.categoryId)) problems.push(`liste ${i + 1}: kategori kimliği geçersiz`)
    if (seen.has(list.categoryId)) problems.push(`liste ${i + 1}: kategori iki kez var (${list.categoryId})`)
    seen.add(list.categoryId)
    if (!Array.isArray(list.items) || list.items.length === 0) return problems.push(`liste ${i + 1} (${list.categoryId}): boş liste`)
    if (list.items.length > SAMPLE_LIMIT) problems.push(`liste ${i + 1} (${list.categoryId}): ${list.items.length} maç (en fazla ${SAMPLE_LIMIT})`)
    list.items.forEach((item, j) => {
      items++
      const where = `liste ${i + 1} (${list.categoryId}) maç ${j + 1}`
      if (!isObject(item) || keysOf(item) !== ITEM_KEYS.join(',')) return problems.push(`${where}: alanlar izinli kümeden farklı (${isObject(item) ? keysOf(item) : typeof item})`)
      for (const key of ['home', 'away']) if (typeof item[key] !== 'string' || item[key] === '' || item[key].length > 80) problems.push(`${where}: ${key} geçersiz`)
      if (item.league !== null && (typeof item.league !== 'string' || item.league.length > 120)) problems.push(`${where}: lig geçersiz`)
      if (item.time !== null && !(typeof item.time === 'string' && /^\d{2}:\d{2}$/.test(item.time))) problems.push(`${where}: saat geçersiz`)
      if (typeof item.percent !== 'number' || !(item.percent >= 0 && item.percent <= 100)) problems.push(`${where}: yüzde geçersiz`)
    })
  })
  return out({ kind: 'open', day: data.day ?? null, opensAt: data.opensAt ?? null, closesAt: data.closesAt ?? null, lists: lists.length, items })
}

/** Kökte bulunabilecek dosyalar (birebir) ve assets/ altındaki dosya adı kalıpları */
const ROOT_FILES = ['favicon.png', 'index.html', 'logo-256.png']
const ASSET_PATTERNS = [/^assets\/ornek-[A-Za-z0-9_-]+\.js$/, /^assets\/ornek-[A-Za-z0-9_-]+\.css$/, /^assets\/inter-latin(-ext)?-wght-normal-[A-Za-z0-9_-]+\.woff2$/]
const TEXT = /\.(html|js|css|json|txt)$/

// Desenler parça parça yazılır ki bu dosyanın kendisi (ve onu içe aktaran testler) eşleşmesin.
const FORBIDDEN = [
  ['veri deposu kitaplığı', new RegExp('dex' + 'ie', 'i')],
  ['tarayıcı veritabanı', new RegExp('indexed' + 'db', 'i')],
  ['oturum deposu (üye girişi)', new RegExp('session' + 'Storage')],
  ['CSV okuyucu', new RegExp('papa' + 'parse|Papa\\.' + 'parse', 'i')],
  ['uygulamanın admin parçası', new RegExp('Admin' + 'Root|App' + 'Provider')],
  ['şifreleme kodu', new RegExp('crypto\\.' + 'subtle|PBK' + 'DF2|AES-' + 'GCM|unwrap' + 'Key|de' + 'crypt')],
  ['analiz motoru', new RegExp('analyze' + 'Day|analyze' + 'Category|goalModel' + 'Percent|buildSideGoals' + 'Model|buildMember' + 'Payload')],
  ['ham veri alanı', new RegExp('Odds' + '_|odds' + 'Home|Pre-Match' + ' xG|Footy' + 'Stats|home' + 'Xg|avg' + 'Goals|Over25' + ' Average')],
  ['admin kaydı alanı', new RegExp('ai' + 'Verdicts|score' + 'Snapshot|shared' + 'Picks|team' + 'Aliases|frozen' + 'At')],
  ['üye paketi alanı', new RegExp('"slo' + 'ts"|publish' + 'edAt|statis' + 'tics|home' + 'Standing|home' + 'Form')],
  ['üye uygulaması', new RegExp('member-user' + 'name|member-pass' + 'word|member-ca' + 'rds|member-stats|gollazim-yay' + 'in|paket' + '\\.json')],
  ['admin sayfası metni', new RegExp('SKOR Gİ' + 'RİŞİ|AI ANA' + 'LİZİ|Veriyi dışa' + ' aktar|CSV yük' + 'le|ÜYE SAYFASI: ÜYE' + 'LER')],
  ['admin sitesinin adresi', new RegExp('gollazim-si' + 'te')],
  ['özel anahtar', new RegExp('-----BEGIN [A-Z ]*PRIVATE' + ' KEY-----')],
  ['gizli servis anahtarı', new RegExp('service' + '_role|sb_' + 'secret_|eyJhbGciOi' + '[A-Za-z0-9_-]{20,}')],
  ['GitHub erişim anahtarı', new RegExp('gh[pousr]_' + '[A-Za-z0-9]{30,}|github_pat_' + '[A-Za-z0-9_]{30,}')],
  ['ham CSV satırı (maç bağlantısı)', new RegExp('/[a-z0-9-]+/[a-z0-9-]+-vs-[a-z0-9-]+-h2h-' + 'stats')],
  ['maç kaydı kimliği', new RegExp('\\d{4}-\\d{2}-\\d{2}\\|[a-z0-9]+\\|' + '[a-z0-9]+')],
  ['yayın paketi ya da anahtar yedeği dosyası', new RegExp('"format"\\s*:\\s*"gollazim-' + 'uye-')],
  ['JSON yedek', new RegExp('"app"\\s*:\\s*"gollazim"\\s*,\\s*"version"')],
]

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex')
function listFiles(dir, prefix = '') {
  return readdirSync(join(dir, prefix)).flatMap((name) => {
    const path = prefix ? `${prefix}/${name}` : name
    return statSync(join(dir, path)).isDirectory() ? listFiles(dir, path) : [path]
  })
}

/** Derleme klasörünü denetler. { ok, problems, files: [{ path, bytes, sha256 }], totalBytes } */
export function checkSampleBuild(dir) {
  const problems = []
  if (!existsSync(dir)) return { ok: false, problems: [`çıktı klasörü yok: ${dir}`], files: [], totalBytes: 0 }
  const paths = listFiles(dir).sort()
  const unexpected = paths.filter((p) => !ROOT_FILES.includes(p) && !ASSET_PATTERNS.some((pattern) => pattern.test(p)))
  if (unexpected.length > 0) problems.push(`izinli olmayan dosya: ${unexpected.join(', ')}`)
  const missing = ROOT_FILES.filter((p) => !paths.includes(p))
  if (missing.length > 0) problems.push(`eksik dosya: ${missing.join(', ')}`)
  if (!paths.some((p) => /^assets\/ornek-.*\.js$/.test(p))) problems.push('sayfa kodu (assets/ornek-*.js) yok')

  const files = paths.map((path) => {
    const buffer = readFileSync(join(dir, path))
    return { path, bytes: buffer.length, sha256: sha256(buffer), text: TEXT.test(path) ? buffer.toString('utf8') : null }
  })
  for (const file of files) {
    if (file.text === null) continue
    for (const [label, pattern] of FORBIDDEN) if (pattern.test(file.text)) problems.push(`${file.path}: ${label} izi`)
  }
  const html = files.find((f) => f.path === 'index.html')?.text ?? ''
  if (!/<meta name="robots" content="noindex, nofollow[^"]*"/.test(html)) problems.push('index.html: noindex, nofollow etiketi yok')
  if (!html.includes(`src="${SAMPLE_SITE_BASE}assets/ornek-`)) problems.push(`index.html: sayfa kodu ${SAMPLE_SITE_BASE} altından yüklenmiyor`)
  return { ok: problems.length === 0, problems, files: files.map(({ path, bytes, sha256: hash }) => ({ path, bytes, sha256: hash })), totalBytes: files.reduce((s, f) => s + f.bytes, 0) }
}
