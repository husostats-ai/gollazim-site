import { describe, expect, it } from 'vitest'
import { istanbulInstant, isOpenAt, sampleWindow } from './window'

// Süre penceresi: D günü 10:00 (dahil) – D+1 günü 08:00 (hariç), Europe/Istanbul (UTC+3).
const at = (iso: string) => new Date(iso)

describe('örnek sayfa süre penceresi', () => {
  const w = sampleWindow('2026-11-05')

  it('açılış D 10:00, kapanış D+1 08:00 (İstanbul) = 07:00Z ve ertesi gün 05:00Z', () => {
    expect(w).toEqual({ opensAt: '2026-11-05T07:00:00.000Z', closesAt: '2026-11-06T05:00:00.000Z' })
  })

  it('10:00 sınırı: 09:59:59 kapalı, 10:00:00 açık', () => {
    expect(isOpenAt(w, at('2026-11-05T06:59:59.999Z'))).toBe(false)
    expect(isOpenAt(w, at('2026-11-05T07:00:00.000Z'))).toBe(true)
  })

  it('08:00 sınırı: ertesi gün 07:59:59 açık, 08:00:00 kapalı', () => {
    expect(isOpenAt(w, at('2026-11-06T04:59:59.999Z'))).toBe(true)
    expect(isOpenAt(w, at('2026-11-06T05:00:00.000Z'))).toBe(false)
  })

  it('gece yarısı açık kalır; bir sonraki gün 10:00 bu günün penceresine girmez', () => {
    expect(isOpenAt(w, at('2026-11-05T21:00:00.000Z'))).toBe(true) // 6 Kasım 00:00 İstanbul
    expect(isOpenAt(w, at('2026-11-06T07:00:00.000Z'))).toBe(false)
  })

  it('ziyaretçinin saat dilimi sonucu değiştirmez (karşılaştırma mutlak andır)', () => {
    // Aynı an, farklı yazımla
    expect(isOpenAt(w, new Date('2026-11-05T10:00:00+03:00'))).toBe(true)
    expect(isOpenAt(w, new Date('2026-11-05T02:00:00-05:00'))).toBe(true)
    expect(isOpenAt(w, new Date('2026-11-06T08:00:00+03:00'))).toBe(false)
  })

  it('ay ve yıl dönümü', () => {
    expect(sampleWindow('2026-11-30')).toEqual({ opensAt: '2026-11-30T07:00:00.000Z', closesAt: '2026-12-01T05:00:00.000Z' })
    expect(sampleWindow('2026-12-31')).toEqual({ opensAt: '2026-12-31T07:00:00.000Z', closesAt: '2027-01-01T05:00:00.000Z' })
    expect(sampleWindow('2028-02-28').closesAt).toBe('2028-02-29T05:00:00.000Z')
  })

  it('saat dilimi farkı Intl\'den okunur (yaz saati döneminde de İstanbul UTC+3)', () => {
    expect(istanbulInstant('2026-07-01', '10:00')).toBe('2026-07-01T07:00:00.000Z')
    expect(istanbulInstant('2026-01-01', '00:00')).toBe('2025-12-31T21:00:00.000Z')
  })
})
