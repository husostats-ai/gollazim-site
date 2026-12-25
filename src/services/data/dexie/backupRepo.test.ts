import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { AI_PROVIDERS, promptVersionOf } from '../../../config/ai'
import { defaultThresholds } from '../../../config/categories'
import { DEFAULT_STORY_TEXTS } from '../../../config/storyTexts'
import type { BackupFile, LeagueTableRow } from '../../../types'
import { highlightId } from '../../highlights/highlights'
import { aliasId } from '../../league/matching'
import { selectionId } from '../../story/selection'
import { sharedId } from '../../story/shared'
import { streakStepId } from '../../streak/streak'
import { teamListAliasId } from '../../teamLists/matching'
import { teamListId } from '../../teamLists/types'
import { teamListsRepo } from './teamListsRepo'
import { assembleBackup } from '../backupFormat'
import Dexie from 'dexie'
import { backupRepo } from './backupRepo'
import { matchesRepo } from './matchesRepo'
import { matchNotesRepo } from './matchNotesRepo'
import { uploadsRepo } from './uploadsRepo'
import { db } from './db'
import { LAST_BACKUP_KEY } from './settingsRepo'

// Yedeğin dışa → içe → dışa aktarımı GERÇEK Dexie şemasıyla (bellekteki IndexedDB: fake-indexeddb).
// Her tablo en az bir kayıtla doldurulur; içe aktarılan yedeğin yeniden dışa aktarımı birebir aynı olmalı.

const DAY = '2026-10-15'
const NOTE_IMAGE = { dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEElEQVR4nGOQqzgBRww4OQA4KhBpUsYmbgAAAABJRU5ErkJggg==', w: 4, h: 3 }
const MATCH = `${DAY}|linden-villa|fjordvik`
const LEAGUE = 'Europe · UEFA Champions League'
const PL = 'England · Premier League'
const LIST_AT = '2026-10-14T08:00:00.000Z'
const row = (team: string, rank: number): LeagueTableRow => ({ team, rank, played: 2, points: 6 - rank, ppg: (6 - rank) / 2, won: 2, drawn: 0, lost: 0, goalsFor: 5, goalsAgainst: 1, goalDiff: 4, last5: 'WW', cs: 50 })

function fullBackup(): BackupFile {
  const thresholds = { ...defaultThresholds(), over25: 81 }
  return assembleBackup(
    {
      uploads: [{ id: 'u1', fileName: 'gun.csv', uploadedAt: '2026-10-15T05:00:00.000Z', matchCount: 1 }],
      matches: [{ id: MATCH, uploadId: 'u1', date: DAY, time: '22:00', league: LEAGUE, home: 'Linden Villa', away: 'Fjordvik', stats: { over25Pct: 100, homeXg: 1.73, awayXg: 0.92, link: 'x' }, oddsHistory: [{ at: '2026-10-15T04:00:00.000Z', odds: { home: 1.5, draw: 4.2, away: 6, over25: 1.8, under25: 2, bttsYes: 1.75, bttsNo: 2.05, ht05Over: null, ht05Under: null } }], teamGoalInfoAtFreeze: { poolCutoff: '2026-10-15T16:30:00.000Z', tablePastedAt: '2026-10-14T08:00:00.000Z', home2: { source: 'table', value: 1.83, binLo: 1.67, binHi: 2, hits: 140, n: 230, baseHits: 560, baseN: 1050 } }, uyariAtFreeze: { day: DAY, iyListe: true, lines: [{ categoryId: 'sh05', category: '2Y 0.5 ÜST', hit: 22, n: 24, percent: 91.7 }], frozenAt: '2026-10-15T06:55:50.729Z' } }],
      results: [{ matchId: MATCH, status: 'completed', htHome: 1, htAway: 0, ftHome: 3, ftAway: 1, cornersHome: 7, cornersAway: 2, cardsHome: 1, cardsAway: 3, updatedAt: '2026-10-15T21:00:00.000Z' }],
      picks: [{ id: `${MATCH}|over25`, matchId: MATCH, categoryId: 'over25', date: DAY, percent: 100, threshold: 75, outcome: 'won', frozenAt: '2026-10-15T21:00:00.000Z', reliability: 'low', conflict: true, secondPercent: 66, modelSource: 'xg', marketPercent: 'none', marketConflict: 'none', stars: 3, modelDrift: 'none', sampleAtFreeze: 5, rankAtFreeze: 2, appCommit: 'abc1234', statsUploadedAt: '2026-10-15T05:00:00.000Z' }],
      thresholds,
      aiVerdicts: [
        { id: `${MATCH}|chatgpt`, matchId: MATCH, date: DAY, provider: 'chatgpt', byCategory: { over25: 'strong' }, asked: ['over25'], reason: 'gerekçe', risk: 'risk', savedAt: '2026-10-15T08:00:00.000Z', promptKind: 'csv', promptVersion: 'csv-v2' },
        // promptVersion alanından önce kaydedilmiş karar: alan yedekte de yoktur (csv-v1 sayılır)
        { id: `${MATCH}|gemini`, matchId: MATCH, date: DAY, provider: 'gemini', byCategory: { over25: 'weak' }, asked: ['over25'], reason: 'gerekçe', risk: 'risk', savedAt: '2026-10-15T07:30:00.000Z', promptKind: 'csv' },
      ],
      aiPrompts: [
        { id: `${DAY}|chatgpt|1`, date: DAY, provider: 'chatgpt', createdAt: '2026-10-15T07:00:00.000Z', matchIds: [MATCH], categories: [['over25']], promptVersion: 'csv-v2' },
        { id: `${DAY}|gemini`, date: DAY, provider: 'gemini', createdAt: '2026-10-15T06:50:00.000Z', matchIds: [MATCH], categories: [['over25']] },
      ],
      storyTexts: { ...DEFAULT_STORY_TEXTS },
      marketConflictLimit: 20,
      storySelections: [{ id: selectionId(DAY, 'over25'), date: DAY, categoryId: 'over25', matchIds: [MATCH] }],
      sharedPicks: [{ id: sharedId(DAY, 'over25', MATCH, '2026-10-15T09:00:00.000Z'), date: DAY, categoryId: 'over25', matchId: MATCH, sharedAt: '2026-10-15T09:00:00.000Z', afterKickoff: false }],
      leagueTables: [{ id: LEAGUE, league: LEAGUE, pastedAt: '2026-10-14T04:25:00.000Z', rows: [row('Linden Villa', 1), row('Fjordvik', 2)] }],
      teamAliases: [{ id: aliasId(LEAGUE, 'Fjordvik'), league: LEAGUE, csvTeam: 'Fjordvik', tableTeam: 'Fjordvik FK' }],
      leagueTableSnapshots: [{ id: `${LEAGUE}|2026-10-14T04:25:00.000Z`, league: LEAGUE, pastedAt: '2026-10-14T04:25:00.000Z', lastSeenAt: '2026-10-15T04:00:00.000Z', rows: [row('Linden Villa', 1), row('Fjordvik', 2)] }],
      highlights: [{ id: highlightId(DAY, MATCH, 'over25'), date: DAY, matchId: MATCH, categoryId: 'over25', addedAt: '2026-10-15T09:30:00.000Z', home: 'Linden Villa', away: 'Fjordvik', time: '22:00', league: LEAGUE, percent: 100, reliability: 'low', publishedAt: '2026-10-15T10:00:00.000Z' }],
      aiShares: [{ id: MATCH, matchId: MATCH, date: DAY, firstN: 1, firstAt: '2026-10-15T10:00:00.000Z', lastN: 2, lastAt: '2026-10-15T12:00:00.000Z', votes: AI_PROVIDERS.map((p) => ({ provider: p.id, decision: 'strong' as const })), count: AI_PROVIDERS.length, decision: 'strong' }],
      matchNotes: [{ matchId: MATCH, text: 'Kadro açıklandı.\nİki oyuncu yok.', image: NOTE_IMAGE, publish: false, updatedAt: '2026-10-15T09:50:00.000Z' }],
      teamLists: [
        { id: teamListId('cleanSheet', PL, LIST_AT), type: 'cleanSheet', league: PL, source: 'kaynak', pastedAt: LIST_AT, skipped: [{ line: 3, text: 'Bozuk satır', message: 'yüzde okunamadı' }], rows: [{ team: 'Ravenport FC', played: 15, hits: 8, percent: 53 }] },
        { id: teamListId('shots', PL, LIST_AT), type: 'shots', league: PL, source: 'kaynak', pastedAt: LIST_AT, skipped: [], rows: [{ team: 'Ravenport', played: 15, shots: 183, goals: 22 }] },
      ],
      teamListAliases: [{ id: aliasId(PL, 'Ravenport FC'), league: PL, csvTeam: 'Ravenport FC', tableTeam: 'Ravenport' }],
      memberships: [{ username: 'ali', baslangicTarihi: '2026-10-01', sureGun: 60, yenilemeler: [{ tarih: '2026-10-28T09:00:00.000Z', oncekiBitis: '2026-10-31', yeniBitis: '2026-11-30' }] }],
      streakSteps: [{ id: streakStepId(MATCH, 'over25'), matchId: MATCH, categoryId: 'over25', seq: 1, addedAt: '2026-10-15T09:45:00.000Z', date: DAY, home: 'Linden Villa', away: 'Fjordvik', time: '22:00', league: LEAGUE, publishedAt: '2026-10-15T10:00:00.000Z', lastOutcome: 'won' }],
    },
    new Date('2026-10-16T06:00:00.000Z'),
  )
}

/** Karşılaştırma: yedeğin zamanı ve tablo içi sıra dışında her şey */
const content = (backup: BackupFile) => {
  const { exportedAt: _exportedAt, ...rest } = backup
  return Object.fromEntries(Object.entries(rest).map(([key, value]) => [key, Array.isArray(value) ? [...value].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) : value]))
}

beforeEach(async () => {
  await db.open()
  await Promise.all(db.tables.map((table) => table.clear()))
})
afterAll(() => db.close())

describe('yedek gidiş-dönüş (gerçek Dexie şeması, bellekte IndexedDB)', () => {
  it('her tablosu dolu bir yedek içe aktarılıp yeniden dışa aktarılınca birebir aynıdır', async () => {
    const original = fullBackup()
    // Fikstür gerçekten her alanı dolduruyor: boş bir tablo gidiş-dönüşü sınamaz.
    for (const [key, value] of Object.entries(original)) if (Array.isArray(value)) expect(value.length, key).toBeGreaterThan(0)
    expect(Object.keys(original).sort()).toEqual(['aiPrompts', 'aiShares', 'aiVerdicts', 'app', 'exportedAt', 'highlights', 'leagueTableSnapshots', 'leagueTables', 'marketConflictLimit', 'matchNotes', 'matches', 'memberships', 'picks', 'results', 'sharedPicks', 'storySelections', 'storyTexts', 'streakSteps', 'teamAliases', 'teamListAliases', 'teamLists', 'thresholds', 'uploads', 'version'])

    await backupRepo.importAll(original)
    const first = await backupRepo.exportAll()
    expect(content(first)).toEqual(content(original))

    // İkinci tur: dışa aktarılan yedek yeniden içe aktarılınca da değişmez.
    await backupRepo.importAll(first)
    expect(content(await backupRepo.exportAll())).toEqual(content(original))
  })

  it('promptVersion: yazılmış sürüm gidiş-dönüşte korunur; alanı olmayan eski kayda alan eklenmez ve csv-v1 okunur', async () => {
    await backupRepo.importAll(fullBackup())
    const exported = await backupRepo.exportAll()
    const verdict = (provider: string) => exported.aiVerdicts!.find((v) => v.provider === provider)!
    const prompt = (provider: string) => exported.aiPrompts!.find((p) => p.provider === provider)!
    expect(verdict('chatgpt').promptVersion).toBe('csv-v2')
    expect(prompt('chatgpt').promptVersion).toBe('csv-v2')
    expect('promptVersion' in verdict('gemini')).toBe(false)
    expect('promptVersion' in prompt('gemini')).toBe(false)
    expect(promptVersionOf(verdict('gemini'))).toBe('csv-v1')
    expect(promptVersionOf(prompt('gemini'))).toBe('csv-v1')
    expect(promptVersionOf(verdict('chatgpt'))).toBe('csv-v2')
  })

  it('içe aktarma önceki veriyi tamamen değiştirir; son yedek zamanı ve üye tabloları korunur', async () => {
    await db.settings.put({ key: LAST_BACKUP_KEY, value: '2026-10-20T08:00:00.000Z' })
    await db.members.put({ username: 'ali', kek: 'k', idKey: 'i', active: true, createdAt: '2026-10-01T00:00:00.000Z' })
    await db.matches.put({ id: 'eski|a|b', uploadId: 'eski', date: '2026-10-01', home: 'A', away: 'B', stats: {} })
    await db.settings.put({ key: 'bilinmeyen', value: 1 })

    await backupRepo.importAll(fullBackup())
    expect((await db.matches.toArray()).map((m) => m.id)).toEqual([MATCH])
    expect(await db.settings.get(LAST_BACKUP_KEY)).toEqual({ key: LAST_BACKUP_KEY, value: '2026-10-20T08:00:00.000Z' })
    expect(await db.settings.get('bilinmeyen')).toBeUndefined()
    expect((await db.members.toArray()).map((m) => m.username)).toEqual(['ali'])
  })

  it('isteğe bağlı alanları olmayan eski bir yedek de açılır; eksik tablolar boş gelir', async () => {
    const { memberships: _ms, aiVerdicts: _a, aiPrompts: _p, storySelections: _s, sharedPicks: _sh, leagueTables: _l, teamAliases: _t, leagueTableSnapshots: _ls, highlights: _h, aiShares: _as, streakSteps: _st, matchNotes: _n, teamLists: _tl, teamListAliases: _ta, storyTexts: _tx, marketConflictLimit: _m, ...old } = fullBackup()
    // Ölçüm kayıt alanlarından önce dondurulmuş öneri
    const oldPicks = old.picks.map(({ sampleAtFreeze: _sa, rankAtFreeze: _r, appCommit: _c, statsUploadedAt: _u, ...pick }) => pick)
    // Oran geçmişinden, takım golü bilgisinden ve widget uyarısından önce yüklenmiş maç
    const oldMatches = old.matches.map(({ oddsHistory: _h, teamGoalInfoAtFreeze: _g, uyariAtFreeze: _w, ...match }) => match)
    await backupRepo.importAll({ ...old, picks: oldPicks, matches: oldMatches } as BackupFile)
    const exported = await backupRepo.exportAll()
    expect(exported.matches).toEqual(oldMatches)
    expect('teamGoalInfoAtFreeze' in exported.matches[0]).toBe(false)
    expect('uyariAtFreeze' in exported.matches[0]).toBe(false)
    expect(exported.picks).toEqual(oldPicks)
    for (const key of ['sampleAtFreeze', 'rankAtFreeze', 'appCommit', 'statsUploadedAt']) expect(key in exported.picks[0], key).toBe(false)
    for (const key of ['aiVerdicts', 'aiPrompts', 'storySelections', 'sharedPicks', 'leagueTables', 'teamAliases'] as const) expect(exported[key], key).toEqual([])
    for (const key of ['leagueTableSnapshots', 'highlights', 'aiShares', 'streakSteps', 'matchNotes', 'teamLists', 'teamListAliases'] as const) expect(exported[key], key).toBeUndefined()
    expect(await db.matchNotes.count()).toBe(0)
    expect(await db.teamLists.count()).toBe(0)
  })

  it('maç notu: önceki notlar silinir; maçı yedekte olmayan ya da bozuk not alınmaz', async () => {
    await db.matchNotes.put({ matchId: 'eski|a|b', text: 'önceki tarayıcı notu', publish: true, updatedAt: '2026-10-01T00:00:00.000Z' })
    const backup = fullBackup()
    await backupRepo.importAll({ ...backup, matchNotes: [...backup.matchNotes!, { matchId: 'silinmis|x|y', text: 'yetim', publish: true, updatedAt: '2026-10-01T00:00:00.000Z' }, { matchId: MATCH, text: 'ikinci kayıt', publish: true, updatedAt: '2026-10-01T00:00:00.000Z' }] })
    expect(await db.matchNotes.toArray()).toEqual(backup.matchNotes)
  })
})

describe('takım listeleri: yedek ve depo', () => {
  it('önceki listeler silinir; bozuk kayıt, bozuk satır ve beş lig dışı liste alınmaz', async () => {
    await db.teamLists.put({ ...fullBackup().teamLists![0], id: 'eski', pastedAt: '2026-09-01T00:00:00.000Z' })
    const backup = fullBackup()
    const [good] = backup.teamLists!
    await backupRepo.importAll({
      ...backup,
      teamLists: [
        ...backup.teamLists!,
        { ...good, pastedAt: '2026-10-13T08:00:00.000Z', rows: [...good.rows, { team: 'Bozuk', played: 10, hits: 11, percent: 110 }] },
        { ...good, league: 'Europe · UEFA Champions League', pastedAt: '2026-10-12T08:00:00.000Z' },
        { ...good, type: 'bilinmeyen', pastedAt: '2026-10-11T08:00:00.000Z' },
        'çöp',
      ] as BackupFile['teamLists'],
    })
    const lists = await db.teamLists.toArray()
    expect(lists.map((l) => l.pastedAt).sort()).toEqual(['2026-10-13T08:00:00.000Z', LIST_AT, LIST_AT])
    expect(lists.find((l) => l.pastedAt === '2026-10-13T08:00:00.000Z')!.rows.map((r) => r.team)).toEqual(['Ravenport FC'])
  })

  it('yeni yapıştırma eskisini silmez; takma adlar lig tablosununkilerden ayrıdır', async () => {
    const [list] = fullBackup().teamLists!
    await teamListsRepo.save(list)
    await teamListsRepo.save({ ...list, id: teamListId(list.type, PL, '2026-10-15T08:00:00.000Z'), pastedAt: '2026-10-15T08:00:00.000Z' })
    expect(await teamListsRepo.list()).toHaveLength(2)
    const alias = { id: aliasId(PL, 'Ravenport FC'), league: PL, csvTeam: 'Ravenport FC', tableTeam: 'The Ravens' }
    await teamListsRepo.saveAliases([alias])
    expect(await teamListsRepo.listAliases()).toEqual([alias])
    expect(await db.teamAliases.count()).toBe(0)
    await teamListsRepo.removeAlias(alias.id)
    expect(await teamListsRepo.listAliases()).toEqual([])
  })

  it('takma ad bir yazım içindir: aynı yazımın eski kaydı (eski kimlik biçimi) yenisiyle değişir, diğerleri kalır', async () => {
    const SA = 'Italy · Serie A'
    const old = [
      { id: aliasId(SA, 'Roma'), league: SA, csvTeam: 'Roma', tableTeam: 'AS Roma' },
      { id: aliasId(SA, 'Lazio'), league: SA, csvTeam: 'Lazio', tableTeam: 'SS Lazio' },
      { id: aliasId(PL, 'Roma'), league: PL, csvTeam: 'Roma', tableTeam: 'AS Roma' },
    ]
    await teamListsRepo.saveAliases(old)
    const fresh = { id: teamListAliasId(SA, 'as roma'), league: SA, csvTeam: 'AS Roma Calcio', tableTeam: 'as roma' }
    await teamListsRepo.saveAliases([fresh])
    expect((await teamListsRepo.listAliases()).map((a) => a.id).sort()).toEqual([aliasId(PL, 'Roma'), aliasId(SA, 'Lazio'), fresh.id].sort())
    // Aynı CSV takımının ikinci yazımı ilkini silmez
    const second = { id: teamListAliasId(SA, 'Società Sportiva Lazio'), league: SA, csvTeam: 'Lazio', tableTeam: 'Società Sportiva Lazio' }
    await teamListsRepo.saveAliases([second])
    expect((await teamListsRepo.listAliases()).filter((a) => a.csvTeam === 'Lazio')).toHaveLength(2)
  })
})

describe('takım listesi takma adları: geri yükleme', () => {
  const alias = (tableTeam: string, csvTeam = 'Ravenport FC', id = teamListAliasId(PL, tableTeam)) => ({ id, league: PL, csvTeam, tableTeam })
  const restored = async (teamListAliases: unknown[]) => {
    await backupRepo.importAll({ ...fullBackup(), teamListAliases } as BackupFile)
    return (await db.teamListAliases.toArray()).sort((a, b) => a.tableTeam.localeCompare(b.tableTeam))
  }

  it('aynı takıma bağlı iki yazımın ikisi de geri gelir (eski ve yeni kimlik biçimi birlikte de)', async () => {
    const two = [alias('Ravenport'), alias('Ravenport Utd')]
    expect(await restored(two)).toEqual(two)
    const mixed = [alias('Ravenport', 'Ravenport FC', aliasId(PL, 'Ravenport FC')), alias('Ravenport Utd')]
    expect(await restored(mixed)).toEqual(mixed)
  })

  it('kimliği çakışan ya da tanınmayan kayıt kaybolmaz; aynı yazımda sonuncusu kalır; bozuk kayıt alınmaz', async () => {
    const old = aliasId(PL, 'Ravenport FC')
    expect(await restored([alias('Ravenport', 'Ravenport FC', old), alias('Ravenport Utd', 'Ravenport FC', old), alias('Zed', 'Ravenport FC', 'x')])).toEqual([alias('Ravenport', 'Ravenport FC', old), alias('Ravenport Utd'), alias('Zed')])
    expect(await restored([alias('Ravenport', 'Eski FC'), alias('Ravenport'), { id: 'bozuk', league: PL }])).toEqual([alias('Ravenport')])
  })
})

describe('maç notu: maç ve yükleme silinince not da silinir', () => {
  const note = (matchId: string) => ({ matchId, text: 'not', image: NOTE_IMAGE, publish: true, updatedAt: '2026-10-15T09:50:00.000Z' })
  const OTHER = `${DAY}|diger|mac`

  it('maç silinince yalnızca o maçın notu silinir; skor/sonuç silme davranışı aynıdır', async () => {
    await backupRepo.importAll(fullBackup())
    await db.matches.put({ id: OTHER, uploadId: 'u1', date: DAY, home: 'Diğer', away: 'Maç', stats: {} })
    await db.matchNotes.put(note(OTHER))
    await matchesRepo.remove(MATCH)
    expect((await db.matchNotes.toArray()).map((n) => n.matchId)).toEqual([OTHER])
    expect(await db.results.get(MATCH)).toBeUndefined()
    expect(await db.picks.where('matchId').equals(MATCH).count()).toBe(0)
  })

  it('yükleme silinince o yüklemenin maçlarının notları silinir', async () => {
    await backupRepo.importAll(fullBackup())
    await db.matches.put({ id: OTHER, uploadId: 'u2', date: DAY, home: 'Diğer', away: 'Maç', stats: {} })
    await db.matchNotes.put(note(OTHER))
    await uploadsRepo.remove('u1')
    expect((await db.matchNotes.toArray()).map((n) => n.matchId)).toEqual([OTHER])
  })

  it('not kaydet/oku/sil (depo)', async () => {
    await matchNotesRepo.put(note(MATCH))
    expect(await matchNotesRepo.get(MATCH)).toEqual(note(MATCH))
    expect(await matchNotesRepo.listByMatchIds([MATCH, 'yok'])).toEqual([note(MATCH)])
    await matchNotesRepo.remove(MATCH)
    expect(await matchNotesRepo.get(MATCH)).toBeUndefined()
  })
})

describe('üyelik süresi takibi yedekte', () => {
  it('kayıtlar dışa aktarılır, geri yüklenince birebir döner; anahtar alanı yoktur', async () => {
    await backupRepo.importAll(fullBackup())
    const exported = await backupRepo.exportAll()
    expect(exported.memberships).toEqual(fullBackup().memberships)
    expect(JSON.stringify(exported.memberships)).not.toMatch(/kek|idKey|password|sifre/i)
  })

  it('alanı olmayan eski yedek hatasız açılır ve bu tarayıcıdaki üyelik kayıtlarına dokunmaz', async () => {
    const kept = { username: 'veli', baslangicTarihi: '2026-11-20', sureGun: 30, yenilemeler: [] }
    await db.memberships.put(kept)
    const { memberships: _m, ...old } = fullBackup()
    await backupRepo.importAll(old as BackupFile)
    expect(await db.memberships.toArray()).toEqual([kept])
  })

  it('alanı olan yedek kayıtları yedektekiyle değiştirir; bozuk kayıt alınmaz', async () => {
    await db.memberships.put({ username: 'veli', baslangicTarihi: '2026-11-20', sureGun: 30, yenilemeler: [] })
    const backup = fullBackup()
    await backupRepo.importAll({ ...backup, memberships: [...backup.memberships!, { username: 'bozuk', baslangicTarihi: 'dün', sureGun: 30, yenilemeler: [] }] })
    expect(await db.memberships.toArray()).toEqual(backup.memberships)
  })

  it('kayıt yoksa yedekte alan yazılmaz', async () => {
    expect('memberships' in (await backupRepo.exportAll())).toBe(false)
  })
})

describe('Dexie sürüm 12, 13 ve 14 yükseltmesi', () => {
  it.each([11, 12, 13])('sürüm %i veritabanı açılınca eski kayıtlar aynen kalır, yeni tablolar boş gelir', async (from) => {
    db.close()
    await Dexie.delete('gollazim')
    // Sürüm 11 şeması (db.ts'teki ilk 11 sürümün birleşimi)
    const old = new Dexie('gollazim')
    old.version(from).stores({
      uploads: 'id, uploadedAt',
      matches: 'id, date, uploadId',
      results: 'matchId',
      picks: 'id, matchId, date, categoryId',
      settings: 'key',
      aiVerdicts: 'id, matchId, date, provider',
      aiPrompts: 'id, date',
      storySelections: 'id, date',
      sharedPicks: 'id, date',
      leagueTables: 'id',
      teamAliases: 'id, league',
      members: 'username',
      memberMeta: 'key',
      publications: 'n',
      highlights: 'id, date',
      aiShares: 'id, date',
      streakSteps: 'id, seq',
      leagueTableSnapshots: 'id, league, pastedAt',
      ...(from >= 12 && { matchNotes: 'matchId' }),
      ...(from >= 13 && { teamLists: 'id, type, league, pastedAt', teamListAliases: 'id, league' }),
    })
    const backup = fullBackup()
    await old.open()
    await old.table('matches').bulkPut(backup.matches)
    await old.table('results').bulkPut(backup.results)
    await old.table('picks').bulkPut(backup.picks)
    await old.table('streakSteps').bulkPut(backup.streakSteps!)
    old.close()

    await db.open()
    expect(db.verno).toBe(14)
    expect(await db.matches.toArray()).toEqual(backup.matches)
    expect(await db.results.toArray()).toEqual(backup.results)
    expect(await db.picks.toArray()).toEqual(backup.picks)
    expect(await db.streakSteps.toArray()).toEqual(backup.streakSteps)
    expect(await db.matchNotes.count()).toBe(0)
    expect(await db.teamLists.count()).toBe(0)
    expect(await db.teamListAliases.count()).toBe(0)
    expect(await db.memberships.count()).toBe(0)
    const exported = await backupRepo.exportAll()
    for (const key of ['matchNotes', 'teamLists', 'teamListAliases', 'memberships']) expect(key in exported, key).toBe(false)
  })
})
