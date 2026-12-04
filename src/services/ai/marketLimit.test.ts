import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { defaultThresholds } from '../../config/categories'
import { analyzeDay } from '../analysis/engine'
import { DEFAULT_MARKET_CONFLICT_LIMIT, MARKET_CONFLICT_LABEL } from '../analysis/market'
import { makeMatch } from '../analysis/testUtils'
import { collectAiMatches } from './collect'
import { buildPrompts } from './prompt'

// AI ANALİZİ sayfası piyasa çelişki sınırını Admin'deki ayardan alır (kart ve üye paketiyle aynı).
// Sınır yalnızca prompt metnindeki "Piyasa çelişkisi" notunu belirler: maç listesi, numaralar ve
// "Değerlendir" satırı (kaydedilen kararların eşleştiği her şey) sınırdan bağımsızdır.

// 2.5 Üst: hazır %80, piyasa %60 (oranlar 1.6 / 2.4) → fark 20 puan
const conflicted = makeMatch({ over25Pct: 80, bttsPct: 82, oddsOver25: 1.6, oddsUnder25: 2.4 }, { time: '18:00' })
const calm = makeMatch({ over25Pct: 78, oddsOver25: 1.3, oddsUnder25: 4.33 }, { time: '20:00' })
const MATCHES = [conflicted, calm]

const itemsAt = (limit?: number) => collectAiMatches(analyzeDay(MATCHES, defaultThresholds(), 'percent', limit))
const promptAt = (limit?: number) =>
  buildPrompts(itemsAt(limit), 'chatgpt', '5 Ekim 2026')
    .map((c) => c.text)
    .join('\n')
const shape = (limit?: number) => itemsAt(limit).map((i) => ({ id: i.match.id, evaluate: i.evaluate, categories: i.predictions.map((p) => p.categoryId) }))

describe('AI prompt: piyasa çelişki sınırı', () => {
  it('sınır 25 iken sonuç, sınır verilmeyen (eski) çağrıyla birebir aynı', () => {
    expect(DEFAULT_MARKET_CONFLICT_LIMIT).toBe(25)
    expect(promptAt(25)).toBe(promptAt())
  })

  it('farklı sınır yalnızca "Piyasa çelişkisi" notunu değiştirir', () => {
    // Kurallar bölümü etiketi zaten anar; öneri satırındaki işaret "; Piyasa çelişkisi" biçimindedir.
    const mark = `; ${MARKET_CONFLICT_LABEL}`
    expect(promptAt(25)).not.toContain(mark)
    const strict = promptAt(15)
    expect(strict.split(mark).length - 1).toBe(1)
    expect(strict.replaceAll(mark, '')).toBe(promptAt(25))
  })

  it('maç listesi, numaralar ve "Değerlendir" kategorileri sınırdan bağımsız', () => {
    expect(shape(25).length).toBe(2)
    for (const limit of [1, 15, 50, 100]) expect(shape(limit)).toEqual(shape(25))
  })

  it('AI sayfası Admin ayarını kullanır', () => {
    const page = readFileSync('src/pages/AiPage.tsx', 'utf8')
    expect(page).toMatch(/analyzeDay\(matches, thresholds, 'percent', marketConflictLimit\)/)
    expect(page).toMatch(/\[matches, thresholds, marketConflictLimit\]/)
  })
})
