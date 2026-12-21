import { readFileSync } from 'node:fs'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MEMBER_TEXTS, normalizeMemberTexts } from '../../config/memberTexts'
import { MEMBER_SITE_URL } from '../../config/member'
import type { AiShare, AiVerdict, Highlight, Match, StreakStep } from '../../types'
import { deleteStreakStep, markStreakPublished } from '../streak/streak'
import { recordAiShares } from '../ai/memberShare'
import { shiftDate } from '../../utils/format'
import { assembleBackup } from '../data/backupFormat'
import type { MemberAdminRepo } from '../data/types'
import { AI_REASON_CANARY, AI_VERDICTS, DAY, dayMatches, HIGHLIGHTS, LEAGUE_SNAPSHOTS, LEAGUE_TABLES, MARKET_LIMIT, MATCHES, NOTE_HIDDEN_CANARY, NOTE_UPDATED_AT, NOTES, PICKS, PREVIOUS_DAY, RESULTS, SHARED, STREAK_ADDED_AT, STREAK_INPUT, STREAK_STEPS, streakView, THRESHOLDS } from '../member/__fixtures__/rawData'
import { generatePassword, MemberAccessError, openEnvelope, openWithKeys, PASSWORD_ALPHABET, type MemberKeys } from '../member/crypto'
import { MEMBER_PAYLOAD_VERSION, type MemberPayload } from '../member/payload'
import { markPublished, removeHighlight } from '../highlights/highlights'
import { assertMemberPayload } from '../member/schema'
import { addMembers, backupMemberKeys, previewPublication, publish, removeMemberByName, renewMemberPassword, restoreMemberKeys, saveMemberTexts } from './actions'
import { checkPassphrase, KEY_BACKUP_FORMAT, KeyBackupError, openKeyBackup, parseKeyBackup, sealKeyBackup, type KeyBackupFile } from './keyBackup'
import { scanForLeaks } from './leakScan'
import { PUBLISH_DAY_COUNT, PublishError, summarizePayload, type PublishSources } from './publish'
import { accountMessage, activeKeys, activeMembers, checkNewUsername, distributionCsv, distributionFileName, parseBulkUsernames, removeMember, USERNAME_PROBLEM_TEXTS, type IssuedLogin } from './registry'
import { keyBackupStatus } from './reminder'
import type { MemberMeta, MemberRecord, MemberSnapshot, PublicationRecord } from './types'

// Admin tarafı: üye yönetimi, yayın ve üye anahtar yedeği. Gerçek şifreleme (600.000
// iterasyon) kullanılır; veri deposu ve maç verisi bellektedir. Şifre ve parolalar
// her çalıştırmada rastgele üretilir ya da sentetiktir.

const SLOW = 240_000
const T0 = '2026-10-05T06:00:00.000Z'
const T1 = '2026-10-05T07:00:00.000Z'
const T2 = '2026-10-05T08:00:00.000Z'
const T3 = '2026-10-05T09:00:00.000Z'

/** Bellekteki üye kayıt deposu; Dexie uygulamasının davranışını taklit eder */
function memoryRepo(): MemberAdminRepo & { state: { members: Map<string, MemberRecord>; meta: MemberMeta; publications: PublicationRecord[] } } {
  const state = { members: new Map<string, MemberRecord>(), meta: { siteSalt: null, publishCounter: 0, texts: DEFAULT_MEMBER_TEXTS, keysChangedAt: null, lastKeyBackupAt: null } as MemberMeta, publications: [] as PublicationRecord[] }
  return {
    state,
    listMembers: async () => [...state.members.values()].sort((a, b) => a.username.localeCompare(b.username)).map((m) => ({ ...m })),
    putMembers: async (records) => records.forEach((r) => void state.members.set(r.username, { ...r })),
    getMeta: async () => ({ ...state.meta }),
    patchMeta: async (patch) => {
      state.meta = { ...state.meta, ...patch, ...(patch.texts && { texts: normalizeMemberTexts(patch.texts) }) }
    },
    listPublications: async () => [...state.publications].sort((a, b) => b.n - a.n),
    addPublication: async (record) => void state.publications.push(record),
    restore: async (snapshot, restoredAt) => {
      state.members = new Map(snapshot.members.map((m) => [m.username, m]))
      state.publications = [...snapshot.publications]
      state.meta = { siteSalt: snapshot.siteSalt, publishCounter: snapshot.publishCounter, texts: snapshot.texts, keysChangedAt: restoredAt, lastKeyBackupAt: restoredAt }
    },
  }
}

/** Öne çıkan seçimleri de olan kaynak; işaretleme, uygulamadaki depo gibi kayıtları yerinde günceller */
function sourcesWithHighlights(matches: Match[] = MATCHES, initial: Highlight[] = HIGHLIGHTS): PublishSources & { highlights: Highlight[] } {
  const store = {
    ...sources(matches),
    highlights: initial.map((h) => ({ ...h })),
    listHighlightsByDate: async (date: string) => store.highlights.filter((h) => h.date === date),
    markHighlightsPublished: async (ids: string[], publishedAt: string) => {
      const changed = markPublished(store.highlights, ids, publishedAt)
      store.highlights = store.highlights.map((h) => changed.find((c) => c.id === h.id) ?? h)
    },
  }
  return store
}

function sources(matches: Match[] = MATCHES): PublishSources {
  return sourcesBase(matches)
}

const sourcesBase = (matches: Match[]): PublishSources => ({
  listMatchesByDate: async (date) => matches.filter((m) => m.date === date),
  listResultsByMatchIds: async (ids) => RESULTS.filter((r) => ids.includes(r.matchId)),
  listPicks: async () => PICKS,
  listShared: async () => SHARED,
  listHighlightsByDate: async () => [],
  markHighlightsPublished: async () => undefined,
  listAiVerdictsByDate: async () => [],
  recordAiShares: async () => undefined,
  listStreakSteps: async () => [],
  listMatchesByIds: async (ids) => matches.filter((m) => ids.includes(m.id)),
  markStreakPublished: async () => undefined,
  listLeagueTables: async () => LEAGUE_TABLES,
  listLeagueSnapshots: async () => LEAGUE_SNAPSHOTS,
  listAliases: async () => [],
  getThresholds: async () => THRESHOLDS,
  getMarketConflictLimit: async () => MARKET_LIMIT,
  listMatchNotes: async (ids) => NOTES.filter((n) => ids.includes(n.matchId)),
})

const rejection = async (promise: Promise<unknown>): Promise<unknown> => promise.then(() => null, (error: unknown) => error)
const keysOf = (repo: ReturnType<typeof memoryRepo>, username: string): MemberKeys => activeKeys([repo.state.members.get(username)!])[0]

afterEach(() => vi.restoreAllMocks())

describe('kullanıcı adı denetimi', () => {
  it('ASCII kuralı: küçük harf, rakam ve . _ -; boşluk atılır, büyük harf küçültülür', () => {
    expect(checkNewUsername('  Ahmet.K_1-x ', [])).toEqual({ ok: true, username: 'ahmet.k_1-x' })
    for (const bad of ['', 'ab', 'ahmet k', 'İsmail', 'ısmail', 'şule', 'ahmet@x', '-ahmet', 'a'.repeat(33)]) expect(checkNewUsername(bad, []), bad).toEqual({ ok: false, problem: 'format' })
    expect(USERNAME_PROBLEM_TEXTS.format).toContain('Türkçe harf')
  })

  it('aynı ad reddedilir: büyük/küçük harf farkı ve çıkarılmış üyenin adı da doludur', () => {
    expect(checkNewUsername('ayse', ['ayse'])).toEqual({ ok: false, problem: 'taken' })
    expect(checkNewUsername(' AYSE ', ['ayse'])).toEqual({ ok: false, problem: 'taken' })
    const removed = removeMember({ username: 'eski', kek: 'x', idKey: 'y', active: true, createdAt: T0 }, T1)
    expect(checkNewUsername('eski', [removed.username])).toEqual({ ok: false, problem: 'taken' })
  })

  it('toplu liste: boş satırlar atlanır; geçersiz, dolu ve yinelenen adlar satır numarasıyla reddedilir', () => {
    const parsed = parseBulkUsernames(' Ali \n\nveli\nALI\nşule\nayse\n  \nx\r\nzeynep.k\r\n', ['ayse'])
    expect(parsed.usernames).toEqual(['ali', 'veli', 'zeynep.k'])
    expect(parsed.rejected).toEqual([
      { line: 4, text: 'ALI', problem: 'taken' },
      { line: 5, text: 'şule', problem: 'format' },
      { line: 6, text: 'ayse', problem: 'taken' },
      { line: 8, text: 'x', problem: 'format' },
    ])
  })
})

describe('üye ekleme', () => {
  const repo = memoryRepo()
  let issued: IssuedLogin[]

  beforeAll(async () => {
    issued = await addMembers(repo, ['ayse', 'mehmet'], T0)
  }, SLOW)

  it('şifre XXXX-XXXX-XXXX-XXXX biçiminde, karışmayan alfabeyle ve her üyede farklı üretilir', () => {
    expect(issued.map((i) => i.username)).toEqual(['ayse', 'mehmet'])
    for (const { password } of issued) {
      expect(password).toMatch(/^[2-9A-HJKMNP-TV-Z]{4}(-[2-9A-HJKMNP-TV-Z]{4}){3}$/)
      expect([...password.replace(/-/g, '')].every((ch) => PASSWORD_ALPHABET.includes(ch))).toBe(true)
    }
    expect(issued[0].password).not.toBe(issued[1].password)
  })

  it('düz şifre hiçbir kayda yazılmaz: yalnızca türetilmiş anahtarlar saklanır', () => {
    const stored = JSON.stringify([...repo.state.members.values(), repo.state.meta])
    for (const { password } of issued) {
      expect(stored).not.toContain(password)
      expect(stored).not.toContain(password.replace(/-/g, ''))
    }
    expect(Object.keys(repo.state.members.get('ayse')!).sort()).toEqual(['active', 'createdAt', 'idKey', 'kek', 'username'])
    expect(repo.state.members.get('ayse')).toMatchObject({ active: true, createdAt: T0 })
    expect(repo.state.meta.siteSalt).toMatch(/^[A-Za-z0-9+/]{22}==$/)
    expect(repo.state.meta.keysChangedAt).toBe(T0)
  })

  it('var olan ya da geçersiz adla ekleme reddedilir ve hiçbir şey kaydedilmez', async () => {
    const deriveBits = vi.spyOn(globalThis.crypto.subtle, 'deriveBits')
    for (const names of [['ayse'], ['yeni', 'yeni'], ['Büyük'], ['şule'], ['tamam', 'ayse']]) expect(await rejection(addMembers(repo, names, T1)), names.join()).toBeInstanceOf(Error)
    expect(deriveBits).not.toHaveBeenCalled()
    expect([...repo.state.members.keys()]).toEqual(['ayse', 'mehmet'])
  })

  it('hesap bilgi mesajı: adres, kullanıcı adı, şifre ve iki uyarı', () => {
    const message = accountMessage(issued[0], DEFAULT_MEMBER_TEXTS, MEMBER_SITE_URL)
    // Üyelere ayrı üye sitesinin adresi verilir; admin sitesinin adresi mesajda geçmez.
    expect(message.split('\n')).toContain('Adres: https://husostats-ai.github.io/gollazim-uye/')
    expect(MEMBER_SITE_URL).toBe('https://husostats-ai.github.io/gollazim-uye/')
    expect(message).not.toContain('gollazim-site')
    expect(message).toContain('Kullanıcı adı: ayse')
    expect(message).toContain(`Şifre: ${issued[0].password}`)
    expect(message).toContain('Hesap kişiye özeldir, paylaşılamaz.')
    expect(message).toContain(DEFAULT_MEMBER_TEXTS.disclaimer)
  })

  it('dağıtım listesi: "kullanıcı adı;şifre" satırları; dosya adı repoya girmeyen desende', () => {
    expect(distributionCsv(issued)).toBe(`kullanici_adi;sifre\r\nayse;${issued[0].password}\r\nmehmet;${issued[1].password}\r\n`)
    expect(distributionFileName('2026-10-05')).toBe('gollazim-uye-dagitim-2026-10-05.csv')
    const ignore = readFileSync('.gitignore', 'utf8').split('\n')
    for (const line of ['*.csv', 'gollazim-uye-*', 'dagitim*', 'paket.json']) expect(ignore, line).toContain(line)
  })

  it('yayın: paket seçilen günü ve önerisi olan önceki günleri içerir; üyeler kendi şifreleriyle açar', async () => {
    const draft = await previewPublication(repo, sources(), DAY, T1)
    expect(draft.payload.n).toBe(1)
    expect(summarizePayload(draft.payload).days.map((d) => d.date)).toEqual([DAY, PREVIOUS_DAY])
    expect(repo.state.meta.publishCounter).toBe(0) // önizleme kaydetmez

    const first = await publish(repo, sources(), DAY, T1)
    expect(first.record).toMatchObject({ n: 1, publishedAt: T1, day: DAY, memberCount: 2 })
    expect(first.record.bytes).toBe(new TextEncoder().encode(first.text).length)
    expect(first.envelope.slots).toHaveLength(64)
    expect(first.leakChecked).toBeGreaterThan(400)
    expect(first.summary.days[0]).toMatchObject({ date: DAY, matches: dayMatches(DAY).length })
    expect(first.summary.days[0].items).toBeGreaterThan(40)
    for (const { username, password } of issued) expect((await openEnvelope(first.text, username, password)).payload.days.map((d) => d.date)).toEqual([DAY, PREVIOUS_DAY])
    // İndirilen dosyanın açık kısmında içerik ve kullanıcı adı yoktur. Şifreli alanlar rastgele base64'tür ve
    // tesadüfen herhangi bir kelimeyi ("ayse") içerebilir: kelime yalnızca açık alanlarda aranır, şifreli alanların
    // yalnızca base64 olduğu ve zarfta başka alan bulunmadığı ayrıca denetlenir.
    const envelope = JSON.parse(first.text) as Record<string, unknown>
    expect(Object.keys(envelope).sort()).toEqual(['ciphertext', 'format', 'kdf', 'n', 'nonce', 'publishNonce', 'publishedAt', 'siteSalt', 'slots', 'v'])
    const encrypted = ['siteSalt', 'publishNonce', 'nonce', 'ciphertext'] as const
    for (const value of [...encrypted.map((k) => envelope[k]), ...(envelope.slots as unknown[])]) expect(value).toMatch(/^[A-Za-z0-9+/]+={0,2}$/)
    const plain = JSON.stringify({ ...envelope, ...Object.fromEntries(encrypted.map((k) => [k, ''])), slots: [] })
    for (const word of ['ayse', 'mehmet', 'Kuzey', 'percent']) expect(plain).not.toContain(word)
  }, SLOW)

  it('açık dosya (acik.json) şifreli paketten ayrıdır: paket biçimi ve sürümü aynı, pakette açık liste yok', async () => {
    // Ayrı depo: ortak deponun yayın sayacı ve geçmişi değişmesin.
    const r = memoryRepo()
    const [login] = await addMembers(r, ['zeynep'], T0)
    const publication = await publish(r, sources(), DAY, T1)
    const opened = (await openEnvelope(publication.text, login.username, login.password)).payload
    // Paket sürümü ve şeması değişmedi; açık listeye ait alan pakete girmedi.
    expect(opened.v).toBe(MEMBER_PAYLOAD_VERSION)
    expect(() => assertMemberPayload(opened)).not.toThrow()
    expect(JSON.stringify(opened)).not.toMatch(/acikVersion|"category"/)
    expect(Object.keys(JSON.parse(publication.text) as object).sort()).toEqual(['ciphertext', 'format', 'kdf', 'n', 'nonce', 'publishNonce', 'publishedAt', 'siteSalt', 'slots', 'v'])
    // Açık dosya: yalnızca yayın günü, izinli alanlar; şifreli paketin hiçbir parçası (zarf, yuvalar, kullanıcı) yok.
    const open = JSON.parse(publication.open.text) as { acikVersion: number; day: string; items: Record<string, unknown>[] }
    expect(open.acikVersion).toBe(1)
    expect(open.day).toBe(DAY)
    expect(publication.open.items).toBe(open.items.length)
    expect(open.items.length).toBeGreaterThan(0)
    for (const item of open.items) expect(Object.keys(item).sort()).toEqual(['away', 'category', 'home', 'league', 'percent', 'stars', 'time'])
    const envelope = JSON.parse(publication.text) as { siteSalt: string; ciphertext: string; slots: string[] }
    for (const secret of [envelope.siteSalt, envelope.ciphertext.slice(0, 40), envelope.slots[0], login.username, login.password]) expect(publication.open.text).not.toContain(secret)
  }, SLOW)

  describe('son 7 gün', () => {
    /** Seçilen günün maçları, verilen kadar gün geriye taşınmış hâliyle (kimlik tarihi içerir) */
    const shifted = (back: number): Match[] => {
      const date = shiftDate(DAY, -back)
      return dayMatches(DAY).map((m) => ({ ...m, id: m.id.replace(DAY, date), date }))
    }
    const datesOf = (payload: MemberPayload) => payload.days.map((d) => d.date)
    const itemsOf = (payload: MemberPayload) => payload.days.map((d) => d.lists.reduce((sum, l) => sum + l.items.length, 0))

    it('her günde öneri varsa seçilen gün ve önceki 6 gün girer, daha eskisi girmez; paket şemadan ve sızıntı denetiminden geçer', async () => {
      const matches = [0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap(shifted)
      expect(new Set(matches.map((m) => m.id)).size).toBe(matches.length)
      const draft = await previewPublication(memoryRepo(), sources(matches), DAY, T1)
      expect(PUBLISH_DAY_COUNT).toBe(7)
      expect(datesOf(draft.payload)).toEqual([0, 1, 2, 3, 4, 5, 6].map((back) => shiftDate(DAY, -back)))
      for (const count of itemsOf(draft.payload)) expect(count).toBeGreaterThan(40)
      expect(() => assertMemberPayload(JSON.parse(JSON.stringify(draft.payload)))).not.toThrow()
      expect(scanForLeaks(draft.payload, draft.rawMatches).problems).toEqual([])
      expect(new Set(draft.rawMatches.map((m) => m.date))).toEqual(new Set(datesOf(draft.payload)))
    })

    it('hiç önerisi olmayan önceki günler atlanır (maçı olmayan gün ve maçı olup önerisi çıkmayan gün)', async () => {
      // 3 gün önce: maç var ama hiçbir listeye girmiyor (önceki günün tek maçından yüzdeler silinmiş hâli).
      const bare: Match[] = dayMatches(PREVIOUS_DAY).map((m) => ({ ...m, id: m.id.replace(PREVIOUS_DAY, shiftDate(DAY, -3)), date: shiftDate(DAY, -3), stats: {} }))
      const draft = await previewPublication(memoryRepo(), sources([...shifted(0), ...shifted(2), ...bare, ...shifted(5)]), DAY, T1)
      expect(datesOf(draft.payload)).toEqual([DAY, shiftDate(DAY, -2), shiftDate(DAY, -5)])
      expect(itemsOf(draft.payload).every((count) => count > 0)).toBe(true)
      expect(new Set(draft.rawMatches.map((m) => m.date))).toEqual(new Set([DAY, shiftDate(DAY, -2), shiftDate(DAY, -5)]))
    })

    it('seçilen gün boş olsa da pakete girer ve ilk sırada kalır', async () => {
      const tomorrow = shiftDate(DAY, 1)
      const draft = await previewPublication(memoryRepo(), sources(), tomorrow, T1)
      expect(datesOf(draft.payload)).toEqual([tomorrow, DAY, PREVIOUS_DAY])
      expect(itemsOf(draft.payload)[0]).toBe(0)
      // Hiç veri yokken de: yalnızca seçilen gün.
      expect(datesOf((await previewPublication(memoryRepo(), sources([]), DAY, T1)).payload)).toEqual([DAY])
    })
  })

  describe('günün öne çıkanları', () => {
    const repoWithMembers = async () => {
      const r = memoryRepo()
      await addMembers(r, ['zeynep'], T0)
      return r
    }

    it('önizleme: seçimler özete girer, hiçbir şey işaretlenmez', async () => {
      const store = sourcesWithHighlights()
      const draft = await previewPublication(memoryRepo(), store, DAY, T1)
      expect(summarizePayload(draft.payload).days.map((d) => [d.date, d.highlights])).toEqual([
        [DAY, HIGHLIGHTS.filter((h) => h.date === DAY).length],
        [PREVIOUS_DAY, HIGHLIGHTS.filter((h) => h.date === PREVIOUS_DAY).length],
      ])
      expect([...draft.highlightIds].sort()).toEqual(HIGHLIGHTS.map((h) => h.id).sort())
      expect(store.highlights.every((h) => h.publishedAt === undefined)).toBe(true)
      expect(scanForLeaks(draft.payload, draft.rawMatches).problems).toEqual([])
    })

    it('yayın: pakete giren seçimler yayınlandı olur ve artık kaldırılamaz; pakette yüzde yok', async () => {
      const r = await repoWithMembers()
      const store = sourcesWithHighlights()
      // Yayından önce (maç başlamadan) kaldırılabilir.
      expect(removeHighlight(store.highlights, HIGHLIGHTS[0].id, new Date('2026-10-05T06:30:00.000Z')).ok).toBe(true)
      const publication = await publish(r, store, DAY, T1)
      expect(publication.summary.days[0].highlights).toBe(HIGHLIGHTS.filter((h) => h.date === DAY).length)
      expect(store.highlights.map((h) => h.publishedAt)).toEqual(HIGHLIGHTS.map(() => T1))
      for (const record of store.highlights) expect(removeHighlight(store.highlights, record.id, new Date('2026-10-05T06:30:00.000Z'))).toEqual({ ok: false, reason: 'published' })
      // İkinci yayın ilk yayın anını değiştirmez.
      await publish(r, store, DAY, T2)
      expect(store.highlights.every((h) => h.publishedAt === T1)).toBe(true)
    }, SLOW)

    it('yayın başarısızsa (aktif üye yok) hiçbir seçim işaretlenmez', async () => {
      const store = sourcesWithHighlights()
      expect(((await rejection(publish(memoryRepo(), store, DAY, T1))) as PublishError).kind).toBe('no-members')
      expect(store.highlights.every((h) => h.publishedAt === undefined)).toBe(true)
    })

    it('önerisi olmayan önceki gün, öne çıkanı varsa pakete girer; ikisi de yoksa girmez', async () => {
      // 3 gün önce: maç var ama hiçbir listeye girmiyor; yalnızca bir öne çıkan seçimi var.
      const date = shiftDate(DAY, -3)
      const bare: Match[] = dayMatches(PREVIOUS_DAY).map((m) => ({ ...m, id: m.id.replace(PREVIOUS_DAY, date), date, stats: {} }))
      const selection: Highlight = { ...HIGHLIGHTS[0], id: `${date}|${bare[0].id}|over25`, date, matchId: bare[0].id, home: bare[0].home, away: bare[0].away }
      const withSelection = await previewPublication(memoryRepo(), sourcesWithHighlights([...dayMatches(DAY), ...bare], [selection]), DAY, T1)
      expect(withSelection.payload.days.map((d) => [d.date, d.lists.reduce((n, l) => n + l.items.length, 0) > 0, d.highlights!.length])).toEqual([
        [DAY, true, 0],
        [date, false, 1],
      ])
      expect(withSelection.highlightIds).toEqual([selection.id])
      const without = await previewPublication(memoryRepo(), sourcesWithHighlights([...dayMatches(DAY), ...bare], []), DAY, T1)
      expect(without.payload.days.map((d) => d.date)).toEqual([DAY])
    })

    it('7 günlük pencerenin dışındaki seçim pakete girmez ve işaretlenmez', async () => {
      const old: Highlight = { ...HIGHLIGHTS[0], id: 'eski', date: shiftDate(DAY, -7) }
      const draft = await previewPublication(memoryRepo(), sourcesWithHighlights(MATCHES, [...HIGHLIGHTS, old]), DAY, T1)
      expect(draft.highlightIds).not.toContain('eski')
      expect(draft.highlightIds).toHaveLength(HIGHLIGHTS.length)
    })
  })

  describe('seri takibi', () => {
    const sourcesWithStreak = (matches: Match[] = MATCHES, initial: StreakStep[] = STREAK_STEPS): PublishSources & { steps: StreakStep[] } => {
      const store = {
        ...sources(matches),
        steps: initial.map((s) => ({ ...s })),
        listStreakSteps: async () => store.steps,
        markStreakPublished: async (ids: string[], publishedAt: string) => {
          const changed = markStreakPublished(store.steps, ids, publishedAt)
          store.steps = store.steps.map((s) => changed.find((c) => c.id === s.id) ?? s)
        },
      }
      return store
    }

    it('önizleme: seri pakete ve özete girer, hiçbir şey işaretlenmez; sızıntı denetiminden geçer', async () => {
      const store = sourcesWithStreak()
      const draft = await previewPublication(memoryRepo(), store, DAY, T1)
      expect(draft.payload.streak).toEqual(STREAK_INPUT)
      expect(summarizePayload(draft.payload).streak).toEqual({ steps: 3, pending: 1, past: 1 })
      expect([...draft.streakIds].sort()).toEqual(STREAK_STEPS.map((s) => s.id).sort())
      expect(store.steps.every((s) => s.publishedAt === undefined && s.removed?.publishedAt === undefined)).toBe(true)
      expect(scanForLeaks(draft.payload, draft.rawMatches).problems).toEqual([])
      expect(JSON.stringify(draft.payload)).not.toContain(STREAK_ADDED_AT)
    })

    it('seri 7 günlük pencereye bağlı değildir: eski adımlar da girer ve ham maçları sızıntı denetimine katılır', async () => {
      const store = sourcesWithStreak()
      const later = shiftDate(DAY, 20)
      const draft = await previewPublication(memoryRepo(), store, later, T1)
      expect(draft.payload.days.map((d) => d.date)).toEqual([later])
      expect(draft.payload.streak).toEqual(STREAK_INPUT)
      expect(draft.rawMatches.map((m) => m.id).sort()).toEqual([...new Set(STREAK_STEPS.map((s) => s.matchId))].sort())
      expect(scanForLeaks(draft.payload, draft.rawMatches).problems).toEqual([])
    })

    it('yayın: adımlar yayınlandı olur ve artık silinemez; kaldırmanın yayını da işaretlenir; ilk yayın anı korunur', async () => {
      const r = memoryRepo()
      await addMembers(r, ['zeynep'], T0)
      const store = sourcesWithStreak()
      const early = new Date('2026-10-05T06:30:00.000Z')
      const pending = STREAK_STEPS[4]
      expect(deleteStreakStep(streakView(store.steps), pending.id, early).ok).toBe(true)
      const publication = await publish(r, store, DAY, T1)
      expect(publication.summary.streak).toEqual({ steps: 3, pending: 1, past: 1 })
      expect(store.steps.map((s) => s.publishedAt)).toEqual(STREAK_STEPS.map(() => T1))
      expect(store.steps[3].removed?.publishedAt).toBe(T1)
      expect(deleteStreakStep(streakView(store.steps), pending.id, early)).toEqual({ ok: false, reason: 'published' })
      await publish(r, store, DAY, T2)
      expect(store.steps.map((s) => s.publishedAt)).toEqual(STREAK_STEPS.map(() => T1))
    })

    it('yayın başarısızsa (aktif üye yok) hiçbir adım işaretlenmez; adım yokken boş seri yayınlanır', async () => {
      const store = sourcesWithStreak()
      expect(((await rejection(publish(memoryRepo(), store, DAY, T1))) as PublishError).kind).toBe('no-members')
      expect(store.steps.every((s) => s.publishedAt === undefined)).toBe(true)
      const empty = await previewPublication(memoryRepo(), sources(), DAY, T1)
      expect(empty.payload.streak).toEqual({ status: 'idle', steps: [], past: [], totals: { longest: 0, current: 0, count: 0, mean: null, won: 0, lost: 0, lowSample: true } })
      expect(empty.streakIds).toEqual([])
    })
  })

  describe('"AI güven düzeyi" satırı', () => {
    /** Yapay zekâ kararları da olan kaynak; kayıt, uygulamadaki depo gibi maç başına tek satır tutar */
    const sourcesWithAi = (verdicts: AiVerdict[] = AI_VERDICTS): PublishSources & { shares: AiShare[] } => {
      const store = {
        ...sources(),
        shares: [] as AiShare[],
        listAiVerdictsByDate: async (date: string) => verdicts.filter((v) => v.date === date),
        recordAiShares: async (sent: Parameters<PublishSources['recordAiShares']>[0], n: number, publishedAt: string) => {
          const next = recordAiShares(store.shares, sent, n, publishedAt)
          store.shares = [...store.shares.filter((s) => !next.some((x) => x.id === s.id)), ...next]
        },
      }
      return store
    }
    const idOf = (home: string) => MATCHES.find((m) => m.home === home)!.id
    const repoWithMembers = async () => {
      const r = memoryRepo()
      await addMembers(r, ['zeynep'], T0)
      return r
    }

    /** Beklenen gönderimler: [maç, kategori, çoğunluk oyu, seviye] */
    const EXPECTED: [string, string, number, string][] = [
      ['Kuzey Yıldızı', 'over25', 3, 'medium'],
      ['Kuzey Yıldızı', 'btts', 2, 'medium'],
      ['Doğu Gençlik', 'btts', 3, 'strong'],
      ['İç Anadolu FK', 'ht05', 3, 'medium'],
    ]
    const keys = EXPECTED.map(([home, categoryId]) => `${idOf(home)}|${categoryId}`).sort()

    it('önizleme: gidecek satırlar (maç + kategori) özete girer, hiçbir şey kaydedilmez', async () => {
      const store = sourcesWithAi()
      const draft = await previewPublication(memoryRepo(), store, DAY, T1)
      expect(summarizePayload(draft.payload).days.map((d) => [d.date, d.ai])).toEqual([[DAY, 4], [PREVIOUS_DAY, 0]])
      expect(draft.aiShares.map((s) => `${s.matchId}|${s.categoryId}`).sort()).toEqual(keys)
      expect(store.shares).toEqual([])
      expect(scanForLeaks(draft.payload, draft.rawMatches).problems).toEqual([])
    })

    it('yayın: şifreli paket açılınca satır yalnızca kendi kategorisinin önerisinde; gerekçe ve skor tahmini yok; gönderilenler kategori başına kaydedilir', async () => {
      const r = memoryRepo()
      const [login] = await addMembers(r, ['zeynep'], T0)
      const store = sourcesWithAi()
      const publication = await publish(r, store, DAY, T1)
      expect(publication.text).not.toContain(AI_REASON_CANARY)
      const opened = (await openEnvelope(publication.text, login.username, login.password)).payload
      const plain = JSON.stringify(opened)
      expect(opened.v).toBe(17)
      const day = opened.days[0]
      expect(day.lists.flatMap((l) => l.items.filter((i) => i.ai).map((i) => `${day.matches[i.match].home}|${l.categoryId}|${i.ai!.count}|${i.ai!.level}`)).sort()).toEqual(EXPECTED.map((e) => e.join('|')).sort())
      expect(day.matches.some((m) => 'ai' in m)).toBe(false)
      for (const forbidden of [AI_REASON_CANARY, 'kanarya-risk', 'reason', 'risk', 'savedAt', '"score":{', '7-6', 'reject', '"asked"']) expect(plain).not.toContain(forbidden)
      // Maç notu: "Üyelere göster" açık not gider, kapalı notun metni ve iç alanları gitmez.
      expect(day.matches.find((m) => m.home === 'Kuzey Yıldızı')!.note?.text).toContain('Kadro haberi')
      for (const forbidden of [NOTE_HIDDEN_CANARY, NOTE_UPDATED_AT, '"publish"', '"updatedAt"', '"dataUrl"']) expect(plain).not.toContain(forbidden)
      expect(store.shares.map((s) => [s.id, s.date, s.firstN, s.lastN, s.count, s.decision]).sort()).toEqual(EXPECTED.map(([home, categoryId, count, level]) => [`${idOf(home)}|${categoryId}`, DAY, 1, 1, count, level]).sort())
      expect(store.shares.every((s) => s.firstAt === T1 && s.lastAt === T1 && s.votes.length === 3 && s.id === `${s.matchId}|${s.categoryId}`)).toBe(true)
      // Kayıtta da yalnızca karar seviyeleri var.
      expect(JSON.stringify(store.shares)).not.toContain('kanarya')
      // İkinci yayın: ilk gönderim korunur, son gönderim güncellenir; maç + kategori başına tek kayıt.
      await publish(r, store, DAY, T2)
      expect(store.shares).toHaveLength(4)
      expect(store.shares.every((s) => s.firstN === 1 && s.firstAt === T1 && s.lastN === 2 && s.lastAt === T2)).toBe(true)
    }, SLOW)

    it('bir kategorinin kararı sonradan değişirse yalnızca o kategorinin satırı düşer; eski (maç geneli) kayıtlar korunur', async () => {
      const r = await repoWithMembers()
      const store = sourcesWithAi()
      // Kategori bazlı karardan önce tutulmuş bir kayıt: kimliği maç, kategorisi yok.
      const legacy: AiShare = { id: idOf('Ova Belediyespor'), matchId: idOf('Ova Belediyespor'), date: DAY, firstN: 9, firstAt: T0, lastN: 9, lastAt: T0, votes: (['chatgpt', 'gemini', 'claude'] as const).map((provider) => ({ provider, decision: 'medium' as const })), count: 3, decision: 'medium' }
      store.shares = [legacy]
      await publish(r, store, DAY, T1)
      expect(store.shares).toHaveLength(5)
      // Claude, Kuzey Yıldızı'nın 2.5 ÜST kararını Eleme'ye çeviriyor; KG VAR kararı aynı.
      const changed = sourcesWithAi(AI_VERDICTS.map((v) => (v.matchId === idOf('Kuzey Yıldızı') && v.provider === 'claude' ? { ...v, byCategory: { ...v.byCategory, over25: 'reject' as const } } : v)))
      changed.shares = store.shares
      const second = await publish(r, changed, DAY, T2)
      expect(second.summary.days[0].ai).toBe(3)
      const last = (home: string, categoryId: string) => changed.shares.find((s) => s.id === `${idOf(home)}|${categoryId}`)!.lastN
      expect(last('Kuzey Yıldızı', 'over25')).toBe(1)
      expect(last('Kuzey Yıldızı', 'btts')).toBe(2)
      expect(last('Doğu Gençlik', 'btts')).toBe(2)
      expect(changed.shares.find((s) => s.id === legacy.id)).toEqual(legacy)
    }, SLOW)

    it('karar yoksa paket satırsız kurulur ve kayıt yazılmaz', async () => {
      const r = await repoWithMembers()
      const store = sourcesWithAi([])
      const publication = await publish(r, store, DAY, T1)
      expect(publication.summary.days.every((d) => d.ai === 0)).toBe(true)
      expect(store.shares).toEqual([])
    }, SLOW)
  })

  it('yayın numarası artar ve geçmişe yalnızca özet yazılır (içerik tutulmaz)', async () => {
    const second = await publish(repo, sources(), DAY, T2)
    expect(second.record.n).toBe(2)
    expect(repo.state.meta.publishCounter).toBe(2)
    const history = await repo.listPublications()
    expect(history.map((h) => h.n)).toEqual([2, 1])
    expect(Object.keys(history[0]).sort()).toEqual(['bytes', 'day', 'memberCount', 'n', 'publishedAt'])
    expect(JSON.stringify(history)).not.toContain('Kuzey')
  })

  it('kaydedilen uyarı metinleri yayına girer', async () => {
    await saveMemberTexts(repo, { disclaimer: '  Özel yasal uyarı.  ', account: 'Özel hesap notu.' })
    const publication = await publish(repo, sources(), DAY, T2)
    const payload = await openWithKeys(publication.text, keysOf(repo, 'ayse'))
    expect(payload.texts).toEqual({ disclaimer: 'Özel yasal uyarı.', account: 'Özel hesap notu.' })
    // Boş bırakılan metin varsayılana döner.
    await saveMemberTexts(repo, { disclaimer: '', account: '' })
    expect(repo.state.meta.texts).toEqual(DEFAULT_MEMBER_TEXTS)
  })

  it('çıkar + yeniden yayınla: çıkarılan üye yeni paketi açamaz, eskisini açar', async () => {
    const before = await publish(repo, sources(), DAY, T2)
    const mehmetKeys = keysOf(repo, 'mehmet')
    await removeMemberByName(repo, 'mehmet', T3)
    expect(repo.state.members.get('mehmet')).toEqual({ username: 'mehmet', kek: null, idKey: null, active: false, createdAt: T0, removedAt: T3 })
    expect(repo.state.meta.keysChangedAt).toBe(T3)

    const after = await publish(repo, sources(), DAY, T3)
    expect(after.record).toMatchObject({ n: before.record.n + 1, memberCount: 1 })
    expect(await rejection(openEnvelope(after.text, 'mehmet', issued[1].password))).toBeInstanceOf(MemberAccessError)
    expect(await rejection(openWithKeys(after.text, mehmetKeys))).toBeInstanceOf(MemberAccessError)
    expect((await openWithKeys(before.text, mehmetKeys)).n).toBe(before.record.n)
    expect((await openEnvelope(after.text, 'ayse', issued[0].password)).payload.n).toBe(after.record.n)
    // Çıkarılan üye yeniden etkinleştirilemez, şifresi yenilenemez, adı yeniden kullanılamaz.
    expect(await rejection(renewMemberPassword(repo, 'mehmet', T3))).toBeInstanceOf(Error)
    expect(await rejection(removeMemberByName(repo, 'mehmet', T3))).toBeInstanceOf(Error)
    expect(await rejection(addMembers(repo, ['mehmet'], T3))).toBeInstanceOf(Error)
  }, SLOW)

  it('şifre yenileme: eski şifre yeni pakette çalışmaz, yeni şifre çalışır; şifre yine saklanmaz', async () => {
    const oldPassword = issued[0].password
    const renewed = await renewMemberPassword(repo, 'ayse', T3)
    expect(renewed.username).toBe('ayse')
    expect(renewed.password).not.toBe(oldPassword)
    expect(renewed.password).toMatch(/^[2-9A-HJKMNP-TV-Z]{4}(-[2-9A-HJKMNP-TV-Z]{4}){3}$/)
    expect(repo.state.members.get('ayse')).toMatchObject({ active: true, createdAt: T0, renewedAt: T3 })
    expect(JSON.stringify([...repo.state.members.values()])).not.toContain(renewed.password)

    const publication = await publish(repo, sources(), DAY, T3)
    expect(await rejection(openEnvelope(publication.text, 'ayse', oldPassword))).toBeInstanceOf(MemberAccessError)
    expect((await openEnvelope(publication.text, 'ayse', renewed.password)).payload.n).toBe(publication.record.n)
  }, SLOW)
})

describe('yayın: boş üye ve sızıntı denetimi', () => {
  it('aktif üye yoksa uyarır; paket üretilmez, sayaç artmaz', async () => {
    const empty = memoryRepo()
    const error = await rejection(publish(empty, sources(), DAY, T1))
    expect(error).toBeInstanceOf(PublishError)
    expect((error as PublishError).kind).toBe('no-members')
    expect((error as Error).message).toContain('Aktif üye yok')
    expect(empty.state.meta.publishCounter).toBe(0)
    expect(empty.state.publications).toEqual([])

    // Tek üye çıkarıldıktan sonra da aynı.
    const one = memoryRepo()
    one.state.meta.siteSalt = 'AAAAAAAAAAAAAAAAAAAAAA=='
    one.state.members.set('eski', removeMember({ username: 'eski', kek: 'x', idKey: 'y', active: true, createdAt: T0 }, T1))
    expect(((await rejection(publish(one, sources(), DAY, T1))) as PublishError).kind).toBe('no-members')
    expect(activeMembers([...one.state.members.values()])).toEqual([])
  })

  it('temiz paket sızıntı denetiminden geçer; ham veriyle gerçekten karşılaştırılır', async () => {
    const draft = await previewPublication(memoryRepo(), sources(), DAY, T1)
    const scan = scanForLeaks(draft.payload, draft.rawMatches)
    expect(scan.problems).toEqual([])
    expect(scan.checked).toBeGreaterThan(400)
    expect(draft.rawMatches.map((m) => m.date).sort()).toEqual([...dayMatches(PREVIOUS_DAY), ...dayMatches(DAY)].map((m) => m.date).sort())
  })

  it('pakete ham değer, ham alan, bağlantı ya da izinli olmayan alan girerse denetim bulgu verir', async () => {
    const draft = await previewPublication(memoryRepo(), sources(), DAY, T1)
    const raw = draft.rawMatches[0]
    const tamper = (change: (p: MemberPayload) => void): string[] => {
      const copy = JSON.parse(JSON.stringify(draft.payload)) as MemberPayload
      change(copy)
      return scanForLeaks(copy, draft.rawMatches).problems
    }
    const withExtra = (extra: Record<string, unknown>) => tamper((p) => Object.assign(p.days[0].matches[0], extra))
    expect(withExtra({ stats: raw.stats }).join(' ')).toMatch(/izinli olmayan alan/)
    expect(withExtra({ odds: raw.stats.oddsHome }).join(' ')).toMatch(/ham sayı geçiyor: oddsHome/)
    expect(tamper((p) => void (p.days[0].matches[0].league = String(raw.stats['Match FootyStats URL']))).join(' ')).toMatch(/kaynak adı|bağlantı|ham metin/)
    expect(tamper((p) => void (p.days[0].matches[0].home = raw.id)).join(' ')).toMatch(/maç kimliği/)
    expect(tamper((p) => void (p.days[0].matches[0].league = 'Odds_BTTS_Yes')).join(' ')).toMatch(/ham alan adı geçiyor/)
    expect(tamper((p) => void (p.days[0].lists[0].items[0].percent = Number(raw.stats.homeXg))).join(' ')).toMatch(/ham sayı geçiyor: homeXg/)
    // Admin'in yazdığı uyarı metni serbesttir; adres içerse de bulgu sayılmaz.
    expect(tamper((p) => void (p.texts.account = 'Soru için: https://t.me/ornek'))).toEqual([])
  })

  it('denetim başarısızsa paket şifrelenmez ve hiçbir şey kaydedilmez', async () => {
    const repo = memoryRepo()
    await repo.putMembers([{ username: 'ayse', kek: 'A'.repeat(43) + '=', idKey: 'A'.repeat(43) + '=', active: true, createdAt: T0 }])
    await repo.patchMeta({ siteSalt: 'AAAAAAAAAAAAAAAAAAAAAA==' })
    // Takım adına ham bir oran değeri karışmış veri: paket bu değeri taşıyacağı için denetim yakalar.
    const poisoned = MATCHES.map((m, i) => (i === 0 ? { ...m, league: `Lig ${String(m.stats['Match FootyStats URL'])}` } : m))
    const encrypt = vi.spyOn(globalThis.crypto.subtle, 'encrypt')
    const error = await rejection(publish(repo, sources(poisoned), DAY, T1))
    expect(error).toBeInstanceOf(PublishError)
    expect((error as PublishError).kind).toBe('leak')
    expect((error as PublishError).problems.length).toBeGreaterThan(0)
    expect(encrypt).not.toHaveBeenCalled()
    expect(repo.state.meta.publishCounter).toBe(0)
    expect(repo.state.publications).toEqual([])
  })
})

describe('üye anahtar yedeği', () => {
  const PASS = 'mavi-kedi-73-yesil-masa'
  const snapshot: MemberSnapshot = {
    members: [
      { username: 'ayse', kek: 'A'.repeat(43) + '=', idKey: 'B'.repeat(43) + '=', active: true, createdAt: T0, renewedAt: T2 },
      { username: 'eski', kek: null, idKey: null, active: false, createdAt: T0, removedAt: T1 },
    ],
    siteSalt: 'AAAAAAAAAAAAAAAAAAAAAA==',
    publishCounter: 7,
    texts: { disclaimer: 'Özel uyarı.', account: 'Özel not.' },
    publications: [{ n: 7, publishedAt: T2, day: DAY, memberCount: 1, bytes: 1234 }],
  }
  let file: KeyBackupFile

  beforeAll(async () => {
    file = await sealKeyBackup(snapshot, PASS, T3)
  }, SLOW)

  it('parola: en az 12 karakter, iki giriş aynı; zayıf parolada uyarı', () => {
    expect(checkPassphrase('kisa', 'kisa')).toMatchObject({ ok: false, error: 'Parola en az 12 karakter olmalı.' })
    expect(checkPassphrase('onikikarakter', 'onikikarakteR')).toMatchObject({ ok: false, error: 'İki parola aynı değil.' })
    expect(checkPassphrase(PASS, PASS)).toEqual({ ok: true, error: null, warnings: [] })
    expect(checkPassphrase('aaaaaaaaaaaa', 'aaaaaaaaaaaa').warnings.length).toBeGreaterThan(0)
    expect(checkPassphrase('123456789012', '123456789012').warnings.length).toBeGreaterThan(0)
    expect(checkPassphrase('gollazim2026!', 'gollazim2026!').warnings.join(' ')).toContain('kolay tahmin')
    expect(checkPassphrase('abcabcabcabc', 'abcabcabcabc').warnings.join(' ')).toContain('tekrar')
    // Zayıf parola uyarır ama engellemez; kısa parola engeller.
    expect(checkPassphrase('aaaaaaaaaaaa', 'aaaaaaaaaaaa').ok).toBe(true)
  })

  it('kısa parolayla yedek alınmaz', async () => {
    const error = await rejection(sealKeyBackup(snapshot, 'onbirkarakt', T3))
    expect(error).toBeInstanceOf(KeyBackupError)
    expect((error as KeyBackupError).kind).toBe('weak')
  })

  it('dosya: sürüm ve başlık açık, içerik şifreli; düz anahtar ve kullanıcı adı dosyada yok', () => {
    expect(Object.keys(file).sort()).toEqual(['ciphertext', 'createdAt', 'format', 'kdf', 'nonce', 'salt', 'v'])
    expect(file).toMatchObject({ format: KEY_BACKUP_FORMAT, v: 1, createdAt: T3, kdf: { name: 'PBKDF2-SHA256', iterations: 600_000 } })
    const text = JSON.stringify(file)
    for (const secret of ['ayse', 'eski', 'A'.repeat(43), 'B'.repeat(43), 'Özel uyarı', PASS]) expect(text).not.toContain(secret)
    expect(parseKeyBackup(text)).toEqual(file)
  })

  it('gidiş-dönüş: aynı üyeler, anahtarlar, yayın sayacı, metinler ve geçmiş', async () => {
    expect(await openKeyBackup(JSON.stringify(file), PASS)).toEqual({ snapshot, createdAt: T3 })
  }, SLOW)

  it('yanlış parola net hatayla reddedilir', async () => {
    const error = await rejection(openKeyBackup(file, 'yanlis-parola-123'))
    expect(error).toBeInstanceOf(KeyBackupError)
    expect((error as KeyBackupError).kind).toBe('passphrase')
    expect((error as Error).message).toContain('Parola yanlış')
  }, SLOW)

  it('bozuk dosya net hatayla reddedilir', async () => {
    const flip = (base64: string): string => (base64[10] === 'A' ? base64.slice(0, 10) + 'B' + base64.slice(11) : base64.slice(0, 10) + 'A' + base64.slice(11))
    const notBackups: unknown[] = [
      'json değil',
      '{}',
      [],
      { ...file, ek: 1 },
      { ...file, format: 'gollazim-uye-paket' },
      { ...file, v: 2 },
      { ...file, salt: 'AAAA' },
      { ...file, ciphertext: 'bozuk!' },
      { ...file, kdf: { name: 'PBKDF2-SHA256', iterations: 1000 } },
      { ...file, kdf: { name: 'PBKDF2-SHA256', iterations: 2_000_001 } },
      JSON.stringify(assembleBackup({ uploads: [], matches: [], results: [], picks: [], thresholds: THRESHOLDS }, new Date(T0))),
    ]
    const deriveKey = vi.spyOn(globalThis.crypto.subtle, 'deriveKey')
    for (const value of notBackups) {
      const error = await rejection(openKeyBackup(value, PASS))
      expect(error, JSON.stringify(value)?.slice(0, 50)).toBeInstanceOf(KeyBackupError)
      expect((error as KeyBackupError).kind).toBe('format')
      expect((error as Error).message).toContain('üye anahtar yedeği değil ya da bozulmuş')
    }
    expect(deriveKey).not.toHaveBeenCalled()
    vi.restoreAllMocks()
    // İçeriği ya da başlığı değiştirilmiş dosya doğru parolayla da açılmaz.
    for (const tampered of [{ ...file, ciphertext: flip(file.ciphertext) }, { ...file, createdAt: T0 }, { ...file, nonce: flip(file.nonce) }, { ...file, kdf: { name: 'PBKDF2-SHA256', iterations: 600_001 } }])
      expect(((await rejection(openKeyBackup(tampered, PASS))) as KeyBackupError).kind).toBe('passphrase')
  }, SLOW)

  it('geçersiz içerikli yedek yüklenmez: aktif üyenin anahtarı eksikse ya da ad yineleniyorsa', async () => {
    const bad: MemberSnapshot[] = [
      { ...snapshot, members: [{ username: 'ayse', kek: null, idKey: null, active: true, createdAt: T0 }] },
      { ...snapshot, members: [snapshot.members[0], snapshot.members[0]] },
      { ...snapshot, members: [{ ...snapshot.members[0], username: 'Ayşe' }] },
      { ...snapshot, siteSalt: null },
      { ...snapshot, publishCounter: -1 },
    ]
    const deriveKey = vi.spyOn(globalThis.crypto.subtle, 'deriveKey')
    for (const value of bad) expect(await rejection(sealKeyBackup(value, PASS, T3))).toBeInstanceOf(KeyBackupError)
    expect(deriveKey).not.toHaveBeenCalled()
  })

  it('yedekle ve yükle: aynı aktif üyeler ve aynı yayın numarası devam eder; üyeler yeni yayını açar', async () => {
    const repo = memoryRepo()
    const issued = await addMembers(repo, ['ayse', 'mehmet', 'zeynep'], T0)
    await publish(repo, sources(), DAY, T1)
    await removeMemberByName(repo, 'zeynep', T1)
    await publish(repo, sources(), DAY, T2)
    const { file: backup, fileName } = await backupMemberKeys(repo, PASS, T2, '2026-10-05')
    expect(fileName).toBe('gollazim-uye-anahtar-2026-10-05.json')
    expect(repo.state.meta.lastKeyBackupAt).toBe(T2)

    // "Profil sıfırlandı": boş bir depoya yüklenir.
    const fresh = memoryRepo()
    const wrong = await rejection(restoreMemberKeys(fresh, JSON.stringify(backup), 'yanlis-parola-123', T3))
    expect((wrong as KeyBackupError).kind).toBe('passphrase')
    expect(fresh.state.members.size).toBe(0) // hata olunca hiçbir şey değişmez

    const restored = await restoreMemberKeys(fresh, JSON.stringify(backup), PASS, T3)
    expect(restored.members.filter((m) => m.active).map((m) => m.username)).toEqual(['ayse', 'mehmet'])
    expect([...fresh.state.members.values()]).toEqual([...repo.state.members.values()])
    expect(fresh.state.meta).toMatchObject({ siteSalt: repo.state.meta.siteSalt, publishCounter: 2 })
    expect(fresh.state.publications.map((p) => p.n).sort()).toEqual([1, 2])
    expect(keyBackupStatus([...fresh.state.members.values()], fresh.state.meta).level).toBe('ok')

    const next = await publish(fresh, sources(), DAY, T3)
    expect(next.record).toMatchObject({ n: 3, memberCount: 2 })
    for (const { username, password } of issued.slice(0, 2)) expect((await openEnvelope(next.text, username, password)).payload.n).toBe(3)
    expect(await rejection(openEnvelope(next.text, 'zeynep', issued[2].password))).toBeInstanceOf(MemberAccessError)
  }, SLOW)
})

describe('üye anahtar yedeği hatırlatıcısı', () => {
  const member: MemberRecord = { username: 'ayse', kek: 'x', idKey: 'y', active: true, createdAt: T0 }

  it('üye yokken hatırlatma yok; üye varken hiç yedek alınmadıysa uyarı', () => {
    expect(keyBackupStatus([], { keysChangedAt: null, lastKeyBackupAt: null }).level).toBe('none')
    expect(keyBackupStatus([member], { keysChangedAt: T0, lastKeyBackupAt: null })).toEqual({ level: 'never', text: 'Üye anahtar yedeği hiç alınmadı.' })
  })

  it('üye eklenince, çıkarılınca ya da şifre yenilenince "yedeğin eskidi"; yedek alınınca güncel', async () => {
    const repo = memoryRepo()
    const status = async () => keyBackupStatus(await repo.listMembers(), repo.state.meta).level
    await repo.putMembers([member])
    await repo.patchMeta({ siteSalt: 'AAAAAAAAAAAAAAAAAAAAAA==', keysChangedAt: T0 })
    repo.state.members.set('ayse', { ...member, kek: 'A'.repeat(43) + '=', idKey: 'B'.repeat(43) + '=' })
    expect(await status()).toBe('never')
    await backupMemberKeys(repo, 'mavi-kedi-73-yesil-masa', T1, '2026-10-05')
    expect(await status()).toBe('ok')
    await removeMemberByName(repo, 'ayse', T2)
    expect(await status()).toBe('stale')
    expect(keyBackupStatus([member], { keysChangedAt: T2, lastKeyBackupAt: T1 }).text).toContain('yedeğin eskidi')
    await backupMemberKeys(repo, 'mavi-kedi-73-yesil-masa', T3, '2026-10-05')
    expect(await status()).toBe('ok')
  }, SLOW)

  it('yayın yapmak ya da metin değiştirmek yedeği eskitmez', async () => {
    const repo = memoryRepo()
    await repo.patchMeta({ keysChangedAt: T0, lastKeyBackupAt: T1 })
    await saveMemberTexts(repo, { disclaimer: 'Yeni.', account: 'Yeni.' })
    await repo.patchMeta({ publishCounter: 5 })
    expect(keyBackupStatus([member], repo.state.meta).level).toBe('ok')
  })
})

describe('normal yedek üye kayıtlarından bağımsızdır', () => {
  it('normal yedek dosyasında üye tablosu, anahtar ya da yayın geçmişi alanı yoktur', () => {
    const backup = assembleBackup({ uploads: [], matches: [], results: [], picks: [], thresholds: THRESHOLDS }, new Date(T0))
    expect(Object.keys(backup).sort()).toEqual(['aiPrompts', 'aiVerdicts', 'app', 'exportedAt', 'leagueTables', 'marketConflictLimit', 'matches', 'picks', 'results', 'sharedPicks', 'storySelections', 'storyTexts', 'teamAliases', 'thresholds', 'uploads', 'version'])
    expect(backup.version).toBe(1)
    expect(JSON.stringify(Object.keys(backup))).not.toMatch(/member|uye|publication|kek|idKey/i)
  })

  it('normal yedeğin dışa ve içe aktarımı üye tablolarına hiç dokunmaz (kaynak denetimi)', () => {
    // Gerçek IndexedDB ile aynı denetim uçtan uca denemede yapılır (scripts/uye-admin-e2e.mjs).
    const backupRepo = readFileSync('src/services/data/dexie/backupRepo.ts', 'utf8')
    // Üyelik süresi tablosu (db.memberships: yalnızca kullanıcı adı ve tarihler) yedeğe bilerek girer; üye tabloları girmez.
    expect(backupRepo).not.toMatch(/db\.(members|memberMeta|publications)\b|memberAdmin/)
    for (const file of ['uploadsRepo', 'matchesRepo', 'settingsRepo', 'membershipsRepo']) expect(readFileSync(`src/services/data/dexie/${file}.ts`, 'utf8')).not.toMatch(/db\.(members|memberMeta|publications)\b/)
    const db = readFileSync('src/services/data/dexie/db.ts', 'utf8')
    expect(db).toContain("db.version(7).stores({\n  members: 'username',\n  memberMeta: 'key',\n  publications: 'n',\n})")
  })
})

describe('toplu ekleme (50 kullanıcı)', () => {
  it('50 üye sırayla türetilir, ilerleme bildirilir; hepsi aynı paketi açar', async () => {
    const repo = memoryRepo()
    const names = Array.from({ length: 50 }, (_, i) => `uye${String(i + 1).padStart(2, '0')}`)
    const progress: [number, number][] = []
    const started = performance.now()
    const issued = await addMembers(repo, names, T0, (done, total) => progress.push([done, total]))
    const seconds = (performance.now() - started) / 1000

    expect(progress).toEqual(names.map((_, i) => [i + 1, 50]))
    expect(issued.map((i) => i.username)).toEqual(names)
    expect(new Set(issued.map((i) => i.password)).size).toBe(50)
    expect(repo.state.members.size).toBe(50)
    expect(distributionCsv(issued).trim().split('\r\n')).toHaveLength(51)
    expect(seconds).toBeLessThan(200)

    const publication = await publish(repo, sources(), DAY, T1)
    expect(publication.record.memberCount).toBe(50)
    expect(publication.envelope.slots).toHaveLength(64)
    for (const name of names) expect((await openWithKeys(publication.text, keysOf(repo, name))).n).toBe(1)
    // Üretilen şifreler gerçekten bu anahtarları veriyor (üçü baştan türetilerek denenir).
    for (const index of [0, 24, 49]) expect((await openEnvelope(publication.text, issued[index].username, issued[index].password)).payload.n).toBe(1)
    expect(await rejection(openEnvelope(publication.text, 'uye01', generatePassword()))).toBeInstanceOf(MemberAccessError)
  }, SLOW)
})

// Admin arayüzünden indirilen GERÇEK paketin denetimi; normal test çalıştırmasında atlanır.
// scripts/uye-admin-e2e.mjs paketi ve bir test üyesinin giriş bilgisini yazdıktan sonra:
//   UYE_E2E_PAKET=…/paket.json UYE_E2E_GIRIS=…/giris.json UYE_BACKUP=…yedek.json npx vitest run src/services/memberAdmin
describe.runIf(process.env.UYE_E2E_PAKET && process.env.UYE_E2E_GIRIS && process.env.UYE_BACKUP)('indirilen paket: düz hâlinde yasak terim ve ham alan yok', () => {
  it('paket açılır; ham veriye karşı sızıntı denetimi ve terim taraması temizdir', async () => {
    const login = JSON.parse(readFileSync(process.env.UYE_E2E_GIRIS!, 'utf8')) as IssuedLogin
    const backup = JSON.parse(readFileSync(process.env.UYE_BACKUP!, 'utf8')) as { matches: Match[]; aiVerdicts?: { reason: string; risk: string }[] }
    const { payload } = await openEnvelope(readFileSync(process.env.UYE_E2E_PAKET!, 'utf8'), login.username, login.password)
    const dates = payload.days.map((d) => d.date)
    const scan = scanForLeaks(payload, backup.matches.filter((m) => dates.includes(m.date)))
    expect(scan.problems).toEqual([])
    expect(scan.checked).toBeGreaterThan(1000)
    // Uyarı metinleri dışındaki içerikte yasak terimler
    const data = JSON.stringify({ ...payload, texts: null }).toLocaleLowerCase('tr')
    for (const term of ['footystats', 'http', 'www.', 'odds', 'xg', 'csv', 'piyasa', 'kaynak', 'ortalama', '"stats"', 'threshold', 'reason', 'risk', 'decision', 'provider', 'marketpercent', 'scoresnapshot']) expect(data, term).not.toContain(term)
    for (const verdict of backup.aiVerdicts ?? []) for (const s of [verdict.reason, verdict.risk]) if (s.length >= 12) expect(data).not.toContain(s.toLocaleLowerCase('tr'))
    expect(payload.days.flatMap((d) => d.lists.flatMap((l) => l.items)).length).toBeGreaterThan(50)
  }, SLOW)
})
