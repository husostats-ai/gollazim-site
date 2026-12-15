// Lig tablosu yapıştırmada okunan takım sayısının denetimi: tablonun bir kısmı kopyalanmışsa
// (ya da bir kısmı okunamadıysa) kaydetmeden önce uyarı verilir. Kaydetmeyi ENGELLEMEZ; yalnızca bilgidir.
// Analizi, kartı ve dondurmayı etkilemez.

/**
 * 2026-27 sezonunda ligin (ya da Avrupa kupasının lig aşamasının) takım sayısı. Elle tutulan liste;
 * yalnızca sayısından emin olunan ligler yazılır. Listede olmayan lig için önceki kayıtlı tabloya bakılır.
 * Anahtar uygulamanın lig adıdır ("ülke · lig adı").
 */
export const LEAGUE_TEAM_COUNTS: Readonly<Record<string, number>> = {
  'England · Premier League': 20,
  'England · Championship': 24,
  'England · EFL League One': 24,
  'England · EFL League Two': 24,
  'England · Professional Development League': 17,
  'Spain · La Liga': 20,
  'Italy · Serie A': 20,
  'Germany · Bundesliga': 18,
  'Germany · 2. Bundesliga': 18,
  'Germany · 3. Liga': 20,
  'France · Ligue 1': 18,
  'Netherlands · Eredivisie': 18,
  'Turkey · Süper Lig': 18,
  'Scotland · Premiership': 12,
  'Europe · UEFA Champions League': 36,
  'Europe · UEFA Europa League': 36,
  'Europe · UEFA Europa Conference League': 36,
}

export interface TeamCountCheck {
  read: number
  expected: number
  /** config: sabit liste; previous: bu ligin bir önceki kayıtlı tablosu */
  source: 'config' | 'previous'
  mismatch: boolean
}

/**
 * Okunan takım sayısını beklenenle karşılaştırır. Beklenen sayı sabit listeden, yoksa ligin bir önceki
 * kayıtlı tablosunun takım sayısından gelir; ikisi de yoksa null (denetlenemez, uyarı çıkmaz).
 */
export function teamCountCheck(league: string, read: number, previousCount: number | null): TeamCountCheck | null {
  const fixed = LEAGUE_TEAM_COUNTS[league]
  if (fixed !== undefined) return { read, expected: fixed, source: 'config', mismatch: read !== fixed }
  if (previousCount !== null && previousCount > 0) return { read, expected: previousCount, source: 'previous', mismatch: read !== previousCount }
  return null
}

const SOURCE_TEXT: Record<TeamCountCheck['source'], string> = {
  config: 'bu ligin takım sayısı',
  previous: 'bu ligin bir önceki kayıtlı tablosu',
}

/** Uyuşmazlık uyarısının metni; uyuşuyorsa null */
export function teamCountWarning(check: TeamCountCheck | null): string | null {
  if (!check || !check.mismatch) return null
  const direction = check.read < check.expected ? 'eksik' : 'fazla'
  return (
    `Okunan takım sayısı ${check.read}, beklenen ${check.expected} (${SOURCE_TEXT[check.source]}): ${Math.abs(check.expected - check.read)} takım ${direction}. ` +
    'Tablonun tamamını kopyaladığınızı denetleyin. Kaydetmek yine mümkün.'
  )
}
