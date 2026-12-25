import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HELP, listPublications, runRollback } from '../../../scripts/lib/geri-al.mjs'

// npm run geri-al: arşivden seçim, gösterme ve onay. Yayın adımı sahtedir; hiçbir şey gönderilmez.

const NOW = Date.parse('2026-12-19T12:00:00.000Z')
const b64 = (n: number) => randomBytes(n).toString('base64')
const paket = (n: number, publishedAt: string) =>
  JSON.stringify({ format: 'gollazim-uye-paket', v: 1, n, publishedAt, kdf: { name: 'PBKDF2-SHA256', iterations: 600_000 }, siteSalt: b64(16), publishNonce: b64(16), nonce: b64(12), slots: [b64(56), b64(56)], ciphertext: b64(400) })
const acik = (day: string) => JSON.stringify({ acikVersion: 1, day, items: [] })
const uyari = (day: string, generatedAt: string) => JSON.stringify({ uyariVersion: 1, day, generatedAt, esik: 80, minMac: 10, items: [{ league: 'L', home: 'A', away: 'B', time: '20:00', iyListe: true, lines: [] }] })

let dir: string
const put = (day: string, name: string, text: string, at: string) => {
  mkdirSync(join(dir, 'yayinlandi', day), { recursive: true })
  const p = join(dir, 'yayinlandi', day, name)
  writeFileSync(p, text)
  utimesSync(p, new Date(at), new Date(at))
}
/** Bir yayının üç dosyası; suffix: aynı günün sonraki yayını ("-1500") */
const publication = (day: string, n: number, time: string, suffix = '') => {
  const at = `${day}T${time}:00.000Z`
  put(day, `paket${suffix}.json`, paket(n, at), at)
  put(day, `acik${suffix}.json`, acik(day), at)
  put(day, `uyari-ham${suffix}.json`, uyari(day, at), at)
}
const pathsOf = (day: string, suffix = '') => ['paket', 'acik', 'uyari-ham'].map((k) => join(dir, 'yayinlandi', day, `${k}${suffix}.json`))
const run = async (answer: string, options: { date?: string; showOnly?: boolean; ok?: boolean } = {}) => {
  const lines: string[] = []
  const ask = vi.fn(async (_q: string) => {
    lines.push('<soru>')
    return answer
  })
  const publish = vi.fn(async (_paths: string[], _info: { oldDay: boolean }) => (options.ok === false ? { ok: false, error: 'kod 1' } : { ok: true }))
  const r = await runRollback({ dir, date: options.date, showOnly: options.showOnly, now: NOW, ask, publish, log: (l) => lines.push(l) })
  return { r, ask, publish, text: lines.join('\n') }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'geri-al-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('seçim', () => {
  it('varsayılan: en son yayından bir önceki; aynı gündeki yayınlar zamana göre eşlenir', async () => {
    publication('2026-12-17', 5, '06:00')
    publication('2026-12-18', 6, '06:00')
    publication('2026-12-18', 7, '12:00', '-1500')
    expect(listPublications(dir).map((p) => [p.day, p.paket?.n, p.uyari?.name])).toEqual([['2026-12-18', 7, 'uyari-ham-1500.json'], ['2026-12-18', 6, 'uyari-ham.json'], ['2026-12-17', 5, 'uyari-ham.json']])
    const { publish } = await run('e')
    expect(publish).toHaveBeenCalledWith(pathsOf('2026-12-18'), { oldDay: true })
  })

  it('--tarih o günün son yayınını seçer; olmayan gün durdurur ve günleri yazar', async () => {
    publication('2026-12-18', 6, '06:00')
    publication('2026-12-18', 7, '12:00', '-1500')
    publication('2026-12-19', 8, '06:00')
    expect((await run('e', { date: '2026-12-18' })).publish).toHaveBeenCalledWith(pathsOf('2026-12-18', '-1500'), { oldDay: true })
    expect((await run('e', { date: '2026-12-19' })).publish).toHaveBeenCalledWith(pathsOf('2026-12-19'), { oldDay: false })
    const missing = await run('e', { date: '2026-12-01' })
    expect(missing.r.status).toBe('stopped')
    expect(missing.text).toContain('Arşivdeki günler: 2026-12-19, 2026-12-18')
    expect(missing.publish).not.toHaveBeenCalled()
  })

  it('arşiv yoksa, tek yayın varsa, dosyalar eksik ya da bozuksa yayınlamadan durur', async () => {
    const stops = async (part: string, date?: string) => {
      const { r, ask, publish, text } = await run('e', { date })
      expect(r.status).toBe('stopped')
      expect(text).toContain(part)
      expect(ask).not.toHaveBeenCalled()
      expect(publish).not.toHaveBeenCalled()
    }
    await stops('Arşivde yayın yok')
    publication('2026-12-18', 7, '06:00')
    await stops('tek yayın var')
    put('2026-12-17', 'paket.json', '{"app":"gollazim"}', '2026-12-17T06:00:00.000Z')
    await stops('dosya sayıları farklı (1 / 0 / 0)')
    put('2026-12-17', 'acik.json', acik('2026-12-17'), '2026-12-17T06:00:00.000Z')
    put('2026-12-17', 'uyari-ham.json', uyari('2026-12-17', '2026-12-17T06:00:00.000Z'), '2026-12-17T06:00:00.000Z')
    await stops('HAM VERİ')
    put('2026-12-19', 'paket.json', paket(9, '2026-12-19T06:00:00.000Z'), '2026-12-19T06:00:00.000Z')
    await stops('Günü --tarih ile seçin')
  })
})

describe('onay', () => {
  beforeEach(() => {
    publication('2026-12-18', 6, '06:00')
    publication('2026-12-19', 7, '06:00')
  })

  it('ne yapılacağı sorudan önce yazılır; "e" dışındaki yanıt hiçbir şey yayınlamaz', async () => {
    for (const answer of ['', 'h', 'x']) {
      const { r, publish, text } = await run(answer)
      expect(r.status).toBe('cancelled')
      expect(publish).not.toHaveBeenCalled()
      const before = text.split('<soru>')[0]
      for (const part of ['yayın no 7', 'yayın no 6', ...pathsOf('2026-12-18'), 'Üye erişimi', 'Uyarı dosyası 2026-12-18 gününe ait']) expect(before).toContain(part)
    }
  })

  it('--goster sormaz ve yayınlamaz', async () => {
    const { r, ask, publish } = await run('e', { showOnly: true })
    expect(r.status).toBe('shown')
    expect(ask).not.toHaveBeenCalled()
    expect(publish).not.toHaveBeenCalled()
  })

  it('yayından sonra ve hatada arşiv olduğu gibi kalır', async () => {
    const before = readFileSync(pathsOf('2026-12-18')[0], 'utf8')
    expect((await run('e')).r.status).toBe('published')
    expect((await run('e', { ok: false })).r.status).toBe('failed')
    expect(readFileSync(pathsOf('2026-12-18')[0], 'utf8')).toBe(before)
    expect(readdirSync(join(dir, 'yayinlandi', '2026-12-18')).sort()).toEqual(['acik.json', 'paket.json', 'uyari-ham.json'])
  })

  it('sorusuz seçenek yoktur', () => expect(HELP).not.toContain('--evet'))
})
