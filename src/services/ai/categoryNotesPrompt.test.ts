import { describe, expect, it } from 'vitest'
import { AI_CATEGORY_IDS } from '../../config/ai'
import type { CategoryId } from '../../config/categories'
import type { Match } from '../../types'
import { makeMatch } from '../analysis/testUtils'
import { categoryNoteLines } from '../teamData/categoryNotes'
import { matchOf } from '../teamData/__fixtures__/v2Stats'
import type { AiMatchItem } from './collect'
import { CATEGORY_NOTE_LABEL, CATEGORY_NOTE_RULE, categoryNotePromptLines, matchBlock, PERCENT_RULE } from './prompt'

// AI prompt'u: kategoriye özel bilgi notu satırları yalnızca "Değerlendir" satırındaki kategoriler için, kartla aynı fonksiyondan.
const match: Match = { ...makeMatch({ over25Pct: 80, bttsPct: 80 }, { home: 'Ev FC', away: 'Dep FC', time: '20:00' }), ...matchOf() }
const item = (evaluate: CategoryId[]): AiMatchItem => ({ match, predictions: [], evaluate })

describe('AI prompt: kategori bilgi notu', () => {
  it('yalnızca sorulan kategorilerin satırları, "Bilgi notu" etiketi ve verinin günüyle; aynı satır bir kez', () => {
    const lines = categoryNotePromptLines(item(['btts']))
    expect(lines).toEqual(categoryNoteLines(match, 'btts').map((l) => `Bilgi notu (ev/dış saha, veri 21.12.2026): ${l}`))
    expect(lines.join('\n')).not.toContain('2.5 ÜST')
    const both = categoryNotePromptLines(item(['over25', 'over25btts']))
    expect(both).toHaveLength(new Set(both).size)
    expect(both).toHaveLength(3)
    expect(categoryNotePromptLines(item([]))).toEqual([])
    expect(categoryNotePromptLines({ ...item(['over25']), match: { ...match, teamExtras: undefined } })).toEqual([])
  })

  it('veri bloğunda takım verisi satırlarından sonra; AI kategorilerinin her biri için satır var', () => {
    const block = matchBlock(item(['ht05']), 1)
    expect(block).toContain(`${CATEGORY_NOTE_LABEL}, veri 21.12.2026): Ev sahibi evinde: ilk yarıda gol attığı maç %58`)
    expect(block.indexOf('Bilgi notu (')).toBeLessThan(block.indexOf('Değerlendir'))
    for (const id of AI_CATEGORY_IDS) expect(categoryNotePromptLines(item([id])).length, id).toBeGreaterThan(0)
  })

  it('kural maddesi nötr; yüzde kuralı metni değişmedi', () => {
    expect(CATEGORY_NOTE_RULE).toContain('bilgi notlarıdır, tahmin değildir')
    expect(CATEGORY_NOTE_RULE.toLocaleLowerCase('tr')).not.toMatch(/öneri|banko|value|lean|bahis/)
    expect(PERCENT_RULE).toBe(
      "Önerilerdeki hazır yüzde, geçmiş maç istatistiklerinden çıkarılan bir orandır, olasılık değildir. Geçmiş ölçümde yüksek yüzdeler gerçekleşme oranından belirgin yüksek kaldı (%100 gösterilenlerin yaklaşık %" +
        PERCENT_RULE.split('yaklaşık %')[1],
    )
  })
})
