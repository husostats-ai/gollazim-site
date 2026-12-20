import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TeamGoalInfo } from '../services/teamGoal/info'
import TeamGoalInfoBlock from './TeamGoalInfo'

const render = (info: TeamGoalInfo | null) => renderToStaticMarkup(createElement(TeamGoalInfoBlock, { info }))
const side = { source: 'table' as const, value: 2, binLo: 1.9, binHi: 2.4, hits: 65, n: 112, baseHits: 520, baseN: 1000 }

describe('TeamGoalInfo (admin kartı)', () => {
  it('başlık, en fazla iki satır, dilim aralığı ve taban; "bilgi notu, tahmin değildir" bölümde değil kartın altında tek satır', () => {
    const html = render({ poolCutoff: 'x', home2: side, away2: { ...side, source: 'xg', hits: 40 } })
    expect(html).toContain('Takım golü bilgisi')
    expect(html.match(/data-testid="team-goal-line"/g)).toHaveLength(2)
    expect(html).toContain('Benzer maçlarda ev ≥2 gol oranı %58 (n=112)')
    expect(html).toContain('Benzer maçlarda (xG’ye göre) dep ≥2 gol oranı %36 (n=112)')
    expect(html).toContain('endeks 1,90–2,40 · Taban %52 · seçilmiş örnek')
    expect(html).not.toContain('bilgi notu, tahmin değildir')
    // Nötr renk: uyarı ve bilgi tonları kullanılmaz.
    expect(html).not.toMatch(/warn|info-|loss|win|⚠/)
  })

  it('tek satır gösterilebilir; satır yoksa ya da bilgi yoksa hiçbir şey çizilmez', () => {
    expect(render({ poolCutoff: 'x', away2: side }).match(/data-testid="team-goal-line"/g)).toHaveLength(1)
    expect(render({ poolCutoff: 'x' })).toBe('')
    expect(render(null)).toBe('')
  })
})
