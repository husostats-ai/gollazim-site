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
const PAYLOAD: Record<string, string> = {
  dogrulanmis: '14e0b5f9b9dea6df2e6efc86348e3e26f250782f3fd25925161362d926e0fa6c',
  ppgFarkli: '8ffafc4306ca7c37d34c2dfd156333619741a6eea423c83fcba48189ba8cc049',
  ppgYok: 'b9e94f1310e0e49fcf932ac48d583f071bddca6f721ca2a65bd44a0594fa70c3',
  eskiGoruntu: 'b9e94f1310e0e49fcf932ac48d583f071bddca6f721ca2a65bd44a0594fa70c3',
  golSutunuYok: 'b82a3576e79f3b4ddb6e3cbc2ae98dbbdb64c12e71d0478ae3faefd7c77a48d5',
  formVeCsYok: '3afde4b0ae37df599ff88e62ed1a9945bdd2ee96ba985f6bcdff5fdddb8ee789',
  tablodaYok: 'cec1dd55d75b344d89d4531adcfe418ae52dc047dfc96049d6c33e160c259666',
  gecmisYok: 'b9e94f1310e0e49fcf932ac48d583f071bddca6f721ca2a65bd44a0594fa70c3',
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
