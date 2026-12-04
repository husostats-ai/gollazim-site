// Yapıştırılan tablo seçili lige mi ait? Yalnızca uyarı içindir: kaydetmeyi engellemez, onay ister.
// Ölçü: eşleşen takım sayısı / min(CSV'deki takım sayısı, tablodaki satır sayısı). Küçük olana bölünür ki
// CSV'de henüz az takımı olan lig ya da gruplara bölünmüş tablo (AFC Doğu/Batı) yanlış uyarı vermesin;
// başka bir ligin tablosunda iki yönde de eşleşme yok denecek kadar azdır.
// Eşik %50: 4 Aralık yedeğindeki 251 tablo görüntüsünde bilinen üç yanlış yapıştırma (La Liga'ya Serie A,
// League Two'ya League One) %0, iki şüpheli görüntü %17 ve %31; doğru tabloların en düşüğü %50.

/** Bu oranın ALTINDA kalan tablo seçili ligle uyuşmuyor sayılır */
export const LEAGUE_FIT_MIN = 0.5

export const LEAGUE_MISMATCH_TEXT = 'Bu tablo seçili ligle uyuşmuyor, yapıştırdığınız tablo başka bir lig olabilir.'
export const LEAGUE_MISMATCH_CONFIRM = `${LEAGUE_MISMATCH_TEXT} Yine de kaydedilsin mi?`

export interface LeagueFit {
  /** Seçili ligin CSV takımlarından tabloda karşılığı bulunan */
  matched: number
  csvTeams: number
  rows: number
  /** matched / min(csvTeams, rows) */
  ratio: number
  mismatch: boolean
}

/** CSV'de takım ya da tabloda satır yoksa ölçülemez: null (uyarı yok) */
export function leagueFit(matched: number, csvTeams: number, rows: number): LeagueFit | null {
  if (csvTeams === 0 || rows === 0) return null
  const ratio = matched / Math.min(csvTeams, rows)
  return { matched, csvTeams, rows, ratio, mismatch: ratio < LEAGUE_FIT_MIN }
}

/** "CSV'deki 20 takımdan 0 tanesi bu tabloda (%0)" */
export const leagueFitDetail = (fit: LeagueFit): string =>
  `Seçili ligin CSV’deki ${fit.csvTeams} takımından ${fit.matched} tanesi bu ${fit.rows} satırlık tabloda bulundu (%${Math.round(fit.ratio * 100)}).`
