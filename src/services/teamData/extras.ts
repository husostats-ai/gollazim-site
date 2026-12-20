import type { Match, PlayerNote } from '../../types'

// Kart ve AI prompt'u için "En çok gol atanlar" ve "Son maçlarda yok" metinleri (API oyuncu verisi).
// Yalnızca bilgi: analize, yüzdeye, yıldıza, sıralamaya, dondurmaya ve üye paketine girmez.

export const SCORERS_TITLE = 'En çok gol atanlar'
export const SCORERS_DISCLAIMER = 'bilgi notu, tahmin değildir'
export const ABSENCES_LABEL = 'Son maçlarda yok'
export const ABSENCES_DISCLAIMER = 'sakatlık/ceza doğrulanmış değildir'
export const PROMPT_ABSENCES_LABEL = 'Olası eksikler (API verisinden, doğrulanmış sakatlık/ceza değildir)'
export const PROMPT_ABSENCES_RULE = "Güncel sakatlık ve ceza bilgisini güvenilir kaynaklardan kontrol et ve belirt; bulamazsan 'doğrulanamadı' yaz."

const dateFmt = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' })

/** "18.10.2026"; tarih yoksa "tarih yok" */
export const lastMatchText = (iso: string | null): string => (iso && !Number.isNaN(Date.parse(iso)) ? dateFmt.format(new Date(iso)) : 'tarih yok')

/** "Martin Ødegaard · 5 gol (15 maç)" */
export const scorerText = (p: PlayerNote): string => `${p.name} · ${p.goals} gol (${p.apps} maç)`

/** "Bukayo Saka (18.10.2026)" */
export const absenceText = (p: PlayerNote): string => `${p.name} (${lastMatchText(p.lastMatch)})`

export type ExtraSide = 'home' | 'away'

/** Maçın tarafları ve verisi olanlar */
export function sideExtras(match: Match): { side: ExtraSide; team: string; scorers: PlayerNote[]; absences: PlayerNote[] }[] {
  const ex = match.teamExtras
  if (!ex) return []
  return (['home', 'away'] as const).map((side) => ({ side, team: side === 'home' ? match.home : match.away, scorers: ex[side]?.scorers ?? [], absences: ex[side]?.absences ?? [] }))
}

/** AI prompt'undaki satır; hiçbir tarafta olası eksik yoksa null */
export function promptAbsencesLine(match: Match): string | null {
  const parts = sideExtras(match)
    .filter((s) => s.absences.length > 0)
    .map((s) => `${s.side === 'home' ? 'ev' : 'deplasman'} ${s.team}: ${s.absences.map(absenceText).join(', ')}`)
  return parts.length > 0 ? `${PROMPT_ABSENCES_LABEL}: ${parts.join(' ; ')}` : null
}
