import { describe, expect, it } from 'vitest'
import { normalizeTeamLists } from './normalize'

const LL = 'Spain · La Liga'
const AT = '2026-12-03T08:31:06.842Z'

describe('yedekten takım listesi: resim alt metnindeki ikinci yazım (altTeam)', () => {
  it('geçerliyse korunur; boş ya da metin olmayan atılır; alanı olmayan eski kayıt aynen açılır', () => {
    const [list] = normalizeTeamLists([
      {
        type: 'cleanSheet',
        league: LL,
        source: 'FootyStats',
        pastedAt: AT,
        rows: [
          { team: 'Atlético Madrid', altTeam: 'Club Atlético de Madrid', played: 16, hits: 5, percent: 31 },
          { team: 'Real Betis', altTeam: '  ', played: 17, hits: 8, percent: 47 },
          { team: 'Getafe CF', altTeam: 7, played: 17, hits: 8, percent: 47 },
          { team: 'Villarreal CF', played: 17, hits: 8, percent: 47 },
        ],
      },
    ])
    expect(list.rows).toEqual([
      { team: 'Atlético Madrid', altTeam: 'Club Atlético de Madrid', played: 16, hits: 5, percent: 31 },
      { team: 'Real Betis', played: 17, hits: 8, percent: 47 },
      { team: 'Getafe CF', played: 17, hits: 8, percent: 47 },
      { team: 'Villarreal CF', played: 17, hits: 8, percent: 47 },
    ])
    const [shots] = normalizeTeamLists([{ type: 'shots', league: LL, pastedAt: AT, rows: [{ team: 'Atlético Madrid', altTeam: 'Club Atlético de Madrid', played: 16, shots: 163, goals: 19 }] }])
    expect(shots.rows[0]).toEqual({ team: 'Atlético Madrid', altTeam: 'Club Atlético de Madrid', played: 16, shots: 163, goals: 19 })
  })
})
