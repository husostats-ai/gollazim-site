// Widget uyarı dosyasının (uyari-ham.json) denetimi. Yayın komutu (scripts/yayinla.mjs) şifrelemeden önce
// dosyayı buradan geçirir; admin'in ürettiği dosya da testte buradan geçirilir (iki taraf aynı kuralı uygular).
//
// Biçim birebir: üst düzeyde yalnızca uyariVersion, day, generatedAt, esik, minMac, items; her öğede yalnızca
// league, home, away, time, iyListe, lines; her satırda yalnızca category, hit, n, percent. Başka alan, maç
// kimliği, istatistik, üye bilgisi ya da şifreli paket izi bulunan dosya reddedilir.

export const UYARI_FORMAT_VERSION = 1
export const MAX_UYARI_BYTES = 64 * 1024
export const MAX_UYARI_ITEMS = 200
const MAX_TEXT = 80
const TOP_KEYS = ['day', 'esik', 'generatedAt', 'items', 'minMac', 'uyariVersion']
const ITEM_KEYS = ['away', 'home', 'iyListe', 'league', 'lines', 'time']
const LINE_KEYS = ['category', 'hit', 'n', 'percent']
const SECRET_MARKERS = ['"ciphertext"', '"slots"', '"kek"', '"idKey"', '"siteSalt"', '"members"', '"password"', '"sifre"', '"uploads"', '"picks"', '"results"', '"stats"', '"texts"']

const keysOf = (value) => Object.keys(value).sort().join(',')
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value) => typeof value === 'string' && value.trim() !== '' && value.length <= MAX_TEXT
const isCount = (value) => Number.isInteger(value) && value >= 0

/** { ok, problems, day, items, lines, bytes } */
export function checkUyariText(text) {
  const problems = []
  const bytes = new TextEncoder().encode(text).length
  const out = (extra = {}) => ({ ok: problems.length === 0, problems, day: null, items: 0, lines: 0, bytes, ...extra })
  if (bytes > MAX_UYARI_BYTES) problems.push(`dosya çok büyük (${bytes} bayt, sınır ${MAX_UYARI_BYTES})`)
  const markers = SECRET_MARKERS.filter((m) => text.includes(m))
  if (markers.length > 0) problems.push(`uyarı dosyasında olmaması gereken alanlar: ${markers.join(', ')}`)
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
  if (data.uyariVersion !== UYARI_FORMAT_VERSION) problems.push(`uyariVersion ${UYARI_FORMAT_VERSION} değil`)
  if (typeof data.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.day)) problems.push('gün YYYY-MM-DD değil')
  if (typeof data.generatedAt !== 'string' || Number.isNaN(Date.parse(data.generatedAt))) problems.push('generatedAt geçerli zaman değil')
  if (!Number.isInteger(data.esik) || data.esik < 1 || data.esik > 100) problems.push('esik 1-100 tam sayı değil')
  if (!Number.isInteger(data.minMac) || data.minMac < 1) problems.push('minMac pozitif tam sayı değil')
  const items = Array.isArray(data.items) ? data.items : []
  if (!Array.isArray(data.items)) problems.push('items dizi değil')
  if (items.length > MAX_UYARI_ITEMS) problems.push(`${items.length} öğe (en fazla ${MAX_UYARI_ITEMS})`)
  let lines = 0
  items.forEach((item, i) => {
    const where = `öğe ${i + 1}`
    if (!isObject(item) || keysOf(item) !== ITEM_KEYS.join(',')) return problems.push(`${where}: alanlar izinli kümeden farklı (${isObject(item) ? keysOf(item) : typeof item})`)
    for (const key of ['home', 'away']) if (!isText(item[key])) problems.push(`${where}: ${key} geçersiz`)
    if (item.league !== null && !isText(item.league)) problems.push(`${where}: league geçersiz`)
    if (!(typeof item.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.time))) problems.push(`${where}: time HH:mm değil`)
    if (typeof item.iyListe !== 'boolean') problems.push(`${where}: iyListe true/false değil`)
    if (!Array.isArray(item.lines)) return problems.push(`${where}: lines dizi değil`)
    if (item.iyListe !== true && item.lines.length === 0) problems.push(`${where}: ne İY listesinde ne de lig satırı var`)
    item.lines.forEach((line, j) => {
      lines++
      const at = `${where} satır ${j + 1}`
      if (!isObject(line) || keysOf(line) !== LINE_KEYS.join(',')) return problems.push(`${at}: alanlar izinli kümeden farklı`)
      if (!isText(line.category)) problems.push(`${at}: category geçersiz`)
      if (!isCount(line.hit) || !isCount(line.n) || line.n === 0 || line.hit > line.n) problems.push(`${at}: hit/n geçersiz`)
      if (typeof line.percent !== 'number' || line.percent < 0 || line.percent > 100) problems.push(`${at}: percent 0-100 değil`)
      else if (isCount(line.hit) && isCount(line.n) && line.n > 0 && Math.abs(line.percent - Math.round((line.hit / line.n) * 1000) / 10) > 0.05) problems.push(`${at}: percent hit/n ile uyuşmuyor`)
      if (isCount(line.hit) && isCount(line.n) && Number.isInteger(data.esik) && Number.isInteger(data.minMac) && (line.n < data.minMac || line.hit * 100 < data.esik * line.n))
        problems.push(`${at}: eşiğin altında (${line.hit}/${line.n})`)
    })
  })
  return out({ day: typeof data.day === 'string' ? data.day : null, items: items.length, lines })
}
