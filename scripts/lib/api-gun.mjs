// FootyStats API'den günün maçlarını matches_expanded CSV biçiminde üreten yerel aracın saf parçaları.
// Siteye, analiz motoruna ya da yayın akışına bağlı değildir; yalnızca scripts/api-gun.mjs kullanır.
// Anahtar hiçbir yere yazılmaz: istek günlüğünde, ham yanıtlarda ve hata metinlerinde maskelenir.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const API_BASE = 'https://api.football-data-api.com/'
export const TZ = 'Europe/Istanbul'

// ---------------------------------------------------------------- API istemcisi

export class ApiError extends Error {}

/** Anahtarı metnin her yerinde *** ile değiştirir (boş anahtar dokunmaz). */
export const maskWith = (key) => (text) => (key ? String(text).split(key).join('***') : String(text))

/**
 * Sayaçlı, maskeleyen API istemcisi. Her yanıt rawDir altına maskelenmiş olarak yazılır.
 * @param {{ key: string, rawDir: string, fetchImpl?: typeof fetch }} opts
 */
export function createClient({ key, rawDir, fetchImpl = fetch }) {
  if (!key) throw new ApiError('FOOTYSTATS_KEY ortam değişkeni tanımlı değil.')
  const mask = maskWith(key)
  mkdirSync(rawDir, { recursive: true })
  const log = []
  let lastMeta = null

  async function get(endpoint, params, rawName) {
    const url = new URL(endpoint, API_BASE)
    url.searchParams.set('key', key)
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v))
    const shown = `${endpoint}?${new URLSearchParams({ key: '***', ...params })}`
    let res
    let text
    try {
      res = await fetchImpl(url, { headers: { 'user-agent': 'gollazim-api-gun' } })
      text = await res.text()
    } catch (e) {
      log.push({ istek: shown, http: null })
      throw new ApiError(mask(`${shown}: bağlantı hatası (${e?.cause?.code ?? e?.message ?? e})`))
    }
    const safe = mask(text)
    writeFileSync(join(rawDir, `${rawName}.json`), safe)
    let json = null
    try {
      json = JSON.parse(safe)
    } catch {
      /* aşağıda hata */
    }
    lastMeta = { remaining: json?.metadata?.request_remaining ?? res.headers.get('x-ratelimit-remaining'), limit: json?.metadata?.request_limit ?? res.headers.get('x-ratelimit-limit'), resetMs: res.headers.get('x-ratelimit-reset') }
    log.push({ istek: shown, http: res.status, bayt: text.length, kalan: lastMeta.remaining })
    if (!json) throw new ApiError(`${shown}: yanıt JSON değil (HTTP ${res.status})`)
    if (!res.ok || json.success === false) throw new ApiError(mask(`${shown}: HTTP ${res.status} ${json.message ?? ''}`.trim()))
    return json
  }

  /** Sayfalı uç nokta: bütün sayfaların data dizilerini birleştirir. */
  async function getAll(endpoint, params, rawName) {
    const first = await get(endpoint, params, rawName)
    const data = [...(first.data ?? [])]
    const maxPage = first.pager?.max_page ?? 1
    for (let page = 2; page <= maxPage; page++) data.push(...((await get(endpoint, { ...params, page }, `${rawName}-s${page}`)).data ?? []))
    return data
  }

  return { get, getAll, log, count: () => log.length, meta: () => lastMeta }
}

// ---------------------------------------------------------------- tarih

const ymdIn = (date, timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)

/** UNIX saniyesinin İstanbul tarihi (YYYY-AA-GG) */
export const istanbulDate = (unix) => ymdIn(new Date(unix * 1000), TZ)
export const istanbulTime = (unix) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(unix * 1000))
export const todayIstanbul = (now = new Date()) => ymdIn(now, TZ)

/** İstanbul günü D, UTC'de D-1 21:00 – D 21:00 aralığıdır: D-1 ve D UTC günleri çekilir. */
export function utcDaysCovering(ymd) {
  const d = new Date(`${ymd}T00:00:00Z`)
  const prev = new Date(d.getTime() - 86400000)
  return [prev.toISOString().slice(0, 10), ymd]
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** matches_expanded'daki date_GMT biçimi: "Dec 20 2026 - 8:00am" (UTC) */
export function gmtText(unix) {
  const d = new Date(unix * 1000)
  const h = d.getUTCHours()
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, '0')} ${d.getUTCFullYear()} - ${h12}:${String(d.getUTCMinutes()).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`
}

// ---------------------------------------------------------------- ligler

/**
 * Lig ayarı (adminAdi ↔ apiAdi, acik) ile API'de seçili ligleri birleştirir. Sezon kimliği her çalışmada
 * seçili ligler listesinden çözülür (en yeni sezon).
 */
export function resolveLeagues(config, chosen) {
  const latest = new Map(chosen.map((l) => [l.name, [...l.season].sort((a, b) => b.year - a.year)[0]]))
  const configured = new Set(config.map((c) => c.apiAdi))
  const active = []
  const notChosen = []
  const chosenButClosed = []
  for (const c of config) {
    const season = latest.get(c.apiAdi)
    if (c.acik && season) active.push({ ...c, seasonId: season.id, year: season.year })
    else if (c.acik) notChosen.push(c)
    else if (season) chosenButClosed.push({ ...c, seasonId: season.id })
  }
  const unconfigured = chosen.filter((l) => !configured.has(l.name)).map((l) => l.name)
  return { active, notChosen, chosenButClosed, unconfigured, chosenCount: chosen.length }
}

// ---------------------------------------------------------------- maçsız gün

/** Seçili liglerde maç olmayan günün tek satırlık mesajı. closed: API'nin döndürdüğü ama ayarda kapalı liglerin maç sayısı. */
export function emptyDayMessage(date, today, closed) {
  const why = closed === 0 ? 'API 0 maç döndürdü' : `API'deki ${closed} maç kapalı liglerde`
  return `${date === today ? 'Bugün' : `${date} gününde`} seçili liglerde maç yok (${why})`
}

/** Maçsız günün kısa raporu (rapor-<gün>.md) */
export function emptyDayReport({ date, message, activeCount, chosenCount, requests }) {
  return [
    `# api-gun: ${date} (İstanbul)`,
    '',
    `**${message}.**`,
    '',
    `- Seçili lig (API): ${chosenCount}; ayarda açık ve seçili: ${activeCount}`,
    `- İstek: ${requests}`,
    '- CSV, ek ve takım verisi dosyaları oluşturulmadı: içlerinde yüklenecek maç olmazdı.',
    '',
  ].join('\n')
}

// ---------------------------------------------------------------- CSV biçimi

/** matches_expanded başlıkları, dosyadaki sırasıyla (107 kolon). */
export const HEADERS = [
  'date_unix', 'date_GMT', 'Country', 'League', 'Home Team', 'Away Team',
  'Home Team Points Per Game (Pre-Match)', 'Away Team Points Per Game (Pre-Match)',
  'Home Team Points Per Game (Current)', 'Away Team Points Per Game (Current)',
  'Average Goals', 'BTTS Average', 'Over05 Average', 'Over15 Average', 'Over25 Average', 'Over35 Average', 'Over45 Average',
  'Over05 FHG HT Average', 'Over15 FHG HT Average', 'Over05 2HG Average', 'Over15 2HG Average',
  'Average Corners', 'Average Cards', 'Average Over 8.5 Corners', 'Average Over 9.5 Corners', 'Average Over 10.5 Corners',
  'Match Status', 'Result - Home Team Goals', 'Result - Away Team Goals', 'Home Team Corners', 'Away Team Corners',
  'Home Team Offsides', 'Away Team Offsides', 'Home Team Yellow Cards', 'Away Team Yellow Cards', 'Home Team Red Cards', 'Away Team Red Cards',
  'Home Team Shots', 'Away Team Shots', 'Home Team Shots On Target', 'Away Team Shots On Target', 'Home Team Shots Off Target', 'Away Team Shots Off Target',
  'Home Team Possession', 'Away Team Possession',
  'Odds_Home_Win', 'Odds_Draw', 'Odds_Away_Win', 'Odds_Over15', 'Odds_Over25', 'Odds_Over35', 'Odds_Over45', 'Odds_BTTS_Yes', 'Odds_BTTS_No',
  'Home Team Pre-Match xG', 'Away Team Pre-Match xG', 'Home Team xG', 'Away Team xG',
  'Odds_Under05', 'Odds_Under15', 'Odds_Under25', 'Odds_Under35', 'Odds_Under45',
  'Odds_DoubleChance_1x', 'Odds_DoubleChance_12', 'Odds_DoubleChance_x2', 'Odds_DrawNoBet_1', 'Odds_DrawNoBet_2',
  'Odds_Corners_Over75', 'Odds_Corners_Over85', 'Odds_Corners_Over95', 'Odds_Corners_Over105', 'Odds_Corners_Over115',
  'Odds_Corners_Under75', 'Odds_Corners_Under85', 'Odds_Corners_Under95', 'Odds_Corners_Under105', 'Odds_Corners_Under115',
  'Under05 Average', 'Under15 Average', 'Under25 Average', 'Under35 Average', 'Under45 Average',
  'Odds_1st_Half_Over05', 'Odds_1st_Half_Over15', 'Odds_1st_Half_Over25', 'Odds_1st_Half_Under05', 'Odds_1st_Half_Under15', 'Odds_1st_Half_Under25',
  'Odds_2nd_Half_Over05', 'Odds_2nd_Half_Over15', 'Odds_2nd_Half_Over25', 'Odds_2nd_Half_Under05', 'Odds_2nd_Half_Under15', 'Odds_2nd_Half_Under25',
  'Odds_1st_Half_BTTS_Yes', 'Odds_1st_Half_BTTS_No', 'Odds_2nd_Half_BTTS_Yes', 'Odds_2nd_Half_BTTS_No',
  '1H BTTS Average', 'Odds_Home_Team_Had_More_Corners', 'Odds_Both_Teams_Same_Corners', 'Odds_Away_Team_Had_More_Corners',
  'Home Team Overall Points Per Game (Pre-Match)', 'Away Team Overall Points Per Game (Pre-Match)', 'Game Week', 'Match FootyStats URL',
]

const pairs = (cols, fields) => cols.map((c, i) => [c, fields[i]])
/** Doğrudan API alanından gelen kolonlar: kolon → maç alanı */
export const FIELD_OF = Object.fromEntries([
  ['date_unix', 'date_unix'],
  ['Home Team Points Per Game (Pre-Match)', 'pre_match_home_ppg'],
  ['Away Team Points Per Game (Pre-Match)', 'pre_match_away_ppg'],
  // "Current" kolonu CSV'de indirildiği anın (maç öncesi) değeridir; API'nin home_ppg/away_ppg alanı
  // maçtan sonra güncellenir. Bu yüzden maç öncesi pre_match_* alanları yazılır.
  ['Home Team Points Per Game (Current)', 'pre_match_home_ppg'],
  ['Away Team Points Per Game (Current)', 'pre_match_away_ppg'],
  ...pairs(
    ['Average Goals', 'BTTS Average', 'Over05 Average', 'Over15 Average', 'Over25 Average', 'Over35 Average', 'Over45 Average', 'Over05 FHG HT Average', 'Over15 FHG HT Average', 'Over05 2HG Average', 'Over15 2HG Average', 'Average Corners', 'Average Cards', 'Average Over 8.5 Corners', 'Average Over 9.5 Corners', 'Average Over 10.5 Corners'],
    ['avg_potential', 'btts_potential', 'o05_potential', 'o15_potential', 'o25_potential', 'o35_potential', 'o45_potential', 'o05HT_potential', 'o15HT_potential', 'o05_2H_potential', 'o15_2H_potential', 'corners_potential', 'cards_potential', 'corners_o85_potential', 'corners_o95_potential', 'corners_o105_potential'],
  ),
  ...pairs(
    ['Match Status', 'Result - Home Team Goals', 'Result - Away Team Goals', 'Home Team Corners', 'Away Team Corners', 'Home Team Offsides', 'Away Team Offsides', 'Home Team Yellow Cards', 'Away Team Yellow Cards', 'Home Team Red Cards', 'Away Team Red Cards', 'Home Team Shots', 'Away Team Shots', 'Home Team Shots On Target', 'Away Team Shots On Target', 'Home Team Shots Off Target', 'Away Team Shots Off Target', 'Home Team Possession', 'Away Team Possession'],
    ['status', 'homeGoalCount', 'awayGoalCount', 'team_a_corners', 'team_b_corners', 'team_a_offsides', 'team_b_offsides', 'team_a_yellow_cards', 'team_b_yellow_cards', 'team_a_red_cards', 'team_b_red_cards', 'team_a_shots', 'team_b_shots', 'team_a_shotsOnTarget', 'team_b_shotsOnTarget', 'team_a_shotsOffTarget', 'team_b_shotsOffTarget', 'team_a_possession', 'team_b_possession'],
  ),
  ...pairs(
    ['Odds_Home_Win', 'Odds_Draw', 'Odds_Away_Win', 'Odds_Over15', 'Odds_Over25', 'Odds_Over35', 'Odds_Over45', 'Odds_BTTS_Yes', 'Odds_BTTS_No'],
    ['odds_ft_1', 'odds_ft_x', 'odds_ft_2', 'odds_ft_over15', 'odds_ft_over25', 'odds_ft_over35', 'odds_ft_over45', 'odds_btts_yes', 'odds_btts_no'],
  ),
  ...pairs(['Home Team Pre-Match xG', 'Away Team Pre-Match xG', 'Home Team xG', 'Away Team xG'], ['team_a_xg_prematch', 'team_b_xg_prematch', 'team_a_xg', 'team_b_xg']),
  ...pairs(['Odds_Under05', 'Odds_Under15', 'Odds_Under25', 'Odds_Under35', 'Odds_Under45'], ['odds_ft_under05', 'odds_ft_under15', 'odds_ft_under25', 'odds_ft_under35', 'odds_ft_under45']),
  ...pairs(['Odds_DoubleChance_1x', 'Odds_DoubleChance_12', 'Odds_DoubleChance_x2', 'Odds_DrawNoBet_1', 'Odds_DrawNoBet_2'], ['odds_doublechance_1x', 'odds_doublechance_12', 'odds_doublechance_x2', 'odds_dnb_1', 'odds_dnb_2']),
  ...['75', '85', '95', '105', '115'].map((n) => [`Odds_Corners_Over${n}`, `odds_corners_over_${n}`]),
  ...['75', '85', '95', '105', '115'].map((n) => [`Odds_Corners_Under${n}`, `odds_corners_under_${n}`]),
  ...pairs(['Under05 Average', 'Under15 Average', 'Under25 Average', 'Under35 Average', 'Under45 Average'], ['u05_potential', 'u15_potential', 'u25_potential', 'u35_potential', 'u45_potential']),
  ...['1st', '2nd'].flatMap((h) => ['Over', 'Under'].flatMap((ou) => ['05', '15', '25'].map((n) => [`Odds_${h}_Half_${ou}${n}`, `odds_${h}_half_${ou.toLowerCase()}${n}`]))),
  ...pairs(['Odds_1st_Half_BTTS_Yes', 'Odds_1st_Half_BTTS_No', 'Odds_2nd_Half_BTTS_Yes', 'Odds_2nd_Half_BTTS_No'], ['odds_btts_1st_half_yes', 'odds_btts_1st_half_no', 'odds_btts_2nd_half_yes', 'odds_btts_2nd_half_no']),
  ['1H BTTS Average', 'btts_fhg_potential'],
  ...pairs(['Odds_Home_Team_Had_More_Corners', 'Odds_Both_Teams_Same_Corners', 'Odds_Away_Team_Had_More_Corners'], ['odds_corners_1', 'odds_corners_x', 'odds_corners_2']),
  ['Home Team Overall Points Per Game (Pre-Match)', 'pre_match_teamA_overall_ppg'],
  ['Away Team Overall Points Per Game (Pre-Match)', 'pre_match_teamB_overall_ppg'],
  ['Game Week', 'game_week'],
])

/** Maç öncesi kolonlar (PPG, yüzdeler, maç öncesi xG, oranlar, hafta): maç başlamışsa da donmuş değerdir. */
export const PRE_MATCH_COLUMNS = HEADERS.filter((h) => /Pre-Match|Current|Average|^Odds_|Game Week/.test(h))
export const PPG_COLUMNS = HEADERS.filter((h) => /Points Per Game/.test(h))
export const ODDS_COLUMNS = HEADERS.filter((h) => h.startsWith('Odds_'))
/** Maç bilgisi kolonları: her durumda yazılır */
const IDENTITY_COLUMNS = ['date_unix', 'date_GMT', 'Country', 'League', 'Home Team', 'Away Team', 'Match Status', 'Match FootyStats URL']
/** Sonuç kolonları (skor, korner, kart, şut, topa sahip olma, maç xG): başlamış ya da bitmiş maçta boş bırakılır */
export const RESULT_COLUMNS = HEADERS.filter((h) => !PRE_MATCH_COLUMNS.includes(h) && !IDENTITY_COLUMNS.includes(h))

/**
 * -1 / -2 / 0 değerinin anlamı, alan bazında (2026-12-20 iki maç raporundaki sınıflandırma).
 * @returns {'veri yok'|'gerçek negatif'|'beraberlik'|'oran yok'|null} null: değer olduğu gibi gerçektir
 */
export function classifyValue(field, value) {
  if (field.startsWith('odds_')) return value === 0 || value === null || value === undefined ? 'oran yok' : null
  if (value !== -1 && value !== -2) return null
  if (field === 'winningTeam') return 'beraberlik'
  if (/GoalDifference|gd_|Advantage/i.test(field)) return 'gerçek negatif'
  return 'veri yok'
}

/** Sayıyı matches_expanded biçiminde yazar: ondalık ayraç virgül, gereksiz sıfır yok. */
export const formatNumber = (n) => String(n).replace('.', ',')

/** RFC 4180 alanı: virgül, tırnak ya da satır sonu varsa tırnaklanır. */
export const csvField = (s) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

/**
 * Bir API maçını CSV satırına (kolon → metin) çevirir. Değer gelmeyen kolonlar boş kalır ve listelenir.
 * ctx.blankResults: maç başlamış ya da bitmişse sonuç kolonları bilerek boş yazılır (yalnız maç öncesi alanlar).
 */
export function buildRow(match, ctx) {
  const row = {}
  const empty = []
  for (const h of HEADERS) {
    let v
    if (ctx.blankResults && RESULT_COLUMNS.includes(h)) {
      row[h] = ''
      continue
    }
    if (h === 'date_GMT') v = gmtText(match.date_unix)
    else if (h === 'Country') v = ctx.country
    else if (h === 'League') v = ctx.league
    else if (h === 'Home Team') v = ctx.home
    else if (h === 'Away Team') v = ctx.away
    else if (h === 'Match FootyStats URL') v = typeof match.match_url === 'string' ? match.match_url.split('#')[0] : undefined
    else {
      const field = FIELD_OF[h]
      const raw = match[field]
      if (field.startsWith('odds_')) v = raw === 0 || raw === null || raw === undefined ? 'N/A' : raw
      else v = raw
    }
    if (v === undefined || v === null || v === '') {
      empty.push(h)
      row[h] = ''
    } else row[h] = typeof v === 'number' ? formatNumber(v) : String(v)
  }
  return { row, empty }
}

export const toCsv = (rows) => [HEADERS.map(csvField).join(','), ...rows.map((r) => HEADERS.map((h) => csvField(r[h] ?? '')).join(','))].join('\n') + '\n'

// ---------------------------------------------------------------- maç durumu

/** 'baslamadi' | 'basladi' | 'bitti' | 'ertelendi' | 'iptal' */
export function matchState(match, nowUnix) {
  const s = String(match.status ?? '').toLowerCase()
  if (s === 'complete') return 'bitti'
  if (s === 'suspended' || s === 'postponed') return 'ertelendi'
  if (s === 'canceled' || s === 'cancelled' || s === 'abandoned') return 'iptal'
  return match.date_unix <= nowUnix ? 'basladi' : 'baslamadi'
}

// ---------------------------------------------------------------- takım istatistiği ve tablo

/**
 * Ek dosyaya yazılan takım istatistiği alanları (league-teams include=stats), ham API değeri olarak.
 * Not: API'nin şut alanı (shotsTotal = isabetli + isabetsiz) admin'deki elle girilen "maç başı şut"la aynı
 * tanımda değil (2026-12-20 raporu); kart notu bu alandan üretilmemeli.
 */
export const TEAM_STAT_FIELDS = [
  'seasonMatchesPlayed_overall', 'seasonMatchesPlayed_home', 'seasonMatchesPlayed_away',
  'seasonPPG_overall', 'seasonPPG_home', 'seasonPPG_away',
  'shotsAVG_overall', 'shotsAVG_home', 'shotsAVG_away', 'shotsTotal_overall', 'shotsOnTargetTotal_overall', 'shotsOffTargetTotal_overall',
  'seasonCS_overall', 'seasonCSPercentage_overall', 'seasonCSPercentage_home', 'seasonCSPercentage_away',
  'seasonOver25Num_overall', 'seasonOver25Percentage_overall', 'seasonOver25Percentage_home', 'seasonOver25Percentage_away',
  'seasonFTSPercentage_overall', 'seasonFTSPercentage_home', 'seasonFTSPercentage_away',
  'seasonScoredNum_overall', 'seasonConcededNum_overall', 'seasonScoredAVG_overall', 'seasonConcededAVG_overall', 'seasonAVG_overall',
  'xg_for_avg_overall', 'xg_against_avg_overall', 'seasonGoalDifference_overall',
  'goals_scored_min_0_to_10', 'goals_scored_min_11_to_20', 'goals_scored_min_21_to_30',
  'goals_conceded_min_0_to_10', 'goals_conceded_min_11_to_20', 'goals_conceded_min_21_to_30',
]

export function teamStatsOf(team) {
  if (!team) return null
  const s = team.stats ?? {}
  const stats = Object.fromEntries(TEAM_STAT_FIELDS.map((f) => [f, s[f] ?? null]))
  const flags = Object.fromEntries(TEAM_STAT_FIELDS.map((f) => [f, classifyValue(f, s[f])]).filter(([, c]) => c))
  return { id: team.id, name: team.name, cleanName: team.cleanName, stats, isaretler: flags }
}

const TABLE_KEYS = { genel: 'league_table', ic: 'all_matches_table_home', dis: 'all_matches_table_away' }
export function tableRowsOf(tables, teamId) {
  const out = {}
  for (const [k, key] of Object.entries(TABLE_KEYS)) {
    // Kupa biçiminde league_table null gelir; genel satır için tüm maçlar tablosuna düşülür.
    const list = Array.isArray(tables?.[key]) ? tables[key] : k === 'genel' && Array.isArray(tables?.all_matches_table_overall) ? tables.all_matches_table_overall : []
    const r = list.find((x) => x.id === teamId)
    out[k] = r ? { sira: r.position, O: r.matchesPlayed, P: r.points, AG: r.seasonGoals, YG: r.seasonConceded, averaj: r.seasonGoalDifference, G: r.seasonWins_overall ?? r.seasonWins, B: r.seasonDraws_overall ?? r.seasonDraws, M: r.seasonLosses_overall ?? r.seasonLosses_home ?? r.seasonLosses_away } : null
  }
  return out
}

// ---------------------------------------------------------------- karşılaştırma

const num = (s) => {
  if (s === undefined || s === null) return null
  const t = String(s).trim().replace(',', '.')
  return t !== '' && Number.isFinite(Number(t)) ? Number(t) : null
}
const isNoData = (s) => s === undefined || s === null || String(s).trim() === '' || String(s).trim().toUpperCase() === 'N/A'

/** İki hücre aynı mı: sayılar sayısal, "N/A" ve boş birbirine eşit. */
export function sameCell(a, b) {
  if (isNoData(a) && isNoData(b)) return true
  const x = num(a)
  const y = num(b)
  if (x !== null && y !== null) return Math.abs(x - y) < 1e-9
  return String(a ?? '').trim() === String(b ?? '').trim()
}

/** Satırın eşleme anahtarı: FootyStats maç adresi; yoksa saat + takımlar. */
export const rowKey = (r) => (r['Match FootyStats URL'] ? r['Match FootyStats URL'].trim() : `${r.date_unix}|${r['Home Team']}|${r['Away Team']}`)
const leagueOf = (r) => [r.Country, r.League].filter(Boolean).join(' · ')

/**
 * API satırlarını CSV satırlarıyla kolon kolon karşılaştırır.
 * @param {Record<string,string>[]} apiRows
 * @param {Record<string,string>[]} csvRows
 * @param {(r: Record<string,string>) => boolean} inScope  karşılaştırılacak satırlar (örn. hedef gün)
 */
export function compareRows(apiRows, csvRows, inScope = () => true) {
  const a = new Map(apiRows.filter(inScope).map((r) => [rowKey(r), r]))
  const c = new Map(csvRows.filter(inScope).map((r) => [rowKey(r), r]))
  const both = [...a.keys()].filter((k) => c.has(k))
  const count = (keys, map) => keys.reduce((m, k) => ((m[leagueOf(map.get(k))] = (m[leagueOf(map.get(k))] ?? 0) + 1), m), {})
  const columns = HEADERS.map((h) => {
    const diffs = both.filter((k) => !sameCell(a.get(k)[h], c.get(k)[h]))
    return { kolon: h, esit: both.length - diffs.length, farkli: diffs.length, ornek: diffs.slice(0, 3).map((k) => ({ mac: `${c.get(k)['Home Team']} - ${c.get(k)['Away Team']}`, api: a.get(k)[h], csv: c.get(k)[h] })) }
  })
  const nameDiffs = both.filter((k) => a.get(k)['Home Team'] !== c.get(k)['Home Team'] || a.get(k)['Away Team'] !== c.get(k)['Away Team']).map((k) => ({ api: `${a.get(k)['Home Team']} - ${a.get(k)['Away Team']}`, csv: `${c.get(k)['Home Team']} - ${c.get(k)['Away Team']}` }))
  return {
    ortak: both.length,
    yalnizApi: count([...a.keys()].filter((k) => !c.has(k)), a),
    yalnizCsv: count([...c.keys()].filter((k) => !a.has(k)), c),
    yalnizCsvMaclar: [...c.keys()].filter((k) => !a.has(k)).map((k) => `${leagueOf(c.get(k))}: ${c.get(k)['Home Team']} - ${c.get(k)['Away Team']}`),
    kolonlar: columns,
    adFarki: nameDiffs,
    pairs: both.map((k) => [a.get(k), c.get(k)]),
  }
}

/** İki satır arasında farklı olan kolonlar */
export const differingColumns = (x, y) => HEADERS.filter((h) => !sameCell(x[h], y[h]))
