/**
 * `npm run sonuc-cek` yardımcıları: FootyStats maç kaydını admin sonuç formunun alanlarına çevirir.
 * Ağ ve dosya işi yoktur; birim testleri için ayrı tutulur.
 */

/** Sonuç dosyasının türü ve sürümü (admin içe aktarma bu ikisini denetler) */
export const RESULT_FILE_TYPE = 'gollazim-api-sonuc'
export const RESULT_FILE_VERSION = 1

/** Kayıt alanı: sıfır veya pozitif tam sayı; -1/-2 ve diğer her şey "veri yok" (null) */
const count = (v) => (Number.isInteger(v) && v >= 0 ? v : null)

/**
 * Takımın toplam kartı: sarı + kırmızı, kırmızı 1 sayılır (admin formu: "Toplam kart (sarı + kırmızı)").
 * API'nin cards_num alanı kırmızıyı 2 saydığı için kullanılmaz. İki alandan biri yoksa null.
 */
export function totalCards(yellow, red) {
  const y = count(yellow)
  const r = count(red)
  return y === null || r === null ? null : y + r
}

/**
 * Biten bir API maçını formdaki alanlara çevirir. 2. yarı yazılmaz (admin hesaplar).
 * eksik: doldurulamayan alan çiftleri (İY skoru yoksa admin "Tamamlandı" olarak kaydedemez).
 */
export function resultFields(m) {
  const fields = {
    htHome: count(m.ht_goals_team_a),
    htAway: count(m.ht_goals_team_b),
    ftHome: count(m.homeGoalCount),
    ftAway: count(m.awayGoalCount),
    cornersHome: count(m.team_a_corners),
    cornersAway: count(m.team_b_corners),
    cardsHome: totalCards(m.team_a_yellow_cards, m.team_a_red_cards),
    cardsAway: totalCards(m.team_b_yellow_cards, m.team_b_red_cards),
  }
  // Çiftin bir yanı yoksa ikisi de boş: admin formu iki değeri birlikte ister
  const eksik = []
  for (const [label, h, a] of [['ilkYari', 'htHome', 'htAway'], ['macSonucu', 'ftHome', 'ftAway'], ['korner', 'cornersHome', 'cornersAway'], ['kart', 'cardsHome', 'cardsAway']]) {
    if (fields[h] === null || fields[a] === null) {
      fields[h] = null
      fields[a] = null
      eksik.push(label)
    }
  }
  // İY golü maç sonundakinden büyükse kayıt tutarsız: İY boş bırakılır ve işaretlenir
  if (fields.htHome !== null && fields.ftHome !== null && (fields.htHome > fields.ftHome || fields.htAway > fields.ftAway)) {
    fields.htHome = null
    fields.htAway = null
    eksik.push('ilkYariTutarsiz')
  }
  // Toplam 0 doğrulanamaz: FootyStats eksik kart/korner verisini 0 olarak verebiliyor (ör. 18 Aralık Bayern – Bremen:
  // API 0-0 kart, elle 4-3). Alan boş aktarılır (kategori "değerlendirilemedi" kalır) ve işaretlenir.
  const dogrulanamadi = []
  for (const [label, h, a] of [['kart', 'cardsHome', 'cardsAway'], ['korner', 'cornersHome', 'cornersAway']]) {
    if (fields[h] === 0 && fields[a] === 0) {
      fields[h] = null
      fields[a] = null
      dogrulanamadi.push(label)
    }
  }
  // İY skoru ile gol dakikaları (45' ve öncesi, 45+ dahil) karşılaştırılır; düzeltme yapılmaz, yalnızca uyarı.
  const golDakikalari = { home: minutesOf(m.homeGoals), away: minutesOf(m.awayGoals) }
  const uyari = []
  if (htMinuteMismatch(fields, golDakikalari)) uyari.push('iyGolDakika')
  return { fields, eksik, dogrulanamadi, uyari, golDakikalari }
}

/** API gol dakikaları: dizi ya da JSON metni ("[\"13\",\"45+2\"]"); okunamazsa null */
export function minutesOf(v) {
  let list = v
  if (typeof v === 'string') {
    try {
      list = JSON.parse(v)
    } catch {
      return null
    }
  }
  return Array.isArray(list) ? list.map(String) : null
}

/** İlk yarı golü: dakikanın taban değeri 45 ve altı ("45+3" ilk yarı uzatmasıdır) */
export const firstHalfGoals = (minutes) => minutes.filter((x) => Number.parseInt(x, 10) <= 45).length

/**
 * İY skoru gol dakikalarıyla uyuşmuyor mu? Yalnızca dakika listesi maç sonucuyla tutarlıysa (gol sayısı = liste
 * uzunluğu) karar verilir; aksi halde dakika verisi eksik sayılır ve uyarı verilmez.
 */
export function htMinuteMismatch(fields, minutes) {
  const { htHome, htAway, ftHome, ftAway } = fields
  if (htHome === null || ftHome === null || !minutes.home || !minutes.away) return false
  if (minutes.home.length !== ftHome || minutes.away.length !== ftAway) return false
  return firstHalfGoals(minutes.home) !== htHome || firstHalfGoals(minutes.away) !== htAway
}

/** API durumunu sonuç dosyasındaki duruma çevirir */
export function resultState(m, nowUnix) {
  const s = String(m.status ?? '').toLowerCase()
  if (s === 'complete') return 'bitti'
  if (s === 'suspended' || s === 'postponed') return 'ertelendi'
  if (s === 'canceled' || s === 'cancelled' || s === 'abandoned') return 'iptal'
  return m.date_unix <= nowUnix ? 'devam' : 'baslamadi'
}
