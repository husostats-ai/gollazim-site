import { SAMPLE_DATA_VERSION, SAMPLE_LIMIT } from '../../config/samplePage'
import { sampleWindow } from '../../sample/window'
import type { SampleClosed, SampleOpen } from '../../sample/data'
import type { MemberPayload } from '../member/payload'

// Örnek sayfa verisi, üye yayın paketinin (şifrelenmeden önceki) seçilen günündeki listelerden türetilir:
// kategoriler ve sıra üyelerin gördüğüyle aynıdır; her listenin yalnızca ilk SAMPLE_LIMIT öğesi alınır.
// Alanlar tek tek kopyalanır: model, yıldız, geçmiş veri, piyasa, AI, not, form, sıra, sonuç ve diğer günler GİRMEZ.

export function buildSampleData(payload: MemberPayload, day: string): SampleOpen {
  const source = payload.days.find((d) => d.date === day)
  if (!source) throw new Error(`Pakette ${day} günü yok`)
  const lists = source.lists
    .filter((list) => list.items.length > 0)
    .map((list) => ({
      categoryId: list.categoryId,
      items: list.items.slice(0, SAMPLE_LIMIT).map((item) => {
        const match = source.matches[item.match]
        return { home: match.home, away: match.away, league: match.league ?? null, time: match.time ?? null, percent: item.percent }
      }),
    }))
  return { v: SAMPLE_DATA_VERSION, day, ...sampleWindow(day), lists }
}

export const CLOSED_SAMPLE: SampleClosed = { v: SAMPLE_DATA_VERSION, closed: true }

export const sampleFileName = (day: string): string => `ornek-${day}.json`
