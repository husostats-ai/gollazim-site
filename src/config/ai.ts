// Yapay zekâ analizi ayarları. Site hiçbir yapay zekâ servisine bağlanmaz:
// prompt üretir, kullanıcı onu kendi uygulamasına yapıştırır ve cevabı geri getirir.

import type { CategoryId } from './categories'

export type AiProvider = 'chatgpt' | 'gemini' | 'claude'
export type AiDecision = 'strong' | 'medium' | 'weak' | 'reject'

/** Yönergedeki "{tarih}" yeri: prompt üretilirken bugünün tarihiyle doldurulur (providerInstruction) */
export const DATE_PLACEHOLDER = '{tarih}'

/**
 * Prompt'un sonundaki yönerge, hedef yapay zekâya göre. Veri bloğu ve KURALLAR üçünde aynıdır; yalnızca bu
 * bölüm değişir. Metin şablondur: {tarih} prompt üretilirken doldurulur.
 */
export const AI_PROVIDERS: { id: AiProvider; label: string; instruction: string }[] = [
  {
    id: 'chatgpt',
    label: 'ChatGPT',
    instruction:
      'ChatGPT için yönerge: Bugünün tarihi {tarih}. Cevap vermeden önce web arama (Search) özelliğini aç. Her maç için güncel sakatlık, cezalı oyuncu, muhtemel kadro, rotasyon ve motivasyon (puan durumu, maçın önemi) bilgisini araştır. Eğitim verindeki eski sezon bilgilerini güncelmiş gibi kullanma. Bulduğun bilgiyi gerekçede kullan ve kaynağın adını gerekçenin sonuna parantez içinde yaz. Arama yapamıyorsan ya da bilgi bulamadıysan bunu "bilinmiyor" diye belirt.',
  },
  {
    id: 'gemini',
    label: 'Gemini',
    instruction:
      'Gemini için yönerge: Bugünün tarihi {tarih}. Google Arama\'yı kullan; her maç için güncel sakatlık, cezalı oyuncu, muhtemel kadro, rotasyon ve motivasyon (puan durumu, maçın önemi) bilgisini araştır. Eğitim verindeki eski sezon bilgilerini güncelmiş gibi kullanma. Yalnızca gerçekten bulduğun kaynağın adını gerekçenin sonuna parantez içinde yaz; kaynak ya da bağlantı uydurma, bulamadıysan "bilinmiyor" yaz. Cevabın yalnızca #numara ile başlayan satırlardan oluşsun; giriş, açıklama, tablo, başlık, madde işareti veya kalın yazı ekleme.',
  },
  {
    id: 'claude',
    label: 'Claude',
    instruction:
      'Claude için yönerge: Bugünün tarihi {tarih}. Web arama ya da araştırma aracın varsa kullan; her maç için güncel sakatlık, cezalı oyuncu, muhtemel kadro, rotasyon ve motivasyon (puan durumu, maçın önemi) bilgisini araştır. Eğitim verindeki eski sezon bilgilerini güncelmiş gibi kullanma; araç yoksa güncel kadro bilgisi uydurma, "bilinmiyor" yaz. Bulduğun bilgiyi gerekçede kullan ve kaynağın adını gerekçenin sonuna parantez içinde yaz. Cevabın yalnızca #numara ile başlayan satırlardan oluşsun; giriş, açıklama, kapanış cümlesi, başlık veya kalın yazı ekleme.',
  },
]

/** Seçilen yapay zekânın yönergesi, {tarih} doldurulmuş olarak ("20 Aralık 2026 Pazar") */
export const providerInstruction = (id: AiProvider, todayLabel: string): string =>
  AI_PROVIDERS.find((p) => p.id === id)!.instruction.split(DATE_PLACEHOLDER).join(todayLabel)

/**
 * Geçmiş ölçümde %100 gösterilen hazır yüzdelerin gerçekleşme oranı (yuvarlanmış). KURALLAR'daki
 * "yüzde olasılık değildir" maddesine yazılır; yeni ölçümde yalnızca bu sayı güncellenir.
 * Kaynak: ~/gollazim-analiz/hazir-yuzde-bant-analizi-2026-12-13.md (%100 bandı: 181/246 = %73,6).
 */
export const AI_PERCENT100_HIT_RATE = 73

/**
 * Yapay zekâya kategori bazında karar sorulan listeler. Diğer listelerdeki (2. yarı, korner,
 * kart, Taraf & Gol…) öneriler için karar istenmez ve o kartlarda karar gösterilmez.
 */
export const AI_CATEGORY_IDS: readonly CategoryId[] = ['over25', 'ht05', 'btts', 'over25btts']
export const isAiCategory = (id: CategoryId): boolean => AI_CATEGORY_IDS.includes(id)

/** approved: yapay zekâ maçı oynanabilir buldu (istatistikte "onay" sayılır) */
export const AI_DECISIONS: { id: AiDecision; label: string; approved: boolean }[] = [
  { id: 'strong', label: 'Güçlü', approved: true },
  { id: 'medium', label: 'Orta', approved: true },
  { id: 'weak', label: 'Zayıf', approved: false },
  { id: 'reject', label: 'Eleme', approved: false },
]

export const providerLabel = (id: AiProvider): string => AI_PROVIDERS.find((p) => p.id === id)!.label
export const decisionLabel = (id: AiDecision): string => AI_DECISIONS.find((d) => d.id === id)!.label
export const isApproved = (id: AiDecision): boolean => AI_DECISIONS.find((d) => d.id === id)!.approved

/** Bir prompt parçasındaki en fazla maç sayısı */
export const AI_CHUNK_SIZE = 20

/**
 * AI ANALİZİ (CSV) prompt'unun sürümü. csv-v1: lig tablosu satırı olmayan ilk sürüm; csv-v2: maç bloğunda
 * "Lig tablosu" satırı; csv-v3: "Piyasa" ve "Gol modeli" yalnızca sorulan kategoriler, API takım verisi
 * satırları, "yüzde olasılık değildir" maddesi ve yapay zekâya göre yönerge (tarihli).
 * Yalnızca kayıttır (prompt kopyası ve karar kaydı); istatistik bu alana bakmaz.
 */
export type AiPromptVersion = 'csv-v1' | 'csv-v2' | 'csv-v3'
export const AI_PROMPT_VERSION: AiPromptVersion = 'csv-v3'
/** Alanı olmayan kayıt (bu özellikten önce kopyalanmış prompt ya da kaydedilmiş karar) csv-v1 sayılır */
export const promptVersionOf = (record: { promptVersion?: AiPromptVersion }): AiPromptVersion => record.promptVersion ?? 'csv-v1'
