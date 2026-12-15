import { describe, expect, it } from 'vitest'
import { LEAGUE_TEAM_COUNTS, teamCountCheck, teamCountWarning } from './expectedTeams'

describe('Lig tablosu: okunan takım sayısı', () => {
  it('sabit listedeki ligde beklenen sayı listeden gelir; önceki tablo yok sayılır', () => {
    expect(teamCountCheck('France · Ligue 1', 16, 16)).toEqual({ read: 16, expected: 18, source: 'config', mismatch: true })
    expect(teamCountCheck('England · Premier League', 20, 19)).toEqual({ read: 20, expected: 20, source: 'config', mismatch: false })
    expect(teamCountCheck('England · Professional Development League', 17, null)).toEqual({ read: 17, expected: 17, source: 'config', mismatch: false })
    expect(teamCountCheck('England · Professional Development League', 16, 17)?.mismatch).toBe(true)
  })

  it('listede olmayan ligde önceki kayıtlı tablo kullanılır', () => {
    expect(teamCountCheck('Norway · Eliteserien', 15, 16)).toEqual({ read: 15, expected: 16, source: 'previous', mismatch: true })
    expect(teamCountCheck('Norway · Eliteserien', 16, 16)?.mismatch).toBe(false)
  })

  it('beklenen sayı bilinmiyorsa denetlenmez', () => {
    expect(teamCountCheck('Norway · Eliteserien', 15, null)).toBeNull()
    expect(teamCountCheck('Norway · Eliteserien', 15, 0)).toBeNull()
    expect(teamCountWarning(null)).toBeNull()
  })

  it('uyarı metni eksik / fazla sayıyı ve kaynağı söyler; kaydın engellenmediğini belirtir', () => {
    expect(teamCountWarning(teamCountCheck('France · Ligue 1', 16, null))).toBe(
      'Okunan takım sayısı 16, beklenen 18 (bu ligin takım sayısı): 2 takım eksik. Tablonun tamamını kopyaladığınızı denetleyin. Kaydetmek yine mümkün.',
    )
    expect(teamCountWarning(teamCountCheck('Norway · Eliteserien', 17, 16))).toContain('1 takım fazla')
    expect(teamCountWarning(teamCountCheck('Norway · Eliteserien', 17, 16))).toContain('bir önceki kayıtlı tablosu')
    expect(teamCountWarning(teamCountCheck('Spain · La Liga', 20, null))).toBeNull()
  })

  it('sabit listedeki sayılar makul aralıkta', () => {
    for (const [league, count] of Object.entries(LEAGUE_TEAM_COUNTS)) {
      expect(Number.isInteger(count), league).toBe(true)
      expect(count, league).toBeGreaterThanOrEqual(10)
      expect(count, league).toBeLessThanOrEqual(36)
    }
  })
})
