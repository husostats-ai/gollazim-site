import { SAMPLE_CLOSE_TIME, SAMPLE_OPEN_TIME } from '../config/samplePage'

// Örnek sayfanın süre penceresi: D günü 10:00 (dahil) – D+1 günü 08:00 (hariç), Europe/Istanbul.
// Sınırlar mutlak an (ISO, UTC) olarak hesaplanır; ziyaretçinin saat dilimi sonucu değiştirmez.

const ZONE = 'Europe/Istanbul'
const parts = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** Anın İstanbul takvim günü ve saati: "YYYY-MM-DD HH:mm" */
const wall = (instant: Date): string => {
  const p = Object.fromEntries(parts.formatToParts(instant).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`
}

/** İstanbul'da verilen gün ve saate denk gelen an (ISO). Saat dilimi farkı Intl'den okunur, sabit yazılmaz. */
export function istanbulInstant(date: string, time: string): string {
  const target = Date.parse(`${date}T${time}:00Z`)
  let guess = target
  // Hedef duvar saatiyle bulunan duvar saati arasındaki fark kadar kaydırılır (iki adım yaz saati değişiminde de yeter).
  for (let i = 0; i < 2; i++) guess += target - Date.parse(`${wall(new Date(guess)).replace(' ', 'T')}:00Z`)
  return new Date(guess).toISOString()
}

const nextDay = (date: string): string => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

export interface SampleWindow {
  opensAt: string
  closesAt: string
}

/** D günü 10:00 – D+1 günü 08:00 */
export const sampleWindow = (day: string): SampleWindow => ({ opensAt: istanbulInstant(day, SAMPLE_OPEN_TIME), closesAt: istanbulInstant(nextDay(day), SAMPLE_CLOSE_TIME) })

/** Açılış dahil, kapanış hariç */
export const isOpenAt = (window: SampleWindow, now: Date): boolean => {
  const t = now.getTime()
  return t >= Date.parse(window.opensAt) && t < Date.parse(window.closesAt)
}
