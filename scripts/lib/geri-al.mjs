// Geri alma (npm run geri-al): yayinlandi/GÜN/ arşivindeki önceki paketi MEVCUT yayın komutuyla yeniden yayınlar.
// Önce ne yapacağını gösterir, sonra onay ister; sorusuz seçeneği bilerek yoktur. Arşivdeki dosyalar okunur,
// taşınmaz, değiştirilmez, silinmez. "Şu an yayında" bilgisi ağdan değil arşivden gelir.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { checkOpenText } from './acik-denetim.mjs'
import { ARCHIVE_DIR, istanbulParts, isYes } from './gunluk.mjs'
import { checkPackageText } from './paket-denetim.mjs'
import { checkUyariText } from './uyari-denetim.mjs'

/** Arşivdeki adlar: "paket.json", "paket-0939.json", "paket (2)-093912.json" */
const KINDS = [
  { kind: 'paket', re: /^paket\b.*\.json$/, check: checkPackageText, time: 'publishedAt' },
  { kind: 'acik', re: /^acik\b.*\.json$/, check: checkOpenText, time: null },
  { kind: 'uyari', re: /^uyari-ham\b.*\.json$/, check: checkUyariText, time: 'generatedAt' },
]
const DAY = /^\d{4}-\d{2}-\d{2}$/

export const HELP = [
  'Geri alma: arşivdeki (İndirilenler/yayinlandi/GÜN/) önceki paketi yeniden yayınlar.',
  '  npm run geri-al                          en son yayından bir önceki paket',
  '  npm run geri-al -- --tarih YYYY-AA-GG    o gün yayınlanan son paket',
  '  npm run geri-al -- --goster              yalnızca ne yapılacağını gösterir',
  'Her zaman onay sorar; "e" yazılmadan hiçbir şey yayınlanmaz. Arşivdeki dosyalara dokunulmaz.',
].join('\n')

function readFile(path, name, { kind, check, time }) {
  const text = readFileSync(path, 'utf8')
  const checked = check(text)
  let at = statSync(path).mtimeMs
  let n = null
  try {
    const data = JSON.parse(text)
    if (time && !Number.isNaN(Date.parse(data[time]))) at = Date.parse(data[time])
    if (kind === 'paket' && Number.isInteger(data.n)) n = data.n
  } catch {
    /* JSON değilse denetim zaten sorun bildirir */
  }
  return { kind, name, path, at, n, day: checked.day ?? null, problems: checked.ok ? [] : checked.problems.map((p) => `${name}: ${p}`) }
}

/**
 * Arşivdeki yayınlar, yeniden eskiye: { day, paket, acik, uyari, problems }. gunluk her yayında üç dosyayı birlikte
 * taşır; aynı gündeki yayınlar zaman sırasıyla eşlenir. Dosya sayıları tutmuyorsa eşleme yapılmaz (sorun yazılır).
 */
export function listPublications(dir) {
  const root = join(dir, ARCHIVE_DIR)
  if (!existsSync(root)) return []
  const out = []
  for (const day of readdirSync(root).filter((d) => DAY.test(d) && statSync(join(root, d)).isDirectory())) {
    const names = readdirSync(join(root, day))
    const byKind = Object.fromEntries(
      KINDS.map((k) => [k.kind, names.filter((n) => k.re.test(n)).map((n) => readFile(join(root, day, n), n, k)).sort((a, b) => a.at - b.at || a.name.localeCompare(b.name))]),
    )
    const counts = KINDS.map(({ kind }) => byKind[kind].length)
    if (counts.every((c) => c === 0)) continue
    if (new Set(counts).size > 1) {
      out.push({ day, paket: byKind.paket.at(-1) ?? null, acik: null, uyari: null, problems: [`${day}: paket / acik / uyari dosya sayıları farklı (${counts.join(' / ')}); hangilerinin birlikte yayınlandığı belli değil`] })
      continue
    }
    byKind.paket.forEach((paket, i) => {
      const [acik, uyari] = [byKind.acik[i], byKind.uyari[i]]
      out.push({ day, paket, acik, uyari, problems: [paket, acik, uyari].flatMap((f) => f.problems) })
    })
  }
  return out.sort((a, b) => b.day.localeCompare(a.day) || (b.paket?.at ?? 0) - (a.paket?.at ?? 0))
}

/** Hedef yayın: tarih verilirse o günün son yayını, verilmezse en sondan bir önceki. Bulunamazsa error. */
export function pickTarget(publications, date) {
  if (publications.length === 0) return { error: 'Arşivde yayın yok (İndirilenler/yayinlandi/).' }
  const latest = publications[0]
  if (date) {
    const target = publications.find((p) => p.day === date)
    return target ? { latest, target } : { error: `${date} gününe ait yayın yok. Arşivdeki günler: ${[...new Set(publications.map((p) => p.day))].join(', ')}` }
  }
  // Son günün dosyaları eşlenemiyorsa "bir önceki yayın" da belirsizdir.
  if (latest.problems.length > 0 && !latest.acik) return { error: `${latest.problems.join('; ')}. Günü --tarih ile seçin.` }
  return publications[1] ? { latest, target: publications[1] } : { error: 'Arşivde tek yayın var; geri dönülecek önceki paket yok.' }
}

const describe = (p) => {
  const at = p.paket ? istanbulParts(new Date(p.paket.at)) : null
  return `yayın no ${p.paket?.n ?? '?'}, ${at ? `${at.day} ${at.time.slice(0, 5)}` : 'zaman okunamadı'} (arşiv: ${p.day})`
}

/**
 * Akışın tamamı. publish(paths, { oldDay }) → { ok, error? }. oldDay: uyarı dosyası bugünün değil (yerel ölçüm kaydına eklenmez).
 * Dönüş status: 'published' | 'cancelled' | 'shown' | 'stopped' | 'failed'.
 */
export async function runRollback({ dir, date, showOnly = false, now = Date.now(), ask, publish, log = console.log }) {
  const { latest, target, error } = pickTarget(listPublications(dir), date)
  if (error) {
    log(`✗ Yayınlanmadı: ${error}`)
    return { status: 'stopped', problems: [error] }
  }
  log(`Arşive göre son yayın : ${describe(latest)}`)
  log(`Yeniden yayınlanacak  : ${describe(target)}${target === latest ? '  ← son yayınla AYNI' : ''}`)
  if (target.problems.length > 0) {
    log(`\n✗ Yayınlanmadı; bu arşiv yayınlanamaz:\n  - ${target.problems.join('\n  - ')}`)
    return { status: 'stopped', problems: target.problems }
  }
  const files = [target.paket, target.acik, target.uyari]
  for (const f of files) log(`  ${f.path}`)
  const oldDay = target.uyari.day !== istanbulParts(new Date(now)).day
  log(
    [
      '\nOnaylarsanız:',
      '  - Yayındaki paket, açık liste ve widget uyarı dosyası bu üç dosyayla değiştirilir.',
      '  - Üyeler o paketteki günleri ve notları görür; sonradan girilen veriler görünmez.',
      '  - Üye erişimi de o ana döner: sonradan eklenen ya da şifresi yenilenen üye giremez, sonradan çıkarılan üye yeniden girebilir.',
      '  - Üye sitesi değişmez. Paket biçimi o günden sonra değiştiyse site bu paketi açamayabilir.',
      ...(oldDay ? [`  - Uyarı dosyası ${target.uyari.day} gününe ait; bugünün uyarıları yayından kalkar.`] : []),
      '  - Arşivdeki dosyalar yerinde kalır. İleri dönmek için yeni paket yayınlayın ya da --tarih ile seçin.',
    ].join('\n'),
  )
  if (showOnly) {
    log('\nYalnızca gösterildi; hiçbir şey yayınlanmadı.')
    return { status: 'shown', target }
  }
  if (!isYes(await ask('\nBu paket yeniden yayınlansın mı? (e/H) '))) {
    log('İptal edildi; hiçbir şey yayınlanmadı.')
    return { status: 'cancelled', target }
  }
  const result = await publish(files.map((f) => f.path), { oldDay })
  if (!result.ok) {
    log(`\n✗ Yayın komutu hatayla bitti; paketin gönderilip gönderilmediği yukarıdaki çıktıda yazar.${result.error ? ` ${result.error}` : ''}`)
    return { status: 'failed', target, error: result.error }
  }
  log('\n✓ Önceki paket yeniden yayınlandı. Arşivdeki dosyalara dokunulmadı.')
  return { status: 'published', target }
}
