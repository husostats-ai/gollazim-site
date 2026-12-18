// Admin "Karma görsel"in giriş metinleri. Yalnızca karma görselin İLK sayfasında yazar;
// uyarı metni (DISCLAIMER, 18+) bunlardan ayrıdır ve her sayfada vardır.
// Yer tutucular: {kategori} = günde en az bir listelenmiş maçı olan kategori sayısı,
// {mac} = günün listelerinde yer alan benzersiz maç sayısı, {tarih} = "17 Aralık".
// "Bugün" geçen metinlerin, görselin günü bugün değilken kullanılan tarihli eşi vardır.
// Nötr dil: "listelendi"; tavsiye, garanti ya da kazanç ifadesi kullanılmaz.

export const MIXED_STORY_INTRO = {
  /** İki ya da daha çok kategori */
  headline: '{kategori} farklı kategorideki taramalarımızdan bazıları',
  /** Tek kategori, görselin günü bugün */
  headlineSingleToday: 'Bugünün taramalarından',
  /** Tek kategori, başka bir gün */
  headlineSingleOtherDay: '{tarih} taramalarından',
  /** Listelenen maç sayısı, görselin günü bugün */
  listedToday: 'Bugün sitemizde {mac} maç analizi listelendi',
  /** Listelenen maç sayısı, başka bir gün */
  listedOtherDay: '{tarih} sitemizde {mac} maç analizi listelendi',
} as const

export type MixedStoryIntroTexts = { [K in keyof typeof MIXED_STORY_INTRO]: string }

/** Karma görselin alt marka satırına, Instagram'ın yanına eklenen X hesabı ("Instagram: @gollazim · X: @footveri") */
export const MIXED_STORY_X = { label: 'X:', value: '@footveri' } as const

// ── Karma SONUÇ görseli ─────────────────────────────────────────────────────────────────
// Bir günün paylaşılan (maç + kategori) çiftlerinin sonuçları. Paylaşım kaydı DEĞİLDİR: önizleme ve
// indirme kayıt açmaz, mevcut kayıtları değiştirmez. Nötr dil: "gerçekleşti / gerçekleşmedi";
// tavsiye, garanti, kesinlik ya da bahis ifadesi kullanılmaz.
// Yer tutucular: {kategori} = seçili çiftlerdeki farklı kategori sayısı, {etiket} = tek kategorinin adı,
// {x} = sonuçlanmış seçili çift, {y} = gerçekleşen, {yuzde} = Y/X tam sayı yüzde, {tarih} = "17 Aralık".

export const MIXED_RESULT_TEXTS = {
  /** Üç satırlık başlığın orta ve son satırı; ilk satır görselin günüdür ("17 ARALIK") */
  title: 'KARMA LİSTE',
  tail: 'SONUÇLARI',
  /** İki ya da daha çok kategori */
  headline: '{kategori} farklı kategorideki taramalarımızın sonuçları',
  /** Tek kategori */
  headlineSingle: '{etiket} taramalarımızın sonuçları',
  /** Sonuçlanmış en az bir çift varken */
  summary: '{x} analiz sonuçlandı · {y} tanesi gerçekleşti',
  /** Yüzde (kategori sonuç görselindeki kural: Y/X, tam sayıya yuvarlanır) ve n */
  percent: '%{yuzde} (n={x})',
  /** Seçili çiftlerin hiçbiri sonuçlanmamışken */
  noDecided: 'Seçili analizlerin sonucu henüz girilmedi',
  /** Sonucu girilmemiş satır sayısı (sayaçlara girmez) */
  pending: '{z} analiz sonucu bekliyor',
} as const

/** Satırlardaki sonuç etiketleri (kategori sonuç görselindeki "Tuttu / Tutmadı" yerine nötr dil) */
export const MIXED_RESULT_LABELS = {
  won: 'Gerçekleşti',
  lost: 'Gerçekleşmedi',
  void: 'Değerlendirilemedi',
  pending: 'Bekliyor',
} as const

export type MixedResultTexts = { [K in keyof typeof MIXED_RESULT_TEXTS]: string }
