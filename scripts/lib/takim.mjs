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
 */
export function teamEntry(teamId, tables, team, fixtures, beforeUnix) {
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
