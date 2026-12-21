import { AI_CHUNK_SIZE, AI_DECISIONS, AI_PERCENT100_HIT_RATE, providerInstruction, type AiProvider } from '../../config/ai'
import { getCategory } from '../../config/categories'
import { todayInAppZone } from '../../utils/date'
import { formatLongDate, formatNumber } from '../../utils/format'
import { RELIABILITY_LABELS, SAMPLE_HINT, SAMPLE_HINT_EXACT, sampleText } from '../analysis/reliability'
import { goalModelPercent, MODEL_CONFLICT_LIMIT } from '../analysis/goalModel'
import { MARKET_CATEGORY_IDS, MARKET_CONFLICT_LABEL, marketPercent } from '../analysis/market'
import { stat } from '../analysis/stat'
import { usableAvgCards, usableAvgCorners, usableAvgGoals, usableXg } from '../analysis/statAvailability'
import type { Prediction } from '../analysis/types'
import type { VerifiedTableRow } from '../league/standing'
import type { AiMatchItem } from './collect'
import { first30Text, h2hLine, lastMatchText, PROMPT_ABSENCES_RULE, promptAbsencesLine, scorerShort } from '../teamData/extras'
import { categoryNoteLinesFor } from '../teamData/categoryNotes'
import type { RateRow } from '../teamLists/types'

export interface PromptChunk {
  /** 1'den başlar */
  index: number
  total: number
  /** Bu parçadaki ilk ve son maç numarası */
  from: number
  to: number
  text: string
}

export const DATA_START = '=== VERİ BAŞLANGICI ==='
export const DATA_END = '=== VERİ SONU ==='

/** Maç bloğunun son satırı: karar istenen kategoriler */
export const EVALUATE_LABEL = 'Değerlendir'

const MISSING = 'veri yok'
const num = (value: number | null): string => (value === null ? MISSING : formatNumber(value))
const pair = (home: number | null, away: number | null): string =>
  home === null && away === null ? MISSING : `ev ${num(home)} / deplasman ${num(away)}`

function predictionText(p: Prediction): string {
  const details: string[] = [`güvenilirlik: ${RELIABILITY_LABELS[p.reliability.level]}`]
  if (p.reliability.sampleSize !== null) details.push(sampleText(p.reliability.sampleSize, p.reliability.exact))
  // Cümle içinde: "Model" -> "model", "xG modeli" olduğu gibi
  const secondLabel = p.secondLabel.charAt(0).toLocaleLowerCase('tr') + p.secondLabel.slice(1)
  if (p.secondPercent != null) details.push(`${secondLabel} %${p.secondPercent}`)
  for (const note of p.notes) details.push(note.label)
  if (p.market?.conflict) details.push(MARKET_CONFLICT_LABEL)
  return `${getCategory(p.categoryId).label} %${p.percent} (${details.join('; ')})`
}

const GOAL_MODEL_LINES = [
  ['over25', '2.5 Üst'],
  ['over35', '3.5 Üst'],
  ['over45', '4.5 Üst'],
  ['btts', 'KG Var'],
] as const

/**
 * "Gol modeli: 2.5 Üst %58 ; KG Var veri yok": yalnızca "Değerlendir" satırındaki, modelde karşılığı olan
 * kategoriler (2.5 Üst, KG Var). Karşılığı olan kategori sorulmadıysa (ör. yalnızca İY 0.5 ÜST) null: satır yazılmaz.
 */
function goalModelLine(item: AiMatchItem): string | null {
  const parts = GOAL_MODEL_LINES.filter(([id]) => item.evaluate.includes(id)).map(([id, label]) => {
    const result = goalModelPercent(item.match, id)
    return `${label} ${result ? `%${result.percent}` : MISSING}`
  })
  return parts.length > 0 ? `Gol modeli: ${parts.join(' ; ')}` : null
}

/** "Piyasa: 2.5 ÜST %67 ; KG VAR %60": "Değerlendir" satırındaki, iki yönlü oranı olan kategoriler; yoksa null */
function marketLine(item: AiMatchItem): string | null {
  const parts = MARKET_CATEGORY_IDS.filter((id) => item.evaluate.includes(id)).flatMap((id) => {
    const percent = marketPercent(item.match, id)
    return percent === null ? [] : [`${getCategory(id).label} %${percent}`]
  })
  return parts.length > 0 ? `Piyasa: ${parts.join(' ; ')}` : null
}

/** Maç bloğundaki lig tablosu satırının etiketi */
export const TABLE_LABEL = 'Lig tablosu'
/** Tablo satırı yok (görüntü yok, takım eşleşmedi) */
export const TABLE_MISSING = 'tablo verisi yok'
/** Satır var ama doğrulanamadı (ppg-differs, round-mismatch, unverifiable, old-snapshot): hiçbir sayı yazılmaz */
export const TABLE_BLOCKED = 'tablo güncel değil'
const FORM_LETTERS: Record<string, string> = { W: 'G', D: 'B', L: 'M' }

/** "G G B M G"; form yoksa ya da tanınmayan harf varsa null */
function formText(last5: string | undefined): string | null {
  if (!last5 || !/^[WDL]+$/.test(last5)) return null
  return [...last5].map((c) => FORM_LETTERS[c]).join(' ')
}

function sideTable(side: 'ev' | 'deplasman', verified: VerifiedTableRow | null | undefined): string {
  if (!verified) return `${side} ${TABLE_MISSING}`
  if (verified.blocked !== null) return `${side} ${TABLE_BLOCKED}`
  const { rank, played, points, last5 } = verified.row
  const form = formText(last5)
  return `${side} ${rank}. sıra, ${played} maç, ${points} puan${form ? `, form (eskiden yeniye) ${form}` : ''}`
}

/** "Lig tablosu: ev 3. sıra, 9 maç, 18 puan, form (eskiden yeniye) G G B M G ; deplasman tablo güncel değil" */
export const tableLine = (item: AiMatchItem): string =>
  `${TABLE_LABEL}: ${sideTable('ev', item.table?.home)} ; ${sideTable('deplasman', item.table?.away)}`

// ---------------------------------------------------------------- takım verisi satırları (kartla aynı değerler)

type Side = 'home' | 'away'
const SIDE_WORD: Record<Side, string> = { home: 'ev', away: 'deplasman' }
const perGame = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** "ev … ; deplasman …": yalnızca değeri olan taraflar; hiçbirinde yoksa null */
function bothSides(value: (side: Side) => string | null): string | null {
  const parts = (['home', 'away'] as const).flatMap((side) => {
    const text = value(side)
    return text ? [`${SIDE_WORD[side]} ${text}`] : []
  })
  return parts.length > 0 ? parts.join(' ; ') : null
}

/** Engelsiz (doğrulanmış) tablo satırı; "Lig tablosu" satırıyla aynı kural: engelliyse hiçbir sayı yazılmaz */
const openRow = (item: AiMatchItem, side: Side) => {
  const verified = item.table?.[side]
  return verified && verified.blocked === null ? verified.row : null
}

/** Takım listesi satırı (kartın "2.5 ÜST/ALT" ve "Kale kapattı" hücreleri) */
function listed(item: AiMatchItem, side: Side, type: 'over25' | 'cleanSheet') {
  const entry = item.listing?.listed.find((l) => l.side === side && l.list.type === type)
  return entry ? { row: entry.row as RateRow, at: entry.list.pastedAt } : null
}

/** Satır etiketleri: KURALLAR'daki takım verisi maddesi bunları sayar */
export const TEAM_DATA_LABELS = {
  goals: 'Sezon golü',
  cleanSheetPct: 'Gol yemediği maç',
  cleanSheet: 'Kalesini kapattığı maç',
  over25: '2.5 ÜST/ALT biten maç',
  first30: 'İlk 30 dk gol payı',
  scorers: 'En çok gol atanlar',
  h2h: 'H2H',
} as const

/**
 * Kartta gösterilen takım verisinden kısa satırlar (aynı değerler, maç sayısı ve veri tarihiyle). Değeri olmayan
 * satır yazılmaz. Sezon golü ve gol yemediği maç doğrulanmış tablo satırından (engelliyse yok), 2.5 ÜST/ALT ve
 * kalesini kapatma takım listelerinden, ilk 30 dakika (yalnızca İLK YARI 0.5 ÜST sorulan maçta), golcüler ve H2H
 * API takım verisinden. Hepsi sezonun tüm maçlarıdır; ev/deplasman ayrımı veride yoktur.
 */
export function teamDataLines(item: AiMatchItem): string[] {
  const { match } = item
  const lines: string[] = []
  const tableDate = item.tableAt ? `veri ${lastMatchText(item.tableAt)}` : null
  const goals = bothSides((side) => {
    const row = openRow(item, side)
    if (!row || row.goalsFor === undefined || row.goalsAgainst === undefined || row.played <= 0) return null
    return `${row.goalsFor}–${row.goalsAgainst}, ${row.played} maç (maç başı ${perGame.format(row.goalsFor / row.played)}–${perGame.format(row.goalsAgainst / row.played)})`
  })
  if (goals) lines.push(`${TEAM_DATA_LABELS.goals} (A–Y${tableDate ? `, ${tableDate}` : ''}): ${goals}`)
  // Tablodaki gol yememe yüzdesi; aynı maç sayısı ve yüzdeyle "Kalesini kapattığı maç" listesinde de varsa
  // (API verisinde ikisi aynı kaynaktır) tekrar yazılmaz.
  const tableCs = (side: Side) => {
    const row = openRow(item, side)
    if (!row || row.cs === undefined || !Number.isInteger(row.cs)) return null
    const l = listed(item, side, 'cleanSheet')
    return l && l.row.played === row.played && l.row.percent === row.cs ? null : `%${row.cs} (${row.played} maç)`
  }
  const cs = bothSides(tableCs)
  if (cs) lines.push(`${TEAM_DATA_LABELS.cleanSheetPct} (${tableDate ?? 'tablo'}): ${cs}`)
  const listDate = (type: 'over25' | 'cleanSheet') => {
    const at = listed(item, 'home', type)?.at ?? listed(item, 'away', type)?.at
    return `liste ${lastMatchText(at ?? null)}`
  }
  const cleanSheet = bothSides((side) => {
    const l = listed(item, side, 'cleanSheet')
    return l ? `${l.row.hits}/${l.row.played} (%${l.row.percent})` : null
  })
  if (cleanSheet) lines.push(`${TEAM_DATA_LABELS.cleanSheet} (${listDate('cleanSheet')}): ${cleanSheet}`)
  const over25 = bothSides((side) => {
    const l = listed(item, side, 'over25')
    return l ? `ÜST ${l.row.hits} · ALT ${l.row.played - l.row.hits} / ${l.row.played} (%${l.row.percent})` : null
  })
  if (over25) lines.push(`${TEAM_DATA_LABELS.over25} (${listDate('over25')}): ${over25}`)
  const extras = match.teamExtras
  // Takım verisi dosyasının veri anı; okunamıyorsa yalnızca kaynak yazılır
  const apiDate = extras && !Number.isNaN(Date.parse(extras.at)) ? `veri ${lastMatchText(extras.at)}` : 'API verisi'
  if (item.evaluate.includes('ht05')) {
    const first30 = bothSides((side) => {
      const f = extras?.[side]?.first30
      const parts = [first30Text(f?.scored) && `atılan ${first30Text(f?.scored)}`, first30Text(f?.conceded) && `yenen ${first30Text(f?.conceded)}`].filter(Boolean)
      return parts.length > 0 ? parts.join(' · ') : null
    })
    if (first30) lines.push(`${TEAM_DATA_LABELS.first30} (${apiDate}): ${first30}`)
  }
  const scorers = bothSides((side) => {
    const list = extras?.[side]?.scorers ?? []
    return list.length > 0 ? list.map(scorerShort).join(', ') : null
  })
  if (scorers) lines.push(`${TEAM_DATA_LABELS.scorers} (lig, ${apiDate}): ${scorers}`)
  const h2h = h2hLine(match)
  if (h2h) lines.push(`${TEAM_DATA_LABELS.h2h}: ${h2h.head} (${h2h.detail})`)
  return lines
}

/** Kategoriye özel bilgi notu satırlarının etiketi (takım verisi v2: ev sahibi evinde, deplasman dışarıda); parantez satırda verinin günüyle kapanır */
export const CATEGORY_NOTE_LABEL = 'Bilgi notu (ev/dış saha'

/**
 * Kartta gösterilen kategoriye özel bilgi notu satırları, yalnızca "Değerlendir" satırındaki kategoriler için (aynı
 * satır bir kez; üç AI'a aynı). Parantezde verinin günü; satır yoksa hiç yazılmaz.
 */
export function categoryNotePromptLines(item: AiMatchItem): string[] {
  const at = item.match.teamExtras?.at
  const date = at && !Number.isNaN(Date.parse(at)) ? `, veri ${lastMatchText(at)}` : ''
  return categoryNoteLinesFor(item.match, item.evaluate).map((line) => `${CATEGORY_NOTE_LABEL}${date}): ${line}`)
}

/** Veri bloğunda kategoriye özel bilgi notu varsa KURALLAR'a eklenen madde */
export const CATEGORY_NOTE_RULE = `"${CATEGORY_NOTE_LABEL} …)" satırları sitenin takım verisinden gelen bilgi notlarıdır, tahmin değildir: bu sezon ev sahibinin kendi evindeki, deplasmanın dışarıdaki maçlarında gerçekleşme oranlarıdır (olasılık değildir); her değerin yanındaki maç sayısını dikkate al. "en yoğun gol dilimi", o maçlarda atılan ve yenen gollerin en çok düştüğü 15 dakikalık dilimdir. Satır yoksa o veri yoktur ya da maç sayısı azdır.`

/**
 * Bir maçın veri bloğundaki satırlar. "Gol modeli" ve "Piyasa" yalnızca sorulan kategorilerin karşılığıyla
 * (karşılık yoksa satır yok); "Lig tablosu" satırı her zaman vardır; takım verisi satırları veri varsa.
 * Numara, cevabın maça bağlanacağı tek anahtardır.
 */
export function matchBlock(item: AiMatchItem, number: number): string {
  const { match } = item
  const odds = [stat(match, 'oddsHome'), stat(match, 'oddsDraw'), stat(match, 'oddsAway')]
  const xg = usableXg(match)
  const stats = [
    // Eksik gol ortalaması kaynakta 0 olarak gelir ve hesaplarda kullanılmaz; isteme de "0" diye yazılmaz.
    `Gol ortalaması: ${num(usableAvgGoals(match))}`,
    // Eksik korner / kart ortalaması kaynakta 0 (kartta bazen negatif) gelir; isteme sayı diye yazılmaz.
    `Korner ortalaması: ${num(usableAvgCorners(match))}`,
    `Kart ortalaması: ${num(usableAvgCards(match))}`,
    `Maç başı puan (PPG): ${pair(stat(match, 'homePpg'), stat(match, 'awayPpg'))}`,
    // Eksik xG kaynakta 0 olarak gelir ve hesaplarda kullanılmaz; isteme de "0" diye yazılmaz.
    `Maç öncesi xG: ${xg ? pair(xg.home, xg.away) : MISSING}`,
    `1X2 oranları: ${odds.every((o) => o === null) ? MISSING : odds.map(num).join(' / ')}`,
  ]
  const model = goalModelLine(item)
  const market = marketLine(item)
  const absences = promptAbsencesLine(match)
  return [
    `#${number} | ${match.time ?? 'saat yok'} | ${match.league ?? 'lig yok'} | ${match.home} - ${match.away}`,
    `Öneriler: ${item.predictions.map(predictionText).join(' ; ')}`,
    `İstatistik: ${stats.join(' ; ')}`,
    ...(model ? [model] : []),
    ...(market ? [market] : []),
    tableLine(item),
    ...teamDataLines(item),
    ...categoryNotePromptLines(item),
    ...(absences ? [absences] : []),
    `${EVALUATE_LABEL}: ${item.evaluate.map((id) => getCategory(id).label).join(' ; ')}`,
  ].join('\n')
}

/** "Bugünün tarihi" için: uygulama saat dilimindeki (TSİ) bugün, "20 Aralık 2026 Pazar" */
export const todayLabel = (): string => formatLongDate(todayInAppZone())

/** KURALLAR'daki "yüzde olasılık değildir" maddesi; oran AI_PERCENT100_HIT_RATE sabitinden */
export const PERCENT_RULE = `Önerilerdeki hazır yüzde, geçmiş maç istatistiklerinden çıkarılan bir orandır, olasılık değildir. Geçmiş ölçümde yüksek yüzdeler gerçekleşme oranından belirgin yüksek kaldı (%100 gösterilenlerin yaklaşık %${AI_PERCENT100_HIT_RATE}'ü gerçekleşti). Kararını yüzdenin büyüklüğüne değil; Gol modeli, Piyasa, xG, ev/deplasman verileri ve örneklem büyüklüğüne dayandır. Garanti ya da kesinlik iddia etme.`

/** Veri bloğunda takım verisi satırı varsa KURALLAR'a eklenen madde */
export const TEAM_DATA_RULE = `"${TEAM_DATA_LABELS.goals}", "${TEAM_DATA_LABELS.cleanSheetPct}", "${TEAM_DATA_LABELS.cleanSheet}", "${TEAM_DATA_LABELS.over25}", "${TEAM_DATA_LABELS.first30}", "${TEAM_DATA_LABELS.scorers}" ve "${TEAM_DATA_LABELS.h2h}" satırları sitenin takım verisinden gelen bilgi notlarıdır, tahmin değildir. Hepsi bu sezonun tüm maçlarıdır (iç saha / dış saha ayrımı değildir); parantezdeki tarih verinin alındığı gündür, maç sayısını dikkate al. A–Y attığı–yediği goldür; "${TEAM_DATA_LABELS.first30}" takımın sezon golünün (atılan ya da yenen) ilk 30 dakikaya düşen payıdır; "${TEAM_DATA_LABELS.h2h}" iki takımın son karşılaşmalarıdır. Satır yoksa o veri yoktur.`

const TEAM_DATA_LINE = new RegExp(`^(?:${Object.values(TEAM_DATA_LABELS).map((l) => l.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|')})[ :(]`, 'm')

function chunkText(args: {
  provider: AiProvider
  dateLabel: string
  todayLabel: string
  blocks: string[]
  index: number
  total: number
  from: number
  to: number
  matchCount: number
}): string {
  const { provider, dateLabel, todayLabel: today, blocks, index, total, from, to, matchCount } = args
  const decisions = AI_DECISIONS.map((d) => d.label).join(', ')
  const part =
    total > 1
      ? ` Bu, ${total} parçalı listenin ${index}. parçasıdır (#${from}–#${to}); yalnızca bu parçadaki maçları değerlendir.`
      : ''
  return [
    `Sen temkinli bir futbol maç analistisin. Aşağıda ${dateLabel} tarihli ${matchCount} maçın istatistik verisi ve her maç için istatistiksel olarak öne çıkan öneriler var.${part}`,
    '',
    'KURALLAR',
    '- Yalnızca aşağıdaki VERİ bloğundaki bilgileri ve kendi aradığın kaynakları kullan.',
    '- Veri uydurma. Bilmediğin ya da bulamadığın bilgi için "bilinmiyor" yaz.',
    `- ${PERCENT_RULE}`,
    '- "veri yok" yazan alanlar için tahmin yürütme.',
    `- "Gol modeli" satırı, maç öncesi xG değerlerinden (yoksa gol ortalamasından) Poisson ile hesaplanan ikinci bir tahmindir; yalnızca "${EVALUATE_LABEL}" satırındaki kategoriler için yazılır. Önerideki hazır yüzde ile model arasında ${MODEL_CONFLICT_LIMIT} puandan fazla fark varsa "Model çelişkisi" yazar; bunu kararında dikkate al.`,
    `- "Piyasa" satırı, bahis oranlarından marj arındırılarak çıkarılan olasılıktır; yalnızca "${EVALUATE_LABEL}" satırındaki ve oranı olan kategoriler yazılır. Öneride "Piyasa çelişkisi" yazıyorsa hazır yüzde ile piyasa arasındaki fark büyüktür; bunu kararında dikkate al.`,
    `- Önerilerdeki "en az N saha maçı (tahmini)" ifadesi örneklem büyüklüğüdür: ${SAMPLE_HINT}`,
    ...(blocks.some((b) => b.includes('saha maçı (API)')) ? [`- "N saha maçı (API)" ifadesi aynı örneklemin kesin sayısıdır: ${SAMPLE_HINT_EXACT}`] : []),
    `- ${PROMPT_ABSENCES_RULE}`,
    ...(blocks.some((b) => TEAM_DATA_LINE.test(b)) ? [`- ${TEAM_DATA_RULE}`] : []),
    ...(blocks.some((b) => b.includes(`\n${CATEGORY_NOTE_LABEL}`)) ? [`- ${CATEGORY_NOTE_RULE}`] : []),
    `- "${TABLE_LABEL}" satırı sitenin kendi doğrulanmış lig tablosundan, maçtan önceki son görüntüden gelir; tablo yoksa ya da güncel olduğu doğrulanamadıysa sayı yazılmaz. Form son maçların sonucudur, soldan sağa eskiden yeniye: G galibiyet, B beraberlik, M mağlubiyet. Bu bilgi aradığın başka bir kaynakla çelişirse kaynağını gerekçede yaz.`,
    '',
    'GÖREV',
    `Her maç için "${EVALUATE_LABEL}" satırındaki HER kategoriye ayrı bir KARAR ver: ${decisions.replace(/, ([^,]*)$/, ' veya $1')}. Listede olmayan kategoriye karar verme.`,
    '',
    'CEVAP BİÇİMİ',
    '- Her maç için tek satır yaz: #numara | KATEGORİ: KARAR ; KATEGORİ: KARAR | gerekçe | risk | SKOR: ev-deplasman',
    '- Her maçı AYRI BİR SATIRA yaz: her satır #numara ile başlasın ve satır sonuyla bitsin. Birden fazla maçı aynı satıra yazma.',
    `- Kategori adlarını "${EVALUATE_LABEL}" satırındakiyle birebir aynı yaz.`,
    '- Son alan (skor) isteğe bağlıdır: maçın sonucuna dair kendi tahminini "SKOR: ev-deplasman" biçiminde yaz (örnek: SKOR: 2-1). Tahmin yürütmek istemiyorsan bu alanı hiç yazma.',
    '- Markdown tablosu, kalın yazı, başlık ve madde işareti kullanma. Bu satırlar dışında hiçbir şey yazma.',
    '- Gerekçe en fazla iki cümle olsun. Risk kısa bir ifade olsun.',
    '- Verilen numaraları aynen kullan; maçları yeniden numaralama ve maç atlama.',
    "- Örnek satır: #3 | 2.5 ÜST: Orta ; KG VAR: Orta ; İLK YARI 0.5 ÜST: Zayıf | İki takımın xG'si yüksek, model 2.5 Üst'ü destekliyor (QSL). | Küçük örneklem | SKOR: 2-2",
    '',
    DATA_START,
    blocks.join('\n\n'),
    DATA_END,
    '',
    providerInstruction(provider, today),
  ].join('\n')
}

/**
 * Maç listesinden yapıştırılmaya hazır prompt parçaları üretir. Maç sayısı
 * chunkSize'ı aşarsa birden çok parça çıkar; her parça kuralları ve cevap
 * biçimini kendi içinde taşır, numaralar parçalar arasında devam eder.
 */
export function buildPrompts(
  items: AiMatchItem[],
  provider: AiProvider,
  dateLabel: string,
  chunkSize: number = AI_CHUNK_SIZE,
  today: string = todayLabel(),
): PromptChunk[] {
  const total = Math.ceil(items.length / chunkSize)
  return Array.from({ length: total }, (_, i) => {
    const slice = items.slice(i * chunkSize, (i + 1) * chunkSize)
    const from = i * chunkSize + 1
    const to = from + slice.length - 1
    const blocks = slice.map((item, j) => matchBlock(item, from + j))
    const text = chunkText({ provider, dateLabel, todayLabel: today, blocks, index: i + 1, total, from, to, matchCount: slice.length })
    return { index: i + 1, total, from, to, text }
  })
}
