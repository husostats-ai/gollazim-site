import { normalizeTeam } from '../league/matching'
import { isRateType, type RateRow, type ShotsRow, type SkippedLine, type TeamListType } from './types'

// Elle yapıştırılan takım tablosunu okur. Tür ve lig yapıştırırken seçilir; başlık satırındaki sözcüklere
// ("Takım", "Oyuncu", "GYM%" …) güvenilmez, yalnızca sütunların biçimine bakılır.
//
// Kabul edilen biçimler:
// - Düz tablo kopyası: sütunlar sekme ya da 2+ boşlukla ayrılır.
// - Sohbet / markdown kopyası: takım adı "[Ad](https://…)" bağlantısı olarak, bazen ikinci kez düz metin
//   olarak; şut tablosunda "Ad LogoAd" (logo resminin alt metni) tekrarı.
// Satır biçimi: [sıra] takım [takım tekrarı] sayılar…
// - Oran listesi: O, sayı, yüzde (ev/deplasman yüzdeleri okunur ama saklanmaz)
// - Şut: O, Şutlar, Goller (ev/deplasman varsa Ev + Dep = Şutlar denetlenir, saklanmaz)
// Bozuk satır atlanır ve nedeniyle raporlanır; uydurma yapılmaz.

export interface ParsedTeamList {
  rows: RateRow[] | ShotsRow[]
  skipped: SkippedLine[]
  /** Başlık sayılıp sessizce geçilen satır (varsa) */
  headerLine: number | null
}

const NUMBER = /^\d+(?:[.,]\d+)?%?$/
const LINK = /\[([^\]]*)\]\([^)\s]*\)/g
const URL = /https?:\/\/\S+/g
const MAX_TEXT = 140

const isNumber = (cell: string): boolean => NUMBER.test(cell)
const toNumber = (cell: string): number => Number(cell.replace('%', '').replace(',', '.'))

/** "Brighton & Hove Albion LogoBrighton & Hove Albion" -> "Brighton & Hove Albion" */
export function cleanTeamName(cell: string): string {
  const text = cell.replace(LINK, '$1').replace(URL, '').replace(/\s+/g, ' ').trim()
  const logo = /^(.*?)\s*Logo\s*(.*)$/.exec(text)
  if (logo) {
    const [, before, after] = logo
    if (after === '' || normalizeTeam(before) === normalizeTeam(after)) return (before || after).trim()
  }
  return text
}

/** Satırı hücrelere böler: önce sekme / 2+ boşluk; tek hücre kalırsa (tek boşluklu kopya) sözcüklere */
function cellsOf(line: string): string[] {
  // Bağlantı kendi başına bir sütundur (düz metindeki adın yanında da olabilir).
  if (/\t|\s{2,}/.test(line.replace(LINK, '$1'))) return line.replace(LINK, (_, label: string) => `  ${label}  `).split(/\t|\s{2,}/).map((c) => c.trim()).filter(Boolean)
  // Tek boşluklu kopya (sütun ayırıcıları kaybolmuş): baştaki sıra, aradaki ad sözcükleri, sondaki sayılar.
  const words = line.replace(LINK, ' $1 ').trim().split(/\s+/)
  let end = words.length
  while (end > 0 && isNumber(words[end - 1])) end--
  let start = 0
  if (start < end && isNumber(words[0]) && end - 1 > 0) start = 1
  const name = words.slice(start, end).join(' ')
  // "Arsenal FC Arsenal FC" gibi tekrar: iki eş yarı
  const half = name.split(' ')
  const mid = half.length / 2
  const deduped = Number.isInteger(mid) && half.slice(0, mid).join(' ') === half.slice(mid).join(' ') ? half.slice(0, mid).join(' ') : name
  return [...words.slice(0, start), ...(deduped ? [deduped] : []), ...words.slice(end)]
}

type LineResult = { kind: 'row'; team: string; numbers: string[] } | { kind: 'header' } | { kind: 'error'; message: string }

function readLine(line: string): LineResult {
  const cells = cellsOf(line)
  let i = 0
  // Baştaki sıra numarası (ardından ad geliyorsa)
  if (cells.length > 1 && isNumber(cells[0]) && !isNumber(cells[1])) i = 1
  const names: string[] = []
  while (i < cells.length && !isNumber(cells[i])) names.push(cells[i++])
  const numbers = cells.slice(i)
  if (numbers.length === 0) return { kind: 'header' }
  if (numbers.some((c) => !isNumber(c))) return { kind: 'error', message: 'sayı sütunları arasında metin var' }
  const distinct = [...new Map(names.map(cleanTeamName).filter(Boolean).map((n) => [normalizeTeam(n), n])).values()]
  if (distinct.length === 0) return { kind: 'error', message: 'takım adı yok' }
  if (distinct.length > 1) return { kind: 'error', message: `birden çok ad: ${distinct.join(' / ')}` }
  return { kind: 'row', team: distinct[0], numbers }
}

const isInt = (n: number, min: number) => Number.isInteger(n) && n >= min

function rateRow(team: string, numbers: string[]): RateRow | string {
  if (numbers.length < 3) return 'O, sayı ve yüzde sütunları eksik'
  const [o, n, p] = numbers
  if (o.endsWith('%') || n.endsWith('%')) return 'O ya da sayı sütunu yüzde; tür yanlış seçilmiş olabilir'
  const [played, hits, percent] = [toNumber(o), toNumber(n), toNumber(p)]
  if (!isInt(played, 1)) return `O geçersiz: ${o}`
  if (!isInt(hits, 0) || hits > played) return `sayı geçersiz: ${n} / ${o}`
  if (!isInt(percent, 0) || percent > 100) return `yüzde geçersiz: ${p}; tür yanlış seçilmiş olabilir`
  if (Math.abs(Math.round((hits / played) * 100) - percent) > 1) return `yüzde tutmuyor: ${hits}/${played} ≠ %${percent}`
  return { team, played, hits, percent }
}

function shotsRow(team: string, numbers: string[]): ShotsRow | string {
  if (numbers.length < 3) return 'O, Şutlar ve Goller sütunları eksik'
  if (numbers.some((c) => c.endsWith('%'))) return 'yüzde sütunu var; tür yanlış seçilmiş olabilir'
  const values = numbers.map(toNumber)
  const [played, shots, goals] = values
  if (!isInt(played, 1)) return `O geçersiz: ${numbers[0]}`
  if (!isInt(shots, 0) || !isInt(goals, 0)) return 'şut ya da gol geçersiz'
  if (values.length >= 5 && values[3] + values[4] !== shots) return `Ev + Deplasman (${values[3]} + ${values[4]}) Şutlar (${shots}) ile tutmuyor`
  return { team, played, shots, goals }
}

export function parseTeamList(text: string, type: TeamListType): ParsedTeamList {
  const rows: (RateRow | ShotsRow)[] = []
  const skipped: SkippedLine[] = []
  const seen = new Set<string>()
  let headerLine: number | null = null
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim()
    if (line === '') return
    const at = { line: index + 1, text: line.length > MAX_TEXT ? `${line.slice(0, MAX_TEXT)}…` : line }
    const read = readLine(line)
    if (read.kind === 'header') {
      // Veri satırlarından önceki ilk sayısız satır başlıktır; sonrakiler hata.
      if (rows.length === 0 && skipped.length === 0 && headerLine === null) headerLine = index + 1
      else skipped.push({ ...at, message: 'sayı sütunu yok' })
      return
    }
    if (read.kind === 'error') return void skipped.push({ ...at, message: read.message })
    const row = isRateType(type) ? rateRow(read.team, read.numbers) : shotsRow(read.team, read.numbers)
    if (typeof row === 'string') return void skipped.push({ ...at, message: row })
    const key = normalizeTeam(row.team)
    if (seen.has(key)) return void skipped.push({ ...at, message: 'aynı takım ikinci kez' })
    seen.add(key)
    rows.push(row)
  })
  return { rows: rows as RateRow[] | ShotsRow[], skipped, headerLine }
}
