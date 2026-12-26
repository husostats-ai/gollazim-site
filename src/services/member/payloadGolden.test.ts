import { describe, expect, it } from 'vitest'
import { formSha256, GOLDEN_VARIANTS, payloadSha256, tableFlags } from './__fixtures__/payloadGoldenVariants'

// Üye paketinin lig tablosu satırları için sabit, tamamen sentetik girdiler. Özetler yeniden üretilmez; bir kural
// bilerek değişince yeni değer, neyin değiştiği aşağıdaki beklentilerle birlikte yazılır.
//
// Geçmiş: 56503ef'de alınan özetler (matchForms → verifiedTableRows ayrımında paket birebir aynı kaldı) sıra satırı
// kuralıyla değişti: sıra satırı artık form satırı gibi maçtan önceki görüntüden ve yalnızca doğrulandıysa yazılır.
// Sonra paket sürümü 14 ile yeniden değişti: v 13 → 14 ve istatistikte htScoreless yerine ht05Note. Bu iki alan
// çıkarılınca 8 paketin hepsi bir önceki sürümle (968ddc9) birebir aynıydı (tek seferlik karşılaştırma).
// Sonra paket sürümü 15 ile değişti: v 14 → 15 ve seri adımında / biten serinin son maçında score. v 14'e çevrilip
// score anahtarları çıkarılınca 8 paketin hepsi bir önceki özetle birebir aynıydı (tek seferlik karşılaştırma).
// Sonra paket sürümü 16 ile değişti: v 15 → 16 ve paketin en üstünde realized (kategori başlıklarının gerçekleşen
// oranı). v 15'e çevrilip realized çıkarılınca 8 paketin hepsi bir önceki özetle birebir aynıydı (tek seferlik karşılaştırma).
// Sonra paket sürümü 17 ile değişti: v 16 → 17 ve her maçta takım bölümü (team; fikstürde Kuzey Yıldızı'nda dolu, diğer
// maçlarda boş). v 16'ya çevrilip team çıkarılınca 8 paketin hepsi bir önceki özetle birebir aynıydı (tek seferlik karşılaştırma).
// Sonra paket sürümü 18 ile değişti: v 17 → 18 ve takım bölümünde en çok asist yapanlar (assists; fikstürde Kuzey
// Yıldızı – Güney Spor maçında). v 17'ye çevrilip assists çıkarılınca 8 paketin hepsi bir önceki özetle birebir aynıydı
// (tek seferlik karşılaştırma).
// Sonra paket sürümü 19 ile değişti: v 18 → 19 ve günlerde öne çıkan veriler (statLines; fikstürde Kuzey Yıldızı
// – Güney Spor maçında 3 satır, sentetik lig özetiyle). v 18'e çevrilip statLines çıkarılınca 8 paketin hepsi bir önceki
// özetle birebir aynıydı (tek seferlik karşılaştırma).
// Sonra paket sürümü 20 ile değişti: v 19 → 20 (öne çıkan verilerde günlük satır sınırı kalktı; fikstürde 3 satır var, sınır
// zaten aşılmıyordu). v 19'a çevrilince 8 paketin hepsi bir önceki özetle birebir aynıydı (tek seferlik karşılaştırma).
const PAYLOAD: Record<string, string> = {
  dogrulanmis: '9f4f453c6cc65f8c8cefdc374797d327eb5b4b519cd3cb1409505c922f3c86c8',
  ppgFarkli: '6ab5d5c5167b83a47917ed5b0555b4a8079c0ebe7638148720ca6080313d96b3',
  ppgYok: '5e39e306883c77a5e4e624d856870ed7c9beac684498b3f333b0f6cbe36bd30d',
  eskiGoruntu: '5e39e306883c77a5e4e624d856870ed7c9beac684498b3f333b0f6cbe36bd30d',
  golSutunuYok: '3020ee9a96e149771a0543daa7bcd11cc2ed3de33daf9ffad5e6cd18bb993fab',
  formVeCsYok: '1498ebe0531a9856a9e88ca002b24a88be799351c5dd66680f1f7aa14751da04',
  tablodaYok: '0b6eb8143366c534e46918f4b042681757c07b859ff658fe6805053da4d4b555',
  gecmisYok: '5e39e306883c77a5e4e624d856870ed7c9beac684498b3f333b0f6cbe36bd30d',
}

// Yalnızca form satırlarının özeti; sıra satırı kuralı değişmeden ÖNCEKİ kodla (d15ed57) alınmıştır. Sıra satırı
// kuralı form satırlarına dokunmaz: bu değerler değişmemelidir.
const FORM_BEFORE_STANDING_RULE: Record<string, string> = {
  dogrulanmis: '1eb625d1413209843a4d1607e8dc1b422a4e78e9ad2c651391165d6831388d79',
  ppgFarkli: '47db76132a07044999feb1eec7474aaf92c520caeecccb1f70d1c5405542d746',
  ppgYok: 'a131981972a0eeacfaeb04544da7626c7dc2ef76593830cef408fa217f21b0df',
  eskiGoruntu: 'a131981972a0eeacfaeb04544da7626c7dc2ef76593830cef408fa217f21b0df',
  golSutunuYok: 'a131981972a0eeacfaeb04544da7626c7dc2ef76593830cef408fa217f21b0df',
  formVeCsYok: '84a8d4db4a0651d372d8f0118d1cd95731ec1897e71cb719f27ace09bb7ab974',
  tablodaYok: 'f464ea3da1ba416e1642da49f67d61107e2798dc570c06d3b553fac60ba37faa',
  gecmisYok: 'a131981972a0eeacfaeb04544da7626c7dc2ef76593830cef408fa217f21b0df',
}

describe('üye paketi: lig tablosu satırları (sabit girdiler)', () => {
  it('her sabit girdinin iki özeti de var', () => {
    expect(Object.keys(GOLDEN_VARIANTS).sort()).toEqual(Object.keys(PAYLOAD).sort())
    expect(Object.keys(GOLDEN_VARIANTS).sort()).toEqual(Object.keys(FORM_BEFORE_STANDING_RULE).sort())
  })

  it.each(Object.keys(PAYLOAD))('paketin tamamı: %s', (key) => {
    expect(payloadSha256(GOLDEN_VARIANTS[key]())).toBe(PAYLOAD[key])
  })

  it.each(Object.keys(FORM_BEFORE_STANDING_RULE))('form satırları sıra kuralından önceki gibi: %s', (key) => {
    expect(formSha256(GOLDEN_VARIANTS[key]())).toBe(FORM_BEFORE_STANDING_RULE[key])
  })

  // Özet bir şey değişti der ama neyin değiştiğini söylemez; hangi satırların girdiği de açıkça beklenir.
  // [ev sıra, deplasman sıra, ev form, deplasman form]; hiçbir satırı olmayan maç listede yoktur.
  it('girdi başına hangi sıra ve form satırları pakete giriyor: sıra satırı yalnızca doğrulanmış satırda', () => {
    expect(tableFlags(GOLDEN_VARIANTS.dogrulanmis())).toEqual({ 'Kuzey Yıldızı': [true, true, true, true] })
    // Doğu Gençlik: ev tarafı PPG +0,5 ile CSV'ye denk gelir ve doğrulanır; deplasman tarafları PPG farkıyla düşer.
    expect(tableFlags(GOLDEN_VARIANTS.ppgFarkli())).toEqual({ 'Kuzey Yıldızı': [true, false, true, false], 'Doğu Gençlik': [true, false, true, false] })
    // PPG yok (unverifiable), görüntü 7 günden eski (old-snapshot) ya da geçmiş yok: sıra satırı da yazılmaz.
    for (const key of ['ppgYok', 'eskiGoruntu', 'gecmisYok']) expect(tableFlags(GOLDEN_VARIANTS[key]()), key).toEqual({})
    // Gol sütunu yok: form satırı yok ama satır doğrulanır, sıra satırı yazılır.
    expect(tableFlags(GOLDEN_VARIANTS.golSutunuYok())).toEqual({ 'Kuzey Yıldızı': [true, true, false, false] })
    expect(tableFlags(GOLDEN_VARIANTS.formVeCsYok())).toEqual({ 'Kuzey Yıldızı': [true, true, true, true] })
    expect(tableFlags(GOLDEN_VARIANTS.tablodaYok())).toEqual({ 'Kuzey Yıldızı': [false, true, false, true] })
  })
})
