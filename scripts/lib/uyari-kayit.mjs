// Yayınlanan widget uyarılarının YEREL kaydı (ölçüm için; depoya ve yayına girmez).
// Varsayılan: ~/gollazim-analiz/uyari-kayit.jsonl (UYARI_KAYIT ile değiştirilebilir). Her yayında satırlar
// sona eklenir; aynı gün birden çok yayın yapılırsa publishedAt ile ayrılır (ölçümde son yayın alınabilir).
// Satır: maç anahtarı, gün, saat, iyListe, kategori (lig satırı yoksa null), o anki hit/n/percent.
import { appendFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const DEFAULT_UYARI_KAYIT_PATH = join(homedir(), 'gollazim-analiz', 'uyari-kayit.jsonl')

/** Uyarı dosyasından kayıt satırları (nesne) */
export function uyariKayitRows(file, publishedAt) {
  const rows = []
  for (const item of file.items) {
    const base = { day: file.day, match: `${file.day}|${item.league ?? ''}|${item.home}|${item.away}`, league: item.league, home: item.home, away: item.away, time: item.time, iyListe: item.iyListe }
    if (item.lines.length === 0) rows.push({ ...base, category: null, hit: null, n: null, percent: null, publishedAt })
    for (const line of item.lines) rows.push({ ...base, category: line.category, hit: line.hit, n: line.n, percent: line.percent, publishedAt })
  }
  return rows
}

/** Satırları JSONL dosyasının sonuna ekler; eklenen satır sayısını döndürür */
export function appendUyariKayit(file, publishedAt, path = process.env.UYARI_KAYIT ?? DEFAULT_UYARI_KAYIT_PATH) {
  const rows = uyariKayitRows(file, publishedAt)
  if (rows.length === 0) return 0
  mkdirSync(dirname(path), { recursive: true })
  appendFileSync(path, rows.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8')
  return rows.length
}
