import { AI_CATEGORY_IDS } from '../../config/ai'
import { CATEGORIES, type CategoryId } from '../../config/categories'
import type { LeagueTableSnapshot, Match, TeamAlias } from '../../types'
import type { DayAnalysis } from '../analysis/engine'
import type { Prediction } from '../analysis/types'
import { kickoffOf } from '../highlights/highlights'
import { snapshotAt } from '../league/history'
import { verifiedTableRows, type MatchTableRows } from '../league/standing'
import { listCutoff, matchListing, type MatchListing } from '../teamLists/matching'
import type { TeamList } from '../teamLists/types'

/** Yapay zekâya sorulacak bir maç */
export interface AiMatchItem {
  match: Match
  /** Maçın eşiği geçtiği tüm kategorilerdeki önerileri (veri bloğu için), kategori kayıt defteri sırasıyla */
  predictions: Prediction[]
  /** Karar istenen kategoriler: AI_CATEGORY_IDS içinden, maçın listede (ilk 15'te) olduğu kategoriler */
  evaluate: CategoryId[]
  /** Prompt'taki "Lig tablosu" satırının kaynağı (withTableRows); yoksa iki taraf da "tablo verisi yok" yazılır */
  table?: MatchTableRows
  /** Tablo satırlarının geldiği görüntünün yapıştırılma (API: veri) anı, ISO; tablo yoksa yok */
  tableAt?: string
  /** Takım listeleri (2.5 ÜST/ALT, kalesini kapatma): kartla aynı kural, maçtan önceki son listeler */
  listing?: MatchListing
}

export const byKickoff = (a: Match, b: Match): number =>
  (a.time ?? '').localeCompare(b.time ?? '') || a.home.localeCompare(b.home, 'tr') || a.id.localeCompare(b.id)

/**
 * Günün analizinde, karar istenen kategorilerden (AI_CATEGORY_IDS) en az birinde gösterilen
 * (eşiği geçen ve ilk 15'e giren) maçları benzersiz maç bazında toplar; başlama saatine göre
 * sıralar. Yalnızca başka kategorilerde (2. yarı, korner, kart…) görünen maç listeye girmez.
 */
export function collectAiMatches(analysis: DayAnalysis): AiMatchItem[] {
  const byMatch = new Map<string, AiMatchItem>()
  for (const category of CATEGORIES) {
    for (const prediction of analysis[category.id].predictions) {
      const item = byMatch.get(prediction.match.id) ?? { match: prediction.match, predictions: [], evaluate: [] }
      item.predictions.push(prediction)
      if (AI_CATEGORY_IDS.includes(category.id)) item.evaluate.push(category.id)
      byMatch.set(prediction.match.id, item)
    }
  }
  return [...byMatch.values()].filter((item) => item.evaluate.length > 0).sort((a, b) => byKickoff(a.match, b.match))
}

/**
 * Her maça, maçtan önceki son görüntüden doğrulanmış lig tablosu satırlarını (kart ve üye paketiyle aynı kural),
 * o görüntünün tarihini ve kartın takım listelerini (verilirse) ekler. Yalnızca prompt metnine girer.
 */
export const withTableRows = (
  items: AiMatchItem[],
  dayMatches: Match[],
  snapshots: LeagueTableSnapshot[],
  aliases: TeamAlias[],
  lists: readonly TeamList[] = [],
  listAliases: readonly TeamAlias[] = [],
): AiMatchItem[] =>
  items.map((item) => {
    const kickoff = kickoffOf(item.match)
    const snapshot = item.match.league && kickoff ? snapshotAt(snapshots, item.match.league, kickoff) : null
    const listing = matchListing(item.match, dayMatches, lists, listAliases, listCutoff(item.match) ?? undefined)
    return {
      ...item,
      table: verifiedTableRows(item.match, dayMatches, snapshots, aliases),
      ...(snapshot ? { tableAt: snapshot.pastedAt } : {}),
      ...(listing.listed.length > 0 ? { listing } : {}),
    }
  })
