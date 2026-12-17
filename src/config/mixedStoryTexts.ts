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
