import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

// npm run api-gun, seçili liglerde maç yokken. Komut geçici bir ev klasöründe, sahte fetch ve sahte anahtarla çalışır: ağ yok.

let home: string
const DAY = '2026-12-25'
const out = () => join(home, 'gollazim-analiz', 'api-csv')
const run = (matches: unknown[], config: unknown[] = [{ adminAdi: 'X · Lig', apiAdi: 'X Lig', acik: true }]) => {
  mkdirSync(join(home, '.gollazim'), { recursive: true })
  writeFileSync(join(home, '.gollazim', 'ligler.json'), JSON.stringify(config))
  const fake = join(home, 'sahte-fetch.mjs')
  writeFileSync(
    fake,
    `globalThis.fetch = async (url) => {
      const data = String(url).includes('league-list') ? [{ name: 'X Lig', season: [{ id: 1, year: 2026 }] }] : String(url).includes('todays-matches') ? ${JSON.stringify(matches)} : null
      if (!data) throw new Error('beklenmeyen istek')
      return new Response(JSON.stringify({ success: true, data }))
    }`,
  )
  const r = spawnSync(process.execPath, ['--import', fake, 'scripts/api-gun.mjs', '--tarih', DAY], { env: { ...process.env, HOME: home, FOOTYSTATS_KEY: 'sahte' }, encoding: 'utf8' })
  return { code: r.status, text: r.stdout + r.stderr }
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'api-gun-'))
})
afterEach(() => {
  rmSync(home, { recursive: true, force: true })
})

describe('api-gun: maçsız gün', () => {
  it('API 0 maç döndürürse 0 ile biter; yalnızca rapor yazılır, önceki dosyalara dokunulmaz', () => {
    mkdirSync(out(), { recursive: true })
    writeFileSync(join(out(), `matches_api-${DAY}.csv`), 'eski')
    const { code, text } = run([])
    expect(text).toMatch(/(Bugün|2026-12-25 gününde) seçili liglerde maç yok \(API 0 maç döndürdü\)/)
    expect(code).toBe(0)
    expect(readdirSync(out()).sort()).toEqual(['ham', `matches_api-${DAY}.csv`, `rapor-${DAY}.md`])
    expect(readFileSync(join(out(), `matches_api-${DAY}.csv`), 'utf8')).toBe('eski')
    expect(readFileSync(join(out(), `rapor-${DAY}.md`), 'utf8')).toContain('API 0 maç döndürdü')
  }, 30_000)

  it('maçlar yalnızca kapalı liglerdeyse bunu söyler; açık lig hiç yoksa ayar hatası verir', () => {
    const closed = run([{ id: 1, competition_id: 99, date_unix: Date.parse(`${DAY}T15:00:00Z`) / 1000 }])
    expect(closed.code).toBe(0)
    expect(closed.text).toContain('maç kapalı liglerde)')
    const none = run([], [{ adminAdi: 'X · Lig', apiAdi: 'X Lig', acik: false }])
    expect(none.code).toBe(2)
    expect(none.text).toContain('Açık ve API')
  }, 30_000)
})
