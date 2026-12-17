import { getCategory, type CategoryId } from '../../config/categories'
import { fitLeague } from '../../config/leagueAbbreviations'
import { DEFAULT_STORY_TEXTS, type StoryTexts } from '../../config/storyTexts'
import { theme } from '../../config/theme'
import { CALCULATORS } from '../analysis/calculators'
import { MIXED_PAGE_SIZE, paginateMixed, type MixedCandidate } from '../story/mixed'
import { drawFooter, footerHeight, layoutFooter, type FooterStyle } from './storyFooter'
import {
  drawBackground,
  drawCard,
  drawDot,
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
import { FOOTER_GAP, HEADER, headerModeFor, planRows, SAFE_AREA, type RowPlan } from './storyLayout'

// "Karma görsel": farklı kategorilerden seçilen (maç + kategori) çiftleri tek Story görselinde.
// Kategori görselinin parçalarıyla çizilir (arka plan, logo rozeti, başlık, kart, yüzde + yıldız,
// alt blok ve tek uyarı metni). Kulüp logosu ve oran (odds) yoktur. Her satırda takımlar,
// kategori etiketi, saat ve lig yazar; sıkışık düzende de lig satırı düşmez.

export const MIXED_STORY_TEXT = {
  lead: 'GÜNÜN',
  title: 'KARMA LİSTE',
  tail: 'TARAMASI',
  description: 'Farklı kategorilerden seçilen maçlar',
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
export function mixedStoryPages(selected: MixedCandidate[], dateLabel: string, pageSize: number = MIXED_PAGE_SIZE): MixedStoryData[] {
  const pages = paginateMixed(selected, pageSize)
  return pages.map((rows, i) => ({
    dateLabel,
    rows: rows.map(mixedRow),
    total: selected.length,
    page: i + 1,
    pages: pages.length,
    // Not sayfadaki kategorilere göre seçilir: her görsel tek başına da doğru okunur.
    percentNote: mixedPercentNote(rows.map((c) => c.categoryId)),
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
  // Kategori görselindeki gibi sıra numarası yerine nötr nokta.
  drawDot(ctx, geometry, mid)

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

/** 1080x1920 tuvale karma görseli çizer; tüm içerik güvenli alanda kalır. */
export function drawMixedStory(ctx: Ctx, data: MixedStoryData, logo: CanvasImageSource | null, texts: StoryTexts = DEFAULT_STORY_TEXTS): void {
  drawBackground(ctx)
  const count = data.rows.length
  const mode = headerModeFor(count)
  drawStoryHeader(ctx, logo, mode, {
    lead: MIXED_STORY_TEXT.lead,
    title: MIXED_STORY_TEXT.title,
    tail: MIXED_STORY_TEXT.tail,
    sub: [
      { text: MIXED_STORY_TEXT.description, color: theme.white, weight: 600 },
      { text: countLine(data), color: theme.muted, weight: 600 },
    ],
    note: data.percentNote,
  })

  const footerStyle: FooterStyle = {
    ...storyFooterStyle(count),
    disclaimerSizes: [...STORY_DISCLAIMER_STYLE[mode]],
    disclaimerColor: STORY_DISCLAIMER_STYLE.color,
    disclaimerWeight: STORY_DISCLAIMER_STYLE.weight,
  }
  const footer = layoutFooter(ctx, texts, footerStyle)
  const footerTop = SAFE_AREA.bottom - footerHeight(footer)

  const plan = mixedRowPlan(count, HEADER[mode].noteBottom, footerTop - FOOTER_GAP)
  const geometry = rowGeometry(plan, rightBlockWidth(ctx, plan))
  const team = fitTeamsOnCanvas(ctx, plan, data.rows, geometry.textRight - geometry.textLeft)
  data.rows.forEach((row, i) => drawRow(ctx, row, plan.top + i * (plan.rowHeight + plan.gap), plan, geometry, { size: team.size, split: team.split[i] }))

  drawFooter(ctx, footer, footerTop, footerStyle)
}

export const createMixedStoryPng = (data: MixedStoryData, texts?: StoryTexts): Promise<Blob> => renderStoryPng((ctx, logo) => drawMixedStory(ctx, data, logo, texts))
