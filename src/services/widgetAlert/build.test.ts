import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkUyariText } from '../../../scripts/lib/uyari-denetim.mjs'
import { appendUyariKayit, uyariKayitRows } from '../../../scripts/lib/uyari-kayit.mjs'
import { decryptUyari, encryptUyari } from '../../../scripts/lib/uyari-sifre.mjs'
import { defaultThresholds, MAX_MATCHES_PER_CATEGORY, type CategoryId } from '../../config/categories'
import { WIDGET_ALERT } from '../../config/widgetAlert'
import type { Match, Pick, PickOutcome } from '../../types'
import { analyzeDay } from '../analysis/engine'
import { makeMatch } from '../analysis/testUtils'
import { alertFileText, buildAlertFile, passesThreshold, type AlertInput } from './build'
import { TEST_VECTOR } from './testVector'

const DAY = '2026-12-19'
/** 09:00 İstanbul */
const NOW = '2026-12-19T06:00:00.000Z'
let n = 0

/** Geçmiş günde, verilen ligde ayrı maçlarda liste kayıtları */
const history = (league: string, won: number, lost: number, categoryId: CategoryId, extra: PickOutcome[] = []) => {
  const matches: Match[] = []
  const picks: Pick[] = []
  const outcomes: PickOutcome[] = [...Array.from({ length: won }, () => 'won' as const), ...Array.from({ length: lost }, () => 'lost' as const), ...extra]
  for (const outcome of outcomes) {
    const id = `gecmis${++n}`
    matches.push(makeMatch({}, { id, date: '2026-11-20', league }))
    picks.push({ id: `${id}|${categoryId}`, matchId: id, categoryId, date: '2026-11-20', percent: 80, threshold: 75, outcome, frozenAt: '' })
  }
  return { matches, picks }
}

/** Bugünün maçı; stats ile hangi listeye gireceği belirlenir (ht05Pct: İY listesi, over25Pct: 2.5 ÜST listesi) */
const today = (league: string, stats: Record<string, number>, time = '20:00', home = `Ev${++n}`) => makeMatch(stats, { id: `bugun${n}|${home}`, date: DAY, time, league, home, away: `Dep${n}` })

const input = (dayMatches: Match[], hist: { matches: Match[]; picks: Pick[] }[] = []): AlertInput => ({
  day: DAY,
  now: NOW,
  dayMatches,
  picks: hist.flatMap((h) => h.picks),
  matches: hist.flatMap((h) => h.matches),
  thresholds: defaultThresholds(),
})

describe('uyarı dosyası: lig satırı eşiği', () => {
  const cases: [string, number, number, boolean][] = [
    ['8/10 girer (tam %80, n = 10)', 8, 2, true],
    ['7/10 girmez', 7, 3, false],
    ['9/12 girmez (%75)', 9, 3, false],
    ['9/9 girmez (n = 9)', 9, 0, false],
    ['22/24 girer (%91,7)', 22, 2, true],
  ]
  for (const [name, won, lost, enters] of cases) {
    it(name, () => {
      expect(passesThreshold({ won, decided: won + lost })).toBe(enters)
      const league = `Lig ${name}`
      const file = buildAlertFile(input([today(league, { over25Pct: 90 })], [history(league, won, lost, 'over25')]))
      expect(file.items.length).toBe(enters ? 1 : 0)
      if (enters) expect(file.items[0].lines).toEqual([{ category: '2.5 ÜST', hit: won, n: won + lost, percent: Math.round((won / (won + lost)) * 1000) / 10 }])
    })
  }

  it('ayarlar tek yerde ve istenen değerlerde', () => {
    expect(WIDGET_ALERT).toEqual({ ESIK_YUZDE: 80, MIN_MAC: 10, DAKIKA_ONCE: 15, KATEGORILER: ['ht05', 'sh05', 'btts', 'over25'], IY_LISTE_MAX: 15, GUNLUK_SINIR: null })
    expect(WIDGET_ALERT.IY_LISTE_MAX).toBe(MAX_MATCHES_PER_CATEGORY)
  })

  it('Değerlendirilemedi (void) ve sonucu girilmemiş kayıtlar sayılmaz: 7 tuttu + 3 tutmadı + 5 void → 7/10 girmez', () => {
    const league = 'Lig void'
    const file = buildAlertFile(input([today(league, { over25Pct: 90 })], [history(league, 7, 3, 'over25', ['void', 'void', 'void', 'void', 'void', 'pending'])]))
    expect(file.items).toEqual([])
  })

  it('Değerlendirilemedi n\'yi büyütmez: 8 tuttu + 1 tutmadı + 3 void → n = 9 girmez', () => {
    const league = 'Lig void2'
    const file = buildAlertFile(input([today(league, { over25Pct: 90 })], [history(league, 8, 1, 'over25', ['void', 'void', 'void'])]))
    expect(file.items).toEqual([])
  })

  it('yalnızca seçili kategoriler: 3.5 ÜST %100 olsa da satır yazılmaz', () => {
    const league = 'Lig kapsam'
    const file = buildAlertFile(input([today(league, { over25Pct: 90 })], [history(league, 12, 0, 'over35')]))
    expect(file.items).toEqual([])
  })

  it('günün listesinde olmayan maça lig satırı yazılmaz', () => {
    const league = 'Lig listesiz'
    const file = buildAlertFile(input([today(league, { over25Pct: 10 })], [history(league, 12, 0, 'over25')]))
    expect(file.items).toEqual([])
  })
})

describe('uyarı dosyası: zaman', () => {
  it('başlamış maç girmez, saati olmayan maç girmez', () => {
    const league = 'Lig zaman'
    const started = today(league, { ht05Pct: 95 }, '08:30')
    const atKickoff = today(league, { ht05Pct: 95 }, '09:00')
    const noTime = makeMatch({ ht05Pct: 95 }, { id: 'saatsiz', date: DAY, time: undefined, league })
    const later = today(league, { ht05Pct: 95 }, '09:01')
    const file = buildAlertFile(input([started, atKickoff, noTime, later]))
    expect(file.items.map((i) => i.time)).toEqual(['09:01'])
  })

  it('başka günün maçı girmez; day ve time acik.json biçiminde', () => {
    const other = makeMatch({ ht05Pct: 95 }, { id: 'dun', date: '2026-12-18', time: '20:00', league: 'L' })
    const file = buildAlertFile(input([other, today('L', { ht05Pct: 95 }, '21:15')]))
    expect(file.day).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(file.items.map((i) => i.time)).toEqual(['21:15'])
  })
})

describe('uyarı dosyası: İY listesi', () => {
  it('İY 0.5 ÜST listesindeki maçlar (oran şartı yok), en fazla 15, admin listesiyle aynı maçlar', () => {
    const matches = Array.from({ length: 18 }, (_, i) => today('Lig iy', { ht05Pct: 81 + i }, `2${i % 4}:00`))
    const file = buildAlertFile(input(matches))
    expect(file.items).toHaveLength(15)
    expect(file.items.every((i) => i.iyListe && i.lines.length === 0)).toBe(true)
    const adminList = analyzeDay(matches, defaultThresholds()).ht05.predictions.map((p) => p.match.home).sort()
    expect(file.items.map((i) => i.home).sort()).toEqual(adminList)
    // En düşük yüzdeli 3 maç dışarıda kalır
    expect(file.items.map((i) => i.home)).not.toContain(matches[0].home)
  })

  it('eşiğin altındaki maç İY listesinde değildir', () => {
    const file = buildAlertFile(input([today('Lig iy2', { ht05Pct: 50 })]))
    expect(file.items).toEqual([])
  })
})

describe('uyarı dosyası: birleştirme', () => {
  it('birden çok kategori ve İY listesi tek öğede; satırlar ayar sırasıyla', () => {
    const league = 'Lig birlesik'
    const hist = [history(league, 22, 2, 'sh05'), history(league, 9, 1, 'over25'), history(league, 10, 0, 'ht05'), history(league, 5, 5, 'btts')]
    const file = buildAlertFile(input([today(league, { ht05Pct: 95, over25Pct: 90, sh05Pct: 90 }, '19:00', 'Birlesik')], hist))
    expect(file.items).toHaveLength(1)
    expect(file.items[0]).toMatchObject({ home: 'Birlesik', iyListe: true, league })
    expect(file.items[0].lines).toEqual([
      { category: 'İY 0.5 ÜST', hit: 10, n: 10, percent: 100 },
      { category: '2Y 0.5 ÜST', hit: 22, n: 24, percent: 91.7 },
      { category: '2.5 ÜST', hit: 9, n: 10, percent: 90 },
    ])
  })

  it('iyListe=false + lig satırı, iyListe=true + satırsız ayrı öğeler; saat sırasıyla', () => {
    const league = 'Lig karisik'
    const hist = [history(league, 10, 0, 'over25')]
    const onlyB = today(league, { over25Pct: 90 }, '18:00', 'SadeceB')
    const onlyA = today('Kayitsiz lig', { ht05Pct: 95 }, '17:00', 'SadeceA')
    const file = buildAlertFile(input([onlyB, onlyA], hist))
    expect(file.items.map((i) => [i.home, i.iyListe, i.lines.length])).toEqual([
      ['SadeceA', true, 0],
      ['SadeceB', false, 1],
    ])
  })
})

describe('uyarı dosyası: lig satırı yalnızca maç o kategorinin listesindeyse (19 Aralık düzeltmesi)', () => {
  it('kategoride listeli ama oran %79 (79/100) → satır yok, öğe yok', () => {
    const league = 'Lig k79'
    const file = buildAlertFile(input([today(league, { over25Pct: 90 })], [history(league, 79, 21, 'over25')]))
    expect(file.items).toEqual([])
  })

  it('kategoride listeli, tam sınır 8/10 (%80, n = 10) → satır var; 9/9 (n = 9) → yok', () => {
    const a = 'Lig k80'
    const b = 'Lig k9'
    const file = buildAlertFile(input([today(a, { over25Pct: 90 }, '20:00', 'Sinir'), today(b, { over25Pct: 90 }, '20:00', 'Az')], [history(a, 8, 2, 'over25'), history(b, 9, 0, 'over25')]))
    expect(file.items.map((i) => [i.home, i.lines])).toEqual([['Sinir', [{ category: '2.5 ÜST', hit: 8, n: 10, percent: 80 }]]])
  })

  it('başka kategoride listeli, bu kategoride değil ama lig oranı yüksek → satır yok (Karlsruher–Dresden durumu)', () => {
    const league = 'Lig baska'
    // KG VAR listesinde; 2Y 0.5 ÜST listesinde değil; ligin 2Y geçmişi 20/20
    const file = buildAlertFile(input([today(league, { bttsPct: 95, sh05Pct: 10 })], [history(league, 20, 0, 'sh05')]))
    expect(file.items).toEqual([])
  })

  it('kategoride listeli ve oran yüksek → satır var', () => {
    const league = 'Lig evet'
    const file = buildAlertFile(input([today(league, { sh05Pct: 90 }, '20:00', 'Evet')], [history(league, 20, 2, 'sh05')]))
    expect(file.items).toEqual([expect.objectContaining({ home: 'Evet', iyListe: false, lines: [{ category: '2Y 0.5 ÜST', hit: 20, n: 22, percent: 90.9 }] })])
  })

  it('yalnızca İY listesi: lig oranı yüksek kategoride listelenmese de öğe satırsız girer', () => {
    const league = 'Lig iy tek'
    const file = buildAlertFile(input([today(league, { ht05Pct: 95, over25Pct: 10 }, '20:00', 'IyTek')], [history(league, 12, 0, 'over25')]))
    expect(file.items.map((i) => [i.home, i.iyListe, i.lines])).toEqual([['IyTek', true, []]])
  })

  it('İY listesi + İY 0.5 ÜST lig satırı (aynı listede), listelenmeyen 2Y satırı yazılmaz', () => {
    const league = 'Lig iy satir'
    const file = buildAlertFile(input([today(league, { ht05Pct: 95, sh05Pct: 10 }, '20:00', 'IySatir')], [history(league, 18, 2, 'ht05'), history(league, 20, 0, 'sh05')]))
    expect(file.items.map((i) => [i.home, i.iyListe, i.lines])).toEqual([['IySatir', true, [{ category: 'İY 0.5 ÜST', hit: 18, n: 20, percent: 90 }]]])
  })
})

describe('uyarı dosyası: metin ve denetim', () => {
  const league = 'Lig metin'
  const file = buildAlertFile(input([today(league, { ht05Pct: 95, over25Pct: 90 }, '20:00', 'Metin')], [history(league, 8, 2, 'over25')]))
  const text = alertFileText(file)

  it('yalnızca izinli alanlar; yayın denetiminden geçer', () => {
    const parsed = JSON.parse(text)
    expect(Object.keys(parsed)).toEqual(['uyariVersion', 'day', 'generatedAt', 'esik', 'minMac', 'items'])
    expect(Object.keys(parsed.items[0])).toEqual(['league', 'home', 'away', 'time', 'iyListe', 'lines'])
    expect(parsed).toMatchObject({ uyariVersion: 1, day: DAY, generatedAt: NOW, esik: 80, minMac: 10 })
    const checked = checkUyariText(text)
    expect(checked.problems).toEqual([])
    expect(checked).toMatchObject({ ok: true, items: 1, lines: 1, day: DAY })
  })

  it('denetim: fazladan alan, eşik altı satır ve boş öğe reddedilir', () => {
    const base = JSON.parse(text)
    const extra = { ...base, items: [{ ...base.items[0], id: 'x' }] }
    expect(checkUyariText(JSON.stringify(extra)).ok).toBe(false)
    const low = { ...base, items: [{ ...base.items[0], lines: [{ category: 'KG VAR', hit: 7, n: 10, percent: 70 }] }] }
    expect(checkUyariText(JSON.stringify(low)).problems.join()).toMatch(/eşiğin altında/)
    const empty = { ...base, items: [{ ...base.items[0], iyListe: false, lines: [] }] }
    expect(checkUyariText(JSON.stringify(empty)).ok).toBe(false)
    expect(checkUyariText(JSON.stringify({ ...base, stats: {} })).ok).toBe(false)
  })

  it('dosyada maç kimliği ya da istatistik yok', () => {
    expect(text).not.toMatch(/bugun|Pct|"id"/)
  })
})

describe('uyari.bin şifreleme', () => {
  const key = Buffer.from(TEST_VECTOR.keyHex, 'hex')
  const iv = Buffer.from(TEST_VECTOR.ivHex, 'hex')

  it('sabit test vektörü: aynı anahtar ve IV ile birebir aynı çıktı', () => {
    expect(encryptUyari(Buffer.from(TEST_VECTOR.plaintext, 'utf8'), key, iv).toString('base64')).toBe(TEST_VECTOR.binBase64)
  })

  it('test vektörü çözülür; biçim 1 + 12 + veri + 16', () => {
    const bin = Buffer.from(TEST_VECTOR.binBase64, 'base64')
    expect(bin[0]).toBe(1)
    expect(bin.length).toBe(1 + 12 + Buffer.byteLength(TEST_VECTOR.plaintext) + 16)
    expect(decryptUyari(bin, key).toString('utf8')).toBe(TEST_VECTOR.plaintext)
  })

  it('gidiş-dönüş: rastgele IV her seferinde farklı, ikisi de çözülür', () => {
    const text = alertFileText(buildAlertFile(input([today('Lig sifre', { ht05Pct: 95 })])))
    const plain = Buffer.from(text, 'utf8')
    const a = encryptUyari(plain, key)
    const b = encryptUyari(plain, key)
    expect(a.equals(b)).toBe(false)
    expect(decryptUyari(a, key).toString('utf8')).toBe(text)
    expect(decryptUyari(b, key).toString('utf8')).toBe(text)
  })

  it('bozuk veri, yanlış anahtar ve yanlış sürüm reddedilir', () => {
    const bin = Buffer.from(TEST_VECTOR.binBase64, 'base64')
    const flipped = Buffer.from(bin)
    flipped[20] ^= 1
    expect(() => decryptUyari(flipped, key)).toThrow()
    const other = Buffer.from(key)
    other[0] ^= 1
    expect(() => decryptUyari(bin, other)).toThrow()
    const version = Buffer.from(bin)
    version[0] = 2
    expect(() => decryptUyari(version, key)).toThrow(/sürüm/)
  })
})

describe('yerel uyarı kaydı', () => {
  it('her lig satırı ayrı; satırsız İY öğesi kategori null; dosyanın sonuna eklenir', () => {
    const file = {
      day: DAY,
      items: [
        { league: 'L', home: 'A', away: 'B', time: '20:00', iyListe: true, lines: [] },
        { league: 'L', home: 'C', away: 'D', time: '21:00', iyListe: false, lines: [{ category: 'KG VAR', hit: 8, n: 10, percent: 80 }, { category: '2.5 ÜST', hit: 9, n: 10, percent: 90 }] },
      ],
    }
    const rows = uyariKayitRows(file, NOW)
    expect(rows).toHaveLength(3)
    expect(rows[0]).toMatchObject({ day: DAY, match: `${DAY}|L|A|B`, iyListe: true, category: null, hit: null })
    expect(rows[2]).toMatchObject({ match: `${DAY}|L|C|D`, iyListe: false, category: '2.5 ÜST', hit: 9, n: 10, percent: 90, publishedAt: NOW })
    const dir = mkdtempSync(join(tmpdir(), 'uyari-kayit-'))
    try {
      const path = join(dir, 'k.jsonl')
      expect(appendUyariKayit(file, NOW, path)).toBe(3)
      expect(appendUyariKayit(file, NOW, path)).toBe(3)
      expect(readFileSync(path, 'utf8').trim().split('\n')).toHaveLength(6)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
