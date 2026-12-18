import { getCategory } from '../../config/categories'
import { MIXED_RESULT_LABELS, MIXED_RESULT_TEXTS } from '../../config/mixedStoryTexts'
import { DEFAULT_STORY_TEXTS, type StoryTexts } from '../../config/storyTexts'
import { theme } from '../../config/theme'
import type { ResultStatus } from '../stats/categoryResult'
import { MIXED_PAGE_SIZE, shortDayLabel } from '../story/mixed'
import { paginateResults, type MixedResultCandidate, type MixedResultIntro } from '../story/mixedResult'
import {
  drawIntro,
  drawLinkSeparators,
  layoutIntroItems,
  MIXED_FOOTER_BOTTOM,
  MIXED_FOOTER_GAP,
  mixedFooterStyle,
  mixedRowPlan,
  ROW_TEXT_INSET,
  withXLink,
  type IntroKind,
} from './mixedStory'
import { drawMark } from './resultStory'
import { drawFooter, footerHeight, layoutFooter } from './storyFooter'
import { drawBackground, drawCard, drawStoryHeader, drawTeams, fitTeamsOnCanvas, font, renderStoryPng, rowGeometry, STORY_TIMEZONE_NOTE, type Ctx, type RowGeometry } from './storyGenerator'
import { ellipsize, headerModeFor, SAFE_AREA, type RowPlan } from './storyLayout'

// "Karma sonuç görseli": bir günün seçilen paylaşılan (maç + kategori) çiftlerinin sonuçları.
// Karma görselin parçalarıyla çizilir (arka plan, rozet, üç satırlık başlık, giriş satırları, kart,
// Instagram · X satırı (Telegram yok) ve tek uyarı metni; alt blok y = 1580'de biter). Kulüp logosu yoktur.
// Her satırda takımlar, altında "kategori · saat · durum", sağda skor ve sonuç işareti.
// Paylaşım kaydı oluşturmaz ve değiştirmez.

export interface MixedResultStoryRow {
  home: string
  away: string
  time?: string
  categoryLabel: string
  status: ResultStatus
  score: string | null
  detail: string
}

export interface MixedResultStoryData {
  /** "17 Aralık 2026" */
  dateLabel: string
  /** Başlığın ilk satırı: "17 ARALIK" */
  lead: string
  rows: MixedResultStoryRow[]
  /** Bütün sayfalardaki satır sayısı */
  total: number
  page: number
  pages: number
  /** Başlık ve sayaç satırları; yalnızca ilk sayfada vardır */
  intro: MixedResultIntro | null
}

export const mixedResultRow = (c: MixedResultCandidate): MixedResultStoryRow => ({
  home: c.home,
  away: c.away,
  time: c.time,
  categoryLabel: getCategory(c.categoryId).label,
  status: c.status,
  score: c.score,
  detail: c.detail,
})

/** Seçimi görsellere böler (sayfa başına en fazla MIXED_PAGE_SIZE satır); seçim yoksa görsel yoktur */
export function mixedResultStoryPages(
  selected: MixedResultCandidate[],
  date: string,
  dateLabel: string,
  intro: MixedResultIntro | null,
  pageSize: number = MIXED_PAGE_SIZE,
): MixedResultStoryData[] {
  const pages = paginateResults(selected, pageSize)
  return pages.map((rows, i) => ({
    dateLabel,
    lead: shortDayLabel(date).toLocaleUpperCase('tr'),
    rows: rows.map(mixedResultRow),
    total: selected.length,
    page: i + 1,
    pages: pages.length,
    intro: i === 0 ? intro : null,
  }))
}

/** "gollazim-karma-sonuc-2026-12-17.png"; bölünmüş görselde "-1", "-2" ekiyle */
export const mixedResultFileName = (data: Pick<MixedResultStoryData, 'page' | 'pages'>, date: string): string =>
  `gollazim-karma-sonuc-${date}${data.pages > 1 ? `-${data.page}` : ''}.png`

const countLine = (data: MixedResultStoryData): string =>
  [data.dateLabel, `${data.total} analiz`, STORY_TIMEZONE_NOTE, ...(data.pages > 1 ? [`${data.page}/${data.pages}`] : [])].join('  •  ')

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const markRadius = (plan: RowPlan): number => clamp(Math.round(plan.rowHeight * 0.16), 18, 32)
const scoreSize = (plan: RowPlan): number => Math.round(plan.percentSize * 0.72)
const MARK_GAP = 20
const scoreText = (row: MixedResultStoryRow): string => row.score ?? '—'

function rightBlockWidth(ctx: Ctx, plan: RowPlan, rows: MixedResultStoryRow[]): number {
  ctx.font = font(900, scoreSize(plan))
  const score = Math.max(ctx.measureText('0-0').width, ...rows.map((r) => ctx.measureText(scoreText(r)).width))
  return score + MARK_GAP + markRadius(plan) * 2
}

const STATUS_TEXT_COLOR: Record<ResultStatus, string> = { won: theme.win, lost: theme.loss, void: theme.muted, pending: theme.muted }
const META_SEPARATOR = '  ·  '
const META_MIN_SIZE = 20

/** Durum metni: "Gerçekleşti  ·  Korner 11" */
export const statusLine = (row: Pick<MixedResultStoryRow, 'status' | 'detail'>): string =>
  [MIXED_RESULT_LABELS[row.status], row.detail].filter(Boolean).join(META_SEPARATOR)

/** Takımların altındaki satır: turuncu kategori, soluk saat, renkli durum. Sığmazsa küçülür, en sonda kırpılır. */
function drawMeta(ctx: Ctx, row: MixedResultStoryRow, plan: RowPlan, x: number, width: number, y: number) {
  const measure = (text: string) => ctx.measureText(text).width
  const time = row.time ? `${META_SEPARATOR}${row.time}` : ''
  const status = `${META_SEPARATOR}${statusLine(row)}`
  const widthAt = (size: number) => {
    ctx.font = font(700, size)
    const label = measure(row.categoryLabel) + measure(status)
    ctx.font = font(500, size)
    return label + measure(time)
  }
  let size = plan.metaSize
  while (size > META_MIN_SIZE && widthAt(size) > width) size -= 2

  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  let cursor = x
  const put = (text: string, weight: number, color: string) => {
    ctx.font = font(weight, size)
    ctx.fillStyle = color
    const fitted = ellipsize(text, Math.max(0, x + width - cursor), measure)
    if (fitted) ctx.fillText(fitted, cursor, y)
    cursor += measure(fitted)
  }
  put(row.categoryLabel, 700, theme.brand)
  if (time) put(time, 500, theme.muted)
  put(status, 700, STATUS_TEXT_COLOR[row.status])
}

function drawRow(ctx: Ctx, row: MixedResultStoryRow, top: number, plan: RowPlan, geometry: RowGeometry, team: { size: number; split: boolean }) {
  const h = plan.rowHeight
  const mid = top + h / 2
  drawCard(ctx, top, h, Math.min(32, Math.round(h * 0.17)))

  // Sağ blok: skor ve en sağda sonuç işareti
  const r = markRadius(plan)
  drawMark(ctx, row.status, geometry.rightX - r, mid, r)
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = row.score ? theme.white : theme.muted
  ctx.font = font(900, scoreSize(plan))
  ctx.fillText(scoreText(row), geometry.rightX - r * 2 - MARK_GAP, mid + 2)

  const width = geometry.textRight - geometry.textLeft
  const metaMid = drawTeams(ctx, row, team.split, team.size, plan, geometry.textLeft, width, mid)
  drawMeta(ctx, row, plan, geometry.textLeft, width, metaMid)
}

/** Rozetin altındaki satırlar: başlık, sayaçlar (turuncu), bekleyen sayısı, tarih satırı */
export function introItems(data: MixedResultStoryData): { kind: IntroKind; text: string }[] {
  return [
    ...(data.intro?.headline ? [{ kind: 'headline' as const, text: data.intro.headline }] : []),
    ...(data.intro ? [{ kind: 'listed' as const, text: data.intro.summary }] : []),
    { kind: 'date', text: countLine(data) },
    ...(data.intro?.pending ? [{ kind: 'note' as const, text: data.intro.pending }] : []),
  ]
}

/** 1080x1920 tuvale karma sonuç görselini çizer; içerik güvenli alanda kalır, alt blok 1580'de biter. */
export function drawMixedResultStory(ctx: Ctx, data: MixedResultStoryData, logo: CanvasImageSource | null, texts: StoryTexts = DEFAULT_STORY_TEXTS): void {
  drawBackground(ctx)
  const count = data.rows.length
  const mode = headerModeFor(count)
  drawStoryHeader(ctx, logo, mode, { lead: data.lead, title: MIXED_RESULT_TEXTS.title, tail: MIXED_RESULT_TEXTS.tail, sub: [] })
  const intro = layoutIntroItems(ctx, mode, introItems(data))
  drawIntro(ctx, intro.lines)

  const footerStyle = mixedFooterStyle(count, mode)
  // Sonuç görselinde Telegram satırı yoktur: yalnızca "Instagram: @gollazim · X: @footveri" ve uyarı.
  const footer = withXLink(ctx, layoutFooter(ctx, { instagram: texts.instagram, telegram: '' }, footerStyle), footerStyle)
  const footerTop = MIXED_FOOTER_BOTTOM - footerHeight(footer)

  const plan = mixedRowPlan(count, intro.bottom, footerTop - MIXED_FOOTER_GAP)
  const base = rowGeometry(plan, rightBlockWidth(ctx, plan, data.rows))
  const geometry: RowGeometry = { ...base, textLeft: SAFE_AREA.left + ROW_TEXT_INSET }
  const team = fitTeamsOnCanvas(ctx, plan, data.rows, geometry.textRight - geometry.textLeft)
  data.rows.forEach((row, i) => drawRow(ctx, row, plan.top + i * (plan.rowHeight + plan.gap), plan, geometry, { size: team.size, split: team.split[i] }))

  drawFooter(ctx, footer, footerTop, footerStyle)
  drawLinkSeparators(ctx, footer, footerTop, footerStyle)
}

export const createMixedResultStoryPng = (data: MixedResultStoryData, texts?: StoryTexts): Promise<Blob> =>
  renderStoryPng((ctx, logo) => drawMixedResultStory(ctx, data, logo, texts))
