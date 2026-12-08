import { getCategory, type CategoryId } from '../../config/categories'
import { DEFAULT_STORY_TEXTS, type StoryTexts } from '../../config/storyTexts'
import { theme } from '../../config/theme'
import { wholePercent } from '../stats/dailySummary'
import type { Bucket, Tally } from '../stats/statsEngine'
import type { StatsScope } from '../story/shared'
import { DAILY_TEXT } from './dailyStory'
import { drawFooter, footerHeight, layoutFooter, type FooterStyle } from './storyFooter'
import { drawBackground, drawLogoBadge, font, renderStoryPng, roundRect, type Ctx } from './storyGenerator'
import { ellipsize, pickFontSize } from './storyLayout'

// "Dünün özeti" kartının Instagram Story görseli (yalnız admin). Kartta seçili gün ve
// Tümü / Paylaşılan ölçüsü neyse onu çizer; hesap kartla aynıdır (buildStats).
// Çizim, diğer Story görselleriyle aynı altyapıyı kullanır (arka plan, rozet, alt blok, PNG).

/**
 * Instagram arayüzünün kapattığı alanların dışı: üstte ~250 px (profil / ilerleme çubuğu),
 * altta ~340 px (yanıt alanı) ve sağ kenarda düğmeler için geniş pay.
 */
export const YESTERDAY_SAFE_AREA = { top: 250, bottom: 1580, left: 72, right: 960 } as const

export const YESTERDAY_LAYOUT = {
  badge: { top: 258, size: 132 },
  /** Rozetin sağındaki üç satır (taban çizgileri) */
  header: { textGap: 28, titleBaseline: 322, dateBaseline: 370, scopeBaseline: 408 },
  overall: { top: 436, height: 150 },
  table: { headTop: 604, headHeight: 40 },
  rows: { maxHeight: 92, minHeight: 40 },
  /** Satırlar bu yüksekliğin altına inecekse alt bloktaki açıklama notu yazılmaz (yer açılır) */
  noteMinRowHeight: 56,
  footerGap: 22,
  pad: 26,
} as const

export const YESTERDAY_TEXT = {
  title: { yesterday: 'DÜNÜN SONUÇLARI', other: 'GÜNÜN SONUÇLARI' },
  overallLabel: 'TÜM KATEGORİLER',
  decided: 'sonuçlanan',
  rate: 'Oran',
  done: 'gerçekleşti',
  notDone: 'gerçekleşmedi',
  columns: { category: 'KATEGORİ', done: 'GERÇEKLEŞTİ', notDone: 'GERÇEKLEŞMEDİ', rate: 'ORAN' },
} as const

export interface YesterdayStoryRow {
  categoryId: CategoryId
  label: string
  won: number
  lost: number
  decided: number
  /** Oran sütunu: tek maçlık satırda yüzde yerine "1/1" ya da "0/1" */
  rateText: string
}

export interface YesterdayStoryData {
  /** Görselde yazan gün: "7 Aralık 2026" */
  dateLabel: string
  /** Gün dün mü (başlık "DÜNÜN SONUÇLARI"), yoksa daha eski bir gün mü ("GÜNÜN SONUÇLARI") */
  isYesterday: boolean
  scope: StatsScope
  overall: Tally
  rows: YesterdayStoryRow[]
}

/** Oran hücresi: sonuçlanan tek maçta yüzde gösterilmez ("1/1"); çok maçta "%67" */
export const rateCell = (t: Pick<Tally, 'won' | 'decided'>): string =>
  t.decided === 1 ? `${t.won}/1` : `%${Math.round((t.won / t.decided) * 100)}`

/**
 * Kart tablosundaki kategori kovalarından görsel satırları: kayıt defteri sırası korunur,
 * sonuçlanmış (gerçekleşti / gerçekleşmedi) kaydı olmayan satır (N = 0) yazılmaz.
 */
export const yesterdayStoryRows = (byCategory: Bucket<CategoryId>[]): YesterdayStoryRow[] =>
  byCategory
    .filter((b) => b.tally.decided > 0)
    .map(({ key, tally: t }) => ({
      categoryId: key,
      label: getCategory(key).label,
      won: t.won,
      lost: t.lost,
      decided: t.decided,
      rateText: rateCell(t),
    }))

/** Birler basamağına göre iyelik eki: 1'i, 2'si, 3'ü, 6'sı, 9'u */
const UNIT_SUFFIX = ['', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u']
/** Onlar basamağına göre (birler 0 iken): 10'u, 20'si, 30'u, 40'ı, 50'si, 60'ı, 70'i, 80'i, 90'ı */
const TEN_SUFFIX = ['', 'u', 'si', 'u', 'ı', 'si', 'ı', 'i', 'i', 'ı']

/** Sayının okunuşuna uyan iyelik eki: "15'i", "6'sı", "40'ı", "100'ü", "0'ı" */
export function possessive(n: number): string {
  if (n === 0) return "0'ı"
  const suffix = n % 10 !== 0 ? UNIT_SUFFIX[n % 10] : n % 100 !== 0 ? TEN_SUFFIX[(n / 10) % 10] : n % 1000 !== 0 ? 'ü' : 'i'
  return `${n}'${suffix}`
}

/** "15'i gerçekleşti · 6'sı gerçekleşmedi" */
export const overallLine = (t: Pick<Tally, 'won' | 'lost'>): string =>
  `${possessive(t.won)} ${YESTERDAY_TEXT.done} · ${possessive(t.lost)} ${YESTERDAY_TEXT.notDone}`

/** Genel oran (küçük yazılır); tek sonuçlanan kayıtta yüzde gösterilmez */
export const overallRateText = (t: Tally): string | null => {
  const percent = wholePercent(t)
  return percent === null || t.decided === 1 ? null : `${YESTERDAY_TEXT.rate} %${percent}`
}

/** Satırların sayfalara bölünmesi ve satır yüksekliği */
export interface YesterdayPagePlan {
  /** Her sayfadaki satır sayısı */
  pages: number[]
  rowHeight: number
  gap: number
}

/** Satır arası boşluk: uzun satırda ferah, kısa satırda dar (boşluk, o boşlukla sığan satır yüksekliğine göre seçilir) */
const GAPS: { gap: number; minRow: number }[] = [
  { gap: 10, minRow: 64 },
  { gap: 6, minRow: 48 },
  { gap: 4, minRow: 0 },
]

/**
 * Satırları [top, bottom] aralığına yerleştirir: önce hepsi tek görsele sığdırılır (satır kısalır);
 * en kısa satırla da sığmıyorsa satırlar sayfalara eşit dağıtılır (ikinci görsel).
 */
export function planYesterdayPages(count: number, available: number): YesterdayPagePlan {
  const { maxHeight, minHeight } = YESTERDAY_LAYOUT.rows
  const smallestGap = GAPS[GAPS.length - 1].gap
  const capacity = Math.max(1, Math.floor((available + smallestGap) / (minHeight + smallestGap)))
  const pageCount = Math.max(1, Math.ceil(count / capacity))
  const perPage = Math.max(1, Math.ceil(count / pageCount))
  const pages = Array.from({ length: pageCount }, (_, i) => Math.min(perPage, count - i * perPage)).filter((p) => p > 0)
  const fit = (gap: number) => Math.min(maxHeight, Math.floor((available - gap * (perPage - 1)) / perPage))
  const { gap } = GAPS.find((g) => fit(g.gap) >= g.minRow)!
  return { pages: pages.length > 0 ? pages : [0], rowHeight: Math.max(minHeight, fit(gap)), gap }
}

/** Görseldeki bağlantı: "https://" yazılmaz (t.me/gollazimanaliz) */
const displayLink = (link: string): string => link.trim().replace(/^https?:\/\//i, '')

const footerStyle = (withNote: boolean): FooterStyle => ({
  left: YESTERDAY_SAFE_AREA.left,
  right: YESTERDAY_SAFE_AREA.right,
  note: withNote ? DAILY_TEXT.note : undefined,
  linkSizes: [30, 28, 26, 24],
  linkLineHeight: 44,
  disclaimerSizes: [26, 24, 22],
  disclaimerColor: theme.white,
  disclaimerWeight: 600,
  inlineLinks: true,
})

const footerTexts = (texts: StoryTexts): StoryTexts => ({ ...texts, telegram: displayLink(texts.telegram) })

/** Tablo satırlarının yerleşebileceği dikey alan (alt blok ölçüldükten sonra) */
function rowsArea(ctx: Ctx, texts: StoryTexts, withNote: boolean) {
  const style = footerStyle(withNote)
  const footer = layoutFooter(ctx, footerTexts(texts), style)
  const footerTop = YESTERDAY_SAFE_AREA.bottom - footerHeight(footer)
  const top = YESTERDAY_LAYOUT.table.headTop + YESTERDAY_LAYOUT.table.headHeight + 6
  return { footer, footerTop, style, top, bottom: footerTop - YESTERDAY_LAYOUT.footerGap }
}

/**
 * Yerleşim: önce alt bloktaki notla denenir; satırlar notla birlikte rahat sığmıyorsa
 * (çok kategori) not düşer ve satırlar kısalır. Sayfa planı da buna göre çıkar.
 */
function layout(ctx: Ctx, count: number, texts: StoryTexts) {
  const withNote = rowsArea(ctx, texts, true)
  const noted = planYesterdayPages(count, withNote.bottom - withNote.top)
  if (noted.pages.length === 1 && noted.rowHeight >= YESTERDAY_LAYOUT.noteMinRowHeight) return { area: withNote, plan: noted }
  const area = rowsArea(ctx, texts, false)
  return { area, plan: planYesterdayPages(count, area.bottom - area.top) }
}

/** Sütunların sağ kenarları ve kategori adının kullanabileceği genişlik */
function columns(ctx: Ctx) {
  const { left, right } = YESTERDAY_SAFE_AREA
  const { pad } = YESTERDAY_LAYOUT
  ctx.font = font(800, 18)
  const head = (text: string) => ctx.measureText(text).width
  const colGap = 22
  const rate = right - pad
  const rateWidth = Math.max(head(YESTERDAY_TEXT.columns.rate), 104)
  const notDone = rate - rateWidth - colGap
  const notDoneWidth = head(YESTERDAY_TEXT.columns.notDone)
  const done = notDone - notDoneWidth - colGap
  const doneWidth = head(YESTERDAY_TEXT.columns.done)
  const labelLeft = left + pad
  const labelRight = done - doneWidth - colGap
  return { rate, notDone, done, labelLeft, labelRight, notDoneWidth, doneWidth }
}

function drawPanel(ctx: Ctx, top: number, height: number, radius: number) {
  const { left, right } = YESTERDAY_SAFE_AREA
  roundRect(ctx, left, top, right - left, height, radius)
  ctx.fillStyle = theme.navy700
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = theme.navy600
  ctx.stroke()
}

function drawHeader(ctx: Ctx, data: YesterdayStoryData, logo: CanvasImageSource | null, page: number, pageCount: number) {
  const { left, right } = YESTERDAY_SAFE_AREA
  const { badge, header } = YESTERDAY_LAYOUT
  drawLogoBadge(ctx, logo, left, badge.top, badge.size)
  const x = left + badge.size + header.textGap
  const width = right - x
  const fit = (text: string, weight: number, sizes: number[]) => {
    ctx.font = font(weight, pickFontSize(sizes, (s) => ((ctx.font = font(weight, s)), ctx.measureText(text).width <= width)))
  }
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'

  const title = data.isYesterday ? YESTERDAY_TEXT.title.yesterday : YESTERDAY_TEXT.title.other
  ctx.fillStyle = theme.brand
  fit(title, 900, [66, 62, 58, 54, 50, 46])
  ctx.fillText(title, x, header.titleBaseline)

  ctx.fillStyle = theme.white
  fit(data.dateLabel, 800, [40, 38, 36, 34, 32])
  ctx.fillText(data.dateLabel, x, header.dateBaseline)

  const scope = DAILY_TEXT.subtitle[data.scope] + (pageCount > 1 ? `  •  ${page + 1}/${pageCount}` : '')
  ctx.fillStyle = theme.muted
  fit(scope, 600, [30, 28, 26, 24])
  ctx.fillText(scope, x, header.scopeBaseline)
}

/** Üstteki genel özet: sayılar birincil, oran küçük */
function drawOverall(ctx: Ctx, overall: Tally) {
  const { left, right } = YESTERDAY_SAFE_AREA
  const { top, height } = YESTERDAY_LAYOUT.overall
  const pad = 34
  drawPanel(ctx, top, height, 30)

  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.fillStyle = theme.muted
  ctx.font = font(800, 24)
  ctx.fillText(`${YESTERDAY_TEXT.overallLabel}  ·  ${overall.decided} ${YESTERDAY_TEXT.decided}`, left + pad, top + 50)

  const rate = overallRateText(overall)
  if (rate) {
    ctx.textAlign = 'right'
    ctx.font = font(700, 26)
    ctx.fillText(rate, right - pad, top + 50)
    ctx.textAlign = 'left'
  }

  // "15'i gerçekleşti · 6'sı gerçekleşmedi": sayılar turuncu, sözcükler beyaz
  const parts: { text: string; color: string }[] = [
    { text: possessive(overall.won), color: theme.brand },
    { text: ` ${YESTERDAY_TEXT.done}`, color: theme.white },
    { text: '  ·  ', color: theme.muted },
    { text: possessive(overall.lost), color: theme.brand },
    { text: ` ${YESTERDAY_TEXT.notDone}`, color: theme.white },
  ]
  const width = right - left - 2 * pad
  const size = pickFontSize([54, 50, 46, 42, 38, 34, 30], (s) => {
    ctx.font = font(800, s)
    return parts.reduce((sum, p) => sum + ctx.measureText(p.text).width, 0) <= width
  })
  ctx.font = font(800, size)
  let x = left + pad
  for (const part of parts) {
    ctx.fillStyle = part.color
    ctx.fillText(part.text, x, top + 116)
    x += ctx.measureText(part.text).width
  }
}

function drawTableHead(ctx: Ctx, col: ReturnType<typeof columns>) {
  const { headTop, headHeight } = YESTERDAY_LAYOUT.table
  const y = headTop + headHeight / 2
  ctx.textBaseline = 'middle'
  ctx.fillStyle = theme.muted
  ctx.font = font(800, 18)
  ctx.textAlign = 'left'
  ctx.fillText(YESTERDAY_TEXT.columns.category, col.labelLeft, y)
  ctx.textAlign = 'right'
  ctx.fillText(YESTERDAY_TEXT.columns.done, col.done, y)
  ctx.fillText(YESTERDAY_TEXT.columns.notDone, col.notDone, y)
  ctx.fillText(YESTERDAY_TEXT.columns.rate, col.rate, y)
}

/** Kategori adı: tek satıra sığmazsa önce küçülür, sonra "&" işaretinden ikiye bölünür, en son kırpılır */
function drawLabel(ctx: Ctx, label: string, x: number, width: number, mid: number, rowHeight: number) {
  const measure = (text: string) => ctx.measureText(text).width
  const max = Math.min(36, Math.round(rowHeight * 0.5))
  const sizes = [max, max - 2, max - 4, max - 6, max - 8].filter((s) => s >= 18)
  const fits = (text: string, s: number) => ((ctx.font = font(800, s)), measure(text) <= width)
  ctx.fillStyle = theme.white
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const single = sizes.find((s) => fits(label, s))
  if (single !== undefined) {
    ctx.font = font(800, single)
    ctx.fillText(label, x, mid + 1)
    return
  }
  const [first, second] = label.split(' & ')
  if (second) {
    const lines = [first, `& ${second}`]
    const size = [30, 28, 26, 24, 22, 20].find((s) => 2 * s * 1.12 + 8 <= rowHeight && lines.every((l) => fits(l, s)))
    if (size !== undefined) {
      ctx.font = font(800, size)
      const leading = size * 1.12
      lines.forEach((line, i) => ctx.fillText(line, x, Math.round(mid - leading / 2 + i * leading) + 1))
      return
    }
  }
  const smallest = sizes[sizes.length - 1] ?? 18
  ctx.font = font(800, smallest)
  ctx.fillText(ellipsize(label, width, measure), x, mid + 1)
}

function drawRow(ctx: Ctx, row: YesterdayStoryRow, top: number, height: number, col: ReturnType<typeof columns>) {
  const mid = top + height / 2
  drawPanel(ctx, top, height, Math.min(22, Math.round(height * 0.26)))
  drawLabel(ctx, row.label, col.labelLeft, col.labelRight - col.labelLeft, mid, height)

  const size = Math.min(40, Math.round(height * 0.54))
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.font = font(800, size)
  ctx.fillStyle = theme.white
  ctx.fillText(String(row.won), col.done - col.doneWidth / 2 + ctx.measureText(String(row.won)).width / 2, mid + 1)
  ctx.fillStyle = theme.white
  ctx.fillText(String(row.lost), col.notDone - col.notDoneWidth / 2 + ctx.measureText(String(row.lost)).width / 2, mid + 1)
  // Tek maçlık satırda yüzde yok: "1/1" soluk yazılır ki yüzdelerle karışmasın.
  ctx.fillStyle = row.decided === 1 ? theme.muted : theme.brand
  ctx.font = font(900, size)
  ctx.fillText(row.rateText, col.rate, mid + 1)
}

/** Görselin sayfa planı (kaç görsel, satır yüksekliği); çizimden önce bilinmesi gerekir */
export function yesterdayStoryPlan(ctx: Ctx, data: YesterdayStoryData, texts: StoryTexts = DEFAULT_STORY_TEXTS): YesterdayPagePlan {
  return layout(ctx, data.rows.length, texts).plan
}

/**
 * 1080x1920 tuvale "Dünün sonuçları" görselinin bir sayfasını çizer: üst blok, genel özet,
 * kategori tablosu ve alt blok. Tüm içerik YESTERDAY_SAFE_AREA içinde kalır.
 */
export function drawYesterdayStory(
  ctx: Ctx,
  data: YesterdayStoryData,
  logo: CanvasImageSource | null,
  texts: StoryTexts = DEFAULT_STORY_TEXTS,
  page = 0,
): void {
  const { plan, area } = layout(ctx, data.rows.length, texts)
  const start = plan.pages.slice(0, page).reduce((sum, n) => sum + n, 0)
  const rows = data.rows.slice(start, start + (plan.pages[page] ?? 0))

  drawBackground(ctx)
  drawHeader(ctx, data, logo, page, plan.pages.length)
  drawOverall(ctx, data.overall)
  const col = columns(ctx)
  drawTableHead(ctx, col)
  rows.forEach((row, i) => drawRow(ctx, row, area.top + i * (plan.rowHeight + plan.gap), plan.rowHeight, col))
  drawFooter(ctx, area.footer, area.footerTop, area.style)
}

export const yesterdayStoryFileName = (date: string, page: number, pageCount: number): string =>
  `gollazim-dunun-sonuclari-${date}${pageCount > 1 ? `-${page + 1}` : ''}.png`

/** Görsel(ler)i PNG olarak üretir: satırlar tek görsele sığmıyorsa birden fazla */
export async function createYesterdayStoryPngs(data: YesterdayStoryData, texts?: StoryTexts): Promise<Blob[]> {
  let pageCount = 1
  const first = await renderStoryPng((ctx, logo) => {
    pageCount = yesterdayStoryPlan(ctx, data, texts).pages.length
    drawYesterdayStory(ctx, data, logo, texts, 0)
  })
  const rest: Blob[] = []
  for (let page = 1; page < pageCount; page++) rest.push(await renderStoryPng((ctx, logo) => drawYesterdayStory(ctx, data, logo, texts, page)))
  return [first, ...rest]
}
