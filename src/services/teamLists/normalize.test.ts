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
          { team: 'Atlético Madrid', altTeam: 'Club Atlético de Madrid', played: 15, hits: 11, percent: 73 },
          { team: 'Real Betis', altTeam: '  ', played: 14, hits: 6, percent: 43 },
          { team: 'Getafe CF', altTeam: 7, played: 14, hits: 6, percent: 43 },
          { team: 'Villarreal CF', played: 14, hits: 6, percent: 43 },
        ],
      },
    ])
    expect(list.rows).toEqual([
      { team: 'Atlético Madrid', altTeam: 'Club Atlético de Madrid', played: 15, hits: 11, percent: 73 },
      { team: 'Real Betis', played: 14, hits: 6, percent: 43 },
      { team: 'Getafe CF', played: 14, hits: 6, percent: 43 },
      { team: 'Villarreal CF', played: 14, hits: 6, percent: 43 },
    ])
    const [shots] = normalizeTeamLists([{ type: 'shots', league: LL, pastedAt: AT, rows: [{ team: 'Atlético Madrid', altTeam: 'Club Atlético de Madrid', played: 15, shots: 177, goals: 25 }] }])
    expect(shots.rows[0]).toEqual({ team: 'Atlético Madrid', altTeam: 'Club Atlético de Madrid', played: 15, shots: 177, goals: 25 })
  })
})
