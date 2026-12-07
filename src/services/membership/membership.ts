import { toAppDateTime } from '../../utils/date'
import { asUtc, shiftDate } from '../../utils/format'

// Üyelik süresi takibi (yalnızca admin). Sitede erişimi KESMEZ: üye paketi, üye sitesi,
// Story ve paylaşım bu kaydı okumaz. Kayıtta kullanıcı adı ve tarihler dışında hiçbir şey
// yoktur (anahtar, şifre ya da kişisel bilgi yok); bu yüzden normal JSON yedeğine girer.
//
// Tarihler Türkiye takvim günüdür (YYYY-AA-GG). bitiş = başlangıç + süre (gün).

/** Yeni ya da kaydı olmayan üyenin süresi (gün) */
export const DEFAULT_MEMBERSHIP_DAYS = 30
/** "Yenile" düğmesinin eklediği gün */
export const RENEW_DAYS = 30
/** Bu kadar gün (ya da daha az) kalan üye "yakında doluyor" sayılır (turuncu) */
export const SOON_DAYS = 3
/** Kayıttaki en uzun süre (gün; yenilemelerle büyür, 100 yıl) */
export const MAX_MEMBERSHIP_DAYS = 36500

export interface MembershipRenewal {
  /** Yenilemenin yapıldığı an (ISO) */
  tarih: string
  oncekiBitis: string
  yeniBitis: string
}

export interface Membership {
  /** Üyenin kullanıcı adı (birincil anahtar) */
  username: string
  /** YYYY-AA-GG */
  baslangicTarihi: string
  sureGun: number
  /** Eskiden yeniye */
  yenilemeler: MembershipRenewal[]
}

/** Kayıtta bulunabilecek anahtarların tamamı (başkası yazılmaz, okunurken atılır) */
export const MEMBERSHIP_KEYS = ['username', 'baslangicTarihi', 'sureGun', 'yenilemeler'] as const
export const MEMBERSHIP_RENEWAL_KEYS = ['tarih', 'oncekiBitis', 'yeniBitis'] as const

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
export const isDay = (value: unknown): value is string => typeof value === 'string' && DATE_RE.test(value) && shiftDate(value, 0) === value
export const isMembershipDays = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_MEMBERSHIP_DAYS

/** b - a, gün olarak */
export const daysBetween = (a: string, b: string): number => Math.round((asUtc(b).getTime() - asUtc(a).getTime()) / 86_400_000)

export const endDate = (m: Pick<Membership, 'baslangicTarihi' | 'sureGun'>): string => shiftDate(m.baslangicTarihi, m.sureGun)

/** Kaydı olmayan üye: başlangıç, üyenin oluşturulduğu gün (Türkiye saati); süre 30 gün */
export const defaultMembership = (member: { username: string; createdAt: string }): Membership => ({
  username: member.username,
  baslangicTarihi: toAppDateTime(new Date(member.createdAt)).date,
  sureGun: DEFAULT_MEMBERSHIP_DAYS,
  yenilemeler: [],
})

/** Üyenin kaydı; yoksa varsayılan */
export const membershipOf = (member: { username: string; createdAt: string }, stored: ReadonlyMap<string, Membership>): Membership => stored.get(member.username) ?? defaultMembership(member)

/** ok: 3 günden fazla var · soon: 1–3 gün · today: bugün doluyor · expired: süresi geçti */
export type MembershipLevel = 'ok' | 'soon' | 'today' | 'expired'

export interface MembershipStatus {
  end: string
  /** Bitişe kalan gün (geçtiyse eksi) */
  remaining: number
  level: MembershipLevel
  text: string
}

export function membershipStatus(m: Membership, today: string): MembershipStatus {
  const end = endDate(m)
  const remaining = daysBetween(today, end)
  if (remaining < 0) return { end, remaining, level: 'expired', text: `${-remaining} gün geçti` }
  if (remaining === 0) return { end, remaining, level: 'today', text: 'bugün doluyor' }
  return { end, remaining, level: remaining <= SOON_DAYS ? 'soon' : 'ok', text: `${remaining} gün` }
}

/**
 * +30 gün. Süresi geçmemişse (bugün dolan dahil) bitiş tarihinden, geçmişse bugünden itibaren.
 * Başlangıç değişmez; süre, yeni bitişi verecek kadar uzatılır. Yenileme geçmişe eklenir.
 */
export function renewMembership(m: Membership, today: string, at: string, days = RENEW_DAYS): Membership {
  const oncekiBitis = endDate(m)
  const from = daysBetween(today, oncekiBitis) < 0 ? today : oncekiBitis
  const yeniBitis = shiftDate(from, days)
  return { ...m, sureGun: daysBetween(m.baslangicTarihi, yeniBitis), yenilemeler: [...m.yenilemeler, { tarih: at, oncekiBitis, yeniBitis }] }
}

/** Elle düzenleme: başlangıç ve süre; yenileme geçmişi korunur. Geçersiz girdide hata metni. */
export function editMembership(m: Membership, baslangicTarihi: string, sureGun: number): Membership | string {
  if (!isDay(baslangicTarihi)) return 'Başlangıç tarihi geçersiz.'
  if (!isMembershipDays(sureGun)) return `Süre 1 ile ${MAX_MEMBERSHIP_DAYS} gün arasında tam sayı olmalı.`
  return { ...m, baslangicTarihi, sureGun }
}

export interface MembershipSummary {
  today: number
  soon: number
  expired: number
}

/** Yalnızca aktif üyeler sayılır (çıkarılmış üyenin süresi izlenmez) */
export function membershipSummary(members: readonly { username: string; createdAt: string; active: boolean }[], stored: ReadonlyMap<string, Membership>, today: string): MembershipSummary {
  const summary: MembershipSummary = { today: 0, soon: 0, expired: 0 }
  for (const member of members) {
    if (!member.active) continue
    const level = membershipStatus(membershipOf(member, stored), today).level
    if (level !== 'ok') summary[level] += 1
  }
  return summary
}

const isRenewal = (value: unknown): value is MembershipRenewal => {
  if (typeof value !== 'object' || value === null) return false
  const r = value as Record<string, unknown>
  return typeof r.tarih === 'string' && !Number.isNaN(new Date(r.tarih).getTime()) && isDay(r.oncekiBitis) && isDay(r.yeniBitis)
}

/**
 * Yedekten gelen kayıtları okur: geçersiz kayıt atılır, bilinmeyen alan alınmaz; aynı kullanıcı
 * adı birden çok kez varsa sonuncusu geçerlidir. Alan hiç yoksa (eski yedek) boş liste.
 */
export function normalizeMemberships(raw: unknown): Membership[] {
  if (!Array.isArray(raw)) return []
  const byName = new Map<string, Membership>()
  for (const value of raw) {
    if (typeof value !== 'object' || value === null) continue
    const m = value as Record<string, unknown>
    if (typeof m.username !== 'string' || m.username === '' || !isDay(m.baslangicTarihi) || !isMembershipDays(m.sureGun)) continue
    const yenilemeler = Array.isArray(m.yenilemeler)
      ? m.yenilemeler.filter(isRenewal).map((r) => ({ tarih: r.tarih, oncekiBitis: r.oncekiBitis, yeniBitis: r.yeniBitis }))
      : []
    byName.set(m.username, { username: m.username, baslangicTarihi: m.baslangicTarihi, sureGun: m.sureGun, yenilemeler })
  }
  return [...byName.values()]
}
