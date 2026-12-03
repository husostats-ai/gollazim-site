import { normalizeTeam } from '../league/matching'
import { isRateType, type RateRow, type ShotsRow, type SkippedLine, type TeamListType } from './types'

// Elle yapıştırılan takım tablosunu okur. Tür ve lig yapıştırırken seçilir; başlık satırındaki sözcüklere
// ("Takım", "Oyuncu", "GYM%" …) güvenilmez, yalnızca sütunların biçimine bakılır.
//
// Kabul edilen biçimler:
// - Düz tablo kopyası: sütunlar sekme ya da 2+ boşlukla ayrılır.
// - Sohbet / markdown kopyası ve gerçek sayfa kopyası: takım adı "[Ad](https://…)" bağlantısı olarak, bazen
//   ikinci kez düz metin olarak; resmin alt metni adın sonunda ya da arasında ("Ad Badge", "Ad LogoAd").
// Başlık satırı Türkçe ya da İngilizce olabilir (Takım/Team, O/MP, GYM%/CS%, 2.5 Üst/Over 2.5, Şutlar/Shots…);
// tanınır ve atlanır ama tür tahmini için kullanılmaz: sütunlar seçilen türe göre sırayla okunur.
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

/**
 * Takım adının yanına yapışan resim alt metni sözcükleri (sayfa diline/sürümüne göre değişir).
 * Yeni bir ek görülürse buraya küçük harfle eklenir.
 */
export const IMAGE_ALT_WORDS = ['logo', 'badge', 'crest', 'emblem', 'rozet', 'amblem', 'arma', 'logosu', 'wappen', 'escudo', 'stemma', 'blason']

/** İki ad aynı takım mı: normalize hâlleri eşit ya da biri diğerinin sözcük sınırında ön eki */
export function sameTeamName(a: string, b: string): boolean {
  const [x, y] = [normalizeTeam(a), normalizeTeam(b)]
  if (x === '' || y === '') return false
  return x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `)
}
const longer = (a: string, b: string) => (normalizeTeam(b).length > normalizeTeam(a).length ? b : a)

/** Ad hücresinin okunuşu: resim alt metni (ek sözcükten önce) ve görünen ad (sonra ya da ek yoksa tamamı) */
export interface TeamCell {
  /** Ek sözcük ("Badge", "Logo" …) bulundu mu */
  marked: boolean
  /** Ek sözcükten önceki yazım (resim alt metni); yoksa null */
  alt: string | null
  /** Görünen ad (bağlantı metni); yoksa null */
  visible: string | null
}

/**
 * "Real Racing Club de Santander Badge Racing Santander" -> alt "Real Racing Club de Santander",
 * görünen "Racing Santander"; "Arsenal FC Badge" -> yalnızca alt; "LogoArsenal" -> yalnızca görünen.
 * Ek sözcük yalnızca ayrı bir sözcükse ya da ardından büyük harfle yeni ad başlıyorsa ("LogoArsenal") sayılır;
 * ad içindeki benzer harf dizilerine ("Crestwood", "Armavir") dokunulmaz.
 */
export function readTeamCell(cell: string): TeamCell {
  const text = cell.replace(LINK, '$1').replace(URL, '').replace(/\s+/g, ' ').trim()
  const words = text.split(' ')
  for (let i = 0; i < words.length; i++) {
    const lower = words[i].toLocaleLowerCase('tr')
    const alt = IMAGE_ALT_WORDS.find((w) => lower.startsWith(w) && (lower.length === w.length || /\p{Lu}/u.test(words[i][w.length])))
    if (!alt) continue
    const before = words.slice(0, i).join(' ')
    const after = [words[i].slice(alt.length), ...words.slice(i + 1)].join(' ').trim()
    if (before === '' && after === '') continue
    return { marked: true, alt: before || null, visible: after || null }
  }
  return { marked: false, alt: null, visible: text || null }
}

/** Hücredeki tek takım adı: görünen ad; iki yazım normalize hâlde aynıysa uzun olanı */
export function cleanTeamName(cell: string): string {
  const { alt, visible } = readTeamCell(cell)
  if (alt && visible) return normalizeTeam(alt) === normalizeTeam(visible) ? longer(alt, visible) : visible
  return visible ?? alt ?? ''
}

/** Aynı takımın yazımlarını birleştirir (uzun yazım kalır) */
function distinctNames(names: string[]): string[] {
  const out: string[] = []
  for (const name of names) {
    if (name === '') continue
    const at = out.findIndex((d) => sameTeamName(d, name))
    if (at === -1) out.push(name)
    else out[at] = longer(out[at], name)
  }
  return out
}

type NameResult = { team: string; altTeam?: string } | { error: string }

/**
 * Kulüp adlarında sık geçen, tek başına takımı göstermeyen sözcükler (normalize hâlde). Ek sözcüğü olmayan
 * iki adın aynı takım sayılması için ortak sözcük bunlardan biri olamaz ("Real Madrid" / "Real Betis").
 */
const GENERIC_WORDS = new Set(
  (
    'real club sporting sport sports united city town athletic atletico athletico olympique olympic racing deportivo ' +
    'union borussia inter internazionale association associazione calcio football futbol fussball verein ' +
    'ogc ssc fsv tsg vfl vfb rcd the and del della des les los las san santa saint stade stadium royal ' +
    'national nacional rovers wanderers albion hotspur county'
  ).split(' '),
)

/**
 * Ek sözcüğü kaybolmuş alt metin için ("OGC Nice Côte d" / "Nice", "Angers Sporting Club de l" / "Angers SCO"):
 * iki ad en az bir ayırt edici sözcüğü (3+ harf, sayı değil, GENERIC_WORDS dışında) paylaşıyor mu.
 */
export function shareDistinctiveWord(a: string, b: string): boolean {
  const words = (name: string) => new Set(normalizeTeam(name).split(' ').filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !GENERIC_WORDS.has(w)))
  const first = words(a)
  return [...words(b)].some((w) => first.has(w))
}

/**
 * Satırın ad hücrelerinden takım: görünen ad + (farklıysa) resim alt metni. Ek sözcüklü hücrede iki yazım
 * tek takımdır; "birden çok ad" yalnızca ek sözcük olmadan iki farklı ad (ya da iki farklı görünen ad) varsa.
 */
function teamOf(cells: string[]): NameResult {
  const read = cells.map(readTeamCell)
  const visibles = distinctNames(read.map((c) => c.visible ?? ''))
  const alts = distinctNames(read.map((c) => c.alt ?? ''))
  // Ek sözcük yok ama iki ad ayırt edici bir sözcüğü paylaşıyor: kesilmiş alt metin + görünen ad (son hücre,
  // bağlantı metni). Eşleştirme önce görünen adı, sonra alt metni dener; farklı takımlara uyarsa belirsiz kalır.
  if (visibles.length === 2 && alts.length === 0 && shareDistinctiveWord(visibles[0], visibles[1])) return { team: visibles[1], altTeam: visibles[0] }
  if (visibles.length > 1) return { error: `birden çok ad: ${visibles.join(' / ')}` }
  if (visibles.length === 0) {
    if (alts.length === 0) return { error: 'takım adı yok' }
    if (alts.length > 1) return { error: `birden çok ad: ${alts.join(' / ')}` }
    return { team: alts[0] }
  }
  const visible = visibles[0]
  // Alt metin görünen adla normalize hâlde aynıysa tek yazım (uzunu kalır); farklıysa (ön ek olsa bile:
  // "Real Betis Balompié" / "Real Betis") görünen ad takım, alt metin ikinci yazım olarak saklanır.
  const same = (a: string) => normalizeTeam(a) === normalizeTeam(visible)
  const others = alts.filter((a) => !same(a))
  const team = alts.filter(same).reduce(longer, visible)
  if (others.length > 1) return { error: `birden çok ad: ${[visible, ...others].join(' / ')}` }
  return others.length === 1 ? { team, altTeam: others[0] } : { team }
}

/** Başlık satırı sözcükleri (Türkçe ve İngilizce); küçük harf, sondaki % atılarak karşılaştırılır */
const HEADER_WORDS = new Set(
  (
    '# sıra rank pos takım takimlar takımlar team teams club kulüp oyuncu player o mp gp p played maç ' +
    'clean sheets sheet cs gol yememeden gym kalesini kapattığı over under üst ust alt 2.5 kg var btts both teams to score ' +
    'şutlar sutlar şut shots shot goller goals gol ev sahibi home deplasman dep away toplam total % ratio oran'
  ).split(' '),
)
const HEADER_STOP = new Set(['#', '%', '2.5', 'o', 'p'])

/** Yalnızca başlık sözcüklerinden oluşan satır (en az bir anlamlı başlık sözcüğüyle) */
export function isHeaderLine(line: string): boolean {
  const tokens = line.replace(LINK, '$1').toLocaleLowerCase('tr').split(/\s+/).filter(Boolean)
  const words = tokens.map((t) => (t.length > 1 ? t.replace(/%$/, '') : t))
  return words.length > 0 && words.every((w) => HEADER_WORDS.has(w)) && words.some((w) => !HEADER_STOP.has(w))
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

type Names = { team: string; altTeam?: string }
type LineResult = ({ kind: 'row'; numbers: string[] } & Names) | { kind: 'header' } | { kind: 'error'; message: string }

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
  // Aynı takımın iki yazımı (düz metin + bağlantı, alt metin + görünen ad, FC'li/FC'siz) tek takımdır.
  const named = teamOf(names)
  if ('error' in named) return { kind: 'error', message: named.error }
  return { kind: 'row', ...named, numbers }
}

const isInt = (n: number, min: number) => Number.isInteger(n) && n >= min

function rateRow(names: Names, numbers: string[]): RateRow | string {
  if (numbers.length < 3) return 'O, sayı ve yüzde sütunları eksik'
  const [o, n, p] = numbers
  if (o.endsWith('%') || n.endsWith('%')) return 'O ya da sayı sütunu yüzde; tür yanlış seçilmiş olabilir'
  const [played, hits, percent] = [toNumber(o), toNumber(n), toNumber(p)]
  if (!isInt(played, 1)) return `O geçersiz: ${o}`
  if (!isInt(hits, 0) || hits > played) return `sayı geçersiz: ${n} / ${o}`
  if (!isInt(percent, 0) || percent > 100) return `yüzde geçersiz: ${p}; tür yanlış seçilmiş olabilir`
  if (Math.abs(Math.round((hits / played) * 100) - percent) > 1) return `yüzde tutmuyor: ${hits}/${played} ≠ %${percent}`
  return { ...names, played, hits, percent }
}

function shotsRow(names: Names, numbers: string[]): ShotsRow | string {
  if (numbers.length < 3) return 'O, Şutlar ve Goller sütunları eksik'
  if (numbers.some((c) => c.endsWith('%'))) return 'yüzde sütunu var; tür yanlış seçilmiş olabilir'
  const values = numbers.map(toNumber)
  const [played, shots, goals] = values
  if (!isInt(played, 1)) return `O geçersiz: ${numbers[0]}`
  if (!isInt(shots, 0) || !isInt(goals, 0)) return 'şut ya da gol geçersiz'
  if (values.length >= 5 && values[3] + values[4] !== shots) return `Ev + Deplasman (${values[3]} + ${values[4]}) Şutlar (${shots}) ile tutmuyor`
  return { ...names, played, shots, goals }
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
    // Tanınan başlık satırı (Türkçe/İngilizce) her yerde sessizce geçilir; ilki raporlanır.
    if (isHeaderLine(line)) {
      if (headerLine === null) headerLine = index + 1
      return
    }
    const read = readLine(line)
    if (read.kind === 'header') {
      // Veri satırlarından önceki ilk sayısız satır başlıktır; sonrakiler hata.
      if (rows.length === 0 && skipped.length === 0 && headerLine === null) headerLine = index + 1
      else skipped.push({ ...at, message: 'sayı sütunu yok' })
      return
    }
    if (read.kind === 'error') return void skipped.push({ ...at, message: read.message })
    const names: Names = read.altTeam ? { team: read.team, altTeam: read.altTeam } : { team: read.team }
    const row = isRateType(type) ? rateRow(names, read.numbers) : shotsRow(names, read.numbers)
    if (typeof row === 'string') return void skipped.push({ ...at, message: row })
    const key = normalizeTeam(row.team)
    if (seen.has(key)) return void skipped.push({ ...at, message: 'aynı takım ikinci kez' })
    seen.add(key)
    rows.push(row)
  })
  return { rows: rows as RateRow[] | ShotsRow[], skipped, headerLine }
}
