#!/usr/bin/env node
// FootyStats API'den bir günün maçlarını matches_expanded CSV biçiminde üretir (yerel araç, yayına bağlı değil).
//
//   npm run api-gun -- [--tarih YYYY-AA-GG] [--karsilastir <csv yolu>]
//
// Anahtar yalnızca FOOTYSTATS_KEY ortam değişkeninden okunur ve hiçbir yere yazılmaz.
// Lig ayarı: ~/.gollazim/ligler.json  ([{ adminAdi, apiAdi, acik }], sezon kimliği her çalışmada API'den çözülür)
// Çıktı:     ~/gollazim-analiz/api-csv/  (matches_api-<gün>.csv, matches_api-<gün>-ek.json, rapor-<gün>.md, ham/<gün>/)
// Siteye, analiz motoruna, eşiklere ya da kurallara dokunmaz; motor yalnızca karşılaştırma için okunur.

import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import {
  ApiError, PRE_MATCH_COLUMNS, PPG_COLUMNS, ODDS_COLUMNS, FIELD_OF, buildRow, classifyValue, compareRows, createClient, differingColumns, emptyDayMessage, emptyDayReport,
  istanbulDate, istanbulTime, maskWith, matchState, resolveLeagues, tableRowsOf, teamStatsOf, toCsv, todayIstanbul, utcDaysCovering,
} from './lib/api-gun.mjs'
import { entryChecks, h2hSummary, tableTeamIds, teamEntry, v2Gaps, TEAM_DATA_FILE_TYPE, TEAM_DATA_FILE_VERSION } from './lib/takim.mjs'
import { analyzeCsv, analyzeMatches, loadEngine, percentOf, settingsFrom } from './lib/api-gun-motor.mjs'

const HELP = `Kullanım: npm run api-gun -- [--tarih YYYY-AA-GG] [--karsilastir <csv yolu>] [--yedek <admin yedeği>]
  --tarih        Hedef gün (İstanbul). Verilmezse bugün.
  --karsilastir  Aynı günün matches_expanded CSV'si: kolon ve motor listesi karşılaştırması yapılır.
  --yedek        Eşikler ve piyasa çelişkisi sınırı bu admin yedeğinden okunur. Verilmezse
                 ~/Masaüstü/SİTE YEDEKLER/ altındaki en yeni gollazim-yedek-*.json; o da yoksa varsayılanlar.
Seçili liglerde maç yoksa yalnızca rapor-<gün>.md yazılır ve komut başarıyla (0) biter.
Gerekli: FOOTYSTATS_KEY ortam değişkeni, ~/.gollazim/ligler.json`

const OUT = join(homedir(), 'gollazim-analiz', 'api-csv')
const LEAGUES_FILE = join(homedir(), '.gollazim', 'ligler.json')
const BACKUP_DIR = join(homedir(), 'Masaüstü', 'SİTE YEDEKLER')

/** Eşik kaynağı: --yedek ya da yedek klasöründeki en yeni dosya (adındaki tarihe göre). Yalnız ayar alanları okunur. */
function loadBackupSettings(path) {
  let file = path
  if (!file && existsSync(BACKUP_DIR)) {
    const newest = readdirSync(BACKUP_DIR).filter((f) => /^gollazim-yedek-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().pop()
    if (newest) file = join(BACKUP_DIR, newest)
  }
  if (!file) return null
  if (!existsSync(file)) throw new ApiError(`Yedek dosyası yok: ${file}`)
  const { thresholds, marketConflictLimit, exportedAt } = JSON.parse(readFileSync(file, 'utf8'))
  return { file, thresholds, marketConflictLimit, exportedAt }
}

async function main() {
  const { values } = parseArgs({ options: { tarih: { type: 'string' }, karsilastir: { type: 'string' }, yedek: { type: 'string' }, yardim: { type: 'boolean', short: 'h' } } })
  if (values.yardim) return console.log(HELP)
  const key = process.env.FOOTYSTATS_KEY
  if (!key) throw new ApiError('FOOTYSTATS_KEY ortam değişkeni tanımlı değil; çıkılıyor.')
  const date = values.tarih ?? todayIstanbul()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ApiError(`--tarih YYYY-AA-GG olmalı: ${date}`)
  if (!existsSync(LEAGUES_FILE)) throw new ApiError(`Lig ayarı yok: ${LEAGUES_FILE}`)
  if (values.karsilastir && !existsSync(values.karsilastir)) throw new ApiError(`Karşılaştırma CSV'si yok: ${values.karsilastir}`)
  const config = JSON.parse(readFileSync(LEAGUES_FILE, 'utf8'))

  mkdirSync(OUT, { recursive: true })
  const client = createClient({ key, rawDir: join(OUT, 'ham', date) })
  const nowUnix = Math.floor(Date.now() / 1000)

  // 1) Ligler: yalnız seçili ligler, sezon kimlikleri her çalışmada çözülür
  const chosen = await client.getAll('league-list', { chosen_leagues_only: 'true' }, 'league-list-secili')
  const lg = resolveLeagues(config, chosen)
  const bySeason = new Map(lg.active.map((l) => [l.seasonId, l]))

  // 2) Günün maçları: İstanbul günü iki UTC gününe yayılır
  const seen = new Map()
  let closedLeagueMatches = 0
  for (const day of utcDaysCovering(date)) {
    for (const m of await client.getAll('todays-matches', { date: day }, `todays-matches-${day}`)) {
      if (istanbulDate(m.date_unix) !== date) continue
      if (!bySeason.has(m.competition_id)) {
        closedLeagueMatches++
        continue
      }
      seen.set(m.id, m)
    }
  }
  const matches = [...seen.values()].sort((a, b) => a.date_unix - b.date_unix || a.id - b.id)

  // Maçsız gün hata değildir: kısa rapor yazılır, CSV / ek / takım verisi üretilmez. Açık lig hiç yoksa sorun ayardadır.
  if (matches.length === 0) {
    if (lg.active.length === 0) throw new ApiError(`Açık ve API'de seçili lig yok; ${LEAGUES_FILE} ayarını ve API'deki lig seçimini denetleyin.`)
    const message = emptyDayMessage(date, todayIstanbul(), closedLeagueMatches)
    const reportPath = join(OUT, `rapor-${date}.md`)
    writeFileSync(reportPath, emptyDayReport({ date, message, activeCount: lg.active.length, chosenCount: lg.chosenCount, requests: client.count() }))
    console.log(`${message}\n  Rapor: ${reportPath}\n  CSV ve takım verisi dosyası oluşturulmadı.`)
    const older = [`matches_api-${date}.csv`, `matches_api-${date}-ek.json`, `takim-verisi-${date}.json`].filter((f) => existsSync(join(OUT, f)))
    if (older.length > 0) console.log(`  Bu günün önceki çalıştırmadan kalan dosyalarına dokunulmadı: ${older.join(', ')}`)
    return
  }

  // 3) Lig başına takım istatistiği ve tablo: başlamamış maçlar için güncel, başlamışlar için max_time = date_unix − 1
  const snapshots = new Map() // `${seasonId}|${maxTime|guncel}` -> { teams: Map, tables }
  const snapKey = (m) => {
    const started = m.date_unix <= nowUnix || matchState(m, nowUnix) === 'bitti'
    return `${m.competition_id}|${started ? m.date_unix - 1 : 'guncel'}`
  }
  for (const k of new Set(matches.map(snapKey))) {
    const [seasonId, mt] = k.split('|')
    const p = mt === 'guncel' ? { season_id: seasonId } : { season_id: seasonId, max_time: mt }
    const teams = await client.getAll('league-teams', { ...p, include: 'stats' }, `league-teams-${seasonId}-${mt}`)
    let tables = null
    try {
      tables = (await client.get('league-tables', p, `league-tables-${seasonId}-${mt}`)).data
    } catch (e) {
      tables = { hata: String(e.message) }
    }
    snapshots.set(k, { teams: new Map(teams.map((t) => [t.id, t])), tables })
  }

  // 3b) Fikstür (son 5, 2.5 ÜST x/y): lig başına bir kez; veri anından önceki tamamlanmış lig maçları kullanılır
  const fixtures = new Map()
  for (const seasonId of new Set(matches.map((m) => m.competition_id))) {
    fixtures.set(seasonId, await client.getAll('league-matches', { season_id: seasonId, max_per_page: 1000 }, `league-matches-${seasonId}`))
  }

  // 4) Satırlar
  const rows = []
  const extra = []
  const nameDiffs = []
  const emptyCount = {}
  for (const m of matches) {
    const league = bySeason.get(m.competition_id)
    const [country, leagueName] = league.adminAdi.split(' · ')
    const snap = snapshots.get(snapKey(m))
    const ht = snap.teams.get(m.homeID)
    const at = snap.teams.get(m.awayID)
    const home = ht?.cleanName ?? m.home_name
    const away = at?.cleanName ?? m.away_name
    for (const [side, team, apiName, out] of [['ev', ht, m.home_name, home], ['dep', at, m.away_name, away]]) {
      if (!team) nameDiffs.push({ mac: m.id, taraf: side, durum: 'takım league-teams yanıtında yok, maç adı kullanıldı', ad: apiName })
      else if (out !== apiName) nameDiffs.push({ mac: m.id, taraf: side, durum: 'cleanName maçtaki addan farklı', cleanName: out, macAdi: apiName })
    }
    const state = matchState(m, nowUnix)
    const { row, empty } = buildRow(m, { country, league: leagueName, home, away, blankResults: state !== 'baslamadi' })
    empty.forEach((h) => (emptyCount[h] = (emptyCount[h] ?? 0) + 1))
    const preFlags = PRE_MATCH_COLUMNS.map((h) => [h, classifyValue(FIELD_OF[h], m[FIELD_OF[h]])]).filter(([, c]) => c)
    rows.push(row)
    extra.push({
      id: m.id, saat: istanbulTime(m.date_unix), lig: league.adminAdi, seasonId: m.competition_id, durum: state, apiStatus: m.status,
      mac: `${home} - ${away}`,
      zaman: snapKey(m).endsWith('guncel') ? 'güncel (maç başlamadı)' : `max_time ${m.date_unix - 1}`,
      sonucKolonlariBos: state !== 'baslamadi',
      eksikKolonlar: empty,
      veriYok: preFlags.filter(([, c]) => c === 'veri yok').map(([h]) => h),
      oranYok: preFlags.filter(([, c]) => c === 'oran yok').map(([h]) => h),
      ev: { ...teamStatsOf(ht), tablo: tableRowsOf(snap.tables, m.homeID) },
      dep: { ...teamStatsOf(at), tablo: tableRowsOf(snap.tables, m.awayID) },
    })
  }

  // 3c) Oyuncular (en çok gol atanlar, olası eksikler): yalnızca lig biçimli yarışmalar ve maç öncesi (güncel)
  // görüntüler; league-players o anki sezon toplamını verir, başlamış maçın verisi maç öncesi olmaz.
  const players = new Map()
  for (const k of [...snapshots.keys()].filter((k) => k.endsWith('|guncel'))) {
    const seasonId = Number(k.split('|')[0])
    if (!isLeagueFormat(bySeason.get(seasonId).adminAdi, snapshots.get(k).tables)) continue
    try {
      players.set(seasonId, await client.getAll('league-players', { season_id: seasonId, include: 'stats' }, `league-players-${seasonId}`))
    } catch (e) {
      console.log(`  league-players ${seasonId}: ${e.message}`)
    }
  }

  // 3d) H2H: maç başına bir istek (match ucu); yalnızca maçın başlama anından önceki karşılaşmalar sayılır
  const h2h = new Map()
  for (const m of matches) {
    try {
      const detail = (await client.get('match', { match_id: m.id }, `match-${m.id}`)).data
      h2h.set(m.id, h2hSummary(detail?.h2h, m.homeID, m.awayID, m.date_unix))
    } catch (e) {
      console.log(`  match ${m.id}: ${e.message}`)
    }
  }

  // 4b) Takım verisi (admin "lig tablosu ve takım notları" girdisi): her görüntü (lig + veri anı) ayrı blok
  const teamData = buildTeamData({ date, matches, snapshots, fixtures, players, h2h, bySeason, snapKey, nowUnix })
  const teamDataPath = join(OUT, `takim-verisi-${date}.json`)
  // Girintisiz (boyut): 15 dk dizileri dahil her şey tek satırda. Admin eski girintili dosyaları da okur.
  writeFileSync(teamDataPath, JSON.stringify(teamData) + '\n')

  const csvPath = join(OUT, `matches_api-${date}.csv`)
  const csvText = toCsv(rows)
  writeFileSync(csvPath, csvText)
  writeFileSync(join(OUT, `matches_api-${date}-ek.json`), JSON.stringify(extra, null, 2))

  // 5) Admin ayrıştırıcısı ve motor
  const backup = loadBackupSettings(values.yedek)
  const eng = await loadEngine()
  try {
    const settings = { ...settingsFrom(eng, backup), dosya: backup?.file ?? null, exportedAt: backup?.exportedAt ?? null }
    const apiRes = analyzeCsv(eng, csvText, date, 'api', settings)
    let cmp = null
    if (values.karsilastir) cmp = compareWith(eng, values.karsilastir, csvText, apiRes, date, settings)
    const report = renderReport({ settings, date, lg, matches, extra, nameDiffs, emptyCount, closedLeagueMatches, apiRes, cmp, client, csvPath, nowUnix, karsilastir: values.karsilastir })
    const reportPath = join(OUT, `rapor-${date}.md`)
    writeFileSync(reportPath, report)
    printSummary({ settings, date, lg, extra, apiRes, cmp, client, csvPath, reportPath })
    const checks = teamData.ligler.flatMap((l) => l.kontrol)
    console.log(`  Takım verisi: ${teamData.ligler.length} görüntü, ${teamData.ligler.reduce((n, l) => n + l.takimlar.length, 0)} takım satırı, tutarlılık uyarısı ${checks.length}`)
    const entries = teamData.ligler.flatMap((l) => l.takimlar)
    const gappy = entries.filter((t) => v2Gaps(t).length > 0)
    console.log(`  Sürüm ${TEAM_DATA_FILE_VERSION} ek alanları: ${entries.length - gappy.length}/${entries.length} takım satırında tam; eksikli: ${gappy.map((t) => `${t.ad} (${v2Gaps(t).length})`).join(', ') || 'yok'}`)
    console.log(`  Takım verisi dosyası: ${teamDataPath}`)
  } finally {
    await eng.close()
  }
}

// ---------------------------------------------------------------- takım verisi

/** Kupa / Avrupa yarışmaları: lig tablosu yoksa ya da adı kupa / Avrupa ise oyuncu listesi alınmaz (takımın lig verisi değil) */
const CUP_NAME = /\b(Cup|Pokal|Shield|UEFA|AFC|Kupa|Copa|Coupe|Coppa)\b/i
function isLeagueFormat(name, tables) {
  // İskoçya gibi bölünmüş liglerde league_table null gelir; tüm maçlar tablosu varsa yine lig sayılır.
  const rows = (k) => Array.isArray(tables?.[k]) && tables[k].length > 0
  return !CUP_NAME.test(name) && (rows('league_table') || rows('all_matches_table_overall'))
}

/**
 * Admin'in "API takım verisi" dosyası. Takım adı, takımın league-teams cleanName'i (CSV'deki yazım);
 * maçlar listesi maçtaki takım kimliklerini ve CSV'deki adları verir. Ham API yanıtı yoktur.
 */
function buildTeamData({ date, matches, snapshots, fixtures, players, h2h, bySeason, snapKey, nowUnix }) {
  const ligler = []
  const logoPath = new Map(matches.flatMap((m) => [[m.homeID, m.home_image], [m.awayID, m.away_image]]))
  for (const [key, snap] of snapshots) {
    const [seasonIdText, mt] = key.split('|')
    const seasonId = Number(seasonIdText)
    const beforeUnix = mt === 'guncel' ? nowUnix : Number(mt) + 1
    const ids = tableTeamIds(snap.tables)
    const teamIds = ids.length > 0 ? ids : [...snap.teams.keys()]
    const list = mt === 'guncel' ? (players.get(seasonId) ?? null) : null
    const takimlar = teamIds.map((id) => teamEntry(id, snap.tables, snap.teams.get(id), fixtures.get(seasonId) ?? [], beforeUnix, { players: list, logoPath: logoPath.get(id) }))
    ligler.push({
      anahtar: key,
      lig: bySeason.get(seasonId).adminAdi,
      seasonId,
      veriAni: new Date((mt === 'guncel' ? nowUnix : Number(mt)) * 1000).toISOString(),
      maxTime: mt === 'guncel' ? null : Number(mt),
      oyuncuVerisi: list !== null,
      takimlar,
      kontrol: takimlar.flatMap((t) => entryChecks(t).map((c) => `${t.ad}: ${c}`)),
    })
  }
  const nameOf = (snap, id, fallback) => snap.teams.get(id)?.cleanName ?? fallback
  return {
    tur: TEAM_DATA_FILE_TYPE,
    surum: TEAM_DATA_FILE_VERSION,
    kaynak: 'FootyStats API',
    tarih: date,
    uretildi: new Date(nowUnix * 1000).toISOString(),
    not: 'Maç öncesi takım verisi. Tablo league-tables, son 5 ve 2.5 ÜST fikstürden (tamamlanmış lig maçları, veri anından önce), gol yemediği maç seasonCS_overall. Başlamış maçta veri anı başlama − 1 sn (max_time). Sürüm 2 ek alanları (evdeDisarida, ilkYari, dakika15, sezonOranlari: league-teams stats; son5Ev / son5Dis: fikstür) yalnızca toplanır. oyuncular.asistciler (TEST): yalnız admin kartında gösterilir.',
    ligler,
    maclar: matches.map((m) => {
      const snap = snapshots.get(snapKey(m))
      return {
        id: m.id,
        date_unix: m.date_unix,
        lig: bySeason.get(m.competition_id).adminAdi,
        veri: snapKey(m),
        ev: { id: m.homeID, ad: nameOf(snap, m.homeID, m.home_name) },
        dep: { id: m.awayID, ad: nameOf(snap, m.awayID, m.away_name) },
        h2h: h2h.get(m.id) ?? null,
      }
    }),
  }
}

// ---------------------------------------------------------------- karşılaştırma

function compareWith(eng, csvFile, apiText, apiRes, date, settings) {
  const userText = readFileSync(csvFile, 'utf8')
  const apiRows = eng.parser.parseCsv(apiText).rows
  const userRows = eng.parser.parseCsv(userText).rows
  const inDay = (r) => Number(r.date_unix) > 0 && istanbulDate(Number(r.date_unix)) === date
  const cols = compareRows(apiRows, userRows, inDay)
  const userRes = analyzeCsv(eng, userText, date, 'csv', settings)

  const idOf = (r) => eng.importer.buildMatchId(date, r['Home Team'].trim(), r['Away Team'].trim())
  const pairById = new Map(cols.pairs.map(([a, c]) => [idOf(c), [a, c]]))
  const common = new Set(pairById.keys())
  const apiCommon = analyzeMatches(eng, apiRes.dayMatches.filter((m) => common.has(m.id)), settings)
  const userCommon = analyzeMatches(eng, userRes.dayMatches.filter((m) => common.has(m.id)), settings)

  return {
    cols, userRes,
    motorTum: listDiff(eng, apiRes, userRes, pairById, apiRes.thresholds),
    motorOrtak: listDiff(eng, apiCommon, userCommon, pairById, apiRes.thresholds),
  }
}

/** Kategori bazında listeye giren maç farkları ve olası nedenleri */
function listDiff(eng, apiRes, userRes, pairById, thresholds) {
  const byIdApi = new Map(apiRes.dayMatches.map((m) => [m.id, m]))
  const byIdUser = new Map(userRes.dayMatches.map((m) => [m.id, m]))
  return eng.categories.CATEGORIES.map((cat) => {
    const a = new Set(apiRes.analysis[cat.id].predictions.map((p) => p.match.id))
    const u = new Set(userRes.analysis[cat.id].predictions.map((p) => p.match.id))
    const explain = (id) => {
      const ma = byIdApi.get(id)
      const mu = byIdUser.get(id)
      if (!mu) return { mac: label(ma), neden: "maç yalnızca API'de (CSV'de yok)", api: percentOf(eng, ma, cat.id) }
      if (!ma) return { mac: label(mu), neden: "maç yalnızca CSV'de (API'de yok)", csv: percentOf(eng, mu, cat.id) }
      const pa = percentOf(eng, ma, cat.id)
      const pu = percentOf(eng, mu, cat.id)
      const [ra, rc] = pairById.get(id) ?? []
      const diffCols = ra ? differingColumns(ra, rc) : []
      const t = thresholds[cat.id]
      let neden
      if (pa.percent === undefined || pu.percent === undefined) neden = 'bir tarafta veri eksik'
      else if (pa.percent === pu.percent) neden = `yüzde aynı (%${pa.percent}); fark ilk ${eng.categories.MAX_MATCHES_PER_CATEGORY} sıralamasından (diğer maçların yüzdesi değişti ya da fazladan maç var)`
      else if ((pa.percent >= t) !== (pu.percent >= t)) neden = `eşik %${t}: API %${pa.percent}, CSV %${pu.percent}`
      else neden = `ikisi de eşik üstü (API %${pa.percent}, CSV %${pu.percent}); fark ilk ${eng.categories.MAX_MATCHES_PER_CATEGORY} sıralamasından`
      return { mac: label(ma), neden, api: pa, csv: pu, farkliKolonlar: diffCols.filter((h) => !ODDS_COLUMNS.includes(h) && !/Current/.test(h)), farkliOranKolonu: diffCols.filter((h) => ODDS_COLUMNS.includes(h)).length }
    }
    return {
      id: cat.id, ad: cat.label, esik: thresholds[cat.id], apiSayi: a.size, csvSayi: u.size,
      yalnizApi: [...a].filter((x) => !u.has(x)).map(explain),
      yalnizCsv: [...u].filter((x) => !a.has(x)).map(explain),
    }
  })
}
const label = (m) => `${m.time ?? ''} ${m.league ?? ''}: ${m.home} - ${m.away}`.trim()

// ---------------------------------------------------------------- rapor

function renderReport({ settings, date, lg, matches, extra, nameDiffs, emptyCount, closedLeagueMatches, apiRes, cmp, client, csvPath, karsilastir }) {
  const L = []
  const states = extra.reduce((m, e) => ((m[e.durum] = (m[e.durum] ?? 0) + 1), m), {})
  const meta = client.meta()
  L.push(`# api-gun: ${date} (İstanbul)`, '')
  L.push(`- Seçili lig (API): **${lg.chosenCount}**; ayarda açık ve seçili: **${lg.active.length}**`)
  if (lg.notChosen.length) L.push(`- Ayarda açık ama API'de seçili değil: ${lg.notChosen.map((c) => c.apiAdi).join(', ')}`)
  if (lg.chosenButClosed.length) L.push(`- API'de seçili ama ayarda kapalı: ${lg.chosenButClosed.map((c) => c.apiAdi).join(', ')}`)
  if (lg.unconfigured.length) L.push(`- API'de seçili, ayarda hiç yok: ${lg.unconfigured.join(', ')}`)
  L.push(`- Maç: **${matches.length}** (${Object.entries(states).map(([k, v]) => `${k} ${v}`).join(', ')}); kapalı liglerden atlanan ${closedLeagueMatches}`)
  L.push(`- İstek: **${client.count()}**; kalan saatlik limit ${meta?.remaining ?? '?'} / ${meta?.limit ?? '?'}`)
  L.push(`- Eşikler: ${settings.kaynak === 'yedek' ? `admin yedeği \`${settings.dosya}\` (exportedAt ${settings.exportedAt})` : 'kodun varsayılanları (yedek bulunamadı)'}; piyasa çelişkisi sınırı ${settings.marketConflictLimit ?? 'varsayılan'}`)
  L.push(`- Başlamış/bitmiş maçlarda sonuç kolonları boş bırakıldı (yalnız maç öncesi alanlar).`)
  L.push(`- Çıktı: \`${csvPath}\``, '')

  L.push('## Lig bazında maç', '', '| Lig | Maç |', '|---|---|')
  const perLeague = extra.reduce((m, e) => ((m[e.lig] = (m[e.lig] ?? 0) + 1), m), {})
  Object.entries(perLeague).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => L.push(`| ${k} | ${v} |`))

  L.push('', '## İşaretli maçlar', '', '| Saat | Lig | Maç | Durum | Takım/tablo zamanı | Boş kolon | Veri yok (maç öncesi) | Oran yok |', '|---|---|---|---|---|---|---|---|')
  for (const e of extra.filter((x) => x.durum !== 'baslamadi' || x.eksikKolonlar.length || x.veriYok.length)) {
    L.push(`| ${e.saat} | ${e.lig} | ${e.mac} | ${e.durum} | ${e.zaman} | ${e.eksikKolonlar.join(', ') || '—'} | ${e.veriYok.join(', ') || '—'} | ${e.oranYok.length} |`)
  }
  const oranYok = extra.reduce((m, e) => (e.oranYok.forEach((h) => (m[h] = (m[h] ?? 0) + 1)), m), {})
  L.push('', '## Oran yok (API değeri 0 → CSV\'de N/A)', '', '| Kolon | Maç |', '|---|---|')
  Object.entries(oranYok).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => L.push(`| ${k} | ${v}/${extra.length} |`))
  L.push('', `Boş kalan kolon (API alanı hiç gelmedi): ${Object.keys(emptyCount).length ? Object.entries(emptyCount).map(([k, v]) => `${k} (${v})`).join(', ') : 'yok'}`)
  L.push('', `Takım adı notları: ${nameDiffs.length ? '' : 'yok (bütün adlar league-teams cleanName ile maçtaki adla aynı)'}`)
  nameDiffs.forEach((d) => L.push(`- ${JSON.stringify(d)}`))

  L.push('', '## Admin ayrıştırıcısı (importCsv, değiştirilmeden)', '')
  L.push(`- Okunan satır ${apiRes.parsed.totalRows}, maç ${apiRes.parsed.matches.length}, hedef gün ${apiRes.dayMatches.length}`)
  L.push(`- Uyarı: ${apiRes.parsed.warnings.length ? apiRes.parsed.warnings.join(' / ') : 'yok'}`)
  L.push(`- Bulunamayan alan: ${apiRes.parsed.missingFields.join(', ') || 'yok'}`)

  if (cmp) {
    const c = cmp.cols
    L.push('', `## Karşılaştırma: \`${karsilastir}\``, '')
    L.push(`- Ortak maç: **${c.ortak}**`)
    L.push(`- Yalnızca API'de: ${Object.values(c.yalnizApi).reduce((s, v) => s + v, 0)} — ${Object.entries(c.yalnizApi).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ') || '—'}`)
    L.push(`- Yalnızca CSV'de: ${Object.values(c.yalnizCsv).reduce((s, v) => s + v, 0)} — ${c.yalnizCsvMaclar.join('; ') || '—'}`)
    L.push(`- Takım adı farkı (ortak maçlarda): ${c.adFarki.length ? c.adFarki.map((d) => `${d.api} ↔ ${d.csv}`).join('; ') : 'yok'}`)
    const section = (title, filter) => {
      const list = c.kolonlar.filter((k) => filter(k.kolon))
      const eq = list.filter((k) => k.farkli === 0)
      L.push('', `### ${title}`, '', `${list.length} kolonun ${eq.length}'i bütün ortak maçlarda eşit.`, '')
      const dif = list.filter((k) => k.farkli > 0)
      if (dif.length) {
        L.push('| Kolon | Eşit | Farklı | Örnek (API / CSV) |', '|---|---|---|---|')
        dif.forEach((k) => L.push(`| ${k.kolon} | ${k.esit} | ${k.farkli} | ${k.ornek.map((o) => `${o.mac}: ${o.api} / ${o.csv}`).join('; ')} |`))
      }
    }
    section('Maç öncesi istatistik ve diğer kolonlar (oran ve PPG hariç)', (h) => !ODDS_COLUMNS.includes(h) && !PPG_COLUMNS.includes(h))
    section('PPG kolonları', (h) => PPG_COLUMNS.includes(h))
    section('Oran kolonları', (h) => ODDS_COLUMNS.includes(h))

    for (const [title, diff] of [['Motor listeleri: ortak maçlar (kolon etkisi)', cmp.motorOrtak], ['Motor listeleri: bütün maçlar (fazladan maç etkisi dahil)', cmp.motorTum]]) {
      L.push('', `## ${title}`, '', `analyzeDay, sıralama "percent", eşik kaynağı: ${settings.kaynak} (AppContext liste kuralı).`, '')
      L.push('| Kategori | Eşik | API listesi | CSV listesi | Yalnız API | Yalnız CSV |', '|---|---|---|---|---|---|')
      diff.forEach((d) => L.push(`| ${d.ad} | ${d.esik} | ${d.apiSayi} | ${d.csvSayi} | ${d.yalnizApi.length} | ${d.yalnizCsv.length} |`))
      for (const d of diff.filter((x) => x.yalnizApi.length || x.yalnizCsv.length)) {
        L.push('', `**${d.ad}**`)
        for (const [side, list] of [['yalnız API listesinde', d.yalnizApi], ['yalnız CSV listesinde', d.yalnizCsv]]) {
          list.forEach((x) => L.push(`- ${side}: ${x.mac} — ${x.neden}${x.farkliKolonlar?.length ? `; farklı kolonlar: ${x.farkliKolonlar.join(', ')}` : x.farkliKolonlar ? '; oran ve PPG dışında kolon farkı yok' : ''}${x.farkliOranKolonu ? ` (+${x.farkliOranKolonu} oran kolonu)` : ''}`))
        }
      }
    }
  }

  L.push('', '## İstekler', '', '| # | İstek (key=***) | HTTP | Kalan |', '|---|---|---|---|')
  client.log.forEach((r, i) => L.push(`| ${i + 1} | \`${r.istek}\` | ${r.http} | ${r.kalan ?? ''} |`))
  return L.join('\n') + '\n'
}

function printSummary({ settings, date, lg, extra, apiRes, cmp, client, csvPath, reportPath }) {
  const meta = client.meta()
  const states = extra.reduce((m, e) => ((m[e.durum] = (m[e.durum] ?? 0) + 1), m), {})
  console.log(`api-gun ${date}: ${extra.length} maç (${Object.entries(states).map(([k, v]) => `${k} ${v}`).join(', ')}), ${lg.active.length} açık lig (API'de seçili ${lg.chosenCount})`)
  if (lg.chosenButClosed.length) console.log(`  API'de seçili ama ayarda kapalı: ${lg.chosenButClosed.map((c) => c.apiAdi).join(', ')}`)
  if (lg.notChosen.length) console.log(`  Ayarda açık ama seçili değil: ${lg.notChosen.map((c) => c.apiAdi).join(', ')}`)
  console.log(`  Eşikler: ${settings.kaynak}${settings.dosya ? ` (${settings.dosya})` : ''}`)
  console.log(`  Ayrıştırıcı: ${apiRes.parsed.matches.length} maç, uyarı ${apiRes.parsed.warnings.length}`)
  if (cmp) {
    const dif = cmp.cols.kolonlar.filter((k) => k.farkli > 0)
    console.log(`  Karşılaştırma: ortak ${cmp.cols.ortak}, farklı kolon ${dif.length} (oran ${dif.filter((k) => ODDS_COLUMNS.includes(k.kolon)).length}, PPG ${dif.filter((k) => PPG_COLUMNS.includes(k.kolon)).length})`)
    const n = (d) => d.reduce((s, x) => s + x.yalnizApi.length + x.yalnizCsv.length, 0)
    console.log(`  Motor liste farkı: ortak maçlarda ${n(cmp.motorOrtak)}, bütün maçlarda ${n(cmp.motorTum)}`)
  }
  console.log(`  İstek: ${client.count()} (kalan ${meta?.remaining ?? '?'} / ${meta?.limit ?? '?'})`)
  console.log(`  CSV: ${csvPath}\n  Rapor: ${reportPath}`)
}

main().catch((e) => {
  const mask = maskWith(process.env.FOOTYSTATS_KEY ?? '')
  console.error(`api-gun: ${mask(e instanceof ApiError ? e.message : e?.stack ?? e)}`)
  process.exit(e instanceof ApiError ? 2 : 1)
})
