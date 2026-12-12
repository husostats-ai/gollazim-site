import Dexie, { type EntityTable } from 'dexie'
import { getCategory } from '../../../config/categories'
import type { AiPromptBatch, AiShare, AiVerdict, Highlight, LeagueTable, LeagueTableSnapshot, TeamAlias, Match, MatchNote, MatchResult, Pick, SharedPick, StorySelection, StreakStep, Upload } from '../../../types'
import { assessReliability } from '../../analysis/reliability'
import { seedSnapshots } from '../../league/history'
import type { MemberRecord, PublicationRecord } from '../../memberAdmin/types'
import type { Membership } from '../../membership/membership'
import type { TeamList } from '../../teamLists/types'

export interface SettingRow {
  key: string
  value: unknown
}

export const db = new Dexie('gollazim') as Dexie & {
  uploads: EntityTable<Upload, 'id'>
  matches: EntityTable<Match, 'id'>
  results: EntityTable<MatchResult, 'matchId'>
  picks: EntityTable<Pick, 'id'>
  settings: EntityTable<SettingRow, 'key'>
  aiVerdicts: EntityTable<AiVerdict, 'id'>
  aiPrompts: EntityTable<AiPromptBatch, 'id'>
  storySelections: EntityTable<StorySelection, 'id'>
  sharedPicks: EntityTable<SharedPick, 'id'>
  leagueTables: EntityTable<LeagueTable, 'id'>
  teamAliases: EntityTable<TeamAlias, 'id'>
  members: EntityTable<MemberRecord, 'username'>
  memberMeta: EntityTable<SettingRow, 'key'>
  publications: EntityTable<PublicationRecord, 'n'>
  highlights: EntityTable<Highlight, 'id'>
  aiShares: EntityTable<AiShare, 'id'>
  streakSteps: EntityTable<StreakStep, 'id'>
  leagueTableSnapshots: EntityTable<LeagueTableSnapshot, 'id'>
  matchNotes: EntityTable<MatchNote, 'matchId'>
  teamLists: EntityTable<TeamList, 'id'>
  teamListAliases: EntityTable<TeamAlias, 'id'>
  memberships: EntityTable<Membership, 'username'>
}

db.version(1).stores({
  uploads: 'id, uploadedAt',
  matches: 'id, date, uploadId',
  results: 'matchId',
  picks: 'id, matchId, date, categoryId',
  settings: 'key',
})

// v2: dondurulmuş önerilere güvenilirlik seviyesi eklendi. Eski kayıtlar maçın
// istatistiklerinden yeniden hesaplanır; maç silinmişse "bilinmiyor" kalır.
db.version(2).upgrade(async (tx) => {
  const matches = new Map((await tx.table<Match, string>('matches').toArray()).map((m) => [m.id, m]))
  await tx
    .table<Pick, string>('picks')
    .toCollection()
    .modify((pick) => {
      if (pick.reliability) return
      const match = matches.get(pick.matchId)
      if (!match) pick.reliability = 'unknown'
      else if (getCategory(pick.categoryId).sampleUnmeasured) pick.reliability = 'unmeasured'
      else pick.reliability = assessReliability(match).level
    })
})

// v3: yapay zekâ kararları ve kopyalanan prompt'ların numaralandırması.
db.version(3).stores({
  aiVerdicts: 'id, matchId, date, provider',
  aiPrompts: 'id, date',
})

// v4: Story görseline girecek maçların gün + kategori bazında seçimi. Mevcut tablolara dokunmaz.
db.version(4).stores({
  storySelections: 'id, date',
})

// v5: paylaşılan öneriler kaydı (Story görselinde yer alan maçlar). Mevcut tablolara dokunmaz.
db.version(5).stores({
  sharedPicks: 'id, date',
})

// v6: yapıştırılan lig tabloları ve takım adı eşleştirmeleri (yalnızca gösterim). Mevcut tablolara dokunmaz.
db.version(6).stores({
  leagueTables: 'id',
  teamAliases: 'id, league',
})

// v7: üye sayfasının admin kayıtları (üyeler, üye ayarları, yayın geçmişi). Mevcut tablolara
// dokunmaz. Bu tablolar normal yedeğe girmez ve normal yedeğin geri yüklenmesinde silinmez.
db.version(7).stores({
  members: 'username',
  memberMeta: 'key',
  publications: 'n',
})

// v8: "günün öne çıkanları" seçimleri (gün + maç + kategori). Mevcut tablolara dokunmaz.
db.version(8).stores({
  highlights: 'id, date',
})

// v9: "AI öneri güveni" satırı üye paketiyle gönderilen maçların kaydı. Mevcut tablolara dokunmaz.
db.version(9).stores({
  aiShares: 'id, date',
})

// v10: "seri takibi" adımları (maç + kategori, sırayla). Mevcut tablolara dokunmaz.
db.version(10).stores({
  streakSteps: 'id, seq',
})

// v11: lig tablosu yapıştırma geçmişi (ölçüm için veri toplar; analize girmez). Mevcut tablolara
// dokunmaz; kayıtlı her tablo geçmişin ilk görüntüsü olarak kopyalanır.
db.version(11)
  .stores({
    leagueTableSnapshots: 'id, league, pastedAt',
  })
  .upgrade(async (tx) => {
    const tables = await tx.table<LeagueTable, string>('leagueTables').toArray()
    await tx.table<LeagueTableSnapshot, string>('leagueTableSnapshots').bulkPut(seedSnapshots(tables, []))
  })

// v12: maç kartlarındaki özel notlar (metin ve/veya görsel), maç başına bir kayıt. Mevcut tablolara
// dokunmaz; görseller maç kaydının dışında tutulur ki analiz için okunan maçlar büyümesin.
db.version(12).stores({
  matchNotes: 'matchId',
})

// v13: elle yapıştırılan takım listeleri (her yapıştırma ayrı kayıt) ve onların takma adları. Yalnızca
// admin; analize ve üye paketine girmez. Mevcut tablolara dokunmaz, yeni tablolar boş başlar.
db.version(13).stores({
  teamLists: 'id, type, league, pastedAt',
  teamListAliases: 'id, league',
})

// v14: üyelik süresi takibi (kullanıcı adı, başlangıç, süre, yenileme geçmişi). Yalnızca admin;
// anahtar içermez ve normal yedeğe girer. Mevcut tablolara dokunmaz; tablo boş başlar (kaydı
// olmayan üye, oluşturulduğu günden 30 gün sayılır).
db.version(14).stores({
  memberships: 'username',
})

/**
 * Veritabanı yükseltmesi başka bir sekmedeki eski sürüm yüzünden beklerken (blocked) çağrılır.
 * Dexie bu durumda açılışı süresiz bekletir; uygulama boş ekran yerine nedeni gösterebilsin diye.
 * Dönen işlev aboneliği kaldırır.
 */
export function onDatabaseBlocked(callback: () => void): () => void {
  db.on('blocked', callback)
  return () => db.on('blocked').unsubscribe(callback)
}
