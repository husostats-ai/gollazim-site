import { AI_CHUNK_SIZE, AI_DECISIONS, AI_PROVIDERS, type AiProvider } from '../../config/ai'
import { getCategory } from '../../config/categories'
import { formatNumber } from '../../utils/format'
import { RELIABILITY_LABELS, SAMPLE_HINT, SAMPLE_HINT_EXACT, sampleText } from '../analysis/reliability'
import { goalModelPercent, MODEL_CONFLICT_LIMIT } from '../analysis/goalModel'
import { MARKET_CATEGORY_IDS, MARKET_CONFLICT_LABEL, marketPercent } from '../analysis/market'
import { stat } from '../analysis/stat'
import { usableAvgCards, usableAvgCorners, usableAvgGoals, usableXg } from '../analysis/statAvailability'
import type { Prediction } from '../analysis/types'
import type { VerifiedTableRow } from '../league/standing'
import type { AiMatchItem } from './collect'
import { PROMPT_ABSENCES_RULE, promptAbsencesLine } from '../teamData/extras'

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

/** "Piyasa: 2.5 Üst %67 ; KG Var %60": yalnızca iki yönlü oranı olan kategoriler; hiç oran yoksa null */
function marketLine(item: AiMatchItem): string | null {
  const parts = MARKET_CATEGORY_IDS.flatMap((id) => {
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

/**
 * Bir maçın veri bloğundaki satırlar (oran varsa "Piyasa" satırı eklenir; "Lig tablosu" satırı her zaman vardır).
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
  const model = GOAL_MODEL_LINES.map(([id, label]) => {
    const result = goalModelPercent(match, id)
    return `${label} ${result ? `%${result.percent}` : MISSING}`
  })
  const market = marketLine(item)
  const absences = promptAbsencesLine(match)
  return [
    `#${number} | ${match.time ?? 'saat yok'} | ${match.league ?? 'lig yok'} | ${match.home} - ${match.away}`,
    `Öneriler: ${item.predictions.map(predictionText).join(' ; ')}`,
    `İstatistik: ${stats.join(' ; ')}`,
    `Gol modeli: ${model.join(' ; ')}`,
    ...(market ? [market] : []),
    tableLine(item),
    ...(absences ? [absences] : []),
    `${EVALUATE_LABEL}: ${item.evaluate.map((id) => getCategory(id).label).join(' ; ')}`,
  ].join('\n')
}

function chunkText(args: {
  provider: AiProvider
  dateLabel: string
  blocks: string[]
  index: number
  total: number
  from: number
  to: number
  matchCount: number
}): string {
  const { provider, dateLabel, blocks, index, total, from, to, matchCount } = args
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
    '- Kesinlik iddia etme. Yüzdeler geçmiş maç istatistiklerinden ve oranlardan hesaplanmış olasılık tahminleridir, garanti değildir.',
    '- "veri yok" yazan alanlar için tahmin yürütme.',
    `- "Gol modeli" satırı, maç öncesi xG değerlerinden (yoksa gol ortalamasından) Poisson ile hesaplanan ikinci bir tahmindir. Önerideki hazır yüzde ile model arasında ${MODEL_CONFLICT_LIMIT} puandan fazla fark varsa "Model çelişkisi" yazar; bunu kararında dikkate al.`,
    '- "Piyasa" satırı, bahis oranlarından marj arındırılarak çıkarılan olasılıktır; yalnızca oranı olan kategoriler yazılır. Öneride "Piyasa çelişkisi" yazıyorsa hazır yüzde ile piyasa arasındaki fark büyüktür; bunu kararında dikkate al.',
    `- Önerilerdeki "en az N saha maçı (tahmini)" ifadesi örneklem büyüklüğüdür: ${SAMPLE_HINT}`,
    ...(blocks.some((b) => b.includes('saha maçı (API)')) ? [`- "N saha maçı (API)" ifadesi aynı örneklemin kesin sayısıdır: ${SAMPLE_HINT_EXACT}`] : []),
    `- ${PROMPT_ABSENCES_RULE}`,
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
    AI_PROVIDERS.find((p) => p.id === provider)!.instruction,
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
): PromptChunk[] {
  const total = Math.ceil(items.length / chunkSize)
  return Array.from({ length: total }, (_, i) => {
    const slice = items.slice(i * chunkSize, (i + 1) * chunkSize)
    const from = i * chunkSize + 1
    const to = from + slice.length - 1
    const blocks = slice.map((item, j) => matchBlock(item, from + j))
    const text = chunkText({ provider, dateLabel, blocks, index: i + 1, total, from, to, matchCount: slice.length })
    return { index: i + 1, total, from, to, text }
  })
}
