import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { buildScoreSnapshot } from '../services/analysis/scoreForecast'
import { makeMatch } from '../services/analysis/testUtils'
import type { Match } from '../types'
import ScoreOdds from './ScoreOdds'

// Kartın "Skor olasılıkları" detayındaki "Tahmin skoru" satırı: dondurulan tahminle aynı fonksiyondan (scoreForecast().best).
const render = (match: Match) => renderToStaticMarkup(createElement(ScoreOdds, { match, defaultOpen: true }))
const text = (markup: string) => markup.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')
const pickLine = (markup: string) => text(/data-testid="score-odds-pick">(.*?)<\/p>/.exec(markup)![1])
const LABEL = '(önce en olası sonuç, sonra o sonucun en olası skoru)'

describe('Skor olasılıkları: tahmin skoru satırı', () => {
  it('piyasa: tek hücre 1-1 en yüksek ama ev favorisi -> "Tahmin skoru: 1-0"; dondurulan tahminle aynı', () => {
    const match = makeMatch({ oddsHome: 2.1, oddsDraw: 3.3, oddsAway: 3.6, oddsOver25: 2.1, oddsUnder25: 1.75 })
    const markup = render(match)
    expect(text(markup)).toContain('1-1 %12,5 · 1-0 %11,9 · 2-1 %9,0')
    expect(pickLine(markup)).toBe(`Tahmin skoru: 1-0 ${LABEL}`)
    expect(buildScoreSnapshot(match, '2026-12-06T18:00:00.000Z').best).toEqual({ home: 1, away: 0 })
  })

  it('oran yok (xG yedeği) ve yalnız 1X2: aynı etiket, dondurulan tahminle aynı skor', () => {
    for (const match of [makeMatch({ homeXg: 1.8, awayXg: 0.9 }), makeMatch({ oddsHome: 3.4, oddsDraw: 3.3, oddsAway: 2.2, homeXg: 1.2, awayXg: 1.4 })]) {
      const markup = render(match)
      const best = buildScoreSnapshot(match, '2026-12-06T18:00:00.000Z').best!
      expect(pickLine(markup)).toBe(`Tahmin skoru: ${best.home}-${best.away} ${LABEL}`)
    }
  })

  it('veri yoksa satır yok; detay kapalıyken hiçbir şey yok', () => {
    const none = render(makeMatch({ over25Pct: 90 }))
    expect(none).toContain('score-odds-empty')
    expect(none).not.toContain('score-odds-pick')
    expect(renderToStaticMarkup(createElement(ScoreOdds, { match: makeMatch({ homeXg: 1.8, awayXg: 0.9 }) }))).not.toContain('Tahmin skoru')
  })
})
