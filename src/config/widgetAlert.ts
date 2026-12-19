import { MAX_MATCHES_PER_CATEGORY } from './categories'

/**
 * Telefon widget'ının maç uyarıları: TEK ayar yeri. Admin "Widget uyarı dosyası indir" (uyari-ham.json)
 * bu değerlerle kurar; widget (~/gollazim-widget, Config.kt) DAKIKA_ONCE'yi aynı değerle kullanır.
 * Değiştirirseniz widget'taki Config.kt'yi de eşitleyin (uyarı dosyasında dakika taşınmaz).
 *
 * - ESIK_YUZDE / MIN_MAC: lig + kategori geçmiş gerçekleşme oranı (Bugünün ligleri tablosuyla aynı sayım)
 *   en az ESIK_YUZDE VE sonuçlanmış kayıt en az MIN_MAC ise "lig satırı" yazılır; yalnızca maç o gün O KATEGORİNİN
 *   listesindeyse (başka kategoride listelenmesi yetmez). Değerlendirilemedi sayılmaz.
 * - KATEGORILER: lig satırının bakıldığı kategoriler (bu sırayla yazılır).
 * - IY_LISTE_MAX: İY 0.5 ÜST listesinden alınan en fazla maç (listenin kendi sınırıyla aynı, 15).
 * - GUNLUK_SINIR: günlük bildirim sınırı; null = sınır yok.
 * - DAKIKA_ONCE: bildirimin maç başlamadan kaç dakika önce geleceği (widget kullanır).
 */
export const WIDGET_ALERT = {
  ESIK_YUZDE: 80,
  MIN_MAC: 10,
  DAKIKA_ONCE: 15,
  KATEGORILER: ['ht05', 'sh05', 'btts', 'over25'],
  IY_LISTE_MAX: 15,
  GUNLUK_SINIR: null,
} as const satisfies {
  ESIK_YUZDE: number
  MIN_MAC: number
  DAKIKA_ONCE: number
  KATEGORILER: readonly string[]
  IY_LISTE_MAX: number
  GUNLUK_SINIR: number | null
}

// İY listesi sınırı kategori listesinin sınırını aşamaz (ikinci bir seçim kuralı olmasın).
if (WIDGET_ALERT.IY_LISTE_MAX > MAX_MATCHES_PER_CATEGORY) throw new Error('IY_LISTE_MAX kategori listesi sınırından büyük olamaz')
