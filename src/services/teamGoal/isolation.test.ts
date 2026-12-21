import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { defaultThresholds } from '../../config/categories'
import type { Match } from '../../types'
import { collectAiMatches } from '../ai/collect'
import { buildPrompts } from '../ai/prompt'
import { analyzeDay, type DayAnalysis } from '../analysis/engine'
import type { SortMode } from '../analysis/types'
import { AI_VERDICTS, MATCHES, memberInput, PICKS, RESULTS } from '../member/__fixtures__/rawData'
import { buildMemberPayload } from '../member/payload'
import { buildPicksForResult } from '../results/freeze'
import { buildStatsSummary } from '../stats/statsSummary'
import type { TeamGoalInfo } from './info'

// YALITIM: takım golü bilgisi (kartta teamGoalInfoFor, skor kaydında teamGoalInfoAtFreeze) yalnızca admin kartındaki
// bilgi notu ve dondurmadaki ölçüm kaydıdır. Listeye girme, sıralama (yüzdeye göre ve temkinli), yıldız, AI prompt'u,
// istatistik, Story/Instagram görselleri, paylaşım metinleri, üye paketi ve üye sitesi bunu kullanamaz; kullanmaya
// başlarsa bu test kırılır. Kalıp takım listeleri yalıtım testiyle aynıdır (teamLists/isolation.test.ts).

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) && !name.includes('.test.') ? [path] : []
  })

const ISOLATED_DIRS = [
  'src/services/analysis',
  'src/services/stats',
  'src/services/ai',
  'src/services/story',
  'src/services/image',
  'src/services/csv',
  'src/services/results',
  'src/services/rawCompare',
  'src/services/referans',
  'src/services/highlights',
  'src/services/streak',
  'src/services/daily',
  'src/services/league',
  'src/services/member',
  'src/services/memberAdmin',
  'src/services/notes',
  'src/member',
  'src/components/stats',
  'src/components/ai',
  'src/components/member',
]
const ISOLATED_FILES = [
  'src/pages/StatsPage.tsx',
  'src/pages/AiPage.tsx',
  'src/components/StoryButton.tsx',
  'src/components/StoryPanel.tsx',
  'src/components/StoryTextsPanel.tsx',
  'src/components/CaptionBox.tsx',
  'src/components/RawComparePanel.tsx',
  'src/state/useDailyStatus.ts',
]
const TEAM_GOAL_USE = /teamGoal\/|teamGoalInfo|TeamGoal|loadTeamGoalData/
/** Yalnızca dondurma kaydı: skor kaydında bir kez yazar; CSV yeniden yüklenince yazılmış alanı korur */
const WRITERS = ['src/services/csv/uploadService.ts', 'src/services/results/resultService.ts']
/** Test fikstürü: maça kanarya değerli takım golü bilgisi koyar ki üye paketine girmediği denetlensin (sürüm 17, 21 Aralık 2026) */
const CANARY_FIXTURES = ['src/services/member/__fixtures__/rawData.ts']

describe('takım golü bilgisi: hesaplara, dışa çıkan metinlere ve üyeye girmez (kaynak)', () => {
  const targets = [...ISOLATED_DIRS.flatMap(files), ...ISOLATED_FILES]

  it('denetlenen dosyalar gerçekten var', () => {
    expect(targets.length).toBeGreaterThan(150)
    for (const file of [...ISOLATED_FILES, ...WRITERS]) expect(statSync(file).isFile(), file).toBe(true)
  })

  it('takım golünü kullanan yalnızca dondurma kayıt noktaları', () => {
    expect(targets.filter((file) => TEAM_GOAL_USE.test(readFileSync(file, 'utf8'))).sort()).toEqual([...WRITERS, ...CANARY_FIXTURES].sort())
    // Fikstür yalnızca kanaryayı yazar; değeri okuyan kod yok
    expect(new Set(readFileSync(CANARY_FIXTURES[0], 'utf8').match(/teamGoalInfo\w*/g))).toEqual(new Set(['teamGoalInfoAtFreeze']))
    expect(readFileSync(CANARY_FIXTURES[0], 'utf8')).not.toMatch(/teamGoal\/|loadTeamGoalData/)
  })

  it('skor kaydında takım golü, öneriler dondurulduktan SONRA ve yalnızca maç kaydına yazılır', () => {
    const service = readFileSync('src/services/results/resultService.ts', 'utf8')
    const freezeAt = service.indexOf('buildPicksForResult(')
    const infoAt = service.indexOf('teamGoalInfoFor(')
    expect(freezeAt).toBeGreaterThan(-1)
    expect(infoAt).toBeGreaterThan(freezeAt)
    expect(service).toMatch(/matchesRepo\.update\(matchId, \{ teamGoalInfoAtFreeze \}\)/)
    // CSV yüklemesi alanı yalnızca taşır; değerini hesaplamaz.
    expect(readFileSync('src/services/csv/uploadService.ts', 'utf8')).not.toMatch(/teamGoal\/|teamGoalInfoFor|loadTeamGoalData/)
  })

  it('analiz durumu (AppContext) takım golünü analize vermez', () => {
    const lines = readFileSync('src/state/AppContext.tsx', 'utf8').split('\n')
    expect(lines.filter((l) => l.includes('analyzeDay(')).length).toBeGreaterThan(0)
    for (const line of lines.filter((l) => l.includes('analyzeDay(') || l.includes('listedCategoriesByMatch('))) expect(line).not.toMatch(/teamGoal/i)
  })
})

// Ayırt edici değerler: herhangi biri bir çıktıda görünürse sızıntıdır.
const CANARY_INFO: TeamGoalInfo = {
  poolCutoff: '2001-02-03T04:05:06.000Z',
  tablePastedAt: '2001-02-02T07:08:09.000Z',
  home2: { source: 'table', value: 7.77, binLo: 7.71, binHi: 7.79, hits: 4321, n: 9876, baseHits: 5432, baseN: 9875 },
  away2: { source: 'xg', value: 6.66, binLo: 6.61, binHi: 6.69, hits: 1234, n: 8765, baseHits: 2345, baseN: 8764 },
}
const CANARIES = ['2001-02-03', '2001-02-02', '7.77', '6.66', '4321', '9876', '1234', '8765', 'teamGoal']

const withInfo = (matches: Match[]): Match[] => matches.map((m) => ({ ...m, teamGoalInfoAtFreeze: CANARY_INFO }))

/** Analizin karşılaştırılabilir özü: sıra, yüzde, temkinli yüzde, yıldız, güvenilirlik, notlar, piyasa */
const digest = (analysis: DayAnalysis) =>
  Object.fromEntries(
    Object.entries(analysis).map(([id, a]) => [
      id,
      {
        qualified: a.qualifiedCount,
        evaluated: a.evaluatedCount,
        rows: a.predictions.map((p) => [p.match.id, p.percent, p.cautiousPercent, p.stars, p.reliability, p.secondPercent, p.notes, p.market]),
      },
    ]),
  )

describe('takım golü bilgisi: davranış (alan dolu ya da boş, çıktı aynı)', () => {
  const thresholds = defaultThresholds()
  const plain = MATCHES
  const tagged = withInfo(MATCHES)

  it.each<SortMode>(['percent', 'cautious'])('listeye girme, sıralama ve yıldız aynı (%s)', (mode) => {
    const base = digest(analyzeDay(plain, thresholds, mode))
    expect(Object.values(base).some((c) => c.rows.length > 0)).toBe(true)
    expect(digest(analyzeDay(tagged, thresholds, mode))).toEqual(base)
  })

  it('AI prompt metni aynı ve takım golünden iz yok', () => {
    const prompt = (matches: Match[]) =>
      buildPrompts(collectAiMatches(analyzeDay(matches, thresholds, 'percent')), 'chatgpt', '5 Ekim 2026')
        .map((c) => c.text)
        .join('\n')
    const text = prompt(tagged)
    expect(text).toContain('#1 |')
    expect(text).toBe(prompt(plain))
    for (const canary of CANARIES) expect(text).not.toContain(canary)
  })

  it('üye paketi birebir aynı ve takım golünden iz yok', () => {
    const payloadOf = (matches: Match[]) => {
      const input = memberInput()
      return JSON.stringify(buildMemberPayload({ ...input, days: input.days.map((d) => ({ ...d, matches: d.matches.map((m) => (matches === tagged ? { ...m, teamGoalInfoAtFreeze: CANARY_INFO } : m)) })) }))
    }
    const text = payloadOf(tagged)
    expect(text).toBe(payloadOf(plain))
    for (const canary of CANARIES) expect(text).not.toContain(canary)
  })

  it('istatistik özeti aynı', () => {
    const summary = (matches: Match[]) =>
      buildStatsSummary({
        now: new Date('2026-10-10T12:00:00.000Z'),
        today: '2026-10-10',
        scope: { kind: 'all' },
        includeGuide: true,
        picks: PICKS,
        matches,
        verdicts: AI_VERDICTS,
        shared: [],
        results: RESULTS,
        thresholds,
        marketConflictLimit: 25,
      })
    const text = summary(tagged)
    expect(text).toBe(summary(plain))
    for (const canary of CANARIES) expect(text).not.toContain(canary)
  })

  it('dondurulan öneriler aynı (maçta takım golü kaydı olsa da)', () => {
    const result = RESULTS[0]
    const freeze = (matches: Match[]) => {
      const match = matches.find((m) => m.id === result.matchId)!
      return buildPicksForResult({ match, dayMatches: matches.filter((m) => m.date === match.date), thresholds, result, existing: [], now: '2026-10-06T00:00:00.000Z', marketConflictLimit: 25 })
    }
    const picks = freeze(tagged)
    expect(picks.length).toBeGreaterThan(0)
    expect(picks).toEqual(freeze(plain))
    for (const canary of CANARIES) expect(JSON.stringify(picks)).not.toContain(canary)
  })
})
