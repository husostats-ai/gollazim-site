import { describe, expect, it } from 'vitest'
import { defaultThresholds } from '../../config/categories'
import type { BackupFile } from '../../types'
import { backupProblems, backupProblemsText } from './backupValidate'

const valid = (): BackupFile =>
  ({
    app: 'gollazim',
    version: 1,
    exportedAt: '2026-12-11T04:55:32.785Z',
    uploads: [{ id: 'u1', fileName: 'a.csv', uploadedAt: '2026-12-10T08:00:00.000Z', matchCount: 1 }],
    matches: [{ id: '2026-12-10|a|b', uploadId: 'u1', date: '2026-12-10', time: '20:00', home: 'A', away: 'B', stats: { over25: 70 } }],
    results: [{ matchId: '2026-12-10|a|b', status: 'completed', htHome: 1, htAway: 0, ftHome: 2, ftAway: 1, cornersHome: null, cornersAway: null, cardsHome: null, cardsAway: null, updatedAt: '2026-12-10T22:00:00.000Z' }],
    picks: [{ id: '2026-12-10|a|b|over25', matchId: '2026-12-10|a|b', categoryId: 'over25', date: '2026-12-10', percent: 80, threshold: 75, outcome: 'won', frozenAt: '2026-12-10T22:00:00.000Z' }],
    thresholds: defaultThresholds(),
    matchNotes: [{ matchId: '2026-12-10|a|b', text: 'not', publish: true, updatedAt: '2026-12-10T10:00:00.000Z' }],
    memberships: [{ username: 'ali' }],
  }) as unknown as BackupFile

const with_ = (patch: (b: Record<string, unknown[]>) => void): BackupFile => {
  const b = valid() as unknown as Record<string, unknown[]>
  patch(b)
  return b as unknown as BackupFile
}

describe('Yedek kayıt denetimi', () => {
  it('geçerli yedekte sorun yok', () => {
    expect(backupProblems(valid())).toEqual([])
  })

  it('maçta eksik ya da bozuk alan: tablo, sıra, kimlik ve nedenle bildirilir', () => {
    const problems = backupProblems(with_((b) => ((b.matches[0] as Record<string, unknown>).date = '10.12.2026')))
    expect(problems).toEqual([{ table: 'matches', index: 0, key: '2026-12-10|a|b', message: 'date YYYY-AA-GG biçiminde gün olmalı ("10.12.2026")' }])
    const noHome = backupProblems(with_((b) => delete (b.matches[0] as Record<string, unknown>).home))
    expect(noHome[0].message).toBe('home boş olmayan metin olmalı (yok)')
  })

  it('öneride bilinmeyen kategori, sonuç ve sayı olmayan yüzde reddedilir', () => {
    expect(backupProblems(with_((b) => ((b.picks[0] as Record<string, unknown>).categoryId = 'over99')))[0].message).toContain('bilinen bir kategori')
    expect(backupProblems(with_((b) => ((b.picks[0] as Record<string, unknown>).outcome = 'kazandı')))[0].message).toContain('won / lost / void / pending')
    expect(backupProblems(with_((b) => ((b.picks[0] as Record<string, unknown>).percent = '80')))[0].message).toBe('percent sayı olmalı ("80")')
  })

  it('skorda negatif ya da kesirli sayı reddedilir; boş skor geçerlidir', () => {
    expect(backupProblems(with_((b) => ((b.results[0] as Record<string, unknown>).ftHome = -1)))[0].message).toContain('ftHome')
    expect(backupProblems(with_((b) => ((b.results[0] as Record<string, unknown>).ftHome = 1.5)))[0].message).toContain('ftHome')
    expect(backupProblems(with_((b) => ((b.results[0] as Record<string, unknown>).cornersHome = undefined)))).toEqual([])
  })

  it('aynı kimlik iki kez ve nesne olmayan kayıt bildirilir', () => {
    const dup = backupProblems(with_((b) => b.matches.push({ ...(b.matches[0] as object) })))
    expect(dup).toEqual([{ table: 'matches', index: 1, key: '2026-12-10|a|b', message: 'aynı id ikinci kez' }])
    expect(backupProblems(with_((b) => b.uploads.push('bozuk')))[0]).toEqual({ table: 'uploads', index: 1, key: null, message: 'kayıt nesne değil' })
  })

  it('isteğe bağlı tablolarda yalnızca anahtar alanı denetlenir', () => {
    expect(backupProblems(with_((b) => (b.matchNotes[0] = { text: 'x' })))).toEqual([{ table: 'matchNotes', index: 0, key: null, message: 'matchId boş olmayan metin olmalı' }])
    expect(backupProblems(with_((b) => (b.memberships = [null])))[0].message).toBe('kayıt nesne değil')
  })

  it('özet metni sayıyı, ilk sorunları ve verinin değişmediğini söyler', () => {
    const problems = backupProblems(with_((b) => b.picks.push(...Array.from({ length: 7 }, (_, i) => ({ id: `p${i}` })))))
    const text = backupProblemsText(problems)
    expect(text.startsWith('Yedekte 7 hatalı kayıt var; dosya içe aktarılmadı ve tarayıcıdaki veri değişmedi.')).toBe(true)
    expect(text).toContain('• picks[1] (p0): matchId boş olmayan metin olmalı (yok)')
    expect(text).toContain('… ve 2 sorun daha.')
  })
})
