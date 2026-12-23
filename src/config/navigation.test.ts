import { describe, expect, it } from 'vitest'
import { NAV_ITEMS } from './navigation'

describe('üst sekme çubuğu', () => {
  it('ÖNE ÇIKAN VERİLER kategorilerin sonunda, TARAF & GOL ile AI ANALİZİ arasında; diğerlerinin sırası aynı', () => {
    expect(NAV_ITEMS.map((item) => item.label)).toEqual([
      'ANA SAYFA',
      '2.5 ÜST',
      'İLK YARI 0.5 ÜST',
      'KG VAR',
      '2.5 ÜST & KG VAR',
      '2. YARI 0.5 ÜST',
      'BOL GOL',
      'KORNER',
      'KART',
      'TARAF & GOL',
      'ÖNE ÇIKAN VERİLER',
      'AI ANALİZİ',
      'SKOR GİRİŞİ',
      'İSTATİSTİK',
      'ADMİN',
    ])
    expect(new Set(NAV_ITEMS.map((item) => item.to)).size).toBe(NAV_ITEMS.length)
  })
})
