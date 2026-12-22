import type { MemberPayload } from '../payload'
import { MEMBER_HT_SCORELESS } from '../schema'

/**
 * Testlerde paketi eski sürüme çevirirken istatistik alanı: sürüm 10-13'te eski htScoreless ({ n, over }; az maçta over
 * null) bulunur, ht05Note bulunmaz; sürüm 1-9'da ikisi de yoktur. Sayılar bu testlerin konusu değildir, biçim uyar.
 * Birden çok kez çağrılabilir (ör. önce sürüm 12'ye, sonra 9'a). Sürüm 15'ten eski her pakette seri skoru da
 * bulunmadığı için onu da çıkarır (withoutStreakScore). Sürüm 16'dan eski her pakette gerçekleşen oran (realized)
 * da yoktur; onu da çıkarır. Sürüm 17'den eski her pakette maçların takım bölümü (team) de yoktur; onu da çıkarır.
 * Sürüm 19'dan eski her pakette günlerin öne çıkan verileri (statLines) yoktur; onu da çıkarır.
 */
export function withOldStats(p: MemberPayload, version: number): void {
  if (version < 19) withoutStatLines(p)
  if (version < 17) withoutTeam(p)
  if (version < 16) delete p.realized
  if (version < 15) withoutStreakScore(p)
  for (const scope of ['all', 'shared'] as const) {
    const s = p.statistics[scope]
    const source = s.ht05Note ?? (s.htScoreless && { n: s.htScoreless.n, over: s.htScoreless.over ?? 0 })
    delete s.ht05Note
    delete s.htScoreless
    if (version >= 10 && version <= 13 && source) s.htScoreless = { n: source.n, over: source.n < MEMBER_HT_SCORELESS.min ? null : source.over }
  }
}

/** Sürüm 8-14 paketlerde seri adımında ve biten serinin son maçında score anahtarı yoktur */
export function withoutStreakScore(p: MemberPayload): void {
  if (!p.streak) return
  for (const step of p.streak.steps) delete step.score
  for (const run of p.streak.past) delete run.last.score
}

/** Sürüm 1-16 paketlerde maçlarda takım bölümü (team) yoktur; sürüm 19'da gelen öne çıkan veriler de yoktur */
export function withoutTeam(p: MemberPayload): void {
  withoutStatLines(p)
  for (const d of p.days) for (const m of d.matches) delete m.team
}

/** Sürüm 1-18 paketlerde günlerde öne çıkan veriler (statLines) yoktur */
export function withoutStatLines(p: MemberPayload): void {
  for (const d of p.days) delete d.statLines
}
