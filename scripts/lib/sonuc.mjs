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
  // Değer yazılır ama şüphelidir: FootyStats eksik kart/korner verisini bazen 0 olarak verir (ör. 18 Aralık
  // Bayern – Bremen: API 0-0 kart, elle 4-3). Admin önizlemesinde gösterilir.
  const uyari = []
  if (fields.cardsHome === 0 && fields.cardsAway === 0) uyari.push('kart0-0')
  if (fields.cornersHome === 0 && fields.cornersAway === 0) uyari.push('korner0-0')
  return { fields, eksik, uyari }
}

/** API durumunu sonuç dosyasındaki duruma çevirir */
export function resultState(m, nowUnix) {
  const s = String(m.status ?? '').toLowerCase()
  if (s === 'complete') return 'bitti'
  if (s === 'suspended' || s === 'postponed') return 'ertelendi'
  if (s === 'canceled' || s === 'cancelled' || s === 'abandoned') return 'iptal'
  return m.date_unix <= nowUnix ? 'devam' : 'baslamadi'
}
