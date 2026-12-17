// AÇIK (ŞİFRESİZ) "Günün paylaşılanları" dosyasının (acik.json) biçimi ve doğrulaması.
//
// Bu dosya şifreli üye paketinden (paket.json) tamamen ayrıdır: payloadVersion'a bağlı değildir,
// kendi sürüm alanı vardır (acikVersion). İçeriği, sosyal medya görselinde zaten görünen alanlarla
// sınırlıdır ve İZİN LİSTESİYLE yazılır/okunur: lig, ev/deplasman takım adı, başlama saati,
// kategori etiketi, görseldeki yüzde ve yıldız, gün. Oran, not, sonuç, kimlik, zaman damgası, üye
// bilgisi ya da başka hiçbir alan yoktur.
//
// Hem admin (dosyayı üretir) hem üye sitesi (dosyayı okur) bu modülü kullanır; bu yüzden yalnızca
// saf doğrulama içerir (analiz motoru, veri deposu ya da şifreleme içe aktarılmaz).

/** Bu sitenin yazdığı ve okuyabildiği en yüksek açık dosya sürümü */
export const ACIK_VERSION = 1

/** Açık dosyanın yayın deposundaki adı (şifreli paketin yanında) */
export const OPEN_LIST_FILE_NAME = 'acik.json'

/** Üst düzey alanlar (birebir) */
export const OPEN_LIST_KEYS = ['acikVersion', 'day', 'items'] as const
/** Her satırın alanları (birebir): görselde görünenler */
export const OPEN_ITEM_KEYS = ['away', 'category', 'home', 'league', 'percent', 'stars', 'time'] as const

/** Bir günde en fazla satır (paylaşılan çift sayısı bunun çok altındadır) */
export const MAX_OPEN_ITEMS = 120
/** Metin alanlarının en fazla uzunluğu */
export const MAX_OPEN_TEXT = 80
/** Dosyanın en büyük boyutu (bayt); yayın komutu da aynı sınırı uygular (scripts/lib/acik-denetim.mjs) */
export const MAX_OPEN_BYTES = 64 * 1024

export interface OpenItem {
  /** Lig adı; bilinmiyorsa null */
  league: string | null
  home: string
  away: string
  /** HH:mm, Türkiye saati; bilinmiyorsa null */
  time: string | null
  /** Kategori etiketi, görseldeki gibi ("2.5 ÜST") */
  category: string
  /** Görseldeki yüzde (0-100, tam sayı) */
  percent: number
  /** Görseldeki yıldız (1-5) */
  stars: number
}

export interface OpenList {
  acikVersion: typeof ACIK_VERSION
  /** YYYY-MM-DD: listenin ait olduğu gün (yayın günü) */
  day: string
  /** Saat sırasıyla */
  items: OpenItem[]
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const sameKeys = (value: Record<string, unknown>, keys: readonly string[]): boolean => Object.keys(value).sort().join(',') === [...keys].sort().join(',')
const text = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '' && value.length <= MAX_OPEN_TEXT
const DAY = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/** Bir satırı izin listesine göre denetler; geçerliyse yalnızca izinli alanlarla YENİ bir nesne döner */
function parseItem(value: unknown): OpenItem | null {
  if (!isObject(value) || !sameKeys(value, OPEN_ITEM_KEYS)) return null
  const { league, home, away, time, category, percent, stars } = value
  if (!text(home) || !text(away) || !text(category)) return null
  if (league !== null && !text(league)) return null
  if (time !== null && !(typeof time === 'string' && TIME.test(time))) return null
  if (!Number.isInteger(percent) || (percent as number) < 0 || (percent as number) > 100) return null
  if (!Number.isInteger(stars) || (stars as number) < 1 || (stars as number) > 5) return null
  return { league, home, away, time, category, percent: percent as number, stars: stars as number }
}

/**
 * Açık dosyayı doğrular. Biçim, sürüm, alan kümesi ya da bir satır bile geçersizse null döner
 * (üye sitesi o durumda "Şu an gösterilecek liste yok" der; hiçbir zaman çökmez). Bilinmeyen
 * (daha yeni) bir sürüm de null'dur: eski site yeni dosyayı yanlış okumaz.
 */
export function parseOpenList(value: unknown): OpenList | null {
  if (!isObject(value) || !sameKeys(value, OPEN_LIST_KEYS)) return null
  if (value.acikVersion !== ACIK_VERSION) return null
  if (typeof value.day !== 'string' || !DAY.test(value.day)) return null
  if (!Array.isArray(value.items) || value.items.length > MAX_OPEN_ITEMS) return null
  const items: OpenItem[] = []
  for (const raw of value.items) {
    const item = parseItem(raw)
    if (!item) return null
    items.push(item)
  }
  return { acikVersion: ACIK_VERSION, day: value.day, items }
}

/**
 * Açık dosyanın metni. Alanlar izin listesindeki sırayla TEK TEK yazılır (nesne yayılmaz):
 * çağıran yanlışlıkla fazladan alan verse de dosyaya giremez. Geçersiz liste için hata fırlatır.
 */
export function serializeOpenList(list: OpenList): string {
  const checked = parseOpenList(JSON.parse(JSON.stringify(list)) as unknown)
  if (!checked) throw new Error('Açık liste geçersiz; acik.json üretilmedi.')
  const items = checked.items.map((i) => ({ league: i.league, home: i.home, away: i.away, time: i.time, category: i.category, percent: i.percent, stars: i.stars }))
  const textOut = JSON.stringify({ acikVersion: checked.acikVersion, day: checked.day, items })
  if (new TextEncoder().encode(textOut).length > MAX_OPEN_BYTES) throw new Error('Açık liste çok büyük; acik.json üretilmedi.')
  return textOut
}
