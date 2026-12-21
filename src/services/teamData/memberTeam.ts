import type { AssistNote, Match, PlayerNote, TeamAlias } from '../../types'
import { toAppDateTime } from '../../utils/date'
import type { MemberTeam, MemberTeamAbsent, MemberTeamAssist, MemberTeamInput, MemberTeamRate, MemberTeamScorer, MemberTeamShare, MemberTeamSide } from '../member/payload'
import { listCutoff, matchListing } from '../teamLists/matching'
import { TEAM_LIST_STALE_DAYS, type RateRow, type TeamList } from '../teamLists/types'
import { MEMBER_TEAM_SCHEMA } from '../member/schema'

// ÜYE PAKETİNE giden takım verisi (paket sürümü 17). YALNIZCA ADMIN TARAFI: üye sitesi bu dosyayı içe aktarmaz.
// Admin kartında zaten gösterilen türetilmiş değerler, alanlar tek tek yazılarak kurulur (izinli alan listesi):
// logo, 2.5 ÜST/ALT ve kalesini kapattığı maç (takım listeleri), ilk 30 dk gol payı, en çok gol atan 2 oyuncu,
// son maçlarda kadroda olmayanlar, H2H özeti ve verinin günü. GİRMEZ: maç başı şut, "Takım golü bilgisi",
// takım verisi v2 alanları (teamExtras.stats), ham API alanları, liste kaynak adı ve kimlikler.

/**
 * Pakete girebilecek TEK dış adres biçimi: takım görseli. Yayın anı sızıntı taraması (memberAdmin/leakScan) yalnızca
 * takım bölümündeki logo alanında ve yalnızca bu kalıba uyan adrese izin verir. Kalıp yalnızca admin kodundadır:
 * üye sitesinin derlemesine kaynak adı girmez (üye tarafı yalnızca genel görsel adresi biçimini denetler).
 */
export const MEMBER_LOGO_URL = /^https:\/\/cdn\.footystats\.org\/img\/teams\/[a-z0-9-]{1,120}\.(png|jpe?g|webp)$/

/** H2H kuralı (api-gun ile aynı): en az 3, en çok 10 karşılaşma, son 8 yıl */
export const MEMBER_H2H = { min: 3, max: 10, years: 8 } as const
/** Takım başına en fazla golcü ve kadroda olmayan oyuncu */
export const MEMBER_TEAM_LIMITS = { scorers: 2, assists: 2, absent: 8, name: 60 } as const

const DAY_MS = 86_400_000
const appDate = (iso: string): string | null => (Number.isNaN(Date.parse(iso)) ? null : toAppDateTime(new Date(iso)).date)
const appYear = (iso: string): number | null => {
  const date = appDate(iso)
  return date ? Number(date.slice(0, 4)) : null
}
const shortName = (name: string): string | null => {
  const trimmed = name.trim()
  return trimmed.length > 0 && trimmed.length <= MEMBER_TEAM_LIMITS.name ? trimmed : null
}

const rate = (row: RateRow | undefined): MemberTeamRate | undefined =>
  row && Number.isInteger(row.played) && row.played > 0 && Number.isInteger(row.hits) && row.hits >= 0 && row.hits <= row.played && Number.isInteger(row.percent) && row.percent >= 0 && row.percent <= 100
    ? { hits: row.hits, played: row.played, percent: row.percent }
    : undefined

const share = (s: { goals: number; total: number; percent: number } | undefined): MemberTeamShare | undefined =>
  s && Number.isInteger(s.goals) && Number.isInteger(s.total) && s.total > 0 && s.goals >= 0 && s.goals <= s.total && Number.isInteger(s.percent) ? { goals: s.goals, total: s.total, percent: s.percent } : undefined

const scorer = (p: PlayerNote): MemberTeamScorer[] => {
  const name = shortName(p.name)
  return name && Number.isInteger(p.goals) && p.goals >= 0 && Number.isInteger(p.apps) && p.apps >= 0 ? [{ name, goals: p.goals, apps: p.apps }] : []
}

/** Sürüm 18: yalnızca ad ve asist sayısı (admin kartıyla aynı kural: en az 2 asist) */
const assist = (p: AssistNote): MemberTeamAssist[] => {
  const name = shortName(p.name)
  return name && Number.isInteger(p.assists) && p.assists >= MEMBER_TEAM_SCHEMA.assistsMin && p.assists <= 200 ? [{ name, assists: p.assists }] : []
}

const absent = (p: PlayerNote): MemberTeamAbsent[] => {
  const name = shortName(p.name)
  return name ? [{ name, last: p.lastMatch ? appDate(p.lastMatch) : null }] : []
}

export interface MemberTeamOptions {
  /** Admin'deki "Takım logolarını göster" ayarı; kapalıysa logo adresleri pakete hiç girmez */
  logos: boolean
}

/**
 * Bir maçın takım bölümü. Takım listeleri kartla aynı kuralla okunur: maçın başlama anından önce yapıştırılmış son
 * liste; maçtan TEAM_LIST_STALE_DAYS günden önce yapıştırılmışsa ("güncel olmayabilir") üyeye gitmez.
 */
export function memberTeamOf(match: Match, dayMatches: readonly Match[], lists: readonly TeamList[], aliases: readonly TeamAlias[], options: MemberTeamOptions): MemberTeam {
  const cutoff = listCutoff(match)
  const listing = matchListing(match, dayMatches, lists, aliases, cutoff ?? undefined)
  const fresh = (list: TeamList) => !cutoff || (cutoff.getTime() - Date.parse(list.pastedAt)) / DAY_MS <= TEAM_LIST_STALE_DAYS
  const listed = (side: 'home' | 'away', type: 'over25' | 'cleanSheet') => {
    const entry = listing.listed.find((l) => l.side === side && l.list.type === type && fresh(l.list))
    return rate(entry?.row as RateRow | undefined)
  }
  // API takım verisi yalnızca maç başlamadan önce alınmışsa ("maç öncesi"); sonradan alınmışsa takım verisi satırları gitmez
  const extras = match.teamExtras && (!cutoff || Date.parse(match.teamExtras.at) <= cutoff.getTime()) ? match.teamExtras : undefined
  const sideOf = (side: 'home' | 'away'): MemberTeamSide | undefined => {
    const ex = extras?.[side]
    const out: MemberTeamSide = {}
    if (options.logos && ex?.logo && MEMBER_LOGO_URL.test(ex.logo)) out.logo = ex.logo
    const over25 = listed(side, 'over25')
    if (over25) out.over25 = over25
    const cleanSheet = listed(side, 'cleanSheet')
    if (cleanSheet) out.cleanSheet = cleanSheet
    const first30For = share(ex?.first30?.scored)
    if (first30For) out.first30For = first30For
    const first30Against = share(ex?.first30?.conceded)
    if (first30Against) out.first30Against = first30Against
    const scorers = (ex?.scorers ?? []).flatMap(scorer).slice(0, MEMBER_TEAM_LIMITS.scorers)
    if (scorers.length > 0) out.scorers = scorers
    const assists = (ex?.assists ?? []).flatMap(assist).slice(0, MEMBER_TEAM_LIMITS.assists)
    if (assists.length > 0) out.assists = assists
    const absences = (ex?.absences ?? []).flatMap(absent).slice(0, MEMBER_TEAM_LIMITS.absent)
    if (absences.length > 0) out.absent = absences
    return Object.keys(out).length > 0 ? out : undefined
  }
  const team: MemberTeam = {}
  const home = sideOf('home')
  const away = sideOf('away')
  if (home) team.home = home
  if (away) team.away = away
  const h = extras?.h2h
  if (h && h.matches >= MEMBER_H2H.min && h.matches <= MEMBER_H2H.max && h.homeWins + h.draws + h.awayWins === h.matches) {
    const from = appYear(h.first)
    const to = appYear(h.last)
    const matchYear = Number(match.date.slice(0, 4))
    if (from !== null && to !== null && from <= to && matchYear - from <= MEMBER_H2H.years) team.h2h = { n: h.matches, homeWins: h.homeWins, draws: h.draws, awayWins: h.awayWins, from, to }
  }
  // Verinin günü yalnızca API takım verisi varken (şema denetimi için pakette; üye kartında 21 Aralık 2026'dan beri gösterilmez)
  const asOf = extras ? appDate(extras.at) : null
  if (asOf) team.asOf = asOf
  return team
}

/** Günün maçlarının takım bölümleri (paket kurucusunun girdisi); kurucu yalnızca pakete giren maçınkini yazar */
export const memberTeamInputs = (matches: readonly Match[], lists: readonly TeamList[], aliases: readonly TeamAlias[], options: MemberTeamOptions): MemberTeamInput[] =>
  matches.map((match) => ({ matchId: match.id, team: memberTeamOf(match, matches, lists, aliases, options) }))
