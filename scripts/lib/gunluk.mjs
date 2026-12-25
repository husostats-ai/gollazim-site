// Günlük yayın akışı (npm run gunluk): indirilenler klasöründen son 12 saatin en yeni paket / acik / uyari-ham
// dosyalarını bulur, günlerini denetler, özet gösterip onay alır, MEVCUT yayın komutunu (scripts/yayinla.mjs)
// üç dosyayla çalıştırır ve başarılıysa dosyaları yayinlandi/GÜN/ klasörüne TAŞIR (silmez). Burada ikinci bir
// yayın mantığı yoktur: denetim ve gönderim yayinla.mjs'tedir; yalnızca seçim ve özet için mevcut denetleyiciler
// (acik-denetim, uyari-denetim, paket-denetim) okunur. Anahtar okunmaz ve yazdırılmaz.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { checkOpenText } from './acik-denetim.mjs'
import { checkPackageText } from './paket-denetim.mjs'
import { checkUyariText } from './uyari-denetim.mjs'

export const MAX_AGE_MS = 12 * 60 * 60 * 1000
export const ARCHIVE_DIR = 'yayinlandi'

/** Dosya türleri: tarayıcının "(1)" eklerini tolere eder ("paket (1).json", "paket(2).json") */
export const KINDS = [
  { kind: 'paket', label: 'paket.json', re: /^paket\s*(\(\d+\))?\.json$/ },
  { kind: 'acik', label: 'acik.json', re: /^acik\s*(\(\d+\))?\.json$/ },
  { kind: 'uyari', label: 'uyari-ham.json', re: /^uyari-ham\s*(\(\d+\))?\.json$/ },
]

/** Europe/Istanbul'da gün (YYYY-MM-DD) ve saat (HH:MM:SS) */
export const istanbulParts = (date) => {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]))
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}:${p.second}` }
}

/**
 * Her tür için son maxAgeMs içinde değişmiş adayları (en yeni önce) ve seçileni verir.
 * Dönüş: { paket: { chosen, others: [...] }, acik: ..., uyari: ... }; aday yoksa chosen null.
 */
export function findDailyFiles(dir, now = Date.now(), maxAgeMs = MAX_AGE_MS) {
  const entries = readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile())
  const out = {}
  for (const { kind, re } of KINDS) {
    const candidates = entries
      .filter((e) => re.test(e.name))
      .map((e) => {
        const path = join(dir, e.name)
        return { name: e.name, path, mtimeMs: statSync(path).mtimeMs }
      })
      .filter((c) => now - c.mtimeMs <= maxAgeMs && c.mtimeMs <= now + 60_000)
      .sort((a, b) => b.mtimeMs - a.mtimeMs || a.name.localeCompare(b.name))
    out[kind] = { chosen: candidates[0] ?? null, others: candidates.slice(1) }
  }
  return out
}

/** Seçilen dosyaların özeti (mevcut denetleyicilerle): gün, kalem sayısı, uyarı maç sayısı, sorunlar */
export function summarize(found) {
  const rows = []
  for (const { kind, label } of KINDS) {
    const c = found[kind].chosen
    if (!c) {
      rows.push({ kind, label, file: null, problems: [`${label}: son 12 saatte bulunamadı`] })
      continue
    }
    const text = readFileSync(c.path, 'utf8')
    const changed = istanbulParts(new Date(c.mtimeMs))
    const base = { kind, label, file: c.name, path: c.path, changed: `${changed.day} ${changed.time.slice(0, 5)}` }
    if (kind === 'paket') {
      const r = checkPackageText(text)
      const day = publishedDay(text)
      rows.push({ ...base, day, items: r.ok ? `${r.slots} yuva (yayın no ${r.n})` : '—', matches: null, problems: r.ok ? [] : r.problems.map((p) => `${c.name}: ${p}`) })
    } else if (kind === 'acik') {
      const r = checkOpenText(text)
      rows.push({ ...base, day: r.day, items: `${r.items} maç`, matches: null, problems: r.ok ? [] : r.problems.map((p) => `${c.name}: ${p}`) })
    } else {
      const r = checkUyariText(text)
      rows.push({ ...base, day: r.day, items: `${r.lines} lig satırı`, matches: r.items, problems: r.ok ? [] : r.problems.map((p) => `${c.name}: ${p}`) })
    }
  }
  return rows
}

/** Paketin yayın anı (İstanbul günü); okunamazsa null */
function publishedDay(text) {
  try {
    const at = JSON.parse(text).publishedAt
    return typeof at === 'string' && !Number.isNaN(Date.parse(at)) ? istanbulParts(new Date(at)).day : null
  } catch {
    return null
  }
}

/** acik.json ve uyari-ham.json günleri bugünle aynı mı; değilse her uyuşmazlık için bir satır */
export function dayProblems(rows, today) {
  const problems = []
  for (const r of rows) {
    if (r.kind === 'paket' || !r.file) continue
    if (r.day !== today) problems.push(`${r.file}: gün ${r.day ?? 'okunamadı'}, bugün ${today}`)
  }
  return problems
}

/**
 * Paketin yayın günü bugün değilse uyarı metni, bugünse null. acik / uyari günü yayını durdurur (dayProblems);
 * paket için ise onay istenir, --evet verilmiş olsa bile.
 */
export function packageDayWarning(rows, today) {
  const paket = rows.find((r) => r.kind === 'paket' && r.file)
  if (!paket || paket.day === today) return null
  return `${paket.file}: paket ${paket.day ?? 'okunamayan bir'} gününde hazırlanmış, bugün ${today}. Eski günün paketi olabilir.`
}

/** Onay yanıtı mı ("e" ya da "evet"); boş dahil her şey hayırdır */
export const isYes = (answer) => ['e', 'evet'].includes(answer.trim().toLocaleLowerCase('tr'))

/** Arşivdeki hedef yol: aynı ad varsa adın sonuna saat eklenir (paket-1430.json, yine varsa saniyeli) */
export function archiveTarget(archiveDir, name, now) {
  const plain = join(archiveDir, name)
  if (!existsSync(plain)) return plain
  const { time } = istanbulParts(new Date(now))
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  for (const suffix of [time.slice(0, 5).replace(':', ''), time.replace(/:/g, '')]) {
    const p = join(archiveDir, `${stem}-${suffix}${ext}`)
    if (!existsSync(p)) return p
  }
  for (let i = 2; ; i++) {
    const p = join(archiveDir, `${stem}-${time.replace(/:/g, '')}-${i}${ext}`)
    if (!existsSync(p)) return p
  }
}

/** Dosyaları yayinlandi/GÜN/ klasörüne TAŞIR (rename; silme yok). Taşınanların [eski, yeni] listesi. */
export function archiveFiles(dir, paths, day, now) {
  const archiveDir = join(dir, ARCHIVE_DIR, day)
  mkdirSync(archiveDir, { recursive: true })
  const moved = []
  for (const from of paths) {
    const to = archiveTarget(archiveDir, from.split('/').pop(), now)
    renameSync(from, to)
    moved.push([from, to])
  }
  return moved
}

/** Tablo metni */
export function formatTable(rows) {
  const head = ['Dosya', 'Değişim', 'Gün', 'Kalem', 'Uyarı maçı']
  const body = rows.map((r) => [r.file ?? `(${r.label} yok)`, r.changed ?? '—', r.day ?? '—', r.items ?? '—', r.matches === null || r.matches === undefined ? '—' : String(r.matches)])
  const widths = head.map((h, i) => Math.max(h.length, ...body.map((b) => b[i].length)))
  const line = (cells) => cells.map((c, i) => c.padEnd(widths[i])).join('  ')
  return [line(head), widths.map((w) => '-'.repeat(w)).join('  '), ...body.map(line)].join('\n')
}

export const HELP = [
  'Günlük akış:',
  '  1) Admin › Üyeler › Yayınla › "Günlük dosyaları indir" (paket.json, acik.json, uyari-ham.json iner)',
  '  2) npm run gunluk   (özeti gösterir, "e" ile onaylayınca yayınlar; sorusuz: npm run gunluk -- --evet)',
  '     Paket başka bir günün paketiyse --evet ile de uyarı verir ve onay sorar',
  '  3) Başarılıysa üç dosya ~/İndirilenler/yayinlandi/GÜN/ klasörüne taşınır (silinmez)',
].join('\n')

/**
 * Akışın tamamı. publish(paths) → { ok, error? }: gerçek komutta yayinla.mjs'i çalıştırır; testlerde sahte.
 * ask(soru) → Promise<string>. Dönüş: { status: 'published' | 'cancelled' | 'stopped' | 'failed', ... }.
 * Durdurulan / başarısız / iptal edilen akışta dosyalara dokunulmaz.
 */
export async function runDaily({ dir, now = Date.now(), yes = false, ask, publish, log = console.log }) {
  const today = istanbulParts(new Date(now)).day
  const found = findDailyFiles(dir, now)
  for (const { kind, label } of KINDS)
    for (const o of found[kind].others) log(`  (${label} için kullanılmayan daha eski aday: ${o.name}, ${istanbulParts(new Date(o.mtimeMs)).time.slice(0, 5)})`)
  const rows = summarize(found)
  log(formatTable(rows))
  const problems = [...rows.flatMap((r) => r.problems), ...dayProblems(rows, today)]
  if (problems.length > 0) {
    log(`\n✗ Yayınlanmadı; dosyalara dokunulmadı:\n  - ${problems.join('\n  - ')}`)
    return { status: 'stopped', problems, rows }
  }
  const warning = packageDayWarning(rows, today)
  if (warning) log(`\n⚠ ${warning}`)
  if (warning || !yes) {
    if (!isYes(await ask(warning ? '\nBu paket YİNE DE yayınlansın mı? (e/H) ' : '\nYayınlansın mı? (e/H) '))) {
      log('İptal edildi; hiçbir şey yayınlanmadı, dosyalara dokunulmadı.')
      return { status: 'cancelled', rows }
    }
  }
  const paths = KINDS.map(({ kind }) => found[kind].chosen.path)
  const result = await publish(paths)
  if (!result.ok) {
    log(`\n✗ Yayın başarısız; dosyalara dokunulmadı.${result.error ? ` ${result.error}` : ''}`)
    return { status: 'failed', rows, error: result.error }
  }
  const moved = archiveFiles(dir, paths, today, now)
  log(`\n✓ Yayınlandı. Dosyalar taşındı (silinmedi):`)
  for (const [, to] of moved) log(`  ${to}`)
  return { status: 'published', rows, moved }
}
