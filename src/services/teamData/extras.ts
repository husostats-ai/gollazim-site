import type { Match, PlayerNote } from '../../types'

// Kart ve AI prompt'u için "En çok gol atanlar" ve "Son maçlarda kadroda yok" metinleri (API oyuncu verisi).
// Yalnızca bilgi: analize, yüzdeye, yıldıza, sıralamaya ve dondurmaya girmez. Üye paketine (sürüm 17) yalnızca
// services/teamData/memberTeam.ts üzerinden, alanlar tek tek yazılarak girer.

export const SCORERS_TITLE = 'En çok gol atanlar'
export const SCORERS_DISCLAIMER = 'bilgi notu, tahmin değildir'
/** Kart satırının başlığı (admin ve üye kartında aynı metin) */
export const ABSENCES_LABEL = 'Son maçlarda kadroda yok (veriye göre)'
/** Satırın altındaki uyarı; yalnızca satır varken (admin ve üye kartında aynı metin) */
export const ABSENCES_DISCLAIMER = 'Doğrulanmış sakatlık ya da ceza bilgisi değildir.'
export const PROMPT_ABSENCES_LABEL =
  "Olası eksikler (API verisinden: son lig maçlarında kadroda yok; parantezdeki 'son maçı' oyuncunun son oynadığı maçın tarihidir, sakatlık tarihi değildir; doğrulanmış sakatlık/ceza değildir)"
export const PROMPT_ABSENCES_RULE = "Güncel sakatlık ve ceza bilgisini güvenilir kaynaklardan kontrol et ve belirt; bulamazsan 'doğrulanamadı' yaz."

const dateFmt = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' })

/** "18.10.2026"; tarih yoksa "tarih yok" */
export const lastMatchText = (iso: string | null): string => (iso && !Number.isNaN(Date.parse(iso)) ? dateFmt.format(new Date(iso)) : 'tarih yok')

/** "Martin Ødegaard · 5 gol (15 maç)" */
export const scorerText = (p: PlayerNote): string => `${p.name} · ${p.goals} gol (${p.apps} maç)`

/** "18.10" (oyuncunun son oynadığı maçın günü, Türkiye saati); tarih yoksa null. Ayırıcı ortama göre değişmesin diye parçalardan. */
export const dayMonthText = (iso: string | null): string | null => {
  if (!iso || Number.isNaN(Date.parse(iso))) return null
  const parts = dateFmt.formatToParts(new Date(iso))
  const part = (type: 'day' | 'month') => parts.find((p) => p.type === type)?.value ?? ''
  return `${part('day')}.${part('month')}`
}

/** "Bukayo Saka (son maçı 18.10)": tarih, oyuncunun son oynadığı maçındır (sakatlık tarihi değil); yoksa yalnızca ad */
export const absenceText = (p: PlayerNote): string => {
  const day = dayMonthText(p.lastMatch)
  return day ? `${p.name} (son maçı ${day})` : p.name
}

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

// ---------------------------------------------------------------- H2H ve ilk 30 dakika (Takım notları'nda bilgi notu)

/** Takım notları bölümündeki bilgi satırı (yalnızca gösterim) */
export interface InfoNote {
  key: string
  /** Satırın kalın başlığı (takım adları ya da takım) */
  subject: string
  label: string
  value: string
  detail: string
}

const yearFmt = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', year: 'numeric' })
const oneDecimal = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** H2H notu: takım adlarıyla (saha değiştiği için ev/dep değil) */
export function h2hNote(match: Match): InfoNote | null {
  const h = match.teamExtras?.h2h
  if (!h) return null
  const [y1, y2] = [yearFmt.format(new Date(h.first)), yearFmt.format(new Date(h.last))]
  return {
    key: 'h2h',
    // Gerçek tarih aralığı (yalnızca son 8 yıl sayılır): "Son 10 maç, 2019–2026"
    subject: `Son ${h.matches} maç, ${y1 === y2 ? y1 : `${y1}–${y2}`}`,
    label: `${match.home} ${h.homeWins} G · ${h.draws} B · ${match.away} ${h.awayWins} G`,
    value: `ort. ${oneDecimal.format(h.goals / h.matches)} gol`,
    detail: `2.5 ÜST ${h.over25}/${h.matches} · KG VAR ${h.btts}/${h.matches}`,
  }
}

const shareText = (s: { percent: number; goals: number; total: number }) => `%${s.percent} (${s.goals}/${s.total} gol)`

/** İlk 30 dakika notları: her takım için sezon golünün ilk 30 dakikaya düşen payı, atılan ve yenen ayrı */
export function first30Notes(match: Match): InfoNote[] {
  return sideExtras(match).flatMap(({ side, team }) => {
    const f = match.teamExtras?.[side]?.first30
    if (!f || (!f.scored && !f.conceded)) return []
    const parts = [f.scored && `atılan ${shareText(f.scored)}`, f.conceded && `yenen ${shareText(f.conceded)}`].filter(Boolean)
    return [{ key: `ilk30|${side}`, subject: team, label: 'İlk 30 dk gol payı', value: parts.join(' · '), detail: 'sezon, tüm maçlar' }]
  })
}

/** Kartın Takım notları bölümüne eklenen bilgi notları */
export const infoNotes = (match: Match): InfoNote[] => [h2hNote(match), ...first30Notes(match)].filter((n): n is InfoNote => n !== null)

// ---------------------------------------------------------------- kart düzeni (tablo hücreleri, tek satırlar)

/** Tablo hücresi: "%27 (19/68 gol)"; veri yoksa null */
export const first30Text = (s: { percent: number; goals: number; total: number } | undefined): string | null => (s ? shareText(s) : null)

/** Tablo hücresi: "Martin Ødegaard 5 gol (15 maç)" */
export const scorerShort = (p: PlayerNote): string => `${p.name} ${p.goals} gol (${p.apps} maç)`

/** Tek satır H2H: "Son karşılaşmalar · 2022–2026 · Barcelona 7 G · 0 B · Real Sociedad 3 G" ve ayrıntı */
export function h2hLine(match: Match): { head: string; detail: string } | null {
  const n = h2hNote(match)
  const h = match.teamExtras?.h2h
  if (!n || !h) return null
  const range = n.subject.replace(/^Son \d+ maç, /, '')
  return { head: `Son karşılaşmalar · ${range} · ${n.label}`, detail: `${h.matches} maç · ${n.value} · ${n.detail}` }
}

/** Tek satır olası eksikler: "Arsenal: Bukayo Saka (son maçı 18.10) · Man United: …"; yoksa null */
export function absencesLine(match: Match): string | null {
  const parts = sideExtras(match)
    .filter((s) => s.absences.length > 0)
    .map((s) => `${s.team}: ${s.absences.map(absenceText).join(', ')}`)
  return parts.length > 0 ? parts.join(' · ') : null
}
