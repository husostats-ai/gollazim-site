import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Match } from '../../types'
import { DAY, dayMatches, memberInput, TEAM_CANARIES, TEAM_EXTRAS, TEAM_LISTS, TEAM_LOGO } from '../member/__fixtures__/rawData'
import { buildMemberPayload, type MemberPayload } from '../member/payload'
import { assertMemberPayload, MEMBER_KEYS, readMemberPayload } from '../member/schema'
import { scanForLeaks } from '../memberAdmin/leakScan'
import { MEMBER_H2H, MEMBER_LOGO_URL, memberTeamOf } from './memberTeam'

// Üye paketinin takım bölümü (sürüm 17): admin tarafı izinli alan listesiyle kurar, üye tarafı bilinmeyen alanı yok
// sayar, yayın anı sızıntı taraması yalnızca logo alanındaki tek kalıba izin verir.

const kuzeyMatch = (): Match => dayMatches(DAY).find((m) => m.home === 'Kuzey Yıldızı')!
const teamOf = (match: Match = kuzeyMatch(), logos = true) => memberTeamOf(match, dayMatches(DAY), TEAM_LISTS, [], { logos })
const payload = (): MemberPayload => buildMemberPayload(memberInput())
const kuzey = (p: MemberPayload) => p.days[0].matches.find((m) => m.home === 'Kuzey Yıldızı')!
const withExtras = (extras: Partial<NonNullable<Match['teamExtras']>>): Match => ({ ...kuzeyMatch(), teamExtras: { ...TEAM_EXTRAS, ...extras } })

describe('takım bölümü: admin tarafı (izinli alanlar)', () => {
  it('yalnızca izinli alanlar; değerler admin kartındakilerle aynı', () => {
    const team = teamOf()
    expect(Object.keys(team).sort()).toEqual(['asOf', 'away', 'h2h', 'home'])
    expect(team.home).toEqual({
      logo: TEAM_LOGO.home,
      over25: { hits: 6, played: 9, percent: 67 },
      cleanSheet: { hits: 4, played: 9, percent: 44 },
      first30For: { goals: 4, total: 12, percent: 33 },
      first30Against: { goals: 2, total: 9, percent: 22 },
      scorers: [
        { name: 'Oyuncu Bir', goals: 7, apps: 9 },
        { name: 'Oyuncu İki', goals: 4, apps: 8 },
      ],
      // Sürüm 18: yalnızca ad ve asist sayısı (maç sayısı girmez)
      assists: [
        { name: 'Oyuncu İki', assists: 5 },
        { name: 'Asistçi Dört Uzun Soyadlı', assists: 3 },
      ],
      absent: [{ name: 'Oyuncu Üç', last: '2026-09-14' }],
    })
    expect(team.away!.absent).toEqual([{ name: 'Tarihsiz Oyuncu', last: null }])
    expect(team.h2h).toEqual({ n: 5, homeWins: 2, draws: 1, awayWins: 2, from: 2021, to: 2025 })
    expect(team.asOf).toBe('2026-10-05')
  })

  it('pakete GİRMEYENLER: şut, takım golü bilgisi, v2 alanları, H2H gol/2.5/KG, oyuncu dakikası ve tarihleri', () => {
    const p = payload()
    const text = JSON.stringify(p)
    // Kısa değerler (ör. 4) her pakette geçer: yalnızca ayırt edici kanaryalar aranır (H2H 2.5 sayısı alan adıyla aşağıda)
    for (const [name, value] of Object.entries(TEAM_CANARIES)) if (String(value).length >= 3) expect(text, name).not.toContain(String(value))
    // Takım bölümündeki BÜTÜN anahtarlar izinli listeden (alt nesneler dahil)
    const keys = new Set<string>()
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk)
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) (keys.add(k), walk(x))
    }
    for (const m of p.days.flatMap((d) => d.matches)) walk(m.team)
    expect([...keys].sort()).toEqual(['absent', 'apps', 'asOf', 'assists', 'away', 'cleanSheet', 'draws', 'first30Against', 'first30For', 'from', 'goals', 'h2h', 'hits', 'home', 'homeWins', 'awayWins', 'last', 'logo', 'n', 'name', 'over25', 'percent', 'played', 'scorers', 'to', 'total'].sort())
    const team = JSON.stringify(kuzey(p).team)
    expect(team).not.toMatch(/T\d\d:\d\d/)
  })

  it('logo şalteri kapalıysa logo adresi hiç yok; kalıba uymayan adres de yazılmaz', () => {
    expect(teamOf(kuzeyMatch(), false).home!.logo).toBeUndefined()
    expect(JSON.stringify(buildMemberPayload(memberInput({ teamLogos: false })))).not.toContain('http')
    for (const logo of ['http://cdn.footystats.org/img/teams/a.png', 'https://cdn.footystats.org/img/teams/a.png?x=1', 'https://example.com/img/teams/a.png', 'https://cdn.footystats.org/img/players/a.png', 'https://cdn.footystats.org/img/teams/../a.png'])
      expect(teamOf(withExtras({ home: { ...TEAM_EXTRAS.home, logo } })).home!.logo, logo).toBeUndefined()
    expect(MEMBER_LOGO_URL.test(TEAM_LOGO.home)).toBe(true)
  })

  it('H2H: en az 3, en çok 10 maç, son 8 yıl, toplam tutarlı; yoksa satır yok', () => {
    const h = TEAM_EXTRAS.h2h!
    expect(MEMBER_H2H).toEqual({ min: 3, max: 10, years: 8 })
    expect(teamOf(withExtras({ h2h: { ...h, matches: 2, homeWins: 1, draws: 0, awayWins: 1 } })).h2h).toBeUndefined()
    expect(teamOf(withExtras({ h2h: { ...h, matches: 3, homeWins: 1, draws: 1, awayWins: 1 } })).h2h?.n).toBe(3)
    expect(teamOf(withExtras({ h2h: { ...h, matches: 10, homeWins: 4, draws: 3, awayWins: 3 } })).h2h?.n).toBe(10)
    expect(teamOf(withExtras({ h2h: { ...h, matches: 11, homeWins: 4, draws: 4, awayWins: 3 } })).h2h).toBeUndefined()
    expect(teamOf(withExtras({ h2h: { ...h, homeWins: 3 } })).h2h).toBeUndefined()
    // Maç 2026'da: 2018 başlangıç 8 yıl (izinli), 2017 dokuz yıl (yok)
    expect(teamOf(withExtras({ h2h: { ...h, first: '2018-05-01T17:00:00.000Z' } })).h2h?.from).toBe(2018)
    expect(teamOf(withExtras({ h2h: { ...h, first: '2017-05-01T17:00:00.000Z' } })).h2h).toBeUndefined()
  })

  it('takım listesi: maçtan sonra yapıştırılan ve 14 günden eski liste gitmez; şut listesi hiç gitmez', () => {
    const after = TEAM_LISTS.map((l) => ({ ...l, pastedAt: '2026-10-05T23:00:00.000Z' }))
    const late = memberTeamOf(kuzeyMatch(), dayMatches(DAY), after, [], { logos: true })
    expect(late.home!.over25).toBeUndefined()
    expect(late.home!.cleanSheet).toBeUndefined()
    const old = TEAM_LISTS.map((l) => ({ ...l, pastedAt: '2026-09-15T04:00:00.000Z' }))
    expect(memberTeamOf(kuzeyMatch(), dayMatches(DAY), old, [], { logos: true }).home!.over25).toBeUndefined()
    expect(JSON.stringify(teamOf())).not.toContain('shots')
  })

  it('takım verisi maç başladıktan sonra alınmışsa takım verisi satırları ve veri günü gitmez; listeler kalır', () => {
    const late = teamOf(withExtras({ at: '2026-10-06T08:00:00.000Z' }))
    expect(late.asOf).toBeUndefined()
    expect(late.h2h).toBeUndefined()
    expect(late.home).toEqual({ over25: { hits: 6, played: 9, percent: 67 }, cleanSheet: { hits: 4, played: 9, percent: 44 } })
  })

  it('golcü en çok 2, kadroda olmayan en çok 8; uzun ad yazılmaz', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ name: `Oyuncu ${i}`, goals: i, apps: 9, lastMatch: '2026-09-01T15:00:00.000Z' }))
    const team = teamOf(withExtras({ home: { ...TEAM_EXTRAS.home, scorers: many, absences: [...many, { name: 'x'.repeat(61), goals: 0, apps: 0, lastMatch: null }] } }))
    expect(team.home!.scorers).toHaveLength(2)
    expect(team.home!.absent).toHaveLength(8)
  })

  it('takım verisi olmayan maçta bölüm boş nesne; alt alanlar yalnızca doluyken', () => {
    const other = buildMemberPayload(memberInput()).days[0].matches.find((m) => m.home !== 'Kuzey Yıldızı' && !m.team?.home)!
    expect(other.team).toEqual({})
  })
})

describe('takım bölümü: şema (sürüm 17)', () => {
  it('yayın tarafı katıdır: takım bölümünde bilinmeyen alan, bozuk değer ya da kural dışı H2H reddedilir', () => {
    const bad: [string, (p: MemberPayload) => void][] = [
      ['bilinmeyen alan', (p) => void ((kuzey(p).team as Record<string, unknown>).shots = 3)],
      ['taraf bilinmeyen', (p) => void ((kuzey(p).team!.home as Record<string, unknown>).stats = {})],
      ['golcü dakika', (p) => void ((kuzey(p).team!.home!.scorers![0] as unknown as Record<string, unknown>).minutes = 90)],
      ['yüzde tutarsız', (p) => void (kuzey(p).team!.home!.over25!.percent = 10)],
      ['3 golcü', (p) => void kuzey(p).team!.home!.scorers!.push({ name: 'Ek', goals: 1, apps: 1 })],
      ['H2H 2 maç', (p) => void (kuzey(p).team!.h2h = { n: 2, homeWins: 1, draws: 0, awayWins: 1, from: 2024, to: 2025 })],
      ['H2H 9 yıl', (p) => void (kuzey(p).team!.h2h!.from = 2017)],
      ['H2H toplam', (p) => void (kuzey(p).team!.h2h!.draws = 4)],
      ['veri günü maçtan sonra', (p) => void (kuzey(p).team!.asOf = '2026-10-06')],
      ['logo http', (p) => void (kuzey(p).team!.home!.logo = 'http://cdn.example.org/a.png')],
      ['logo sorgu', (p) => void (kuzey(p).team!.home!.logo = 'https://cdn.example.org/a.png?u=1')],
      ['boş taraf', (p) => void (kuzey(p).team!.home = {})],
    ]
    expect(() => assertMemberPayload(payload())).not.toThrow()
    for (const [name, mutate] of bad) {
      const p = payload()
      mutate(p)
      expect(() => assertMemberPayload(p), name).toThrow()
    }
    expect(MEMBER_KEYS.teamSideOptional).toEqual(['logo', 'over25', 'cleanSheet', 'first30For', 'first30Against', 'scorers', 'absent'])
  })

  it('üye tarafı hoşgörülüdür: takım bölümündeki bilinmeyen alan yok sayılır, bozuk bölüm boşalır; başka yerde katı', () => {
    const p = payload()
    ;(kuzey(p).team as Record<string, unknown>).yeniAlan = { x: 1 }
    ;(kuzey(p).team!.home as Record<string, unknown>).yeniAlan = 'x'
    ;(kuzey(p).team!.home!.scorers![0] as unknown as Record<string, unknown>).yeni = 1
    const read = readMemberPayload(JSON.parse(JSON.stringify(p)))
    expect(kuzey(read).team).toEqual(kuzey(payload()).team)
    const broken = payload()
    kuzey(broken).team!.home!.over25!.percent = 5
    expect(kuzey(readMemberPayload(JSON.parse(JSON.stringify(broken)))).team).toEqual({})
    const outside = payload()
    ;(kuzey(outside) as unknown as Record<string, unknown>).yeniAlan = 1
    expect(() => readMemberPayload(JSON.parse(JSON.stringify(outside)))).toThrow('izinli olmayan alan')
  })
})

describe('takım bölümü: yayın anı sızıntı taraması', () => {
  const raw = () => dayMatches(DAY)
  it('izinli logo yalnızca logo alanında; başka alanda ya da kalıp dışı adres bulgu', () => {
    expect(scanForLeaks(payload(), raw()).problems).toEqual([])
    const inName = payload()
    kuzey(inName).team!.home!.scorers![0].name = 'cdn.footystats.org'
    expect(scanForLeaks(inName, raw()).problems.length).toBeGreaterThan(0)
    // Sürüm 18: asist alanındaki ad da taranır (izin yalnızca logo alanında)
    for (const leak of ['cdn.footystats.org', 'https://example.org/a', TEAM_LOGO.home.slice(0, 60)]) {
      const inAssist = payload()
      kuzey(inAssist).team!.home!.assists![0].name = leak
      expect(scanForLeaks(inAssist, raw()).problems.length, leak).toBeGreaterThan(0)
    }
    const inNote = payload()
    kuzey(inNote).team!.away!.absent![0].name = TEAM_LOGO.home.slice(0, 60)
    expect(scanForLeaks(inNote, raw()).problems.length).toBeGreaterThan(0)
    const otherHost = payload()
    kuzey(otherHost).team!.home!.logo = 'https://img.example.org/teams/a.png'
    expect(scanForLeaks(otherHost, raw()).problems.length).toBeGreaterThan(0)
  })
})

describe('takım bölümü: yalıtım', () => {
  it('uyarı dosyası (uyari.bin) ve widget kuralları takım verisini okumaz', () => {
    for (const file of ['src/services/widgetAlert/build.ts', 'src/services/widgetAlert/freeze.ts', 'src/services/widgetAlert/stats.ts', 'src/config/widgetAlert.ts', 'src/components/member/widgetAlertDownload.ts'])
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/teamData|memberTeam|teamExtras|teamLists|\.team\b/)
  })

  it('üye sitesi kodunda kaynak adı yok (logo kalıbı yalnızca admin kodunda; derleme denetimi ayrıca bakar)', () => {
    for (const file of ['src/services/member/schema.ts', 'src/member/MemberTeamSection.tsx', 'src/services/member/labels.ts', 'src/member/memberCards.css'])
      expect(readFileSync(file, 'utf8').toLocaleLowerCase('tr'), file).not.toContain('footystats')
  })
})
