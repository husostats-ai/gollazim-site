import { useCallback, useEffect, useState } from 'react'
import { aiRepo, aiSharesRepo, highlightsRepo, leagueRepo, matchesRepo, matchNotesRepo, memberAdminRepo, membershipsRepo, picksRepo, resultsRepo, settingsRepo, sharedRepo, streakRepo, teamListsRepo } from '../../services/data'
import type { PublishSources } from '../../services/memberAdmin/publish'
import { readStatLinesToMembers } from '../../state/statLinesToMembers'
import { readTeamLogos } from '../../state/teamLogos'
import { aiShareId, recordAiShares } from '../../services/ai/memberShare'
import { MEMBER_SITE_VERSION_URL } from '../../config/member'
import { MEMBER_PAYLOAD_VERSION } from '../../services/member/payload'
import { fetchSiteVersion, siteVersionStatus, type SiteVersionStatus } from '../../services/memberAdmin/siteVersion'
import type { MemberMeta, MemberRecord, PublicationRecord } from '../../services/memberAdmin/types'
import type { Membership } from '../../services/membership/membership'

export interface MemberAdminData {
  members: MemberRecord[]
  meta: MemberMeta
  publications: PublicationRecord[]
  /** Üyelik süresi kayıtları (kullanıcı adına göre); kaydı olmayan üye varsayılanla gösterilir */
  memberships: Map<string, Membership>
}

// Üye kayıtları değişince (ekleme, çıkarma, yayın, yedek) bu veriyi okuyan tüm paneller yenilenir.
const listeners = new Set<() => void>()
export const notifyMemberAdminChanged = (): void => listeners.forEach((listener) => listener())

/** Üye kayıtlarını okur; kayıtlar değişince kendiliğinden yenilenir. Yüklenene dek null. */
export function useMemberAdminData(): MemberAdminData | null {
  const [data, setData] = useState<MemberAdminData | null>(null)
  const load = useCallback(async () => {
    const [members, meta, publications, memberships] = await Promise.all([memberAdminRepo.listMembers(), memberAdminRepo.getMeta(), memberAdminRepo.listPublications(), membershipsRepo.listAll()])
    setData({ members, meta, publications, memberships: new Map(memberships.map((m) => [m.username, m])) })
  }, [])
  useEffect(() => {
    void load()
    const listener = () => void load()
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }, [load])
  return data
}

/**
 * Ayrı üye sitesinin sürümü ile bu sürümün karşılaştırması; okunana dek null.
 * Üye sitesi ayrı yayınlanır ve eski kalabilir: sürümü aynı alan adındaki adresinden okunur.
 */
export function useSiteVersionStatus(): SiteVersionStatus | null {
  const [status, setStatus] = useState<SiteVersionStatus | null>(null)
  useEffect(() => {
    let cancelled = false
    void fetchSiteVersion(MEMBER_SITE_VERSION_URL, (url, init) => fetch(url, init), Date.now()).then((site) => {
      if (!cancelled) setStatus(siteVersionStatus(site, { commit: __APP_COMMIT__, payloadVersion: MEMBER_PAYLOAD_VERSION, buildDigest: __MEMBER_BUILD_DIGEST__ }))
    })
    return () => {
      cancelled = true
    }
  }, [])
  return status
}

/** Yayın paketinin kurulduğu veriler: uygulamanın kendi veri deposu */
export const publishSources: PublishSources = {
  listMatchesByDate: (date) => matchesRepo.listByDate(date),
  listResultsByMatchIds: (ids) => resultsRepo.listByMatchIds(ids),
  listPicks: () => picksRepo.listAll(),
  listShared: () => sharedRepo.listAll(),
  listHighlightsByDate: (date) => highlightsRepo.listByDate(date),
  markHighlightsPublished: (ids, publishedAt) => highlightsRepo.markPublished(ids, publishedAt),
  listAiVerdictsByDate: (date) => aiRepo.listVerdictsByDate(date),
  recordAiShares: async (sent, n, publishedAt) => aiSharesRepo.putMany(recordAiShares(await aiSharesRepo.getMany(sent.map((s) => aiShareId(s.matchId, s.categoryId))), sent, n, publishedAt)),
  listStreakSteps: () => streakRepo.listAll(),
  listMatchesByIds: (ids) => matchesRepo.getMany(ids),
  markStreakPublished: (ids, publishedAt) => streakRepo.markPublished(ids, publishedAt),
  listLeagueTables: () => leagueRepo.listTables(),
  listLeagueSnapshots: () => leagueRepo.listSnapshots(),
  listAliases: () => leagueRepo.listAliases(),
  getThresholds: () => settingsRepo.getThresholds(),
  getMarketConflictLimit: () => settingsRepo.getMarketConflictLimit(),
  listMatchNotes: (ids) => matchNotesRepo.listByMatchIds(ids),
  // Paket sürümü 17: takım verisi (2.5 ÜST/ALT, kale kapattı) ve logo ayarı
  listTeamLists: () => teamListsRepo.list(),
  listTeamListAliases: () => teamListsRepo.listAliases(),
  teamLogos: () => readTeamLogos(),
  // Paket sürümü 19: öne çıkan veriler (ayar ve lig özeti)
  statLinesToMembers: () => readStatLinesToMembers(),
  getLeagueSummary: () => settingsRepo.getLeagueSummary(),
}

/** Metni dosya olarak indirir */
export function downloadText(fileName: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
}
