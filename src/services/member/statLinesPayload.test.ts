import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEFAULT_MEMBER_TEXTS } from '../../config/memberTexts'
import type { Match } from '../../types'
import { scanForLeaks } from '../memberAdmin/leakScan'
import { draftPublication, summarizePayload, type PublishSources } from '../memberAdmin/publish'
import { statLineInputsOf } from '../statLines/inputs'
import { dayStatLines, MAX_LINES_PER_MATCH } from '../statLines/statLines'
import { withoutStatLines } from './__fixtures__/oldStats'
import {
  DAY,
  dayMatches,
  LEAGUE_SNAPSHOTS,
  LEAGUE_TABLES,
  MARKET_LIMIT,
  MATCHES,
  memberInput,
  PICKS,
  PREVIOUS_DAY,
  PUBLISHED_AT,
  RESULTS,
  SHARED,
  STAT_LINE_EXTRAS,
  STAT_LINE_SUMMARY,
  statLineInputs,
  THRESHOLDS,
} from './__fixtures__/rawData'
import { MEMBER_STAT_LINES_TEXTS } from './labels'
import { buildMemberPayload, MEMBER_PAYLOAD_VERSION, splitMemberStatLine, type MemberPayload } from './payload'
import { assertMemberPayload, MEMBER_STAT_LINES, MemberPayloadError, readMemberPayload } from './schema'

// Öne çıkan veriler (paket sürümü 19; 20'den beri günlük satır sınırı yok): satırlar admin'de hesaplanır, pakete yalnızca listelenen maçların hazır
// metinleri girer (maç sırası numarasıyla). Üye sitesi yalnızca gösterir.

const copy = (p: MemberPayload): MemberPayload => JSON.parse(JSON.stringify(p)) as MemberPayload
const homesOf = (date: string) => dayMatches(date).map((m) => m.home)
/** Günün maçlarının hepsine satır verisi verip, yalnızca `listed` ev sahiplerinin maçlarını pakete (listeye) sokar */
const payloadWith = (listed: readonly string[], linesFor: readonly string[] = homesOf(DAY), statLines = statLineInputs(DAY, linesFor)) => {
  const base = memberInput()
  const day = base.days[0]
  return buildMemberPayload(memberInput({ days: [{ ...day, matches: day.matches.filter((m) => listed.includes(m.home)), results: RESULTS, statLines }] }))
}
const linesOf = (p: MemberPayload, dayIndex = 0) => (p.days[dayIndex].statLines ?? []).reduce((sum, m) => sum + m.lines.length, 0)
const homesWithLines = (p: MemberPayload, dayIndex = 0) => (p.days[dayIndex].statLines ?? []).map((s) => p.days[dayIndex].matches[s.match].home)

describe('öne çıkan veriler: paket (sürüm 19)', () => {
  const payload = buildMemberPayload(memberInput())

  it('sürüm 20; maç başına sınır admin kuralıyla aynı (3)', () => {
    expect(MEMBER_PAYLOAD_VERSION).toBe(20)
    expect(payload.v).toBe(20)
    expect(MEMBER_STAT_LINES.perMatch).toBe(MAX_LINES_PER_MATCH)
    expect(() => assertMemberPayload(JSON.parse(JSON.stringify(payload)))).not.toThrow()
  })

  it('pakete hazır metin girer: "· " öncesi satır, sonrası ayrı karşılaştırma parçası; maç numarası listelenen maçı gösterir', () => {
    const day = payload.days[0]
    expect(day.statLines).toHaveLength(1)
    const [entry] = day.statLines!
    expect(day.matches[entry.match].home).toBe('Kuzey Yıldızı')
    expect(entry.lines).toEqual([
      { text: "Kuzey Yıldızı: attığı golün %41'i ilk 30 dk'da (13/32)", cmp: 'lig ort. %26' },
      { text: "Kuzey Yıldızı: yediği golün %47'si ilk 30 dk'da (14/30)", cmp: 'lig ort. %26' },
      { text: "Güney Spor: attığı golün %47'si ilk 30 dk'da (14/30)", cmp: 'lig ort. %26' },
    ])
    expect(splitMemberStatLine('A: 5 maçtır yenilmiyor')).toEqual({ text: 'A: 5 maçtır yenilmiyor' })
    expect(splitMemberStatLine('A: x · lig ort. %26')).toEqual({ text: 'A: x', cmp: 'lig ort. %26' })
  })

  it('YALNIZCA LİSTELENEN MAÇLAR: listede olmayan maçın satırı pakete girmez', () => {
    const p = payloadWith(['Doğu Gençlik', 'Ova Belediyespor'])
    expect(p.days[0].matches.map((m) => m.home).sort()).toEqual(['Doğu Gençlik', 'Ova Belediyespor'])
    expect(homesWithLines(p).sort()).toEqual(['Doğu Gençlik', 'Ova Belediyespor'])
    const lines = JSON.stringify(p.days[0].statLines)
    for (const home of ['Kuzey Yıldızı', 'İç Anadolu FK', 'Yayla Gençlerbirliği']) expect(lines).not.toContain(home)
  })

  it('GÜNLÜK SINIR YOK: listelenen bütün maçların satırları girer (maç başına en çok 3), admin\'in sınırsız görünümüyle aynı', () => {
    const all = payloadWith(homesOf(DAY))
    expect(linesOf(all)).toBe(15)
    expect(all.days[0].statLines!.every((s) => s.lines.length === 3)).toBe(true)
    expect(homesWithLines(all)).toEqual(['Kuzey Yıldızı', 'Doğu Gençlik', 'İç Anadolu FK', 'Ova Belediyespor', 'Yayla Gençlerbirliği'])
    const admin = dayStatLines(statLineInputs(DAY, homesOf(DAY)), Infinity).matches.flatMap((m) => m.lines.map((l) => l.text))
    expect(all.days[0].statLines!.flatMap((s) => s.lines.map((l) => (l.cmp ? `${l.text} · ${l.cmp}` : l.text)))).toEqual(admin)
    expect(() => assertMemberPayload(JSON.parse(JSON.stringify(all)))).not.toThrow()
    // Listede olmayan maç yine girmez.
    expect(linesOf(payloadWith(homesOf(DAY).filter((h) => h !== 'Kuzey Yıldızı')))).toBe(12)
  })

  it('SÜRÜM 19 KURALI AYNEN: 12 satırlık sürüm 19 paket açılır, 12\'den çok satır reddedilir (eski üye sitesi yeni paketi bu yüzden açamaz)', () => {
    const v19 = copy(payloadWith(homesOf(DAY).filter((h) => h !== 'Kuzey Yıldızı')))
    ;(v19 as { v: number }).v = 19
    expect(linesOf(v19)).toBe(MEMBER_STAT_LINES.perDayV19)
    expect(readMemberPayload(copy(v19)).days[0].statLines).toEqual(v19.days[0].statLines)
    const many = copy(payloadWith(homesOf(DAY)))
    ;(many as { v: number }).v = 19
    expect(() => readMemberPayload(many)).toThrow('günde en çok 12 satır olabilir')
  })

  it('ANAHTAR KAPALI: günlerde statLines anahtarı hiç yok; paket geçerli', () => {
    const off = buildMemberPayload(memberInput({ statLines: false }))
    for (const d of off.days) expect('statLines' in d).toBe(false)
    expect(JSON.stringify(off)).not.toContain('statLines')
    expect(() => assertMemberPayload(JSON.parse(JSON.stringify(off)))).not.toThrow()
  })

  it('BOŞ GÜN: kriteri sağlayan satır yoksa anahtar boş liste (sekme boş metinle görünür)', () => {
    // Satır verisi, lig tablosu ve lig özeti yok: hiçbir tür kriteri sağlamaz.
    const p = payloadWith(homesOf(DAY), [], statLineInputsOf(dayMatches(DAY), [], [], null, [], []))
    expect(p.days[0].statLines).toEqual([])
    expect(() => assertMemberPayload(JSON.parse(JSON.stringify(p)))).not.toThrow()
    expect(MEMBER_STAT_LINES_TEXTS.emptyToday).toBe('Bugün için kriteri sağlayan veri yok.')
  })

  it('ESKİ PAKET: sürüm 18 (anahtarsız) açılır; sürüm 18 pakette anahtar reddedilir; sürüm 21 desteklenmez', () => {
    const v18 = copy(payload)
    ;(v18 as { v: number }).v = 18
    expect(() => assertMemberPayload(v18)).toThrow('izinli olmayan alan: statLines')
    withoutStatLines(v18)
    expect(() => assertMemberPayload(v18)).not.toThrow()
    expect(readMemberPayload(JSON.parse(JSON.stringify(v18))).days.every((d) => d.statLines === undefined)).toBe(true)
    const future = copy(payload)
    ;(future as { v: number }).v = 21
    expect(() => assertMemberPayload(future)).toThrow('desteklenmeyen paket sürümü')
  })

  it('şema: bozuk öne çıkan veriler reddedilir', () => {
    const base = payloadWith(homesOf(DAY))
    const rejects = (change: (p: MemberPayload) => void) => {
      const p = copy(base)
      change(p)
      return expect(() => assertMemberPayload(p))
    }
    const sl = (p: MemberPayload) => p.days[0].statLines!
    rejects((p) => void ((sl(p)[0] as unknown as Record<string, unknown>).extra = 1)).toThrow(MemberPayloadError)
    rejects((p) => void ((sl(p)[0].lines[0] as unknown as Record<string, unknown>).source = 'x')).toThrow(MemberPayloadError)
    rejects((p) => void (sl(p)[1].match = sl(p)[0].match)).toThrow(MemberPayloadError)
    rejects((p) => void (sl(p)[0].match = p.days[0].matches.length)).toThrow(MemberPayloadError)
    rejects((p) => void (sl(p)[0].match = 0.5)).toThrow(MemberPayloadError)
    rejects((p) => void (sl(p)[0].lines = [])).toThrow(MemberPayloadError)
    rejects((p) => void sl(p)[0].lines.push({ text: 'dördüncü satır' })).toThrow(MemberPayloadError)
    rejects((p) => void sl(p).push({ match: p.days[0].matches.length - 1, lines: [{ text: 'aynı maç ikinci kez' }] })).toThrow(MemberPayloadError)
    rejects((p) => void (sl(p)[0].lines[0].text = '')).toThrow(MemberPayloadError)
    rejects((p) => void (sl(p)[0].lines[0].text = 'x'.repeat(MEMBER_STAT_LINES.text + 1))).toThrow(MemberPayloadError)
    rejects((p) => void (sl(p)[0].lines[0].cmp = 'x'.repeat(MEMBER_STAT_LINES.cmp + 1))).toThrow(MemberPayloadError)
    rejects((p) => void (sl(p)[0].lines[0].text = 7 as unknown as string)).toThrow(MemberPayloadError)
    rejects((p) => void ((p.days[0] as unknown as Record<string, unknown>).statLines = {})).toThrow(MemberPayloadError)
  })

  it('SIZINTI TARAMASI: satırlı paket temiz; ham alan, kaynak adı ve bağlantı satıra girerse yakalanır', () => {
    const raw = [...dayMatches(DAY), ...dayMatches(PREVIOUS_DAY)]
    expect(scanForLeaks(payload, raw).problems).toEqual([])
    const full = payloadWith(homesOf(DAY))
    expect(scanForLeaks(full, dayMatches(DAY)).problems).toEqual([])
    const leaked = (text: string) => {
      const p = copy(full)
      p.days[0].statLines![0].lines[0].text = text
      return scanForLeaks(p, dayMatches(DAY)).problems
    }
    expect(leaked('footystats verisine göre')).not.toEqual([])
    expect(leaked('bkz. https://ornek.test')).not.toEqual([])
    // Takım verisindeki ham değerler (v2 alanları, takım golü bilgisi) ve lig özeti dosyasının alanları pakette yok.
    const text = JSON.stringify(full)
    for (const key of ['teamExtras', 'first30', 'stats', 'summary', 'metrics', 'p10', 'p90', 'teamGoalInfoAtFreeze', 'computedOn']) expect(text).not.toContain(`"${key}"`)
  })

  it('yasak sözcük yok: üye sekmesi metinleri ve bileşen (sabit uyarı metni hariç)', () => {
    const banned = /tahmin|öneri|banko|oynanabilir|güçlü|favori|avantaj|value|\boran|odds|kupon|bahis|footystats|kaynak|https?:|\bapi\b/i
    const { disclaimer, ...rest } = MEMBER_STAT_LINES_TEXTS
    expect(disclaimer).toBe('Bilgi notudur, tahmin değildir. Bu bir istatistik taramasıdır; bahis tavsiyesi değildir ve sonuç garantisi vermez. 18+')
    for (const value of Object.values(rest)) expect(value.toLocaleLowerCase('tr')).not.toMatch(banned)
    // Bileşenin kendi metinleri (yorumlar dahil): metinler labels.ts'ten gelir.
    expect(readFileSync('src/member/MemberStatLines.tsx', 'utf8').toLocaleLowerCase('tr')).not.toMatch(banned)
    // Paketteki satırlar da (fikstür ve bütün maçları listeli gün).
    for (const p of [payload, payloadWith(homesOf(DAY))])
      for (const d of p.days) for (const s of d.statLines ?? []) for (const line of s.lines) expect(`${line.text} ${line.cmp ?? ''}`.toLocaleLowerCase('tr')).not.toMatch(banned)
  })
})

describe('öne çıkan veriler: yayın ("Üyeye öne çıkan veriler gönder")', () => {
  // Kuzey Yıldızı maçına satır verisi; lig özeti admin ayarından (dosya yüklemesi) gelir.
  const matches: Match[] = MATCHES.map((m) => (m.home === 'Kuzey Yıldızı' ? { ...m, teamExtras: { ...m.teamExtras!, home: { ...m.teamExtras!.home, first30: STAT_LINE_EXTRAS.home.first30 } } } : m))
  const sources = (on: boolean | undefined, summary = STAT_LINE_SUMMARY): PublishSources => ({
    listMatchesByDate: async (date) => matches.filter((m) => m.date === date),
    listResultsByMatchIds: async (ids) => RESULTS.filter((r) => ids.includes(r.matchId)),
    listPicks: async () => PICKS,
    listShared: async () => SHARED,
    listHighlightsByDate: async () => [],
    markHighlightsPublished: async () => undefined,
    listAiVerdictsByDate: async () => [],
    recordAiShares: async () => undefined,
    listStreakSteps: async () => [],
    listMatchesByIds: async (ids) => matches.filter((m) => ids.includes(m.id)),
    markStreakPublished: async () => undefined,
    listLeagueTables: async () => LEAGUE_TABLES,
    listLeagueSnapshots: async () => LEAGUE_SNAPSHOTS,
    listAliases: async () => [],
    getThresholds: async () => THRESHOLDS,
    getMarketConflictLimit: async () => MARKET_LIMIT,
    listMatchNotes: async () => [],
    ...(on !== undefined && { statLinesToMembers: () => on }),
    getLeagueSummary: async () => summary,
  })
  const draft = (on: boolean | undefined, summary = STAT_LINE_SUMMARY) => draftPublication(sources(on, summary), { day: DAY, n: 1, publishedAt: PUBLISHED_AT, texts: DEFAULT_MEMBER_TEXTS })

  it('açıkken listelenen maçların satırları girer; özet sayıyı gösterir; sızıntı taraması temiz', async () => {
    const d = await draft(true)
    const day = d.payload.days[0]
    expect(day.statLines!.map((s) => day.matches[s.match].home)).toContain('Kuzey Yıldızı')
    expect(summarizePayload(d.payload).days[0].statLines).toBe(linesOf(d.payload))
    expect(linesOf(d.payload)).toBeGreaterThan(0)
    expect(scanForLeaks(d.payload, d.rawMatches).problems).toEqual([])
  })

  it('kapalıyken (ya da ayar yokken) hiçbir günde anahtar yok; özet sayısı null', async () => {
    for (const on of [false, undefined]) {
      const d = await draft(on)
      expect(JSON.stringify(d.payload)).not.toContain('statLines')
      expect(summarizePayload(d.payload).days.every((x) => x.statLines === null)).toBe(true)
    }
  })

  it('lig özeti yoksa açıkken de gün boş liste (yalnızca lig ortalaması gerektirmeyen satırlar girer)', async () => {
    const d = await draft(true, null as unknown as typeof STAT_LINE_SUMMARY)
    for (const day of d.payload.days) for (const s of day.statLines ?? []) for (const line of s.lines) expect(line.cmp).toBeUndefined()
  })
})
