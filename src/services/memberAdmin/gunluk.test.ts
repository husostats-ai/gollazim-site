import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { archiveTarget, dayProblems, findDailyFiles, HELP, istanbulParts, runDaily, summarize } from '../../../scripts/lib/gunluk.mjs'

// npm run gunluk: dosya seçme, gün denetimi, onay ve taşıma (silme yok). Yayın adımı sahtedir: gerçek komut
// MEVCUT scripts/yayinla.mjs'i çalıştırır; burada yalnızca çağrılıp çağrılmadığı ve hangi dosyalarla çağrıldığı sınanır.

/** 2026-12-19 15:00 İstanbul */
const NOW = Date.parse('2026-12-19T12:00:00.000Z')
const TODAY = '2026-12-19'
const HOUR = 60 * 60 * 1000

const b64 = (n: number) => randomBytes(n).toString('base64')
const paketText = (n = 7, publishedAt = '2026-12-19T06:55:00.000Z') =>
  JSON.stringify({
    format: 'gollazim-uye-paket',
    v: 1,
    n,
    publishedAt,
    kdf: { name: 'PBKDF2-SHA256', iterations: 600_000 },
    siteSalt: b64(16),
    publishNonce: b64(16),
    nonce: b64(12),
    slots: [b64(56), b64(56)],
    ciphertext: b64(400),
  })
const acikText = (day = TODAY) =>
  JSON.stringify({ acikVersion: 1, day, items: [{ league: 'L', home: 'A', away: 'B', time: '20:00', category: 'İY 0.5 ÜST', percent: 90, stars: 3 }] })
const uyariText = (day = TODAY) =>
  JSON.stringify({
    uyariVersion: 1,
    day,
    generatedAt: '2026-12-19T06:55:50.729Z',
    esik: 80,
    minMac: 10,
    items: [
      { league: 'L', home: 'A', away: 'B', time: '20:00', iyListe: true, lines: [] },
      { league: 'L', home: 'C', away: 'D', time: '21:00', iyListe: false, lines: [{ category: '2Y 0.5 ÜST', hit: 22, n: 24, percent: 91.7 }] },
    ],
  })

let dir: string
const put = (name: string, text: string, ageMs = HOUR) => {
  const p = join(dir, name)
  writeFileSync(p, text)
  const t = (NOW - ageMs) / 1000
  utimesSync(p, t, t)
  return p
}
const putAll = (opts: { acikDay?: string; uyariDay?: string; age?: number } = {}) => {
  put('paket.json', paketText(), opts.age)
  put('acik.json', acikText(opts.acikDay), opts.age)
  put('uyari-ham.json', uyariText(opts.uyariDay), opts.age)
}
const quiet = () => {}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gunluk-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('dosya seçme', () => {
  it('tarayıcı ekli adlar tolere edilir; birden çok adayda en yeni seçilir, diğerleri listelenir', () => {
    put('paket.json', paketText(5), 3 * HOUR)
    put('paket (1).json', paketText(6), 2 * HOUR)
    put('paket(2).json', paketText(7), HOUR)
    put('acik (3).json', acikText(), HOUR)
    put('uyari-ham (1).json', uyariText(), HOUR)
    put('baska.json', '{}', HOUR)
    put('paketler.json', '{}', HOUR)
    const f = findDailyFiles(dir, NOW)
    expect(f.paket.chosen?.name).toBe('paket(2).json')
    expect(f.paket.others.map((o) => o.name)).toEqual(['paket (1).json', 'paket.json'])
    expect(f.acik.chosen?.name).toBe('acik (3).json')
    expect(f.uyari.chosen?.name).toBe('uyari-ham (1).json')
  })

  it('12 saatten eski dosya seçilmez', () => {
    put('paket.json', paketText(), 13 * HOUR)
    put('acik.json', acikText(), 11 * HOUR)
    const f = findDailyFiles(dir, NOW)
    expect(f.paket.chosen).toBeNull()
    expect(f.acik.chosen?.name).toBe('acik.json')
    expect(f.uyari.chosen).toBeNull()
  })

  it('özet: gün, kalem sayısı, uyarı dosyasında maç sayısı', () => {
    putAll()
    const rows = summarize(findDailyFiles(dir, NOW))
    expect(rows.map((r) => [r.kind, r.file, r.day, r.items, r.matches])).toEqual([
      ['paket', 'paket.json', TODAY, '2 yuva (yayın no 7)', null],
      ['acik', 'acik.json', TODAY, '1 maç', null],
      ['uyari', 'uyari-ham.json', TODAY, '1 lig satırı', 2],
    ])
    expect(rows.every((r) => r.problems.length === 0)).toBe(true)
    expect(rows[0].changed).toBe('2026-12-19 14:00')
  })
})

describe('gün denetimi', () => {
  it('acik ve uyari günü bugün değilse yayınlamadan durur ve hangi dosyanın hangi gün olduğunu yazar', async () => {
    putAll({ acikDay: '2026-12-18', uyariDay: '2026-12-17' })
    const publish = vi.fn(async () => ({ ok: true }))
    const lines: string[] = []
    const r = await runDaily({ dir, now: NOW, yes: true, ask: async () => 'e', publish, log: (l) => lines.push(l) })
    expect(r.status).toBe('stopped')
    expect(r.problems).toEqual(['acik.json: gün 2026-12-18, bugün 2026-12-19', 'uyari-ham.json: gün 2026-12-17, bugün 2026-12-19'])
    expect(publish).not.toHaveBeenCalled()
    expect(lines.join('\n')).toContain('Yayınlanmadı; dosyalara dokunulmadı')
    expect(readdirSync(dir).sort()).toEqual(['acik.json', 'paket.json', 'uyari-ham.json'])
  })

  it('eksik dosya ya da geçersiz içerik de durdurur', async () => {
    put('paket.json', paketText())
    put('acik.json', '{"acikVersion":1}')
    const publish = vi.fn(async () => ({ ok: true }))
    const r = await runDaily({ dir, now: NOW, yes: true, ask: async () => 'e', publish, log: quiet })
    expect(r.status).toBe('stopped')
    expect(r.problems?.some((p) => p.includes('uyari-ham.json: son 12 saatte bulunamadı'))).toBe(true)
    expect(r.problems?.some((p) => p.startsWith('acik.json:'))).toBe(true)
    expect(publish).not.toHaveBeenCalled()
  })

  it('İstanbul günü: UTC gece yarısından önce de İstanbul tarihi kullanılır', () => {
    expect(istanbulParts(new Date('2026-12-19T22:30:00.000Z'))).toEqual({ day: '2026-12-20', time: '01:30:00' })
    expect(dayProblems([{ kind: 'acik', label: 'acik.json', file: 'acik.json', day: '2026-12-20', problems: [] }], '2026-12-20')).toEqual([])
  })
})

describe('onay akışı', () => {
  it('"e" dışındaki yanıt (boş dahil) iptal eder; dosyalara dokunulmaz', async () => {
    for (const answer of ['', 'h', 'hayır', 'x']) {
      putAll()
      const publish = vi.fn(async () => ({ ok: true }))
      const ask = vi.fn(async () => answer)
      const r = await runDaily({ dir, now: NOW, ask, publish, log: quiet })
      expect(r.status).toBe('cancelled')
      expect(ask).toHaveBeenCalledWith('\nYayınlansın mı? (e/H) ')
      expect(publish).not.toHaveBeenCalled()
      expect(existsSync(join(dir, 'paket.json'))).toBe(true)
    }
  })

  it('"e" / "E" / "evet" yayınlar; --evet sorusuz geçer; yayın üç dosyayla, paket–acik–uyari sırasıyla çağrılır', async () => {
    for (const [answer, yes] of [['e', false], ['E', false], ['evet', false], ['', true]] as const) {
      rmSync(join(dir, 'yayinlandi'), { recursive: true, force: true })
      putAll()
      const publish = vi.fn(async (_paths: string[]) => ({ ok: true }))
      const ask = vi.fn(async () => answer)
      const r = await runDaily({ dir, now: NOW, yes, ask, publish, log: quiet })
      expect(r.status).toBe('published')
      expect(ask).toHaveBeenCalledTimes(yes ? 0 : 1)
      expect(publish).toHaveBeenCalledWith([join(dir, 'paket.json'), join(dir, 'acik.json'), join(dir, 'uyari-ham.json')])
    }
  })
})

describe('eski günün paketi', () => {
  const OLD = '2026-12-18T06:55:00.000Z'
  const putOld = () => {
    putAll()
    put('paket.json', paketText(6, OLD))
  }

  it('uyarır ve --evet verilse bile onay sorar; onaysız yayınlamaz, dosyalara dokunmaz', async () => {
    for (const yes of [true, false]) {
      putOld()
      const publish = vi.fn(async () => ({ ok: true }))
      const ask = vi.fn(async () => '')
      const lines: string[] = []
      const r = await runDaily({ dir, now: NOW, yes, ask, publish, log: (l) => lines.push(l) })
      expect(r.status).toBe('cancelled')
      expect(ask).toHaveBeenCalledTimes(1)
      expect(ask).toHaveBeenCalledWith('\nBu paket YİNE DE yayınlansın mı? (e/H) ')
      expect(lines.join('\n')).toContain('paket.json: paket 2026-12-18 gününde hazırlanmış, bugün 2026-12-19')
      expect(publish).not.toHaveBeenCalled()
      expect(readdirSync(dir).sort()).toEqual(['acik.json', 'paket.json', 'uyari-ham.json'])
    }
  })

  it('"e" ile yayınlar; gün İstanbul saatine göredir', async () => {
    putOld()
    const publish = vi.fn(async () => ({ ok: true }))
    expect((await runDaily({ dir, now: NOW, yes: true, ask: async () => 'e', publish, log: quiet })).status).toBe('published')
    expect(publish).toHaveBeenCalledTimes(1)
    // 18 Aralık 22:30 UTC = 19 Aralık 01:30 İstanbul: bugünün paketi
    putAll()
    put('paket.json', paketText(7, '2026-12-18T22:30:00.000Z'))
    const ask = vi.fn(async () => '')
    expect((await runDaily({ dir, now: NOW, yes: true, ask, publish, log: quiet })).status).toBe('published')
    expect(ask).not.toHaveBeenCalled()
  })
})

describe('taşıma (silme yok)', () => {
  it('başarılı yayından sonra üç dosya yayinlandi/GÜN/ klasörüne taşınır; içerik aynı kalır', async () => {
    putAll()
    const before = readFileSync(join(dir, 'uyari-ham.json'), 'utf8')
    const r = await runDaily({ dir, now: NOW, yes: true, ask: async () => '', publish: async () => ({ ok: true }), log: quiet })
    const archive = join(dir, 'yayinlandi', TODAY)
    expect(r.moved?.map(([, to]) => to)).toEqual([join(archive, 'paket.json'), join(archive, 'acik.json'), join(archive, 'uyari-ham.json')])
    expect(readdirSync(archive).sort()).toEqual(['acik.json', 'paket.json', 'uyari-ham.json'])
    expect(readFileSync(join(archive, 'uyari-ham.json'), 'utf8')).toBe(before)
    expect(readdirSync(dir)).toEqual(['yayinlandi'])
  })

  it('aynı gün ikinci yayın: adlara saat eklenir, önceki arşiv korunur', async () => {
    putAll()
    await runDaily({ dir, now: NOW, yes: true, ask: async () => '', publish: async () => ({ ok: true }), log: quiet })
    putAll()
    await runDaily({ dir, now: NOW, yes: true, ask: async () => '', publish: async () => ({ ok: true }), log: quiet })
    expect(readdirSync(join(dir, 'yayinlandi', TODAY)).sort()).toEqual(['acik-1500.json', 'acik.json', 'paket-1500.json', 'paket.json', 'uyari-ham-1500.json', 'uyari-ham.json'])
    // Üçüncü kez aynı dakikada: saniye eklenir
    const archive = join(dir, 'yayinlandi', TODAY)
    expect(archiveTarget(archive, 'paket.json', NOW)).toBe(join(archive, 'paket-150000.json'))
  })

  it('ekli adlı dosya da kendi adıyla taşınır', async () => {
    put('paket (2).json', paketText())
    put('acik.json', acikText())
    put('uyari-ham (1).json', uyariText())
    const r = await runDaily({ dir, now: NOW, yes: true, ask: async () => '', publish: async () => ({ ok: true }), log: quiet })
    expect(r.status).toBe('published')
    expect(readdirSync(join(dir, 'yayinlandi', TODAY)).sort()).toEqual(['acik.json', 'paket (2).json', 'uyari-ham (1).json'])
  })

  it('başarısız yayında dosyalara dokunulmaz ve hata yazılır', async () => {
    putAll()
    const lines: string[] = []
    const r = await runDaily({ dir, now: NOW, yes: true, ask: async () => '', publish: async () => ({ ok: false, error: 'Yayın komutu 1 ile bitti.' }), log: (l) => lines.push(l) })
    expect(r.status).toBe('failed')
    expect(readdirSync(dir).sort()).toEqual(['acik.json', 'paket.json', 'uyari-ham.json'])
    expect(lines.join('\n')).toContain('Yayın başarısız; dosyalara dokunulmadı. Yayın komutu 1 ile bitti.')
  })

  it('arşiv klasörü önceden varsa da çalışır; arşivdeki eski dosyalar aday sayılmaz', async () => {
    mkdirSync(join(dir, 'yayinlandi', '2026-12-18'), { recursive: true })
    writeFileSync(join(dir, 'yayinlandi', '2026-12-18', 'paket.json'), paketText())
    putAll()
    const f = findDailyFiles(dir, NOW)
    expect(f.paket.others).toEqual([])
  })
})

describe('yardım', () => {
  it('günlük akış üç adımda yazılı', () => {
    const steps = HELP.split('\n').filter((l) => /^\s+\d\)/.test(l))
    expect(steps).toHaveLength(3)
    expect(HELP).toContain('Günlük dosyaları indir')
    expect(HELP).toContain('npm run gunluk')
    expect(HELP).toContain('yayinlandi')
  })
})
