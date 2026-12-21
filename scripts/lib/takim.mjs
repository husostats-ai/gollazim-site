/**
 * api-gun takım verisi: lig tablosu, son 5, sezon golü, gol yemediği maç ve 2.5 ÜST biten maç.
 * Ağ ve dosya işi yoktur (birim testleri için ayrı). Kurallar 2026-12-20 iki maç raporundakiyle aynı:
 * - tablo: league-tables (league_table; kupa biçiminde all_matches_table_overall), iç saha / deplasman tabloları;
 * - son 5 ve 2.5 ÜST x/y: fikstürden (league-matches), yalnızca tamamlanmış LİG maçları, veri anından önce;
 * - gol yemediği maç: league-teams seasonCS_overall / seasonMatchesPlayed_overall (yüzde API'nin tam sayısı).
 * Sürüm 2 ek alanları (evdeDisarida, ilkYari, dakika15, sezonOranlari, son5Ev, son5Dis) yalnızca toplanır;
 * aynı league-teams ve fikstür yanıtlarından okunur, ek istek yoktur.
 */

export const TEAM_DATA_FILE_TYPE = 'gollazim-takim-verisi'
/** 2: ek takım alanları (evdeDisarida, ilkYari, dakika15, sezonOranlari, son5Ev, son5Dis); 1'in alanları aynen durur */
export const TEAM_DATA_FILE_VERSION = 2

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
    ilk30: first30Of(team),
    oyuncular: players ? playerLists(players, teamId, played) : null,
    // Sürüm 2 ek alanları (Aşama 1: yalnızca toplanır; kart, prompt ve hesaplar kullanmaz)
    evdeDisarida: homeAwayOf(tablo, s),
    ilkYari: firstHalfOf(s),
    dakika15: minutes15Of(s),
    sezonOranlari: seasonRatesOf(s),
    son5Ev: sideForm(played, teamId, 'ev'),
    son5Dis: sideForm(played, teamId, 'dis'),
  }
}

// ---------------------------------------------------------------- sürüm 2 ek alanları (league-teams stats ve fikstür)

/** Ondalıklı sayı (ortalama): sonlu ve ≥ 0; -1/-2 "veri yok" */
const decimal = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)
/** Yüzde: 0–100 tam sayı */
const percent = (v) => (Number.isInteger(v) && v >= 0 && v <= 100 ? v : null)
const SIDES = [['genel', 'overall'], ['ev', 'home'], ['dis', 'away']]
const bySide = (f) => Object.fromEntries(SIDES.map(([tr, api]) => [tr, f(api)]))

/**
 * Evde ve dışarıda atılan/yenen gol ve maç. Önce lig tablosunun iç saha / deplasman satırı (tablo.ic / tablo.dis
 * ile aynı değer), satır yoksa (kupa biçimi) league-teams seasonMatchesPlayed_home / seasonScoredNum_home ... .
 */
export function homeAwayOf(tablo, s) {
  const side = (line, api) => {
    if (line && line.O !== null && line.A !== null && line.Y !== null) return { mac: line.O, atilan: line.A, yenilen: line.Y, kaynak: 'tablo' }
    const mac = count(s[`seasonMatchesPlayed_${api}`])
    const atilan = count(s[`seasonScoredNum_${api}`])
    const yenilen = count(s[`seasonConcededNum_${api}`])
    return mac !== null && atilan !== null && yenilen !== null ? { mac, atilan, yenilen, kaynak: 'istatistik' } : null
  }
  return { ev: side(tablo.ic, 'home'), dis: side(tablo.dis, 'away') }
}

/**
 * İlk yarı (genel, ev, dış). golAtamadigiYuzde = seasonFTSPercentageHT_*, golYemedigiYuzde = seasonCSPercentageHT_*;
 * golAttigiYuzde = 100 − FTS, golYedigiYuzde = 100 − CS (türetilmiş). atilanOrt / yenilenOrt = scoredAVGHT_* /
 * concededAVGHT_*, atilan / yenilen = scoredGoalsHT_* / concededGoalsHT_*.
 */
export function firstHalfOf(s) {
  return bySide((api) => {
    const fts = percent(s[`seasonFTSPercentageHT_${api}`])
    const cs = percent(s[`seasonCSPercentageHT_${api}`])
    return {
      golAtamadigiYuzde: fts,
      golYemedigiYuzde: cs,
      golAttigiYuzde: fts === null ? null : 100 - fts,
      golYedigiYuzde: cs === null ? null : 100 - cs,
      atilanOrt: decimal(s[`scoredAVGHT_${api}`]),
      yenilenOrt: decimal(s[`concededAVGHT_${api}`]),
      atilan: count(s[`scoredGoalsHT_${api}`]),
      yenilen: count(s[`concededGoalsHT_${api}`]),
    }
  })
}

/** 15 dakikalık dilimler (API adındaki sırayla) */
export const MIN15_BUCKETS = ['0_to_15', '16_to_30', '31_to_45', '46_to_60', '61_to_75', '76_to_90']

/**
 * 15 dakikalık dilimlerde atılan ve yenen gol (genel, ev, dış). API adları: genel goals_scored_min_0_to_15
 * (son eksiz), ev / dış goals_scored_min_0_to_15_home / _away; yenen için goals_conceded_*. kayitliMac:
 * seasonMatchesPlayedGoalTimingRecorded_* (gol dakikası kaydı olan maç). Dizi sırası MIN15_BUCKETS.
 */
export function minutes15Of(s) {
  const field = (kind, b, api) => s[`goals_${kind}_min_${b}${api === 'overall' ? '' : `_${api}`}`]
  return {
    dilimler: MIN15_BUCKETS.map((b) => b.replace('_to_', '-')),
    ...bySide((api) => ({
      kayitliMac: count(s[`seasonMatchesPlayedGoalTimingRecorded_${api}`]),
      atilan: MIN15_BUCKETS.map((b) => count(field('scored', b, api))),
      yenilen: MIN15_BUCKETS.map((b) => count(field('conceded', b, api))),
    })),
  }
}

/**
 * Sezon oranları (genel, ev, dış): mac = seasonMatchesPlayed_*, ust25 = seasonOver25Num_* / seasonOver25Percentage_*,
 * kgVar = seasonBTTS_* / seasonBTTSPercentage_*, golYemedigi = seasonCS_* / seasonCSPercentage_*.
 */
export function seasonRatesOf(s) {
  const pair = (num, pct, api) => ({ sayi: count(s[`${num}_${api}`]), yuzde: percent(s[`${pct}_${api}`]) })
  return bySide((api) => ({
    mac: count(s[`seasonMatchesPlayed_${api}`]),
    ust25: pair('seasonOver25Num', 'seasonOver25Percentage', api),
    kgVar: pair('seasonBTTS', 'seasonBTTSPercentage', api),
    golYemedigi: pair('seasonCS', 'seasonCSPercentage', api),
  }))
}

/**
 * Evde (side 'ev') ya da dışarıda ('dis') oynanan son 5 lig maçının formu; played zaten veri anından önceki
 * (max_time = başlama − 1) tamamlanmış maçlardır. { form: 'WDL..', mac }
 */
export function sideForm(played, teamId, side) {
  const own = played.filter((m) => (side === 'ev' ? m.homeID : m.awayID) === teamId)
  return { form: lastFive(own, teamId), mac: Math.min(5, own.length) }
}

/** Sürüm 2 alanlarında boş (null) kalan yollar; doğrulama raporu için */
export function v2Gaps(e) {
  const gaps = []
  const walk = (v, path) => {
    if (v === null || v === undefined) gaps.push(path)
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`))
    else if (typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`)
  }
  for (const k of ['evdeDisarida', 'ilkYari', 'dakika15', 'sezonOranlari', 'son5Ev', 'son5Dis']) walk(e[k], k)
  return gaps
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
/** TEST: "En çok asist yapanlar" (yalnız admin kartı): en fazla bu kadar oyuncu, her biri en az MIN_ASSISTS asist */
export const TOP_ASSISTS = 2
export const MIN_ASSISTS = 2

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
  return { esik: isoOf(cutoff), golculer, atlanan, eksikler, asistciler: topAssisters(own, recent) }
}

/**
 * TEST: en çok asist yapanlar. Son RECENT_MATCHES lig maçından en az birinde oynamış, sezonda ikinci kulübü
 * olmayan (club_team_2_id; sezon toplamı başka kulübü de kapsayabilir) ve en az MIN_ASSISTS asisti olan oyuncular,
 * asist sayısına göre en fazla TOP_ASSISTS. Sınırda eşitlik varsa eşit grup alınmaz (keyfi seçim yok).
 */
export function topAssisters(own, recent) {
  const single = (p) => !(Number.isInteger(p.club_team_2_id) && p.club_team_2_id > 0)
  const list = own
    .filter((p) => Number.isInteger(p.assists_overall) && p.assists_overall >= MIN_ASSISTS && recent(p) && single(p))
    .sort((a, b) => b.assists_overall - a.assists_overall || a.id - b.id)
  const cut = list.length > TOP_ASSISTS && list[TOP_ASSISTS].assists_overall === list[TOP_ASSISTS - 1].assists_overall
    ? list.filter((p) => p.assists_overall > list[TOP_ASSISTS].assists_overall)
    : list.slice(0, TOP_ASSISTS)
  return cut.map((p) => ({ id: p.id, ad: playerName(p), asist: p.assists_overall, mac: p.appearances_overall }))
}

/** Takımın logo adresi: league-teams image (tam adres) ya da maçtaki göreli yol */
export function logoOf(team, relative) {
  if (typeof team?.image === 'string' && /^https:\/\//.test(team.image)) return team.image
  if (typeof relative === 'string' && relative.trim() !== '') return /^https:\/\//.test(relative) ? relative : `https://cdn.footystats.org/img/${relative.replace(/^\/+/, '')}`
  return null
}

// ---------------------------------------------------------------- H2H ve ilk 30 dakika (bilgi notları)

/** H2H: en çok bu kadar son karşılaşma; bundan azsa not çıkmaz */
export const H2H_MAX = 10
export const H2H_MIN = 3
/** H2H: yalnızca maç tarihinden önceki son bu kadar yıl */
export const H2H_YEARS = 8

/** Maç anından H2H_YEARS takvim yılı önce (unix saniye) */
export const h2hSince = (beforeUnix) => {
  const d = new Date(beforeUnix * 1000)
  d.setUTCFullYear(d.getUTCFullYear() - H2H_YEARS)
  return Math.floor(d.getTime() / 1000)
}

/**
 * match ucunun h2h.previous_matches_ids listesinden, maçın başlama anından ÖNCE ve son H2H_YEARS yıl içinde
 * oynanmış son H2H_MAX karşılaşma.
 * Takım kimlikleriyle sayılır (saha değiştiği için ev/dep değil). H2H_MIN'den azsa null.
 */
export function h2hSummary(h2h, homeId, awayId, beforeUnix) {
  const list = Array.isArray(h2h?.previous_matches_ids) ? h2h.previous_matches_ids : []
  const ok = (n) => Number.isInteger(n) && n >= 0
  const since = h2hSince(beforeUnix)
  const games = list
    .filter((m) => Number.isInteger(m?.date_unix) && m.date_unix < beforeUnix && m.date_unix >= since && ok(m.team_a_goals) && ok(m.team_b_goals))
    .filter((m) => (m.team_a_id === homeId && m.team_b_id === awayId) || (m.team_a_id === awayId && m.team_b_id === homeId))
    .sort((a, b) => b.date_unix - a.date_unix)
    .slice(0, H2H_MAX)
  if (games.length < H2H_MIN) return null
  let ev = 0, dep = 0, berabere = 0, gol = 0, ust25 = 0, kg = 0
  for (const m of games) {
    const goalsOf = (id) => (m.team_a_id === id ? m.team_a_goals : m.team_b_goals)
    const h = goalsOf(homeId)
    const a = goalsOf(awayId)
    if (h > a) ev++
    else if (a > h) dep++
    else berabere++
    gol += h + a
    if (h + a >= 3) ust25++
    if (h > 0 && a > 0) kg++
  }
  const dates = games.map((m) => m.date_unix)
  return {
    mac: games.length,
    evGalibiyet: ev,
    berabere,
    depGalibiyet: dep,
    gol,
    ust25,
    kgVar: kg,
    ilk: new Date(Math.min(...dates) * 1000).toISOString(),
    son: new Date(Math.max(...dates) * 1000).toISOString(),
  }
}

const SCORED_BUCKETS = ['0_to_10', '11_to_20', '21_to_30', '31_to_40', '41_to_50', '51_to_60', '61_to_70', '71_to_80', '81_to_90']
/** İlk 30 dakika notu için en az sezon golü (atılan ya da yenen, ayrı ayrı) */
export const FIRST30_MIN_GOALS = 10

/**
 * Sezon golünün ilk 30 dakikaya düşen payı (atılan ve yenen ayrı). Gol dakikası kaydı eksikse
 * (seasonMatchesPlayedGoalTimingRecorded_overall < seasonMatchesPlayed_overall) ya da dakika dilimlerinin
 * toplamı sezon golünü tutmuyorsa null. Sezon golü FIRST30_MIN_GOALS'tan az olan taraf yazılmaz.
 */
export function first30Of(team) {
  const s = team?.stats
  if (!s) return null
  const mp = count(s.seasonMatchesPlayed_overall)
  const rec = count(s.seasonMatchesPlayedGoalTimingRecorded_overall)
  if (mp === null || rec === null || mp === 0 || rec < mp) return null
  const part = (kind, totalField) => {
    const total = count(s[totalField])
    const buckets = SCORED_BUCKETS.map((b) => count(s[`goals_${kind}_min_${b}`]))
    if (total === null || buckets.some((b) => b === null)) return { yok: 'veri yok' }
    if (buckets.reduce((x, y) => x + y, 0) !== total) return { yok: 'dakika dilimleri toplamı sezon golünü tutmuyor' }
    if (total < FIRST30_MIN_GOALS) return { yok: `sezon golü ${total} (< ${FIRST30_MIN_GOALS})` }
    const x = buckets[0] + buckets[1] + buckets[2]
    return { gol: x, toplam: total, yuzde: Math.round((100 * x) / total) }
  }
  return { mac: mp, kayitli: rec, atilan: part('scored', 'seasonScoredNum_overall'), yenilen: part('conceded', 'seasonConcededNum_overall') }
}
