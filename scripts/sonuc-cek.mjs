#!/usr/bin/env node
/**
 * Yerel araç: FootyStats API'den bir günün biten maç sonuçlarını admin "API sonuçlarını içe aktar" düğmesinin
 * okuduğu JSON'a yazar.
 *
 *   npm run sonuc-cek -- [--tarih YYYY-AA-GG]
 *
 * - Tarih verilmezse dün (Europe/Istanbul).
 * - Anahtar yalnızca FOOTYSTATS_KEY ortam değişkeninden okunur; yazdırılmaz, ham yanıtlarda ve hatalarda maskelenir.
 * - Lig ayarı: ~/.gollazim/ligler.json (açık ve hesapta seçili ligler).
 * - Çıktı ve ham yanıtlar repoda değil: ~/gollazim-analiz/api-sonuc/.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { ApiError, createClient, istanbulDate, istanbulTime, maskWith, resolveLeagues, todayIstanbul, utcDaysCovering } from './lib/api-gun.mjs'
import { RESULT_FILE_TYPE, RESULT_FILE_VERSION, resultFields, resultState } from './lib/sonuc.mjs'

const OUT = join(homedir(), 'gollazim-analiz', 'api-sonuc')
const LEAGUES_FILE = join(homedir(), '.gollazim', 'ligler.json')
const HELP = `Kullanım: npm run sonuc-cek -- [--tarih YYYY-AA-GG]
  --tarih  Maç günü (İstanbul). Verilmezse dün.
Çıktı: ${OUT}/sonuclar-<gün>.json`

/** İstanbul'a göre dün */
function yesterdayIstanbul(now = new Date()) {
  const [y, m, d] = todayIstanbul(now).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10)
}

async function main() {
  const { values } = parseArgs({ options: { tarih: { type: 'string' }, yardim: { type: 'boolean', short: 'h' } } })
  if (values.yardim) return console.log(HELP)
  const key = process.env.FOOTYSTATS_KEY
  if (!key) throw new ApiError('FOOTYSTATS_KEY ortam değişkeni tanımlı değil; çıkılıyor.')
  const date = values.tarih ?? yesterdayIstanbul()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ApiError(`--tarih YYYY-AA-GG olmalı: ${date}`)
  if (!existsSync(LEAGUES_FILE)) throw new ApiError(`Lig ayarı yok: ${LEAGUES_FILE}`)
  const config = JSON.parse(readFileSync(LEAGUES_FILE, 'utf8'))

  mkdirSync(OUT, { recursive: true })
  const client = createClient({ key, rawDir: join(OUT, 'ham', date) })
  const nowUnix = Math.floor(Date.now() / 1000)

  const chosen = await client.getAll('league-list', { chosen_leagues_only: 'true' }, 'league-list-secili')
  const lg = resolveLeagues(config, chosen)
  const bySeason = new Map(lg.active.map((l) => [l.seasonId, l]))

  const seen = new Map()
  for (const day of utcDaysCovering(date)) {
    for (const m of await client.getAll('todays-matches', { date: day }, `todays-matches-${day}`)) {
      if (istanbulDate(m.date_unix) !== date || !bySeason.has(m.competition_id)) continue
      seen.set(m.id, m)
    }
  }

  const sonuclar = []
  const bitmeyenler = []
  const sorted = [...seen.values()].sort((a, b) => a.date_unix - b.date_unix || a.home_name.localeCompare(b.home_name))
  for (const m of sorted) {
    const base = {
      apiId: m.id,
      date,
      time: istanbulTime(m.date_unix),
      league: bySeason.get(m.competition_id).adminAdi,
      home: m.home_name,
      away: m.away_name,
    }
    const state = resultState(m, nowUnix)
    if (state !== 'bitti') {
      bitmeyenler.push({ ...base, durum: state, apiDurum: m.status })
      continue
    }
    const { fields, eksik, dogrulanamadi, uyari, golDakikalari } = resultFields(m)
    sonuclar.push({ ...base, status: 'completed', ...fields, eksik, dogrulanamadi, uyari, golDakikalari })
  }

  const file = join(OUT, `sonuclar-${date}.json`)
  const out = {
    tur: RESULT_FILE_TYPE,
    surum: RESULT_FILE_VERSION,
    kaynak: 'FootyStats API',
    tarih: date,
    uretildi: new Date().toISOString(),
    not: 'Kart = sarı + kırmızı (kırmızı 1 sayılır; cards_num kullanılmaz). 2. yarı yazılmaz. Boş (null) alan: API veri vermedi. dogrulanamadi: API toplamı 0 olan kart/korner boş aktarılır. uyari iyGolDakika: İY skoru gol dakikalarıyla (45\' ve öncesi) uyuşmuyor; düzeltilmez.',
    sonuclar,
    bitmeyenler,
  }
  writeFileSync(file, JSON.stringify(out, null, 2) + '\n')

  const noHt = sonuclar.filter((s) => s.htHome === null).length
  const unverified = (label) => sonuclar.filter((s) => s.dogrulanamadi.includes(label)).length
  const htWarn = sonuclar.filter((s) => s.uyari.includes('iyGolDakika')).length
  const byState = bitmeyenler.reduce((acc, b) => ({ ...acc, [b.durum]: (acc[b.durum] ?? 0) + 1 }), {})
  console.log(`sonuc-cek ${date}: ${sonuclar.length} biten maç, ${bitmeyenler.length} bitmeyen ${JSON.stringify(byState)}, İY skoru olmayan ${noHt}`)
  console.log(`  Doğrulanamayan (boş aktarılır): kart ${unverified('kart')}, korner ${unverified('korner')}; İY/gol dakikası uyuşmazlığı ${htWarn}`)
  console.log(`  Ligler: ${lg.active.length} açık ve seçili (API'de seçili ${lg.chosenCount})`)
  const meta = client.meta()
  console.log(`  İstek: ${client.count()} (kalan ${meta?.remaining ?? '?'} / ${meta?.limit ?? '?'})`)
  console.log(`  Dosya: ${file}`)
}

main().catch((e) => {
  const mask = maskWith(process.env.FOOTYSTATS_KEY)
  console.error(mask(e instanceof ApiError ? e.message : `Beklenmeyen hata: ${e?.stack ?? e}`))
  process.exit(2)
})
