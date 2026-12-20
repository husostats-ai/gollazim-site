/**
 * api-gun takım verisi: lig tablosu, son 5, sezon golü, gol yemediği maç ve 2.5 ÜST biten maç.
 * Ağ ve dosya işi yoktur (birim testleri için ayrı). Kurallar 2026-12-20 iki maç raporundakiyle aynı:
 * - tablo: league-tables (league_table; kupa biçiminde all_matches_table_overall), iç saha / deplasman tabloları;
 * - son 5 ve 2.5 ÜST x/y: fikstürden (league-matches), yalnızca tamamlanmış LİG maçları, veri anından önce;
 * - gol yemediği maç: league-teams seasonCS_overall / seasonMatchesPlayed_overall (yüzde API'nin tam sayısı).
 */

export const TEAM_DATA_FILE_TYPE = 'gollazim-takim-verisi'
export const TEAM_DATA_FILE_VERSION = 1

/** Kayıt alanı: sıfır veya pozitif tam sayı; -1/-2 "veri yok" */
const count = (v) => (Number.isInteger(v) && v >= 0 ? v : null)
/** Averaj gibi işaretli alan: -1/-2 gerçek negatif */
const signed = (v) => (Number.isInteger(v) ? v : null)

const OVERALL_KEYS = ['league_table', 'all_matches_table_overall']

/** Tablo listesinden takımın satırı; genel satırda kupa biçimi (league_table null) için tüm maçlar tablosu */
function rowIn(tables, keys, teamId) {
  for (const key of keys) {
    const list = tables?.[key]
    if (Array.isArray(list) && list.length > 0) return list.find((r) => r.id === teamId) ?? null
  }
  return null
}

/** API tablo satırı → { sira, O, G, B, M, A, Y, averaj, puan }; satır yoksa null */
export function tableLine(r, side) {
  if (!r) return null
  const won = side === 'genel' ? (r.seasonWins_overall ?? r.seasonWins) : r.seasonWins
  const drawn = side === 'genel' ? (r.seasonDraws_overall ?? r.seasonDraws) : r.seasonDraws
  const lost = side === 'genel' ? r.seasonLosses_overall : side === 'ic' ? r.seasonLosses_home : r.seasonLosses_away
  return {
    sira: count(r.position),
    O: count(r.matchesPlayed),
    G: count(won),
    B: count(drawn),
    M: count(lost),
    A: count(r.seasonGoals),
    Y: count(r.seasonConceded),
    averaj: signed(r.seasonGoalDifference),
    puan: count(r.points),
  }
}

export function tableLines(tables, teamId) {
  return {
    genel: tableLine(rowIn(tables, OVERALL_KEYS, teamId), 'genel'),
    ic: tableLine(rowIn(tables, ['all_matches_table_home'], teamId), 'ic'),
    dis: tableLine(rowIn(tables, ['all_matches_table_away'], teamId), 'dis'),
  }
}

/** Tablodaki bütün takım kimlikleri (genel tablonun sırasıyla) */
export function tableTeamIds(tables) {
  for (const key of OVERALL_KEYS) {
    const list = tables?.[key]
    if (Array.isArray(list) && list.length > 0) return [...list].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((r) => r.id)
  }
  return []
}

/** Takımın veri anından önce tamamlanmış lig maçları, eskiden yeniye */
export function playedBefore(fixtures, teamId, beforeUnix) {
  return fixtures
    .filter((m) => String(m.status).toLowerCase() === 'complete' && m.date_unix < beforeUnix && (m.homeID === teamId || m.awayID === teamId))
    .filter((m) => count(m.homeGoalCount) !== null && count(m.awayGoalCount) !== null)
    .sort((a, b) => a.date_unix - b.date_unix || a.id - b.id)
}

/** Son 5: W/D/L, soldan sağa eskiden yeniye (admin tablosundaki "Last 5" biçimi) */
export function lastFive(played, teamId) {
  return played
    .slice(-5)
    .map((m) => {
      const own = m.homeID === teamId ? m.homeGoalCount : m.awayGoalCount
      const other = m.homeID === teamId ? m.awayGoalCount : m.homeGoalCount
      return own > other ? 'W' : own < other ? 'L' : 'D'
    })
    .join('')
}

/** 2.5 ÜST biten maç: toplam gol ≥ 3 */
export const over25Count = (played) => played.filter((m) => m.homeGoalCount + m.awayGoalCount >= 3).length

/**
 * Bir takımın veri anındaki kaydı. tables: league-tables yanıtı; stats: league-teams (include=stats) takımı;
 * fixtures: sezonun lig maçları; beforeUnix: veri anı (başlamamış maçlarda çalışma anı, başlamışta başlama anı).
 * players: ligin league-players listesi (yalnızca maç öncesi görüntüde; yoksa null); logoPath: maçtaki göreli görsel yolu.
 */
export function teamEntry(teamId, tables, team, fixtures, beforeUnix, { players = null, logoPath = null } = {}) {
  const tablo = tableLines(tables, teamId)
  const played = playedBefore(fixtures, teamId, beforeUnix)
  const s = team?.stats ?? {}
  const mp = count(s.seasonMatchesPlayed_overall)
  const cs = count(s.seasonCS_overall)
  const csPct = count(s.seasonCSPercentage_overall)
  const g = tablo.genel
  return {
    id: teamId,
    ad: team?.cleanName ?? rowIn(tables, OVERALL_KEYS, teamId)?.cleanName ?? null,
    adlar: [...new Set([team?.cleanName, team?.name, team?.english_name, team?.full_name, rowIn(tables, OVERALL_KEYS, teamId)?.cleanName].filter((x) => typeof x === 'string' && x.trim() !== ''))],
    tablo,
    son5: lastFive(played, teamId),
    son5Mac: Math.min(5, played.length),
    sezonGol: g && g.A !== null && g.Y !== null ? { atilan: g.A, yenilen: g.Y, mac: g.O } : null,
    golYemedigi: mp !== null && cs !== null ? { sayi: cs, mac: mp, yuzde: csPct } : null,
    ust25: { sayi: over25Count(played), mac: played.length, apiSayi: count(s.seasonOver25Num_overall) },
    fiksturMac: played.length,
    logo: logoOf(team, logoPath),
    oyuncular: players ? playerLists(players, teamId, played) : null,
  }
}

/** Tutarlılık işaretleri: fikstür sayısı tablo O'su ve API istatistiğiyle tutuyor mu */
export function entryChecks(e) {
  const out = []
  const o = e.tablo.genel?.O
  if (o !== null && o !== undefined && e.fiksturMac !== o) out.push(`fikstür ${e.fiksturMac} maç, tablo O ${o}`)
  if (e.ust25.apiSayi !== null && e.ust25.apiSayi !== e.ust25.sayi) out.push(`2.5 ÜST fikstür ${e.ust25.sayi}, API ${e.ust25.apiSayi}`)
  if (e.golYemedigi && o !== null && o !== undefined && e.golYemedigi.mac !== o) out.push(`istatistik ${e.golYemedigi.mac} maç, tablo O ${o}`)
  return out
}

// ---------------------------------------------------------------- oyuncular (league-players)

/** Bir takımın en çok gol atanlarından karta giden en fazla bu kadar oyuncu */
export const TOP_SCORERS = 2
/** "Olası eksikler" adayları: en çok gol atan ve en çok dakika alan bu kadar oyuncu */
export const ABSENCE_SCORERS = 3
export const ABSENCE_MINUTES = 5
/** Takımın son kaç lig maçına bakılır */
export const RECENT_MATCHES = 3

const playerName = (p) => (typeof p.known_as === 'string' && p.known_as.trim() !== '' ? p.known_as : p.full_name)
const isoOf = (unix) => (Number.isInteger(unix) && unix > 0 ? new Date(unix * 1000).toISOString() : null)

/**
 * Takımın son RECENT_MATCHES lig maçının en eskisinin anı (unix). Oyuncunun API'deki son maç anı bundan eski
 * değilse son maçlardan en az birinde oynamış sayılır. Takımın hiç tamamlanmış lig maçı yoksa null.
 */
export function recentCutoff(played) {
  if (played.length === 0) return null
  return played.slice(-RECENT_MATCHES)[0].date_unix
}

/**
 * Takımın oyuncu listeleri. golculer: sezon golü en yüksek (eşitlikte API'nin kulüp içi golcü sırası),
 * son RECENT_MATCHES lig maçından en az birinde oynamış ilk TOP_SCORERS oyuncu; oynamamış olan atlanır.
 * eksikler: en çok gol atan ABSENCE_SCORERS ve en çok dakika alan ABSENCE_MINUTES oyuncudan son maçların
 * hiçbirinde oynamayanlar. Yalnızca API'nin oyuncu verisi; sakatlık / ceza bilgisi değildir.
 */
export function playerLists(players, teamId, played) {
  const cutoff = recentCutoff(played)
  if (cutoff === null) return null
  const own = players.filter((p) => p.club_team_id === teamId)
  if (own.length === 0) return null
  const recent = (p) => Number.isInteger(p.last_match_timestamp) && p.last_match_timestamp >= cutoff
  const view = (p) => ({ id: p.id, ad: playerName(p), gol: p.goals_overall, mac: p.appearances_overall, dk: p.minutes_played_overall, sonMac: isoOf(p.last_match_timestamp) })
  const rank = (p) => (Number.isInteger(p.rank_in_club_top_scorer) && p.rank_in_club_top_scorer > 0 ? p.rank_in_club_top_scorer : 1e9)
  const scorers = own.filter((p) => Number.isInteger(p.goals_overall) && p.goals_overall > 0).sort((a, b) => b.goals_overall - a.goals_overall || rank(a) - rank(b) || a.id - b.id)
  const byMinutes = own.filter((p) => Number.isInteger(p.minutes_played_overall) && p.minutes_played_overall > 0).sort((a, b) => b.minutes_played_overall - a.minutes_played_overall || a.id - b.id)
  // Sıradan gidilir: son maçlarda oynamayan atlanır (atlanan), sıradaki adaya geçilir.
  const golculer = []
  const atlanan = []
  for (const p of scorers) {
    if (golculer.length >= TOP_SCORERS) break
    ;(recent(p) ? golculer : atlanan).push(view(p))
  }
  const candidates = [...new Map([...scorers.slice(0, ABSENCE_SCORERS), ...byMinutes.slice(0, ABSENCE_MINUTES)].map((p) => [p.id, p])).values()]
  const eksikler = candidates.filter((p) => !recent(p)).map(view)
  return { esik: isoOf(cutoff), golculer, atlanan, eksikler }
}

/** Takımın logo adresi: league-teams image (tam adres) ya da maçtaki göreli yol */
export function logoOf(team, relative) {
  if (typeof team?.image === 'string' && /^https:\/\//.test(team.image)) return team.image
  if (typeof relative === 'string' && relative.trim() !== '') return /^https:\/\//.test(relative) ? relative : `https://cdn.footystats.org/img/${relative.replace(/^\/+/, '')}`
  return null
}
