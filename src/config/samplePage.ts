// Herkese açık, süreli "Günün örnek taraması" sayfasının sabitleri (https://husostats-ai.github.io/gollazim-ornek/).
// Sayfa kodu bu dosyayı içe aktarır: burada veri, anahtar ya da başka bir modüle bağımlılık OLMAZ.

/** "Telegram'a katıl" düğmesinin adresi. Davet bağlantısını değiştirmek için yalnızca bu satırı düzenleyin. */
export const SAMPLE_TELEGRAM_URL = 'https://t.me/gollazimanaliz'

/** Her kategoride gösterilen en fazla maç (üyelerin gördüğü 15'lik listenin ilk N'i) */
export const SAMPLE_LIMIT = 5

/** Açılış (D günü) ve kapanış (D+1 günü) saatleri, Europe/Istanbul */
export const SAMPLE_OPEN_TIME = '10:00'
export const SAMPLE_CLOSE_TIME = '08:00'

/** Sayfa verisinin dosya adı (sayfanın yanında) ve biçim sürümü */
export const SAMPLE_DATA_FILE = 'ornek.json'
export const SAMPLE_DATA_VERSION = 1

export const SAMPLE_TEXTS = {
  title: 'GÜNÜN ÖRNEK TARAMASI',
  disclaimer: 'Bu bir istatistik taramasıdır; bahis tavsiyesi değildir ve sonuç garantisi vermez. 18+',
  percentNote: 'Yüzde = geçmişte görülme sıklığı (olasılık değil)',
  membership: 'Üye olursanız her kategoride en güçlü 15 maçı görürsünüz.',
  contact: 'Üyelik için DM: @gollazim',
  telegram: "Telegram'a katıl",
  expired: 'Bu örnek sayfanın süresi doldu. Üyelik için DM: @gollazim',
  loadError: 'Sayfa yüklenemedi. Bağlantınızı kontrol edip sayfayı yenileyin.',
  limitNote: (limit: number) => `Her kategoride en güçlü ${limit} maç. Sıra, üye sayfasındaki sırayla aynıdır.`,
} as const
