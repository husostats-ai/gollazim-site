import { theme } from '../../config/theme'
import { drawFooter, footerHeight, type FooterItem } from './storyFooter'
import { drawBackground, drawCard, drawLogoBadge, font, loadImage, loadStoryFonts, renderStoryPng, type Ctx } from './storyGenerator'
import { pickFontSize, SAFE_AREA, wrapText, type Measure } from './storyLayout'

// "ÖNE ÇIKAN VERİLER" sekmesinden seçilen satırların Story görseli (yalnızca admin). Mevcut Story altyapısıyla
// çizilir (1080x1920 tuval, arka plan, logo rozeti, kart, alt blok, gömülü yazı tipi). Satır metinleri sekmeden
// AYNEN gelir; burada hesap yapılmaz. Paylaşılan kaydı oluşturmaz, üye paketine girmez.

export const STAT_STORY_TITLE = 'ÖNE ÇIKAN VERİLER'
/** Alt bloğun sabit metinleri (yasak sözcük taramasında izinli tek iki metin) */
export const STAT_STORY_NOTE = 'Bilgi notudur, tahmin değildir · 18+'
export const STAT_STORY_DISCLAIMER = 'Bu bir istatistik taramasıdır; bahis tavsiyesi değildir ve sonuç garantisi vermez.'
export const STAT_STORY_HANDLE = '@gollazim'

/** Bir görselde en çok maç ve toplam satır; fazlası sonraki görsele geçer */
export const STAT_STORY_MAX_MATCHES = 3
export const STAT_STORY_MAX_LINES = 9

export interface StatStoryMatch {
  id: string
  time?: string
  league?: string
  home: string
  away: string
  /** API'nin verdiği takım görseli adresi; logo ayarı kapalıysa verilmez */
  homeLogo?: string
  awayLogo?: string
  /** Sekmedeki satır metinleri, aynen */
  lines: string[]
}

export interface StatStoryPage {
  matches: StatStoryMatch[]
  /** 1'den başlar */
  page: number
  pages: number
}

const dayMonth = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' })
/** "22 Aralık" */
export const statStoryDayLabel = (date: string): string => dayMonth.format(new Date(`${date}T00:00:00Z`))
/** "ÖNE ÇIKAN VERİLER · 22 Aralık" */
export const statStoryTitle = (date: string): string => `${STAT_STORY_TITLE} · ${statStoryDayLabel(date)}`
/** "gollazim-one-cikan-2026-12-22-1.png" (n: görsel sırası, 1'den) */
export const statStoryFileName = (date: string, n: number): string => `gollazim-one-cikan-${date}-${n}.png`

/**
 * Seçilen maçları görsellere böler: maç sırası korunur; bir görselde en çok STAT_STORY_MAX_MATCHES maç ve
 * STAT_STORY_MAX_LINES satır. fits verilirse (tuvalde ölçülen yükseklik) sığmayan maç da sonraki görsele geçer.
 * Satırı olmayan maç görsele girmez.
 */
export function statStoryPages(
  matches: readonly StatStoryMatch[],
  fits: (matches: StatStoryMatch[]) => boolean = () => true,
  limits: { matches: number; lines: number } = { matches: STAT_STORY_MAX_MATCHES, lines: STAT_STORY_MAX_LINES },
): StatStoryPage[] {
  // Tek maçın satırı sınırı aşarsa (olağan değil: sekmede maç başına en çok 3) maç başlığı tekrar edilerek bölünür.
  const pieces = matches
    .filter((m) => m.lines.length > 0)
    .flatMap((m) => Array.from({ length: Math.ceil(m.lines.length / limits.lines) }, (_, i) => ({ ...m, lines: m.lines.slice(i * limits.lines, (i + 1) * limits.lines) })))
  const groups: StatStoryMatch[][] = []
  let current: StatStoryMatch[] = []
  let lineCount = 0
  for (const m of pieces) {
    const next = [...current, m]
    if (current.length > 0 && (next.length > limits.matches || lineCount + m.lines.length > limits.lines || !fits(next))) {
      groups.push(current)
      current = [m]
      lineCount = m.lines.length
    } else {
      current = next
      lineCount += m.lines.length
    }
  }
  if (current.length > 0) groups.push(current)
  return groups.map((g, i) => ({ matches: g, page: i + 1, pages: groups.length }))
}

/** Sözcük aralarından satıra böler; tek başına sığmayan uzun sözcük harf harf bölünür (hiçbir satır taşmaz). */
export function wrapLines(text: string, width: number, measure: Measure): string[] {
  return wrapText(text, width, measure).flatMap((line) => {
    if (measure(line) <= width) return [line]
    const out: string[] = []
    let cur = ''
    for (const ch of [...line]) {
      if (cur && measure(cur + ch) > width) {
        out.push(cur.trimEnd())
        cur = ch.trimStart()
      } else cur += ch
    }
    if (cur) out.push(cur)
    return out
  })
}

/** Başlık tek satıra sığmazsa " · " ayırıcısından iki satıra bölünür: ["ÖNE ÇIKAN VERİLER", "22 Aralık"] */
export function statStoryTitleLines(title: string, fitsOneLine: boolean): string[] {
  if (fitsOneLine) return [title]
  const at = title.indexOf(' · ')
  return at < 0 ? [title] : [title.slice(0, at), title.slice(at + 3)]
}

// ---------------------------------------------------------------- düzen (ölçü fonksiyonuyla, test edilebilir)

export type MeasureAt = (text: string, weight: number, size: number) => number

const SCALES = [1.25, 1.18, 1.12, 1.06, 1, 0.93, 0.86, 0.8, 0.74, 0.68, 0.64, 0.6, 0.56, 0.5]
/** Tek maçlık görselde yazı ve aralıklar en çok bu kata büyür; çok maçta üst sınır 1 (sıkı düzen aynı) */
export const STAT_STORY_MAX_SCALE = { single: 1.25, multi: 1 } as const
/** Görsel bundan daha çok küçülmek zorunda kalırsa (okunurluk) son maç sonraki görsele geçer; tek maçlık görsel her ölçekte kalır */
export const STAT_STORY_SPLIT_SCALE = 0.6
const BASE = { meta: 30, team: 46, line: 36, pad: 30, cardGap: 26 }
const HEADER_BADGE = { top: 262, size: 150 }
/** Kartların başlayabileceği en üst nokta (logo rozetinin altı) */
export const STAT_STORY_CONTENT_TOP = 440
/** Kartlar ile alt blok arasındaki en az boşluk */
export const STAT_STORY_FOOTER_GAP = 24

interface Sizes {
  meta: number
  team: number
  line: number
  logo: number
  pad: number
  cardGap: number
}

/** Bir veri satırının çizimdeki iki parçası: ana metin ve (varsa) altında küçük, soluk karşılaştırma */
export interface LineLayout {
  main: string[]
  compare: string[]
}

export interface MatchLayout {
  meta: string[]
  home: string[]
  away: string[]
  lines: LineLayout[]
  height: number
}

/**
 * Satır metnini DEĞİŞTİRMEDEN ilk " · " ayracından ikiye böler (yalnızca çizim): "X: … (7/16) · lig ort. %29"
 * → { main: "X: … (7/16)", compare: "lig ort. %29" }. Ayraç yoksa compare null.
 */
export function splitStatLine(text: string): { main: string; compare: string | null } {
  const at = text.indexOf(' · ')
  return at < 0 ? { main: text, compare: null } : { main: text.slice(0, at), compare: text.slice(at + 3) }
}

export interface StatStoryLayout {
  scale: number
  sizes: Sizes
  matches: MatchLayout[]
  /** İlk kartın üst kenarı */
  top: number
  total: number
  /** En küçük ölçekte de alana sığmadıysa false */
  fits: boolean
}

const sizesAt = (s: number): Sizes => ({
  meta: Math.round(BASE.meta * s),
  team: Math.round(BASE.team * s),
  line: Math.round(BASE.line * s),
  logo: Math.round(BASE.team * s * 1.25),
  pad: Math.round(BASE.pad * s),
  cardGap: Math.round(BASE.cardGap * s),
})

const LH = { meta: 1.3, team: 1.2, line: 1.3, compare: 1.3 }
/** Karşılaştırma satırı: ana satırın bu oranında yazı boyutu */
const COMPARE_RATIO = 0.78
const compareSize = (z: Sizes) => Math.round(z.line * COMPARE_RATIO)
const COMPARE_GAP = 2
const RULE_GAP = 18
const LINE_GAP = 12
const BULLET_INDENT = 30

/** Kartın iç ölçüleri */
const inner = (z: Sizes) => ({ left: SAFE_AREA.left + z.pad, width: SAFE_AREA.right - SAFE_AREA.left - 2 * z.pad })
const teamX = (z: Sizes, logos: boolean) => (logos ? z.logo + Math.round(z.pad * 0.6) : 0)
const teamRowHeight = (z: Sizes, lines: number, logos: boolean) => Math.max(logos ? z.logo : 0, Math.round(lines * z.team * LH.team))
/** "16:00 TSİ  ·  England · League Two" */
const metaText = (m: StatStoryMatch): string => [m.time ? `${m.time} TSİ` : '', m.league ?? ''].filter(Boolean).join('  ·  ')

const lineHeightOf = (l: LineLayout, z: Sizes, k: number): number =>
  Math.round(l.main.length * z.line * LH.line) + (l.compare.length > 0 ? Math.round(COMPARE_GAP * k) + Math.round(l.compare.length * compareSize(z) * LH.compare) : 0)

function layoutMatch(m: StatStoryMatch, z: Sizes, logos: boolean, measureAt: MeasureAt): MatchLayout {
  const { width } = inner(z)
  const at = (weight: number, size: number): Measure => (t) => measureAt(t, weight, size)
  const teamWidth = width - teamX(z, logos)
  const meta = metaText(m) ? wrapLines(metaText(m), width, at(600, z.meta)) : []
  const home = wrapLines(m.home, teamWidth, at(800, z.team))
  const away = wrapLines(m.away, teamWidth, at(800, z.team))
  const k = z.pad / BASE.pad
  const lines = m.lines.map((l): LineLayout => {
    const { main, compare } = splitStatLine(l)
    return {
      main: wrapLines(main, width - BULLET_INDENT, at(600, z.line)),
      compare: compare ? wrapLines(compare, width - BULLET_INDENT, at(500, compareSize(z))) : [],
    }
  })
  const metaH = meta.length > 0 ? Math.round(meta.length * z.meta * LH.meta) + Math.round(10 * k) : 0
  const teamsH = teamRowHeight(z, home.length, logos) + Math.round(8 * k) + teamRowHeight(z, away.length, logos)
  const ruleH = 2 * Math.round(RULE_GAP * k) + 2
  const linesH = lines.reduce((sum, l) => sum + lineHeightOf(l, z, k), 0) + Math.round(LINE_GAP * k) * (lines.length - 1)
  return { meta, home, away, lines, height: z.pad * 2 + metaH + teamsH + ruleH + linesH }
}

/** Kartları [top, bottom] aralığına sığan en büyük ölçekte yerleştirir; blok dikeyde ortalanır. */
export function layoutStatStory(matches: readonly StatStoryMatch[], measureAt: MeasureAt, logos: boolean, top: number, bottom: number): StatStoryLayout {
  let last: StatStoryLayout | null = null
  const max = matches.length === 1 ? STAT_STORY_MAX_SCALE.single : STAT_STORY_MAX_SCALE.multi
  for (const scale of SCALES.filter((s) => s <= max)) {
    const sizes = sizesAt(scale)
    const laid = matches.map((m) => layoutMatch(m, sizes, logos, measureAt))
    const total = laid.reduce((sum, m) => sum + m.height, 0) + sizes.cardGap * Math.max(0, laid.length - 1)
    const fits = total <= bottom - top
    last = { scale, sizes, matches: laid, total, fits, top: fits ? top + Math.floor((bottom - top - total) / 2) : top }
    if (fits) return last
  }
  return last!
}

/** Bölme ölçütü: alana sığdı ve okunur ölçekte kaldı */
export const statStoryFits = (layout: StatStoryLayout): boolean => layout.fits && layout.scale >= STAT_STORY_SPLIT_SCALE

// ---------------------------------------------------------------- alt blok

/** Sabit alt blok: bilgi notu + 18+, uyarı, @gollazim. Satırlar sarılır, küçülmez. */
export function statStoryFooter(measureAt: MeasureAt): FooterItem[] {
  const width = SAFE_AREA.right - SAFE_AREA.left
  const text = (t: string, weight: number, sizes: number[], color: string, gapBefore: number): FooterItem => {
    const size = pickFontSize(sizes, (s) => measureAt(t, weight, s) <= width)
    return { kind: 'text', lines: wrapLines(t, width, (x) => measureAt(x, weight, size)), size, weight, color, lineHeight: size + 8, gapBefore }
  }
  return [
    { kind: 'rule', gapBefore: 0 },
    text(STAT_STORY_NOTE, 700, [30, 28], theme.white, 12),
    text(STAT_STORY_DISCLAIMER, 600, [28, 26, 24], theme.white, 4),
    text(STAT_STORY_HANDLE, 800, [36], theme.brand, 6),
  ]
}

// ---------------------------------------------------------------- çizim

const canvasMeasure =
  (ctx: Ctx): MeasureAt =>
  (text, weight, size) => {
    ctx.font = font(weight, size)
    return ctx.measureText(text).width
  }

export type TeamLogos = ReadonlyMap<string, HTMLImageElement | null>

/** Sayfada çizilebilen en az bir takım logosu varsa logo sütunu açılır */
const pageHasLogos = (matches: readonly StatStoryMatch[], logos: TeamLogos): boolean =>
  matches.some((m) => [m.homeLogo, m.awayLogo].some((url) => url && logos.get(url)))

function drawTeamLogo(ctx: Ctx, image: HTMLImageElement, x: number, y: number, size: number) {
  const w = image.naturalWidth || size
  const h = image.naturalHeight || size
  const k = Math.min(size / w, size / h)
  ctx.drawImage(image, x + (size - w * k) / 2, y + (size - h * k) / 2, w * k, h * k)
}

function drawHeader(ctx: Ctx, page: StatStoryPage, date: string, logo: CanvasImageSource | null) {
  const { left, right } = SAFE_AREA
  const measure = canvasMeasure(ctx)
  drawLogoBadge(ctx, logo, left, HEADER_BADGE.top, HEADER_BADGE.size)
  const x = left + HEADER_BADGE.size + 30
  const width = right - x
  const title = statStoryTitle(date)
  const oneSize = pickFontSize([56, 52, 48], (s) => measure(title, 900, s) <= width)
  const lines = statStoryTitleLines(title, measure(title, 900, oneSize) <= width)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  if (lines.length === 1) {
    ctx.font = font(900, oneSize)
    ctx.fillStyle = theme.brand
    ctx.fillText(lines[0], x, HEADER_BADGE.top + 95)
  } else {
    const size = pickFontSize([72, 66, 60, 54, 48, 44], (s) => measure(lines[0], 900, s) <= width)
    ctx.font = font(900, size)
    ctx.fillStyle = theme.brand
    ctx.fillText(lines[0], x, HEADER_BADGE.top + 72)
    ctx.font = font(800, pickFontSize([50, 46, 42], (s) => measure(lines[1], 800, s) <= width))
    ctx.fillStyle = theme.white
    ctx.fillText(lines[1], x, HEADER_BADGE.top + 136)
  }
  ctx.font = font(600, 28)
  if (page.pages > 1) {
    // Bölünmüş görselde sıra numarası rozetin alt hizasında, sağda
    ctx.fillStyle = theme.muted
    ctx.textAlign = 'right'
    ctx.fillText(`${page.page}/${page.pages}`, right, HEADER_BADGE.top + HEADER_BADGE.size - 6)
    ctx.textAlign = 'left'
  }
}

function drawMatch(ctx: Ctx, m: StatStoryMatch, laid: MatchLayout, z: Sizes, top: number, showLogos: boolean, logos: TeamLogos) {
  const k = z.pad / BASE.pad
  drawCard(ctx, top, laid.height, Math.round(28 * k))
  const { left, width } = inner(z)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  let y = top + z.pad
  const textLines = (lines: string[], x: number, size: number, lh: number) => {
    for (const line of lines) {
      ctx.fillText(line, x, Math.round(y + (size * lh) / 2) + 1)
      y += Math.round(size * lh)
    }
  }
  if (laid.meta.length > 0) {
    ctx.font = font(600, z.meta)
    ctx.fillStyle = theme.muted
    textLines(laid.meta, left, z.meta, LH.meta)
    y += Math.round(10 * k)
  }
  const team = (name: string[], url: string | undefined) => {
    const h = teamRowHeight(z, name.length, showLogos)
    const image = url ? logos.get(url) : null
    if (showLogos && image) drawTeamLogo(ctx, image, left, y + (h - z.logo) / 2, z.logo)
    const nameH = Math.round(name.length * z.team * LH.team)
    const rowTop = y
    y += (h - nameH) / 2
    ctx.font = font(800, z.team)
    ctx.fillStyle = theme.white
    textLines(name, left + teamX(z, showLogos), z.team, LH.team)
    y = rowTop + h
  }
  team(laid.home, m.homeLogo)
  y += Math.round(8 * k)
  team(laid.away, m.awayLogo)

  y += Math.round(RULE_GAP * k)
  ctx.fillStyle = theme.navy600
  ctx.fillRect(left, y, width, 2)
  y += 2 + Math.round(RULE_GAP * k)

  laid.lines.forEach((line, i) => {
    if (i > 0) y += Math.round(LINE_GAP * k)
    ctx.beginPath()
    ctx.arc(left + Math.round(7 * k), Math.round(y + (z.line * LH.line) / 2), Math.max(4, Math.round(7 * k)), 0, Math.PI * 2)
    ctx.fillStyle = theme.brand
    ctx.fill()
    ctx.font = font(600, z.line)
    ctx.fillStyle = theme.white
    textLines(line.main, left + BULLET_INDENT, z.line, LH.line)
    if (line.compare.length > 0) {
      y += Math.round(COMPARE_GAP * k)
      ctx.font = font(500, compareSize(z))
      ctx.fillStyle = theme.muted
      textLines(line.compare, left + BULLET_INDENT, compareSize(z), LH.compare)
    }
  })
}

/** 1080x1920 tuvale bir "öne çıkan veriler" görseli çizer; tüm içerik güvenli alanda (250–1670 px) kalır. */
export function drawStatStory(ctx: Ctx, page: StatStoryPage, date: string, logo: CanvasImageSource | null, logos: TeamLogos = new Map()): StatStoryLayout {
  drawBackground(ctx)
  drawHeader(ctx, page, date, logo)
  const measure = canvasMeasure(ctx)
  const footer = statStoryFooter(measure)
  const footerTop = SAFE_AREA.bottom - footerHeight(footer)
  const showLogos = pageHasLogos(page.matches, logos)
  const layout = layoutStatStory(page.matches, measure, showLogos, STAT_STORY_CONTENT_TOP, footerTop - STAT_STORY_FOOTER_GAP)
  let y = layout.top
  page.matches.forEach((m, i) => {
    drawMatch(ctx, m, layout.matches[i], layout.sizes, y, showLogos, logos)
    y += layout.matches[i].height + layout.sizes.cardGap
  })
  drawFooter(ctx, footer, footerTop, SAFE_AREA)
  return layout
}

export interface StatStoryImage {
  blob: Blob
  fileName: string
  page: number
  pages: number
}

/**
 * Seçilen maçlardan görselleri üretir. Takım logoları yalnızca adres verilmişse (ayar açık) ve CORS'a izin
 * veren adresten yüklenebiliyorsa çizilir; yüklenemeyen logo atlanır (tuval kirlenmez, görsel yine üretilir).
 */
export async function createStatStoryImages(matches: readonly StatStoryMatch[], date: string): Promise<StatStoryImage[]> {
  const urls = [...new Set(matches.flatMap((m) => [m.homeLogo, m.awayLogo]).filter((u): u is string => !!u))]
  const [loaded] = await Promise.all([Promise.all(urls.map((u) => loadImage(u, 'anonymous'))), loadStoryFonts()])
  const logos: TeamLogos = new Map(urls.map((u, i) => [u, loaded[i]]))
  const measureCtx = document.createElement('canvas').getContext('2d')
  if (!measureCtx) throw new Error('Tarayıcı görsel oluşturmayı desteklemiyor.')
  const measure = canvasMeasure(measureCtx)
  const footerTop = SAFE_AREA.bottom - footerHeight(statStoryFooter(measure))
  const fits = (ms: StatStoryMatch[]) => statStoryFits(layoutStatStory(ms, measure, pageHasLogos(ms, logos), STAT_STORY_CONTENT_TOP, footerTop - STAT_STORY_FOOTER_GAP))
  const pages = statStoryPages(matches, fits)
  const out: StatStoryImage[] = []
  for (const page of pages) {
    const blob = await renderStoryPng((ctx, logo) => void drawStatStory(ctx, page, date, logo, logos))
    out.push({ blob, fileName: statStoryFileName(date, page.page), page: page.page, pages: page.pages })
  }
  return out
}
