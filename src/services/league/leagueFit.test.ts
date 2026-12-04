import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import LeagueMismatchWarning from '../../components/LeagueMismatchWarning'
import type { TeamAlias } from '../../types'
import { BIG3_NAMES } from '../teamLists/__fixtures__/big3Names'
import { LEAGUE_FIT_MIN, LEAGUE_MISMATCH_CONFIRM, LEAGUE_MISMATCH_TEXT, leagueFit } from './leagueFit'
import { aliasId, matchTeams } from './matching'

// Gerçek yanlış yapıştırma (4 Aralık): La Liga seçiliyken Serie A tablosu kaydedildi.
const LA_LIGA = 'Spain · La Liga'
const SERIE_A = 'Italy · Serie A'
const rowsOf = (names: string[]) => names.map((team) => ({ team }))
const aliasesOf = (league: string): TeamAlias[] => BIG3_NAMES[league].aliases.map(([csvTeam, tableTeam]) => ({ id: aliasId(league, csvTeam), league, csvTeam, tableTeam }))
/** Paneldeki hesabın aynısı: CSV takımlarından tabloda karşılığı olanlar */
function fitOf(league: string, tableNames: string[], aliases: TeamAlias[]) {
  const csv = BIG3_NAMES[league].csv
  const matched = matchTeams(league, csv, rowsOf(tableNames), aliases).filter((m) => m.row).length
  return leagueFit(matched, csv.length, tableNames.length)
}
const render = (fit: ReturnType<typeof leagueFit>) => renderToStaticMarkup(createElement(LeagueMismatchWarning, { fit, testId: 'league-mismatch' }))

describe('lig doğrulama: yapıştırılan tablo seçili lige mi ait?', () => {
  it('La Liga seçiliyken Serie A tablosu: uyuşmuyor, kırmızı uyarı', () => {
    const fit = fitOf(LA_LIGA, BIG3_NAMES[SERIE_A].cleanSheet, aliasesOf(LA_LIGA))!
    expect(fit).toMatchObject({ matched: 0, csvTeams: 20, rows: 20, ratio: 0, mismatch: true })
    const html = render(fit)
    expect(html).toContain('role="alert"')
    expect(html).toContain('text-loss-text')
    expect(html).toContain(`⚠ ${LEAGUE_MISMATCH_TEXT}`)
    expect(html).toContain('20 takımından 0 tanesi bu 20 satırlık tabloda bulundu (%0)')
    expect(LEAGUE_MISMATCH_TEXT).toBe('Bu tablo seçili ligle uyuşmuyor, yapıştırdığınız tablo başka bir lig olabilir.')
    expect(LEAGUE_MISMATCH_CONFIRM.startsWith(LEAGUE_MISMATCH_TEXT)).toBe(true)
  })

  it('doğru La Liga tablosu: uyarı yok (takma adlarla da, yalnızca ad benzerliğiyle de)', () => {
    const withAliases = fitOf(LA_LIGA, BIG3_NAMES[LA_LIGA].cleanSheet, aliasesOf(LA_LIGA))!
    expect(withAliases.mismatch).toBe(false)
    expect(withAliases.ratio).toBe(1)
    // İlk yapıştırmada takma ad henüz yoktur; normalize eşleşmeler yine eşiğin üstündedir.
    const fresh = fitOf(LA_LIGA, BIG3_NAMES[LA_LIGA].cleanSheet, [])!
    expect(fresh.ratio).toBeGreaterThanOrEqual(LEAGUE_FIT_MIN)
    expect(fresh.mismatch).toBe(false)
    expect(render(withAliases)).toBe('')
    expect(render(fresh)).toBe('')
  })

  it('her iki yön de: CSV\'de az takımı olan lig ya da gruplara bölünmüş tablo uyarı vermez', () => {
    // CSV'de 6 takım, tablo 20 satır, 6'sı da bulundu
    expect(leagueFit(6, 6, 20)!.mismatch).toBe(false)
    // AFC gibi: CSV'de 31 takım, tablo 12 satırlık bir grup, 12'si de bulundu
    expect(leagueFit(12, 31, 12)!.mismatch).toBe(false)
  })

  it('eşik %50: tam %50 uyuşur, altı uyuşmaz; ölçülemiyorsa uyarı yok', () => {
    expect(LEAGUE_FIT_MIN).toBe(0.5)
    expect(leagueFit(4, 8, 10)!.mismatch).toBe(false)
    expect(leagueFit(5, 16, 16)!.mismatch).toBe(true)
    expect(leagueFit(0, 0, 20)).toBeNull()
    expect(leagueFit(0, 20, 0)).toBeNull()
    expect(render(null)).toBe('')
  })
})
