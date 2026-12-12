import { isCategoryId } from '../../config/categories'
import type { BackupFile } from '../../types'

// Yedek içe aktarılmadan önce KAYITLARIN tek tek denetimi. İçe aktarma tarayıcıdaki verinin tamamını
// sildiği için bozuk ya da yarım bir dosya hiç içeri alınmaz; sorunlar tablo, sıra ve kimlikle bildirilir.
// Yalnızca yapı denetlenir (alan var mı, türü doğru mu); değerlerin anlamına ve hesaplara dokunulmaz.

export interface BackupProblem {
  table: string
  index: number
  /** Kaydın kimliği (varsa) */
  key: string | null
  message: string
}

type Rec = Record<string, unknown>
type Check = (r: Rec) => string | null

const isObject = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
const isDay = (v: unknown): boolean => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const isTime = (v: unknown): boolean => typeof v === 'string' && !Number.isNaN(Date.parse(v))
const isNumber = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v)
const isCount = (v: unknown): boolean => v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0)

const MATCH_STATUSES = new Set(['pending', 'completed', 'postponed', 'cancelled'])
const PICK_OUTCOMES = new Set(['won', 'lost', 'void', 'pending'])
const SCORE_FIELDS = ['htHome', 'htAway', 'ftHome', 'ftAway', 'cornersHome', 'cornersAway', 'cardsHome', 'cardsAway'] as const

/** Alanlara sırayla bakar; ilk sorunu döndürür */
const all =
  (...checks: Check[]): Check =>
  (r) => {
    for (const check of checks) {
      const problem = check(r)
      if (problem) return problem
    }
    return null
  }
const field = (name: string, ok: (v: unknown) => boolean, expected: string): Check => (r) => (ok(r[name]) ? null : `${name} ${expected} (${JSON.stringify(r[name]) ?? 'yok'})`)
const text = (name: string) => field(name, isText, 'boş olmayan metin olmalı')
const day = (name: string) => field(name, isDay, 'YYYY-AA-GG biçiminde gün olmalı')
const time = (name: string) => field(name, isTime, 'geçerli bir zaman olmalı')

/** Zorunlu dört tablo: alanları tek tek */
const CORE_CHECKS: Record<'uploads' | 'matches' | 'results' | 'picks', { key: string; check: Check }> = {
  uploads: { key: 'id', check: all(text('id'), time('uploadedAt'), field('fileName', (v) => typeof v === 'string', 'metin olmalı'), field('matchCount', isNumber, 'sayı olmalı')) },
  matches: {
    key: 'id',
    check: all(text('id'), text('uploadId'), day('date'), text('home'), text('away'), field('stats', isObject, 'nesne olmalı')),
  },
  results: {
    key: 'matchId',
    check: all(
      text('matchId'),
      field('status', (v) => typeof v === 'string' && MATCH_STATUSES.has(v), 'pending / completed / postponed / cancelled olmalı'),
      ...SCORE_FIELDS.map((name) => field(name, (v) => v === undefined || isCount(v), 'boş ya da sıfır veya pozitif tam sayı olmalı')),
    ),
  },
  picks: {
    key: 'id',
    check: all(
      text('id'),
      text('matchId'),
      field('categoryId', (v) => typeof v === 'string' && isCategoryId(v), 'bilinen bir kategori olmalı'),
      day('date'),
      field('percent', isNumber, 'sayı olmalı'),
      field('threshold', isNumber, 'sayı olmalı'),
      field('outcome', (v) => typeof v === 'string' && PICK_OUTCOMES.has(v), 'won / lost / void / pending olmalı'),
      time('frozenAt'),
    ),
  },
}

/** İsteğe bağlı tablolar: kayıt nesne mi ve anahtar alanı var mı (içerik kendi okuyucularında süzülür) */
const OPTIONAL_KEYS: Record<string, string> = {
  aiVerdicts: 'id',
  aiPrompts: 'id',
  storySelections: 'id',
  sharedPicks: 'id',
  leagueTables: 'id',
  teamAliases: 'id',
  leagueTableSnapshots: 'id',
  highlights: 'id',
  aiShares: 'id',
  streakSteps: 'id',
  matchNotes: 'matchId',
  teamLists: 'id',
  teamListAliases: 'id',
  memberships: 'username',
}

const keyOf = (r: unknown, key: string): string | null => (isObject(r) && typeof r[key] === 'string' ? (r[key] as string) : null)

/** Yedekteki bütün kayıtların yapı sorunları (boşsa dosya içe aktarılabilir). */
export function backupProblems(backup: BackupFile): BackupProblem[] {
  const problems: BackupProblem[] = []
  const tables = backup as unknown as Record<string, unknown>

  for (const [table, { key, check }] of Object.entries(CORE_CHECKS)) {
    const seen = new Set<string>()
    ;(tables[table] as unknown[]).forEach((record, index) => {
      const id = keyOf(record, key)
      if (!isObject(record)) return void problems.push({ table, index, key: null, message: 'kayıt nesne değil' })
      const problem = check(record)
      if (problem) return void problems.push({ table, index, key: id, message: problem })
      if (seen.has(id!)) problems.push({ table, index, key: id, message: `aynı ${key} ikinci kez` })
      seen.add(id!)
    })
  }

  for (const [table, key] of Object.entries(OPTIONAL_KEYS)) {
    const records = tables[table]
    if (!Array.isArray(records)) continue
    records.forEach((record, index) => {
      if (!isObject(record)) problems.push({ table, index, key: null, message: 'kayıt nesne değil' })
      else if (!isText(record[key])) problems.push({ table, index, key: null, message: `${key} boş olmayan metin olmalı` })
    })
  }
  return problems
}

/** Kullanıcıya gösterilen özet: sayı ve ilk birkaç sorun (tablo, sıra, kimlik, neden) */
export function backupProblemsText(problems: BackupProblem[], shown = 5): string {
  const lines = problems.slice(0, shown).map((p) => `• ${p.table}[${p.index}]${p.key ? ` (${p.key})` : ''}: ${p.message}`)
  const more = problems.length > shown ? `\n… ve ${problems.length - shown} sorun daha.` : ''
  return `Yedekte ${problems.length} hatalı kayıt var; dosya içe aktarılmadı ve tarayıcıdaki veri değişmedi.\n${lines.join('\n')}${more}`
}
