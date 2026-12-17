// AÇIK (ŞİFRESİZ) "Günün paylaşılanları" dosyasının (acik.json) denetimi. Yayın komutu
// (scripts/yayinla.mjs) göndermeden önce dosyayı buradan geçirir; aynı kurallar uygulamada
// src/services/member/openSchema.ts içindedir (iki tarafın aynı kararı verdiği testle denetlenir).
//
// Kurallar: biçim birebir; üst düzeyde yalnızca acikVersion, day, items; her satırda yalnızca
// league, home, away, time, category, percent, stars (izin listesi). Oran, not, sonuç, kimlik,
// zaman damgası, üye bilgisi ya da başka alan bulunan dosya reddedilir. Boyut ve satır sınırı vardır.

export const OPEN_FORMAT_VERSION = 1
export const MAX_OPEN_BYTES = 64 * 1024
export const MAX_OPEN_ITEMS = 120
const MAX_TEXT = 80
const TOP_KEYS = ['acikVersion', 'day', 'items']
const ITEM_KEYS = ['away', 'category', 'home', 'league', 'percent', 'stars', 'time']
/** Şifreli pakette, yedekte ya da anahtar yedeğinde bulunan alanlar: açık dosyada hiçbiri olamaz */
const SECRET_MARKERS = ['"ciphertext"', '"slots"', '"kek"', '"idKey"', '"siteSalt"', '"members"', '"password"', '"sifre"', '"uploads"', '"picks"', '"results"', '"stats"', '"texts"']

const keysOf = (value) => Object.keys(value).sort().join(',')
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value) => typeof value === 'string' && value.trim() !== '' && value.length <= MAX_TEXT

/** { ok, problems, day, items, bytes } */
export function checkOpenText(text) {
  const problems = []
  const bytes = Buffer.byteLength(text, 'utf8')
  const out = (extra = {}) => ({ ok: problems.length === 0, problems, day: null, items: 0, bytes, ...extra })
  if (bytes > MAX_OPEN_BYTES) problems.push(`dosya çok büyük (${bytes} bayt, sınır ${MAX_OPEN_BYTES})`)
  const markers = SECRET_MARKERS.filter((m) => text.includes(m))
  if (markers.length > 0) problems.push(`açık dosyada olmaması gereken alanlar: ${markers.join(', ')}`)
  let data
  try {
    data = JSON.parse(text)
  } catch {
    problems.push('JSON değil')
    return out()
  }
  if (!isObject(data)) {
    problems.push('nesne değil')
    return out()
  }
  if (keysOf(data) !== TOP_KEYS.join(',')) problems.push(`üst düzey alanlar izinli kümeden farklı: ${keysOf(data)}`)
  if (data.acikVersion !== OPEN_FORMAT_VERSION) problems.push(`acikVersion ${OPEN_FORMAT_VERSION} değil`)
  if (typeof data.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.day)) problems.push('gün YYYY-MM-DD değil')
  const items = Array.isArray(data.items) ? data.items : []
  if (!Array.isArray(data.items)) problems.push('items dizi değil')
  if (items.length > MAX_OPEN_ITEMS) problems.push(`${items.length} satır (en fazla ${MAX_OPEN_ITEMS})`)
  items.forEach((item, i) => {
    const where = `satır ${i + 1}`
    if (!isObject(item) || keysOf(item) !== ITEM_KEYS.join(',')) return problems.push(`${where}: alanlar izinli kümeden farklı (${isObject(item) ? keysOf(item) : typeof item})`)
    for (const key of ['home', 'away', 'category']) if (!isText(item[key])) problems.push(`${where}: ${key} geçersiz`)
    if (item.league !== null && !isText(item.league)) problems.push(`${where}: league geçersiz`)
    if (item.time !== null && !(typeof item.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.time))) problems.push(`${where}: time HH:mm değil`)
    if (!Number.isInteger(item.percent) || item.percent < 0 || item.percent > 100) problems.push(`${where}: percent 0-100 tam sayı değil`)
    if (!Number.isInteger(item.stars) || item.stars < 1 || item.stars > 5) problems.push(`${where}: stars 1-5 değil`)
  })
  return out({ day: typeof data.day === 'string' ? data.day : null, items: items.length })
}
