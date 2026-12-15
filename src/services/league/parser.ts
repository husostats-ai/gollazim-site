// FootyStats lig tablosu kopyasının ayrıştırılması. Sıra, takım adı, MP, W, D, L, GF, GA, GD,
// Pts ve PPG ile birlikte kalan sütunlar da okunur: "Last 5" ve değer satırındaki CS, BTTS,
// xGF, kart, korner, 1.5+, 2.5+, AVG. Sağlaması tutmayan satır kaydedilmez ve nedeniyle
// birlikte bildirilir. Değer satırı beklenen biçimde değilse ya da AVG tutmuyorsa satır
// kaydedilir, yalnızca ek alanları boş kalır ve uyarı verilir. "Last 5" hücresi her biri tek harf
// olan satırlara bölünmüş kopya da okunur. Hiçbir satırda PPG yoksa tablonun bütünü için uyarı verilir.
//
// Aralık 2026 FootyStats görünümü: her hücre ayrı satırda gelir (sekme yok). Sıra hücresinin
// ardından ayrı satırda sıra değişimi ("▲2", "▼1") gelebilir; başlıkta "Proj" sütunu vardır ve
// xGF ile 1.5+ arasındaki adsız sütunların başlığı hiç yazmaz. Bu biçimde sütunlar başlıktaki
// adlarına göre eşlenir, tanınmayan sütunlar atlanır. Adsız sütun sayısı lige göre değişir (0, 1
// ya da 2; Championship'te 2, Professional Development League'de 1) ama bir tablonun bütün
// satırlarında aynı olmalıdır. Yalnızca 2 adsız sütun varken bunlar sırayla kart ve korner olarak
// okunur; 1 adsız sütun hangisi olduğu belli olmadığından sayı mı diye denetlenir ve atılır.
//
// Tek bir satır bile okunamaz ya da sağlamadan geçmezse tablo bütünüyle reddedilir (rows boş
// döner); hatalar satır, takım ve sütunla bildirilir. Daha önce kaydedilmiş tablolar yeniden
// ayrıştırılmaz: bu kurallar yalnızca yeni yapıştırmaya uygulanır.

export interface ParsedTableRow {
  rank: number
  team: string
  played: number
  won: number
  drawn: number
  lost: number
  goalsFor: number
  goalsAgainst: number
  points: number
  /** Tabloda yazan maç başı puan; okunamadıysa null (hesaplanıp yerine konmaz) */
  ppg: number | null
  goalDiff: number
  last5?: string
  cs?: number
  btts?: number
  xgf?: number
  cards?: number
  corners?: number
  over15?: number
  over25?: number
  avgGoals?: number
}

export interface TableParseError {
  /** Yapıştırılan metindeki satır numarası (1'den başlar); 0 ise uyarı tablonun bütününe aittir */
  line: number
  text: string
  message: string
}

export interface TableParseResult {
  rows: ParsedTableRow[]
  errors: TableParseError[]
  /** Kaydedilen ama ek alanları okunamayan satırlar */
  warnings: TableParseError[]
}

const INTEGER = /^\d+$/
/** Sıra hücresi: "2", "2▲2", "3 ▼ 1"; ok ve değişim sayısı sıraya katılmaz */
const RANK = /^(\d+)\s*(?:[▲▼]\s*\d+)?$/
/** Sıra hücresinin ardından ayrı satırda gelen sıra değişimi */
const RANK_CHANGE = /^[▲▼]\s*\d+$/
/** Markdown bağlantısı "[Ad](https://…)": yalnızca ad kalır */
const MARKDOWN_LINK = /^\[([^\]]+)\]\([^)]*\)$/
const DECIMAL = /^\d+[.,]\d+$/
const STATS_SUFFIX = /\s+Stats$/i

const toInt = (text: string): number | null => (INTEGER.test(text) ? Number(text) : null)
const toRank = (text: string): number | null => {
  const match = RANK.exec(text)
  return match ? Number(match[1]) : null
}
const cleanName = (text: string): string => text.replace(MARKDOWN_LINK, '$1').trim()
/** "+8", "-2", "0" ve tipografik eksi işareti */
const toSigned = (text: string): number | null => {
  const clean = text.replace(/[−–]/g, '-').replace(/^\+/, '')
  return /^-?\d+$/.test(clean) ? Number(clean) : null
}
const toDecimal = (text: string): number | null => (DECIMAL.test(text) ? Number(text.replace(',', '.')) : null)

const LAST5 = /^[WDL]{1,5}$/
/** "Last 5" hücresinin harf harf bölündüğü kopyada her satırda tek bir sonuç harfi */
const FORM_LETTER = /^[WDL]$/
/** Bölünmüş kopyada takım satırından sonra en fazla bu kadar satıra bakılır: 5 harf, değer satırı ve bir boş satır payı */
const SPLIT_LOOKAHEAD = 7

/** Tablonun hiçbir satırında PPG okunamadığında verilen uyarı */
export const NO_PPG_WARNING = 'PPG okunamadı: bu tablo için form satırları doğrulanamaz. Tabloyu PPG sütunuyla birlikte kopyala.'
/** Değer satırındaki ondalık sütunlar tam sayı da yazılabilir ("3") */
const toAmount = (text: string): number | null => (/^\d+([.,]\d+)?$/.test(text) ? Number(text.replace(',', '.')) : null)
const toPercent = (text: string): number | null => {
  const value = /^\d{1,3}%$/.test(text) ? Number(text.slice(0, -1)) : null
  return value !== null && value <= 100 ? value : null
}

type Extras = Pick<ParsedTableRow, 'cs' | 'btts' | 'xgf' | 'cards' | 'corners' | 'over15' | 'over25' | 'avgGoals'>

/** PPG'den sonraki sütunlar; satır sırayla tam 9 alan (PPG, CS, BTTS, xGF, kart, korner, 1.5+, 2.5+, AVG) değilse null */
function readExtras(fields: string[]): Required<Extras> | null {
  if (fields.length !== 9 || toDecimal(fields[0]) === null) return null
  const [cs, btts, over15, over25] = [fields[1], fields[2], fields[6], fields[7]].map(toPercent)
  const [xgf, cards, corners, avgGoals] = [fields[3], fields[4], fields[5], fields[8]].map(toAmount)
  if (cs === null || btts === null || over15 === null || over25 === null || xgf === null || cards === null || corners === null || avgGoals === null) return null
  return { cs, btts, xgf, cards, corners, over15, over25, avgGoals }
}

/** AVG = (GF + GA) / MP; tabloda iki ondalığa yuvarlanmış yazar */
export const fitsAverage = (avgGoals: number, row: Pick<ParsedTableRow, 'played' | 'goalsFor' | 'goalsAgainst'>): boolean =>
  row.played === 0 || Math.abs(avgGoals - (row.goalsFor + row.goalsAgainst) / row.played) <= 0.005 + 1e-9

/** Satır bir takım satırı gibi mi: sıra numarasıyla başlar ve ardından takım adı gelir */
const looksLikeTeamLine = (fields: string[]): boolean => fields.length >= 4 && RANK.test(fields[0]) && !INTEGER.test(fields[1]) && fields[1] !== ''

/** Sağlama kuralları; hepsi tutuyorsa boş dizi */
export function checkRow(row: Pick<ParsedTableRow, 'played' | 'won' | 'drawn' | 'lost' | 'goalsFor' | 'goalsAgainst' | 'points'>, goalDifference: number): string[] {
  const problems: string[] = []
  if (row.won + row.drawn + row.lost !== row.played) problems.push(`W+D+L (${row.won}+${row.drawn}+${row.lost}) MP'ye (${row.played}) eşit değil`)
  if (3 * row.won + row.drawn !== row.points) problems.push(`3W+D (${3 * row.won + row.drawn}) Pts'ye (${row.points}) eşit değil`)
  if (row.goalsFor - row.goalsAgainst !== goalDifference) problems.push(`GF−GA (${row.goalsFor - row.goalsAgainst}) GD'ye (${goalDifference}) eşit değil`)
  return problems
}

/** Reddedilen tablonun ilk hata mesajına eklenir */
export const TABLE_REJECTED = 'Tablo kabul edilmedi: hiçbir satır kaydedilmez. Metni düzeltip yeniden önizleyin.'

/**
 * Yapıştırılan metni çözer. Sekmeli (eski) kopyada her takım birkaç satır tutar: ilk satırda sıra,
 * "<Takım> Stats", "<Takım>", MP, W, D, L, GF, GA, GD, Pts; izleyen satırlarda "Last 5" ve PPG ile
 * başlayan değerler. Sekmesiz kopyada her hücre ayrı satırdadır ve başlığa göre okunur.
 */
export function parseLeagueTable(text: string): TableParseResult {
  const lines = text.split(/\r?\n/)
  const tabbed = lines.some((line) => line.includes('\t') && looksLikeTeamLine(splitTabs(line)))
  const result = tabbed ? parseTabbed(lines) : (parseCellPerLine(lines) ?? unreadableTable(lines))
  const { rows, errors, warnings } = result

  // Her kaydedilen satırda Pts okunmuştur; buna rağmen hiçbirinde PPG yoksa tablo doğrulamada işe yaramaz.
  if (errors.length === 0 && rows.length > 0 && rows.every((r) => r.ppg === null)) warnings.push({ line: 0, text: '', message: NO_PPG_WARNING })
  if (errors.length === 0) return { rows, errors, warnings }
  // Tek kötü satır tüm tabloyu reddeder: yanlış okunmuş bir tablonun parçası da kaydedilmez.
  const [first, ...rest] = errors
  return { rows: [], errors: [{ ...first, message: `${first.message} ${TABLE_REJECTED}` }, ...rest], warnings }
}

/** Sekmeyle bölünmüş alanlar; sıra değişimi ayrı hücrede geldiyse ("2", "▲2", "Takım", …) o hücre atılır */
const splitTabs = (line: string): string[] => {
  const fields = line.split('\t').map((f) => f.trim())
  return RANK.test(fields[0] ?? '') && RANK_CHANGE.test(fields[1] ?? '') ? [fields[0], ...fields.slice(2)] : fields
}

/** Sekmeli kopya (Ekim 2026 ve öncesi) */
function parseTabbed(lines: string[]): TableParseResult {
  const rows: ParsedTableRow[] = []
  const errors: TableParseError[] = []
  const warnings: TableParseError[] = []
  const seenTeams = new Set<string>()

  lines.forEach((raw, index) => {
    const fields = splitTabs(raw)
    if (!looksLikeTeamLine(fields)) return
    const fail = (message: string) => errors.push({ line: index + 1, text: raw.trim(), message })

    // İlk ad "<Takım> Stats" bağlantısıdır; asıl ad onu izleyen sütundadır.
    const hasStatsColumn = STATS_SUFFIX.test(fields[1])
    const team = cleanName(hasStatsColumn && fields[2] && !INTEGER.test(fields[2]) ? fields[2] : fields[1].replace(STATS_SUFFIX, ''))
    const start = hasStatsColumn && fields[2] && !INTEGER.test(fields[2]) ? 3 : 2
    const [played, won, drawn, lost, goalsFor, goalsAgainst] = fields.slice(start, start + 6).map(toInt)
    const goalDifference = toSigned(fields[start + 6] ?? '')
    const points = toInt(fields[start + 7] ?? '')
    if ([played, won, drawn, lost, goalsFor, goalsAgainst, goalDifference, points].some((v) => v === null)) {
      return fail('MP, W, D, L, GF, GA, GD, Pts sütunlarından biri okunamadı.')
    }

    // PPG: aynı satırda Pts'den sonraki ilk ondalık değer, yoksa izleyen iki satırdan birinin ilk alanı.
    let ppg = fields.slice(start + 8).map(toDecimal).find((v) => v !== null) ?? null
    for (let next = index + 1; ppg === null && next <= index + 2 && next < lines.length; next++) {
      const nextFields = lines[next].split('\t').map((f) => f.trim())
      if (looksLikeTeamLine(nextFields)) break
      ppg = toDecimal(nextFields[0])
    }

    // Bölünmüş kopya: "Last 5" hücresi her biri tek harf olan satırlara ayrılmış, değer satırı
    // harflerden sonra gelir. Yalnızca yukarıdaki arama PPG bulamadıysa ve takım satırını tek bir
    // harf izliyorsa denenir; değer satırı iki satır içinde olan eski kopyalar bu yola girmez.
    let split: { letters: string; valueLine: number | null } | null = null
    if (ppg === null && FORM_LETTER.test((lines[index + 1] ?? '').trim().toUpperCase())) {
      split = { letters: '', valueLine: null }
      for (let next = index + 1; next <= index + SPLIT_LOOKAHEAD && next < lines.length; next++) {
        if (looksLikeTeamLine(lines[next].split('\t').map((f) => f.trim()))) break
        const text = lines[next].trim().toUpperCase()
        if (text === '') continue
        if (FORM_LETTER.test(text)) {
          split.letters += text
          continue
        }
        split.valueLine = next
        break
      }
      if (split.valueLine !== null) ppg = toDecimal(lines[split.valueLine].split('\t')[0].trim())
    }

    const row: ParsedTableRow = {
      rank: toRank(fields[0])!,
      team,
      played: played!,
      won: won!,
      drawn: drawn!,
      lost: lost!,
      goalsFor: goalsFor!,
      goalsAgainst: goalsAgainst!,
      points: points!,
      ppg,
      goalDiff: goalDifference!,
    }
    const problems = checkRow(row, goalDifference!)
    if (problems.length > 0) return fail(`Sağlama tutmadı: ${problems.join('; ')}.`)
    if (seenTeams.has(team)) return fail(`“${team}” tabloda birden fazla kez geçiyor.`)
    seenTeams.add(team)

    const warnAt = (next: number, message: string) => warnings.push({ line: next + 1, text: lines[next].trim(), message: `${team}: ${message}` })
    const readValues = (next: number, nextFields: string[]) => {
      const extras = readExtras(nextFields)
      if (!extras) warnAt(next, 'Değer satırı beklenen 9 sütun (PPG, CS, BTTS, xGF, kart, korner, 1.5+, 2.5+, AVG) biçiminde değil; ek alanlar boş bırakıldı.')
      else if (!fitsAverage(extras.avgGoals, row)) warnAt(next, `AVG (${extras.avgGoals}) (GF+GA)/MP ile tutmuyor; ek alanlar boş bırakıldı.`)
      else Object.assign(row, extras)
    }

    if (split) {
      // Harfler yapıştırıldığı sırayla birleştirilir (soldan sağa eskiden yeniye).
      if (split.letters.length <= 5) row.last5 = split.letters
      else warnAt(index + 1, `Last 5 için ${split.letters.length} sonuç harfi var; Last 5 boş bırakıldı.`)
      if (split.valueLine !== null) {
        const nextFields = lines[split.valueLine].split('\t').map((f) => f.trim())
        if (nextFields.length >= 2) readValues(split.valueLine, nextFields)
      }
      rows.push(row)
      return
    }

    // Ek sütunlar: takım satırını izleyen iki satırda "Last 5" ve değer satırı aranır.
    for (let next = index + 1; next <= index + 2 && next < lines.length; next++) {
      const nextFields = lines[next].split('\t').map((f) => f.trim())
      if (looksLikeTeamLine(nextFields)) break
      const letters = lines[next].replace(/\s+/g, '').toUpperCase()
      if (LAST5.test(letters)) {
        row.last5 ??= letters
        continue
      }
      if (nextFields.length < 2) continue
      readValues(next, nextFields)
      break
    }
    rows.push(row)
  })

  return { rows, errors, warnings }
}

// ---------------------------------------------------------------------------------------------
// Sekmesiz kopya: her hücre ayrı satırda (Aralık 2026 FootyStats görünümü)

/** Başlıkta bu sütunlar yoksa tablo okunmaz */
const REQUIRED_COLUMNS = ['MP', 'W', 'D', 'L', 'GF', 'GA', 'GD', 'Pts'] as const
const LAST5_COLUMN = 'Last 5'
/** Başlıkta adı yazmayan sütunlar; eski kopyada da xGF'den sonra gelir ve kart, korner olarak okunur */
const CARDS = '(adsız 1: kart)'
const CORNERS = '(adsız 2: korner)'
/** Tek adsız sütun: kart mı korner mi olduğu belli değil; sayı olmalı ama hiçbir alana yazılmaz */
const UNNAMED_UNKNOWN = '(adsız sütun)'
/** xGF ile 1.5+ arasında olabilecek en fazla adsız sütun */
const MAX_UNNAMED = 2

const FORM_CELL = /^[WDL]$/i
const PERCENT_CELL = /^\d{1,3}%$/
const NUMBER_CELL = /^[+−–-]?\d+([.,]\d+)?$/
/** Bir değer hücresi gibi mi: sayı, yüzde ya da tek sonuç harfi */
const isValueCell = (cell: string): boolean => NUMBER_CELL.test(cell) || PERCENT_CELL.test(cell) || FORM_CELL.test(cell)
/** Takım adı hücresi: harf içerir ve bir değer hücresi değildir */
const isNameCell = (cell: string): boolean => cell !== '' && /\p{L}/u.test(cell) && !isValueCell(cell) && !RANK_CHANGE.test(cell)

/** j'de bir takım bloğu başlıyorsa takım adının indisi: sıra, isteğe bağlı sıra değişimi, boş satırlar, ad */
function teamNameAt(cells: string[], j: number): number | null {
  if (!RANK.test(cells[j] ?? '')) return null
  let k = j + 1
  if (RANK_CHANGE.test(cells[k] ?? '')) k++
  while (cells[k] === '') k++
  return k < cells.length && isNameCell(cells[k]) ? k : null
}

interface CellBlock {
  /** Sıra hücresinin indisi (0'dan) */
  start: number
  rank: number
  team: string
  /** Değer hücreleri ve indisleri; boş hücreler atlanmıştır */
  values: { cell: string; index: number }[]
}

function parseCellPerLine(lines: string[]): TableParseResult | null {
  const cells = lines.map((line) => line.trim())
  const headerAt = cells.findIndex((cell, i) => cell === 'Team' && cells[i + 1] === 'MP')
  if (headerAt < 0) return null
  const rows: ParsedTableRow[] = []
  const errors: TableParseError[] = []
  const warnings: TableParseError[] = []
  const tableError = (index: number, message: string) => errors.push({ line: index + 1, text: cells[index], message })

  // Başlık: "Team"den sonraki adlar, ilk takım bloğuna (ya da metnin sonuna) kadar.
  let i = headerAt + 1
  const names: string[] = []
  while (i < cells.length && teamNameAt(cells, i) === null) names.push(cells[i++].replace(/\s+/g, ' '))
  while (names.length > 0 && names[names.length - 1] === '') names.pop()
  const missing = REQUIRED_COLUMNS.filter((name) => !names.includes(name))
  if (missing.length > 0) {
    tableError(headerAt, `Başlıkta ${missing.join(', ')} sütunu yok; sütunlar eşlenemez.`)
    return { rows, errors, warnings }
  }

  // Takım blokları
  const blocks: CellBlock[] = []
  while (i < cells.length) {
    const nameAt = teamNameAt(cells, i)
    if (nameAt === null) break
    const block: CellBlock = { start: i, rank: toRank(cells[i])!, team: cleanName(cells[nameAt]), values: [] }
    let k = nameAt + 1
    for (; k < cells.length && teamNameAt(cells, k) === null; k++) {
      if (cells[k] !== '') block.values.push({ cell: cells[k], index: k })
    }
    blocks.push(block)
    i = k
  }
  if (blocks.length === 0) {
    tableError(headerAt, 'Başlık bulundu ama hiçbir takım satırı okunamadı.')
    return { rows, errors, warnings }
  }

  // Son takımın değerlerinden sonra gelen metin (sayfa altı yazıları) değer sayılmaz; ama arada
  // sayı varsa bir takımın sırası okunamamış olabilir: tablo reddedilir.
  const last = blocks[blocks.length - 1]
  const tailAt = last.values.findIndex((v) => !isValueCell(v.cell))
  if (tailAt >= 0) {
    const tail = last.values.splice(tailAt)
    const stray = tail.find((v) => isValueCell(v.cell))
    if (stray) tableError(stray.index, `Tablonun sonunda bir takıma bağlanamayan değer var (“${stray.cell}”); bir takımın sıra hücresi eksik olabilir.`)
  }

  // Adsız sütun sayısı bütün satırlarda aynı olmalı: çoğunluğun sayısı tablonun düzeni sayılır,
  // ondan sapan satır (eksik ya da fazla hücre) tabloyu reddeder.
  const columns = names.filter((name) => name !== 'Team')
  const shapes = blocks.map((block) => blockShape(block, columns))
  const layout = tableUnnamed(shapes.map((s) => s.unnamed))

  const seenTeams = new Set<string>()
  let previousRank: number | null = null
  blocks.forEach((block, b) => {
    const row = readCellBlock(block, columns, shapes[b], layout, cells, errors)
    if (previousRank !== null && block.rank !== previousRank + 1) {
      errors.push({ line: block.start + 1, text: blockText(block, cells), message: `${block.team} · sıra: ${block.rank}, beklenen ${previousRank + 1}. Sıralar kesintisiz olmalı (eksik ya da yinelenen takım).` })
    }
    previousRank = block.rank
    if (!row) return
    if (seenTeams.has(row.team)) {
      errors.push({ line: block.start + 1, text: blockText(block, cells), message: `“${row.team}” tabloda birden fazla kez geçiyor.` })
      return
    }
    seenTeams.add(row.team)
    rows.push(row)
  })
  return { rows, errors, warnings }
}

interface BlockShape {
  /** "Last 5" sütununun adlı sütunlar içindeki yeri; yoksa -1 */
  formAt: number
  /** "Last 5" sütununun tuttuğu hücre sayısı: o konumdaki ardışık sonuç harfleri (en fazla 5) */
  formCount: number
  /** "Last 5" tek değer sayılarak satırdaki değer sayısı */
  valueCount: number
  /** Adlı sütunlardan fazla olan değer sayısı (eksikse eksi) */
  unnamed: number
}

function blockShape(block: CellBlock, columns: string[]): BlockShape {
  const { values } = block
  const formAt = columns.indexOf(LAST5_COLUMN)
  let formCount = 0
  if (formAt >= 0) {
    while (formAt + formCount < values.length && formCount < 5 && FORM_CELL.test(values[formAt + formCount].cell)) formCount++
  }
  const valueCount = values.length - formCount + (formAt >= 0 ? 1 : 0)
  return { formAt, formCount, valueCount, unnamed: valueCount - columns.length }
}

/** Tablonun adsız sütun sayısı: satırların çoğunluğundaki sayı (eşitlikte önce gelen) */
function tableUnnamed(counts: number[]): number {
  const tally = new Map<number, number>()
  for (const count of counts) tally.set(count, (tally.get(count) ?? 0) + 1)
  let best = counts[0]
  for (const [count, n] of tally) if (n > tally.get(best)!) best = count
  return best
}

const blockText = (block: CellBlock, cells: string[]): string => [cells[block.start], block.team, ...block.values.map((v) => v.cell)].join(' ')

/** Bir takım bloğunu başlıktaki adlara göre okur; okunamazsa hatayı ekler ve null döner */
function readCellBlock(
  block: CellBlock,
  namedColumns: string[],
  shape: BlockShape,
  tableLayout: number,
  cells: string[],
  errors: TableParseError[],
): ParsedTableRow | null {
  const { team, values } = block
  const { formAt, formCount, unnamed } = shape
  const fail = (message: string) => {
    errors.push({ line: block.start + 1, text: blockText(block, cells), message: `${team} · ${message}` })
    return null
  }

  // Adsız sütunlar xGF'nin hemen arkasına konur: xGF'ye kadar olan sütunlar soldan, ondan sonraki
  // adlı sütunlar (1.5+, 2.5+, AVG) sağdan aynı yere düşer. Sayı 0–2 olmalı ve tablonun geri
  // kalanıyla aynı olmalı; başka her fark (eksik ya da fazla hücre) tabloyu reddeder.
  const columns = [...namedColumns]
  const xgfAt = columns.indexOf('xGF')
  const allowed = xgfAt >= 0 ? MAX_UNNAMED : 0
  const tableAllowed = tableLayout >= 0 && tableLayout <= allowed
  if (unnamed !== tableLayout || !tableAllowed) {
    const range = allowed > 0 ? `xGF'den sonra 0–${allowed} adsız sütun olabilir` : 'adsız sütun olamaz'
    const others = unnamed !== tableLayout && tableAllowed ? `, tablonun geri kalanında ${columns.length + tableLayout}` : ''
    return fail(`sütun sayısı: başlıkta ${columns.length} adlı sütun var (${range}), bu takımda ${shape.valueCount} değer var${others}; sütunlar eşlenemedi.`)
  }
  if (unnamed === 2) columns.splice(xgfAt + 1, 0, CARDS, CORNERS)
  else if (unnamed === 1) columns.splice(xgfAt + 1, 0, UNNAMED_UNKNOWN)

  const read: Record<string, string> = {}
  let letters = ''
  let v = 0
  for (const column of columns) {
    if (column === LAST5_COLUMN) {
      letters = values.slice(v, v + formCount).map((x) => x.cell.toUpperCase()).join('')
      v += formCount
      continue
    }
    read[column] = values[v++].cell
  }

  const integer = (column: string): number | null => {
    const value = toInt(read[column])
    if (value === null) fail(`${column}: “${read[column]}” tam sayı değil.`)
    return value
  }
  const [played, won, drawn, lost, goalsFor, goalsAgainst] = ['MP', 'W', 'D', 'L', 'GF', 'GA'].map(integer)
  if ([played, won, drawn, lost, goalsFor, goalsAgainst].some((x) => x === null)) return null
  const goalDiff = toSigned(read.GD)
  if (goalDiff === null) return fail(`GD: “${read.GD}” işaretli tam sayı değil.`)
  const points = integer('Pts')
  if (points === null) return null

  const row: ParsedTableRow = { rank: block.rank, team, played: played!, won: won!, drawn: drawn!, lost: lost!, goalsFor: goalsFor!, goalsAgainst: goalsAgainst!, points, ppg: null, goalDiff }
  const problems = checkRow(row, goalDiff)
  if (problems.length > 0) return fail(`Sağlama tutmadı: ${problems.join('; ')}.`)

  if (formAt >= 0) row.last5 = letters
  if (read.PPG !== undefined) {
    const ppg = toAmount(read.PPG)
    if (ppg === null) return fail(`PPG: “${read.PPG}” sayı değil.`)
    if (row.played > 0 && Math.abs(ppg - row.points / row.played) > 0.005 + 1e-9) return fail(`PPG: ${read.PPG}, Pts/MP ise ${(row.points / row.played).toFixed(2)}; sütunlar kaymış olabilir.`)
    row.ppg = ppg
  }

  const percent = (column: string, key: 'cs' | 'btts' | 'over15' | 'over25'): boolean => {
    if (read[column] === undefined) return true
    const value = toPercent(read[column])
    if (value === null) return fail(`${column}: “${read[column]}” yüzde değil.`) ?? false
    row[key] = value
    return true
  }
  const amount = (column: string, key: 'xgf' | 'cards' | 'corners' | 'avgGoals'): boolean => {
    if (read[column] === undefined) return true
    const value = toAmount(read[column])
    if (value === null) return fail(`${column}: “${read[column]}” sayı değil.`) ?? false
    row[key] = value
    return true
  }
  const ok =
    percent('CS', 'cs') &&
    percent('BTTS', 'btts') &&
    amount('xGF', 'xgf') &&
    amount(CARDS, 'cards') &&
    amount(CORNERS, 'corners') &&
    percent('1.5+', 'over15') &&
    percent('2.5+', 'over25') &&
    amount('AVG', 'avgGoals')
  if (!ok) return null
  if (read[UNNAMED_UNKNOWN] !== undefined && toAmount(read[UNNAMED_UNKNOWN]) === null) return fail(`xGF'den sonraki adsız sütun: “${read[UNNAMED_UNKNOWN]}” sayı değil.`)
  if (row.avgGoals !== undefined && !fitsAverage(row.avgGoals, row)) return fail(`AVG: ${read.AVG}, (GF+GA)/MP ise ${((row.goalsFor + row.goalsAgainst) / row.played).toFixed(2)}; sütunlar kaymış olabilir.`)
  return row
}

// ---------------------------------------------------------------------------------------------
// Okunamayan biçimler: sessizce boş dönmek yerine nedeni bildirilir.

/** Sohbet ya da not uygulamasından gelen bitişik satır: "2▲2[Middlesbrough](https://…)2011633…" */
const GLUED_TEAM_LINE = /^\d+(?:\s*[▲▼]\s*\d+)?\s*\[([^\]]+)\]\([^)]*\)\s*[+−–-]?\d/
/** Tek satırda, sekmesiz başlık: "Team MP W D L GF GA GD Pts …" */
const GLUED_HEADER = /^Team\s+MP\s+W\s+D\s+L\s+GF\s+GA\s+GD\s+Pts\b/

function unreadableTable(lines: string[]): TableParseResult {
  const errors: TableParseError[] = []
  const cells = lines.map((line) => line.trim())
  cells.forEach((cell, index) => {
    if (GLUED_HEADER.test(cell)) {
      errors.push({ line: index + 1, text: cell, message: 'Başlık tek satırda ve sütunlar ayrılmamış (sekme ya da satır sonu yok). Tabloyu tarayıcıdan doğrudan kopyalayıp buraya yapıştırın.' })
      return
    }
    const glued = GLUED_TEAM_LINE.exec(cell)
    if (glued) errors.push({ line: index + 1, text: cell, message: `${glued[1]} · sütunlar ayrılmamış: sayılar bitişik, güvenilir biçimde ayrılamaz. Tabloyu tarayıcıdan doğrudan kopyalayıp buraya yapıştırın.` })
  })
  if (errors.length > 0) return { rows: [], errors, warnings: [] }

  // Hücre başına satır biçimi ama başlık yok: sütunlar eşlenemez.
  const first = cells.findIndex((_, j) => {
    const nameAt = teamNameAt(cells, j)
    return nameAt !== null && INTEGER.test(cells[nameAt + 1] ?? '')
  })
  if (first >= 0) {
    errors.push({ line: first + 1, text: cells[first], message: 'Başlık (Team, MP, W, D, L, …) bulunamadı; sütunlar eşlenemez. Tabloyu başlık satırıyla birlikte kopyalayın.' })
  }
  return { rows: [], errors, warnings: [] }
}
