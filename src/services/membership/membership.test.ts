import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MEMBERSHIP_DAYS,
  defaultMembership,
  editMembership,
  endDate,
  MEMBERSHIP_KEYS,
  MEMBERSHIP_RENEWAL_KEYS,
  membershipOf,
  membershipStatus,
  membershipSummary,
  normalizeMemberships,
  renewMembership,
  type Membership,
} from './membership'

const m = (baslangicTarihi: string, sureGun = 30): Membership => ({ username: 'ali', baslangicTarihi, sureGun, yenilemeler: [] })
const AT = '2026-12-07T09:00:00.000Z'

describe('bitiş hesabı', () => {
  it('bitiş = başlangıç + süre (ay ve yıl geçişi dahil)', () => {
    expect(endDate(m('2026-12-01'))).toBe('2026-12-31')
    expect(endDate(m('2026-12-15'))).toBe('2027-01-14')
    expect(endDate(m('2028-02-01', 29))).toBe('2028-03-01')
    expect(endDate(m('2026-03-28', 2))).toBe('2026-03-30')
  })

  it('kaydı olmayan üye: başlangıç oluşturulduğu Türkiye günü, süre 30 gün', () => {
    // 22:30 UTC, İstanbul'da ertesi gün 01:30'dur.
    const d = defaultMembership({ username: 'veli', createdAt: '2026-11-30T22:30:00.000Z' })
    expect(d).toEqual({ username: 'veli', baslangicTarihi: '2026-12-01', sureGun: DEFAULT_MEMBERSHIP_DAYS, yenilemeler: [] })
    expect(endDate(d)).toBe('2026-12-31')
    const stored = new Map([['ali', m('2026-10-01', 45)]])
    expect(membershipOf({ username: 'ali', createdAt: AT }, stored).sureGun).toBe(45)
    expect(membershipOf({ username: 'veli', createdAt: AT }, stored).baslangicTarihi).toBe('2026-12-07')
  })
})

describe('kalan gün ve 3 gün eşiği', () => {
  // Bitiş 2026-12-31
  const s = (today: string) => membershipStatus(m('2026-12-01'), today)

  it('metinler: "12 gün", "bugün doluyor", "3 gün geçti"', () => {
    expect(s('2026-12-19').text).toBe('12 gün')
    expect(s('2026-12-31').text).toBe('bugün doluyor')
    expect(s('2027-01-03').text).toBe('3 gün geçti')
  })

  it('4 gün: normal · 3, 2, 1 gün: yakında · 0: bugün · eksi: geçti', () => {
    expect([s('2026-12-27'), s('2026-12-28'), s('2026-12-29'), s('2026-12-30'), s('2026-12-31'), s('2027-01-01')].map((x) => [x.remaining, x.level])).toEqual([
      [4, 'ok'],
      [3, 'soon'],
      [2, 'soon'],
      [1, 'soon'],
      [0, 'today'],
      [-1, 'expired'],
    ])
  })

  it('özet yalnızca aktif üyeleri sayar; bugün dolan "3 gün içinde"ye ayrıca sayılmaz', () => {
    const members = [
      { username: 'a', createdAt: '2026-11-07T09:00:00.000Z', active: true }, // varsayılan: 7 Ara'da bitiyor → bugün
      { username: 'b', createdAt: AT, active: true },
      { username: 'c', createdAt: AT, active: true },
      { username: 'd', createdAt: AT, active: true },
      { username: 'e', createdAt: AT, active: false },
    ]
    const stored = new Map<string, Membership>([
      ['b', { ...m('2026-11-10'), username: 'b' }], // 10 Ara → 3 gün
      ['c', { ...m('2026-11-01'), username: 'c' }], // 1 Ara → geçti
      ['d', { ...m('2026-12-01'), username: 'd' }], // 31 Ara → normal
      ['e', { ...m('2026-10-01'), username: 'e' }], // geçti ama çıkarılmış
    ])
    expect(membershipSummary(members, stored, '2026-12-07')).toEqual({ today: 1, soon: 1, expired: 1 })
    expect(membershipSummary(members.slice(3), stored, '2026-12-07')).toEqual({ today: 0, soon: 0, expired: 0 })
  })
})

describe('yenileme (+30 gün)', () => {
  it('süresi geçmemiş: bitiş tarihinden itibaren; başlangıç aynı kalır, geçmişe yazılır', () => {
    const next = renewMembership(m('2026-12-01'), '2026-12-20', AT)
    expect(next.baslangicTarihi).toBe('2026-12-01')
    expect(endDate(next)).toBe('2027-01-30')
    expect(next.sureGun).toBe(60)
    expect(next.yenilemeler).toEqual([{ tarih: AT, oncekiBitis: '2026-12-31', yeniBitis: '2027-01-30' }])
  })

  it('bugün dolan üye de süresi geçmemiş sayılır (bitişten itibaren)', () => {
    expect(endDate(renewMembership(m('2026-12-01'), '2026-12-31', AT))).toBe('2027-01-30')
  })

  it('süresi geçmiş: bugünden itibaren', () => {
    const next = renewMembership(m('2026-10-01'), '2026-12-07', AT)
    expect(endDate(next)).toBe('2027-01-06')
    expect(next.baslangicTarihi).toBe('2026-10-01')
    expect(next.yenilemeler).toEqual([{ tarih: AT, oncekiBitis: '2026-10-31', yeniBitis: '2027-01-06' }])
    expect(membershipStatus(next, '2026-12-07').text).toBe('30 gün')
  })

  it('art arda yenilemeler geçmişte sırayla durur', () => {
    const twice = renewMembership(renewMembership(m('2026-12-01'), '2026-12-07', AT), '2026-12-08', '2026-12-08T10:00:00.000Z')
    expect(endDate(twice)).toBe('2027-03-01')
    expect(twice.yenilemeler.map((r) => r.yeniBitis)).toEqual(['2027-01-30', '2027-03-01'])
  })
})

describe('elle düzenleme', () => {
  it('başlangıç ve süre değişir, yenileme geçmişi korunur', () => {
    const renewed = renewMembership(m('2026-12-01'), '2026-12-07', AT)
    const edited = editMembership(renewed, '2026-11-15', 45)
    expect(edited).toEqual({ ...renewed, baslangicTarihi: '2026-11-15', sureGun: 45 })
  })

  it('geçersiz tarih ya da süre reddedilir', () => {
    expect(editMembership(m('2026-12-01'), '2026-02-30', 30)).toBe('Başlangıç tarihi geçersiz.')
    expect(editMembership(m('2026-12-01'), '', 30)).toBe('Başlangıç tarihi geçersiz.')
    for (const bad of [0, -5, 2.5, Number.NaN]) expect(typeof editMembership(m('2026-12-01'), '2026-12-01', bad)).toBe('string')
  })
})

describe('yedekten okuma', () => {
  it('alan yoksa (eski yedek) ya da bozuksa boş liste; hata vermez', () => {
    expect(normalizeMemberships(undefined)).toEqual([])
    expect(normalizeMemberships(null)).toEqual([])
    expect(normalizeMemberships('x')).toEqual([])
  })

  it('geçersiz kayıt atılır, bilinmeyen alan alınmaz, yenileme geçmişi eksikse boş gelir', () => {
    const raw = [
      { username: 'ali', baslangicTarihi: '2026-12-01', sureGun: 30, yenilemeler: [{ tarih: AT, oncekiBitis: '2026-12-31', yeniBitis: '2027-01-30', fazla: 1 }, { tarih: 'bozuk' }], kek: 'GİZLİ' },
      { username: 'veli', baslangicTarihi: '2026-12-01', sureGun: 30 },
      { username: 'bozuk1', baslangicTarihi: '01.12.2026', sureGun: 30 },
      { username: 'bozuk2', baslangicTarihi: '2026-12-01', sureGun: 0 },
      { baslangicTarihi: '2026-12-01', sureGun: 30 },
      7,
    ]
    const out = normalizeMemberships(raw)
    expect(out.map((x) => x.username)).toEqual(['ali', 'veli'])
    expect(out[0].yenilemeler).toEqual([{ tarih: AT, oncekiBitis: '2026-12-31', yeniBitis: '2027-01-30' }])
    expect(out[1].yenilemeler).toEqual([])
    for (const x of out) {
      expect(Object.keys(x).sort()).toEqual([...MEMBERSHIP_KEYS].sort())
      for (const r of x.yenilemeler) expect(Object.keys(r).sort()).toEqual([...MEMBERSHIP_RENEWAL_KEYS].sort())
    }
  })
})
