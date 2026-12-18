import { getCategory, type CategoryId } from '../../config/categories'
import { fitLeague } from '../../config/leagueAbbreviations'
import { DEFAULT_STORY_TEXTS, type StoryTexts } from '../../config/storyTexts'
import { theme } from '../../config/theme'
import { CALCULATORS } from '../analysis/calculators'
import { MIXED_PAGE_SIZE, paginateMixed, type MixedCandidate, type MixedIntro } from '../story/mixed'
import { MIXED_STORY_X } from '../../config/mixedStoryTexts'
import { drawFooter, FOOTER_LABELS, footerHeight, INLINE_GAP, layoutFooter, type FooterItem, type FooterStyle } from './storyFooter'
import {
  drawBackground,
  drawCard,
  drawStars,
  drawStoryHeader,
  drawTeams,
  fitTeamsOnCanvas,
  font,
  renderStoryPng,
  rowGeometry,
  storyFooterStyle,
  STORY_DISCLAIMER_STYLE,
  STORY_MODEL_NOTE,
  STORY_PERCENT_NOTE,
  STORY_TIMEZONE_NOTE,
  type Ctx,
  type RowGeometry,
} from './storyGenerator'
import { ellipsize, HEADER, headerModeFor, pickFontSize, planRows, SAFE_AREA, wrapText, type HeaderMode, type RowPlan } from './storyLayout'

// "Karma görsel": farklı kategorilerden seçilen (maç + kategori) çiftleri tek Story görselinde.
// Kategori görselinin parçalarıyla çizilir (arka plan, logo rozeti, başlık, kart, yüzde + yıldız,
// alt blok ve tek uyarı metni). Kulüp logosu ve oran (odds) yoktur. Her satırda takımlar,
// kategori etiketi, saat ve lig yazar; sıkışık düzende de lig satırı düşmez.

export const MIXED_STORY_TEXT = {
  lead: 'GÜNÜN',
  title: 'KARMA LİSTE',
  tail: 'TARAMASI',
} as const

/** Yüzdelerin bir kısmı geçmiş sıklık, bir kısmı hesaplanan tahmin olduğunda */
export const MIXED_PERCENT_NOTE = 'Yüzde = geçmiş verilere dayanır; olasılık ya da kesinlik göstermez'

export interface MixedStoryRow {
  home: string
  away: string
  time?: string
  league?: string
  categoryLabel: string
  percent: number
  stars: number
}

export interface MixedStoryData {
  dateLabel: string
  rows: MixedStoryRow[]
  /** Bütün sayfalardaki satır sayısı */
  total: number
  page: number
  pages: number
  percentNote: string
  /** Giriş metinleri (başlık ve listelenen maç sayısı); yalnızca ilk sayfada vardır */
  intro: MixedIntro | null
}

/** Görseldeki kategorilerin yüzde türüne göre not: hepsi sıklıksa sıklık, hepsi tahminse tahmin, karışıksa ortak not */
export function mixedPercentNote(categoryIds: CategoryId[]): string {
  const kinds = new Set(categoryIds.map((id) => CALCULATORS[id].basis.startsWith('CSV:')))
  if (kinds.size !== 1) return MIXED_PERCENT_NOTE
  return kinds.has(true) ? STORY_PERCENT_NOTE : STORY_MODEL_NOTE
}

export const mixedRow = (c: MixedCandidate): MixedStoryRow => ({
  home: c.prediction.match.home,
  away: c.prediction.match.away,
  time: c.prediction.match.time,
  league: c.prediction.match.league,
  categoryLabel: getCategory(c.categoryId).label,
  percent: c.prediction.percent,
  stars: c.prediction.stars,
})

/** Seçimi görsellere böler (sayfa başına en fazla MIXED_PAGE_SIZE satır); seçim yoksa görsel yoktur */
export function mixedStoryPages(selected: MixedCandidate[], dateLabel: string, intro: MixedIntro | null = null, pageSize: number = MIXED_PAGE_SIZE): MixedStoryData[] {
  const pages = paginateMixed(selected, pageSize)
  return pages.map((rows, i) => ({
    dateLabel,
    rows: rows.map(mixedRow),
    total: selected.length,
    page: i + 1,
    pages: pages.length,
    // Not sayfadaki kategorilere göre seçilir: her görsel tek başına da doğru okunur.
    percentNote: mixedPercentNote(rows.map((c) => c.categoryId)),
    // Başlık ve sayı satırı yalnızca ilk görselde; uyarı (18+) her görselin alt bloğundadır.
    intro: i === 0 ? intro : null,
  }))
}

/** "gollazim-karma-2026-10-08.png"; bölünmüş görselde "-1", "-2" ekiyle */
export const mixedStoryFileName = (data: Pick<MixedStoryData, 'page' | 'pages'>, date: string): string =>
  `gollazim-karma-${date}${data.pages > 1 ? `-${data.page}` : ''}.png`

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/**
 * Kart planı: kategori görselinin planı; ancak kart sıkışık düzene düşecek kadar küçükse de
 * takımların altında "kategori · saat · lig" satırı kalır (yazılar küçülür).
 */
export function mixedRowPlan(count: number, top: number, bottom: number): RowPlan {
  const base = planRows(count, top, bottom)
  // Az satırda dev yüzde, kategori · saat · lig satırının yerini almasın.
  if (base.mode === 'full') return { ...base, metaSize: Math.min(base.metaSize, 30), percentSize: Math.min(base.percentSize, 100) }
  const h = base.rowHeight
  return {
    ...base,
    mode: 'full',
    teamSize: clamp(Math.round(h * 0.3), 24, 34),
    teamMinSize: 22,
    metaSize: clamp(Math.round(h * 0.21), 20, 24),
    percentSize: clamp(Math.round(h * 0.42), 40, 60),
  }
}

const starRadius = (plan: RowPlan): number => clamp(Math.round(plan.rowHeight * 0.075), 8, 18)
const starsWidth = (radius: number): number => radius * 2 + 4 * radius * 2.3

function rightBlockWidth(ctx: Ctx, plan: RowPlan): number {
  ctx.font = font(900, plan.percentSize)
  return Math.max(ctx.measureText('%100').width, starsWidth(starRadius(plan)))
}

const META_SEPARATOR = '  ·  '

/** En küçük meta yazı boyutu; bunda da sığmayan lig adı kısaltılır */
const META_MIN_SIZE = 20

/**
 * Takımların altındaki satır: turuncu kategori etiketi, ardından soluk "saat · lig". Satır, lig adı
 * kısaltılmadan sığana kadar küçülür (en az META_MIN_SIZE); orada da sığmazsa lig kısaltılır.
 */
function drawMeta(ctx: Ctx, row: MixedStoryRow, plan: RowPlan, x: number, width: number, y: number) {
  const measure = (text: string) => ctx.measureText(text).width
  const time = row.time ? `${META_SEPARATOR}${row.time}` : ''
  const layoutAt = (size: number) => {
    ctx.font = font(700, size)
    const labelWidth = measure(row.categoryLabel)
    ctx.font = font(500, size)
    const rest = width - labelWidth - measure(time) - measure(META_SEPARATOR)
    const league = row.league && rest > 0 ? fitLeague(row.league, rest, measure) : ''
    const whole = !row.league || league === fitLeague(row.league, Number.POSITIVE_INFINITY, measure)
    return { size, labelWidth, league, whole }
  }
  let chosen = layoutAt(plan.metaSize)
  for (let size = plan.metaSize - 2; !chosen.whole && size >= META_MIN_SIZE; size -= 2) chosen = layoutAt(size)

  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = font(700, chosen.size)
  ctx.fillStyle = theme.brand
  ctx.fillText(row.categoryLabel, x, y)
  ctx.font = font(500, chosen.size)
  ctx.fillStyle = theme.muted
  ctx.fillText(time + (chosen.league ? `${META_SEPARATOR}${chosen.league}` : ''), x + chosen.labelWidth, y)
}

function drawRow(ctx: Ctx, row: MixedStoryRow, top: number, plan: RowPlan, geometry: RowGeometry, team: { size: number; split: boolean }) {
  const h = plan.rowHeight
  const mid = top + h / 2
  drawCard(ctx, top, h, Math.min(32, Math.round(h * 0.17)))

  // Sağ blok: yüzde ve altında yıldızlar (kategori görseliyle aynı)
  const radius = starRadius(plan)
  const digits = plan.percentSize * 0.73
  const blockTop = mid - (digits + 12 + radius * 2) / 2
  ctx.textAlign = 'right'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = theme.brand
  ctx.font = font(900, plan.percentSize)
  ctx.fillText(`%${row.percent}`, geometry.rightX, Math.round(blockTop + digits))
  drawStars(ctx, geometry.rightX, Math.round(blockTop + digits + 12 + radius), radius, row.stars)

  const width = geometry.textRight - geometry.textLeft
  const metaMid = drawTeams(ctx, row, team.split, team.size, plan, geometry.textLeft, width, mid)
  drawMeta(ctx, row, plan, geometry.textLeft, width, metaMid)
}

const countLine = (data: MixedStoryData): string =>
  [data.dateLabel, `${data.total} maç`, STORY_TIMEZONE_NOTE, ...(data.pages > 1 ? [`${data.page}/${data.pages}`] : [])].join('  •  ')

/** Başlık bloğunun (rozetin altındaki) satır türleri: yazı boyutları büyükten küçüğe ve satır aralığı */
const INTRO_LINES = {
  large: {
    headline: { sizes: [36, 34, 32, 30], lineHeight: 44, weight: 700 },
    listed: { sizes: [30, 28, 26, 24], lineHeight: 40, weight: 600 },
    date: { sizes: [28, 26, 24], lineHeight: 38, weight: 600 },
    note: { sizes: [24, 22, 21], lineHeight: 32, weight: 500 },
    /** Son satırın taban çizgisi ile ilk kartın arası */
    bottomPad: 26,
  },
  compact: {
    headline: { sizes: [30, 28, 26, 24], lineHeight: 38, weight: 700 },
    listed: { sizes: [26, 24, 22], lineHeight: 34, weight: 600 },
    date: { sizes: [24, 22, 21], lineHeight: 32, weight: 600 },
    note: { sizes: [22, 21, 20], lineHeight: 28, weight: 500 },
    bottomPad: 20,
  },
} as const

export type IntroKind = 'headline' | 'listed' | 'date' | 'note'

export interface IntroLine {
  kind: IntroKind
  text: string
  size: number
  baseline: number
}

const INTRO_COLORS: Record<IntroKind, string> = { headline: theme.white, listed: theme.brand, date: theme.muted, note: theme.muted }

/**
 * Rozetin altındaki satırların yerleşimi. Her satır tam genişliğe sığana kadar küçülür; başlık en
 * küçük boyutta da sığmıyorsa iki satıra bölünür. Kartların başlayacağı yeri de döner.
 */
export function layoutIntro(ctx: Ctx, mode: HeaderMode, data: MixedStoryData): { lines: IntroLine[]; bottom: number } {
  return layoutIntroItems(ctx, mode, [
    ...(data.intro?.headline ? [{ kind: 'headline' as const, text: data.intro.headline }] : []),
    ...(data.intro?.listed ? [{ kind: 'listed' as const, text: data.intro.listed }] : []),
    { kind: 'date', text: countLine(data) },
    { kind: 'note', text: data.percentNote },
  ])
}

/** layoutIntro'nun satır listesiyle çalışan hâli (karma sonuç görseli de kullanır) */
export function layoutIntroItems(ctx: Ctx, mode: HeaderMode, items: { kind: IntroKind; text: string }[]): { lines: IntroLine[]; bottom: number } {
  const spec = INTRO_LINES[mode]
  const width = SAFE_AREA.right - SAFE_AREA.left
  const lines: IntroLine[] = []
  let baseline: number = HEADER[mode].sub[0].baseline
  items.forEach((item, i) => {
    const line = spec[item.kind]
    const widthAt = (text: string, size: number) => {
      ctx.font = font(line.weight, size)
      return ctx.measureText(text).width
    }
    const size = pickFontSize([...line.sizes], (s) => widthAt(item.text, s) <= width)
    const parts =
      item.kind === 'headline' && widthAt(item.text, size) > width ? wrapText(item.text, width, (t) => widthAt(t, size)) : [item.text]
    if (i > 0) baseline += line.lineHeight
    parts.forEach((text, j) => {
      if (j > 0) baseline += line.lineHeight
      lines.push({ kind: item.kind, text, size, baseline })
    })
  })
  return { lines, bottom: baseline + spec.bottomPad }
}

export function drawIntro(ctx: Ctx, lines: IntroLine[]) {
  const width = SAFE_AREA.right - SAFE_AREA.left
  const measure = (text: string) => ctx.measureText(text).width
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  for (const line of lines) {
    ctx.font = font(INTRO_LINES.large[line.kind].weight, line.size)
    ctx.fillStyle = INTRO_COLORS[line.kind]
    ctx.fillText(ellipsize(line.text, width, measure), SAFE_AREA.left, line.baseline)
  }
}

/** 1080x1920 tuvale karma görseli çizer; tüm içerik güvenli alanda kalır. */
export function drawMixedStory(ctx: Ctx, data: MixedStoryData, logo: CanvasImageSource | null, texts: StoryTexts = DEFAULT_STORY_TEXTS): void {
  drawBackground(ctx)
  const count = data.rows.length
  const mode = headerModeFor(count)
  // Rozet ve üç satırlık başlık ortak çizimden; altındaki satırlar (giriş metinleri, tarih, not) burada.
  drawStoryHeader(ctx, logo, mode, { lead: MIXED_STORY_TEXT.lead, title: MIXED_STORY_TEXT.title, tail: MIXED_STORY_TEXT.tail, sub: [] })
  const intro = layoutIntro(ctx, mode, data)
  drawIntro(ctx, intro.lines)

  const footerStyle = mixedFooterStyle(count, mode)
  const footer = withXLink(ctx, layoutFooter(ctx, texts, footerStyle), footerStyle)
  // Alt blok, Instagram arayüzünün alttaki şeridine girmesin diye MIXED_FOOTER_BOTTOM'da biter.
  const footerTop = MIXED_FOOTER_BOTTOM - footerHeight(footer)

  const plan = mixedRowPlan(count, intro.bottom, footerTop - MIXED_FOOTER_GAP)
  // Satırın solunda işaret yoktur: metin kartın iç boşluğundan başlar.
  const base = rowGeometry(plan, rightBlockWidth(ctx, plan))
  const geometry: RowGeometry = { ...base, textLeft: SAFE_AREA.left + ROW_TEXT_INSET }
  const team = fitTeamsOnCanvas(ctx, plan, data.rows, geometry.textRight - geometry.textLeft)
  data.rows.forEach((row, i) => drawRow(ctx, row, plan.top + i * (plan.rowHeight + plan.gap), plan, geometry, { size: team.size, split: team.split[i] }))

  drawFooter(ctx, footer, footerTop, footerStyle)
  drawLinkSeparators(ctx, footer, footerTop, footerStyle)
}

/**
 * Alt bloğun (uyarı ve 18+ dahil) bittiği en alt y. Instagram story'nin alt şeridi daha yukarıdan
 * başladığı için ortak güvenli alanın (SAFE_AREA.bottom = 1670) üstündedir.
 */
export const MIXED_FOOTER_BOTTOM = 1580
/** Son kart ile alt blok arası (kategori görselinde 22) */
export const MIXED_FOOTER_GAP = 16
/** Kartın sol kenarından metne kadar iç boşluk (sol işaret olmadığı için) */
export const ROW_TEXT_INSET = 30
/** Satır içi bağlantılar arasındaki boşluk (drawFooter'daki) ve ortasındaki ayırıcı */
const LINK_GAP = INLINE_GAP
const LINK_SEPARATOR = '·'

/** Kategori görselinin alt blok ölçüleri; bağlantı satırları biraz daha sık */
export function mixedFooterStyle(count: number, mode: HeaderMode): FooterStyle {
  return {
    ...storyFooterStyle(count),
    linkLineHeight: mode === 'large' ? 46 : 38,
    disclaimerSizes: [...STORY_DISCLAIMER_STYLE[mode]],
    disclaimerColor: STORY_DISCLAIMER_STYLE.color,
    disclaimerWeight: STORY_DISCLAIMER_STYLE.weight,
  }
}

const linkWidth = (ctx: Ctx, link: { label: string; value: string }, size: number): number => {
  ctx.font = font(800, size)
  const label = ctx.measureText(`${link.label} `).width
  ctx.font = font(600, size)
  return label + ctx.measureText(link.value).width
}

/**
 * X hesabını Instagram satırına ekler: "Instagram: @gollazim · X: @footveri". Satıra sığmazsa yazı
 * küçülür; Instagram bağlantısı boşsa X kendi satırında, bağlantıların sonunda yer alır.
 */
export function withXLink(ctx: Ctx, items: FooterItem[], style: FooterStyle): FooterItem[] {
  const x = { label: MIXED_STORY_X.label, value: MIXED_STORY_X.value }
  const width = style.right - style.left
  const index = items.findIndex((item) => item.kind === 'link' && item.label === FOOTER_LABELS.instagram)
  if (index >= 0) {
    const insta = items[index] as Extract<FooterItem, { kind: 'link' }>
    const size = pickFontSize(style.linkSizes, (s) => linkWidth(ctx, insta, s) + LINK_GAP + linkWidth(ctx, x, s) <= width)
    const links = [{ label: insta.label, value: insta.value }, x]
    return items.map((item, i) => (i === index ? { kind: 'links', links, size, lineHeight: insta.lineHeight, gapBefore: insta.gapBefore } : item))
  }
  const last = items.map((item) => item.kind).lastIndexOf('link')
  const size = pickFontSize(style.linkSizes, (s) => linkWidth(ctx, x, s) <= width)
  const link: FooterItem = { kind: 'link', ...x, size, lineHeight: style.linkLineHeight, gapBefore: 0 }
  // Bağlantı yoksa X satırı uyarının (son öğe) önüne girer.
  const at = last >= 0 ? last + 1 : items.length - 1
  return [...items.slice(0, at), link, ...items.slice(at)]
}

/**
 * drawFooter satır içi bağlantıları sabit boşlukla yan yana yazar; aradaki "·" ayırıcıyı burada çizer.
 * Konum drawFooter'ın satır hesabıyla aynıdır (satır üstü + satır yüksekliği − kuyruk payı).
 */
export function drawLinkSeparators(ctx: Ctx, items: FooterItem[], top: number, style: FooterStyle) {
  let y = top
  for (const item of items) {
    y += item.gapBefore
    if (item.kind === 'links') {
      const baseline = y + item.lineHeight - Math.round(item.size * 0.28) - 4
      let x = style.left
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      for (const link of item.links.slice(0, -1)) {
        x += linkWidth(ctx, link, item.size)
        ctx.font = font(800, item.size)
        ctx.fillStyle = theme.muted
        ctx.fillText(LINK_SEPARATOR, x + LINK_GAP / 2, baseline)
        x += LINK_GAP
      }
    }
    y += item.kind === 'rule' ? 2 : item.kind === 'text' ? item.lines.length * item.lineHeight : item.lineHeight
  }
}

export const createMixedStoryPng = (data: MixedStoryData, texts?: StoryTexts): Promise<Blob> => renderStoryPng((ctx, logo) => drawMixedStory(ctx, data, logo, texts))
