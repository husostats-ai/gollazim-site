import { describe, expect, it } from 'vitest'
import { AI_PERCENT100_HIT_RATE, AI_PROVIDERS, providerInstruction } from '../../config/ai'
import { defaultThresholds, type CategoryId } from '../../config/categories'
import type { LeagueTableRow, LeagueTableSnapshot, Match, MatchTeamExtras } from '../../types'
import { analyzeDay } from '../analysis/engine'
import { makeMatch } from '../analysis/testUtils'
import { first30Text, h2hLine, scorerShort } from '../teamData/extras'
import { teamListId, type TeamList } from '../teamLists/types'
import { collectAiMatches, withTableRows, type AiMatchItem } from './collect'
import { askedMap, numberMap, parseAiResponseDetailed } from './parser'
import { buildPrompts, DATA_END, DATA_START, matchBlock, PERCENT_RULE, TEAM_DATA_RULE, teamDataLines } from './prompt'

// AI ANALİZİ prompt'u csv-v3: "Piyasa" / "Gol modeli" yalnızca sorulan kategoriler, kartla aynı takım verisi
// satırları, "yüzde olasılık değildir" maddesi, yapay zekâya göre yönerge ve toleranslı cevap okuma.
// Uydurma değerler; gerçek maç ya da oyuncu verisi değil.

const LEAGUE = 'Testland · Deneme Ligi'
const PASTED = '2026-10-05T09:00:00.000Z'
const ROWS: LeagueTableRow[] = [
  { team: 'Kuzey Yıldızı', rank: 2, played: 5, points: 10, ppg: 2, goalsFor: 9, goalsAgainst: 5, last5: 'WWDLW', cs: 40 },
  { team: 'Güney Spor', rank: 11, played: 6, points: 6, ppg: 1, goalsFor: 6, goalsAgainst: 8, last5: 'LDDWD', cs: 17 },
]
const SNAP: LeagueTableSnapshot = { id: `${LEAGUE}|${PASTED}`, league: LEAGUE, pastedAt: PASTED, rows: ROWS, source: 'api' }
const list = (type: 'over25' | 'cleanSheet', rows: [string, number, number, number][]): TeamList => ({
  id: teamListId(type, LEAGUE, PASTED),
  type,
  league: LEAGUE,
  source: 'API',
  pastedAt: PASTED,
  skipped: [],
  rows: rows.map(([team, played, hits, percent]) => ({ team, played, hits, percent })),
})
// Kalesini kapatma: ev tablodaki %40 ile aynı (5 maç) -> "Gol yemediği maç" ev için tekrar yazılmaz; deplasman farklı.
const LISTS = [
  list('over25', [['Kuzey Yıldızı', 5, 3, 60], ['Güney Spor', 6, 2, 33]]),
  list('cleanSheet', [['Kuzey Yıldızı', 5, 2, 40], ['Güney Spor', 6, 2, 33]]),
]
const EXTRAS: MatchTeamExtras = {
  at: '2026-10-05T08:00:00.000Z',
  home: {
    scorers: [{ name: 'Oyuncu A', goals: 5, apps: 5, lastMatch: '2026-10-01T18:00:00.000Z' }, { name: 'Oyuncu B', goals: 3, apps: 4, lastMatch: null }],
    first30: { scored: { goals: 4, total: 12, percent: 33 } },
    absences: [{ name: 'Oyuncu C', goals: 1, apps: 3, lastMatch: '2026-09-20T18:00:00.000Z' }],
  },
  away: { first30: { conceded: { goals: 3, total: 10, percent: 30 } } },
  h2h: { matches: 4, homeWins: 2, draws: 1, awayWins: 1, goals: 11, over25: 3, btts: 2, first: '2022-03-01T18:00:00.000Z', last: '2025-04-01T18:00:00.000Z' },
}
const ODDS = { Odds_Over25: 1.6, Odds_Under25: 2.3, Odds_BTTS_Yes: 1.7, Odds_BTTS_No: 2.1, Odds_1st_Half_Over05: 1.3, Odds_1st_Half_Under05: 3.4, Odds_Over35: 2.6, Odds_Under35: 1.5 }

const game = (stats: Record<string, number>, extras: MatchTeamExtras | null = EXTRAS): Match =>
  makeMatch(
    { homeOverallPpg: 2, awayOverallPpg: 1, homeXg: 1.6, awayXg: 1.3, avgGoals: 3, ...ODDS, ...stats },
    { id: 'v3-mac', home: 'Kuzey Yıldızı', away: 'Güney Spor', league: LEAGUE, date: '2026-10-07', time: '20:00', ...(extras ? { teamExtras: extras } : {}) },
  )
const itemOf = (match: Match, lists: TeamList[] = LISTS, snaps: LeagueTableSnapshot[] = [SNAP]): AiMatchItem =>
  withTableRows(collectAiMatches(analyzeDay([match], defaultThresholds())), [match], snaps, [], lists, [])[0]
const lineOf = (block: string, label: string): string | undefined => block.split('\n').find((l) => l.startsWith(label))

describe('csv-v3: Piyasa ve Gol modeli yalnızca "Değerlendir" kategorileri', () => {
  it('yalnızca İLK YARI 0.5 ÜST soruluyor: Gol modeli satırı yok, Piyasa yalnızca İY 0.5 ÜST', () => {
    const item = itemOf(game({ ht05Pct: 95 }))
    expect(item.evaluate).toEqual<CategoryId[]>(['ht05'])
    const block = matchBlock(item, 1)
    expect(lineOf(block, 'Gol modeli')).toBeUndefined()
    expect(lineOf(block, 'Piyasa: ')).toMatch(/^Piyasa: İLK YARI 0\.5 ÜST %\d+$/)
    // 1X2 oranları ve temel istatistik satırı kalır
    expect(lineOf(block, 'İstatistik: ')).toContain('1X2 oranları: veri yok')
    expect(lineOf(block, 'İstatistik: ')).toContain('Maç öncesi xG: ev 1,6 / deplasman 1,3')
  })

  it('2.5 ÜST ve KG VAR soruluyor: 3.5 / 4.5 Üst ve İY yazılmaz', () => {
    const item = itemOf(game({ over25Pct: 90, bttsPct: 90 }))
    expect(item.evaluate).toEqual<CategoryId[]>(['over25', 'btts'])
    const block = matchBlock(item, 1)
    expect(lineOf(block, 'Gol modeli')).toMatch(/^Gol modeli: 2\.5 Üst %\d+ ; KG Var %\d+$/)
    expect(lineOf(block, 'Piyasa: ')).toMatch(/^Piyasa: 2\.5 ÜST %\d+ ; KG VAR %\d+$/)
  })

  it('sorulan kategorinin oranı yoksa Piyasa satırı hiç yazılmaz', () => {
    const block = matchBlock(itemOf(game({ ht05Pct: 95, Odds_1st_Half_Over05: 0, Odds_1st_Half_Under05: 0 })), 1)
    expect(lineOf(block, 'Piyasa')).toBeUndefined()
  })
})

describe('csv-v3: takım verisi satırları kartla aynı değerler', () => {
  it('İLK YARI 0.5 ÜST ile 2.5 ÜST sorulan maç: bütün satırlar, sıra ve değerler', () => {
    const item = itemOf(game({ over25Pct: 90, ht05Pct: 95 }))
    expect(item.evaluate).toEqual<CategoryId[]>(['over25', 'ht05'])
    const lines = teamDataLines(item)
    expect(lines).toEqual([
      'Sezon golü (A–Y, veri 05.10.2026): ev 9–5, 5 maç (maç başı 1,80–1,00) ; deplasman 6–8, 6 maç (maç başı 1,00–1,33)',
      // ev %40 / 5 maç listedeki 2/5 (%40) ile aynı: tekrar yazılmaz
      'Gol yemediği maç (veri 05.10.2026): deplasman %17 (6 maç)',
      'Kalesini kapattığı maç (liste 05.10.2026): ev 2/5 (%40) ; deplasman 2/6 (%33)',
      '2.5 ÜST/ALT biten maç (liste 05.10.2026): ev ÜST 3 · ALT 2 / 5 (%60) ; deplasman ÜST 2 · ALT 4 / 6 (%33)',
      'İlk 30 dk gol payı (veri 05.10.2026): ev atılan %33 (4/12 gol) ; deplasman yenen %30 (3/10 gol)',
      'En çok gol atanlar (lig, veri 05.10.2026): ev Oyuncu A 5 gol (5 maç), Oyuncu B 3 gol (4 maç)',
      'H2H: Son karşılaşmalar · 2022–2025 · Kuzey Yıldızı 2 G · 1 B · Güney Spor 1 G (4 maç · ort. 2,8 gol · 2.5 ÜST 3/4 · KG VAR 2/4)',
    ])
    // Kartın yardımcılarıyla birebir aynı metin
    expect(lines.join('\n')).toContain(EXTRAS.home.scorers!.map(scorerShort).join(', '))
    expect(lines.join('\n')).toContain(first30Text(EXTRAS.home.first30!.scored)!)
    const h2h = h2hLine(item.match)!
    expect(lines).toContain(`H2H: ${h2h.head} (${h2h.detail})`)
    // Blokta: Lig tablosundan sonra, olası eksiklerden ve Değerlendir'den önce
    const block = matchBlock(item, 1).split('\n')
    const table = block.findIndex((l) => l.startsWith('Lig tablosu: '))
    expect(block.slice(table + 1, table + 1 + lines.length)).toEqual(lines)
    expect(block[table + 1 + lines.length]).toMatch(/^Olası eksikler .*: ev Kuzey Yıldızı: Oyuncu C \(son maçı 20\.09\)$/)
    expect(block.at(-1)).toBe('Değerlendir: 2.5 ÜST ; İLK YARI 0.5 ÜST')
  })

  it('ilk 30 dakika satırı yalnızca İLK YARI 0.5 ÜST sorulan maçta', () => {
    const lines = teamDataLines(itemOf(game({ over25Pct: 90 })))
    expect(lines.some((l) => l.startsWith('İlk 30 dk'))).toBe(false)
    expect(lines.some((l) => l.startsWith('2.5 ÜST/ALT biten maç'))).toBe(true)
  })

  it('veri yoksa satır yok: takım verisi, tablo ve liste olmayan maç', () => {
    const item = itemOf(game({ ht05Pct: 95 }, null), [], [])
    expect(teamDataLines(item)).toEqual([])
    const text = buildPrompts([item], 'chatgpt', 'x')[0].text
    expect(text).not.toContain(TEAM_DATA_RULE)
    expect(text).not.toMatch(/^(Sezon golü|Gol yemediği|Kalesini|2\.5 ÜST\/ALT|İlk 30|En çok|H2H|Olası eksikler)/m)
  })

  it('tablo engelliyse (doğrulanamadı) tablo kaynaklı satırlar yazılmaz; listeler ve API verisi kalır', () => {
    const lines = teamDataLines(itemOf(game({ ht05Pct: 95, homeOverallPpg: 1.2, awayOverallPpg: 2.4 })))
    expect(lines.some((l) => l.startsWith('Sezon golü') || l.startsWith('Gol yemediği'))).toBe(false)
    expect(lines.some((l) => l.startsWith('Kalesini kapattığı maç'))).toBe(true)
    expect(lines.some((l) => l.startsWith('H2H: '))).toBe(true)
  })

  it('takım verisi satırı varsa KURALLAR maddesi bir kez eklenir', () => {
    const text = buildPrompts([itemOf(game({ over25Pct: 90 }))], 'gemini', 'x')[0].text
    const rules = text.slice(text.indexOf('KURALLAR'), text.indexOf('GÖREV'))
    expect(rules.split('\n').filter((l) => l === `- ${TEAM_DATA_RULE}`)).toHaveLength(1)
  })
})

describe('csv-v3: KURALLAR ve yönerge', () => {
  const items = [itemOf(game({ over25Pct: 90, ht05Pct: 95 }))]
  const today = '21 Aralık 2026 Pazartesi'
  const texts = AI_PROVIDERS.map((p) => buildPrompts(items, p.id, '7 Ekim 2026 Çarşamba', undefined, today)[0].text)

  it('yüzde maddesi verilen metinle aynı; oran tek sabitten', () => {
    expect(AI_PERCENT100_HIT_RATE).toBe(73)
    expect(PERCENT_RULE).toBe(
      "Önerilerdeki hazır yüzde, geçmiş maç istatistiklerinden çıkarılan bir orandır, olasılık değildir. Geçmiş ölçümde yüksek yüzdeler gerçekleşme oranından belirgin yüksek kaldı (%100 gösterilenlerin yaklaşık %73'ü gerçekleşti). Kararını yüzdenin büyüklüğüne değil; Gol modeli, Piyasa, xG, ev/deplasman verileri ve örneklem büyüklüğüne dayandır. Garanti ya da kesinlik iddia etme.",
    )
    for (const text of texts) expect(text).toContain(`- ${PERCENT_RULE}\n`)
  })

  it('veri bloğu ve KURALLAR üç yapay zekâda birebir aynı; yalnızca son satırdaki yönerge farklı', () => {
    const body = (t: string) => t.slice(0, t.lastIndexOf('\n'))
    expect(new Set(texts.map(body)).size).toBe(1)
    const data = (t: string) => t.slice(t.indexOf(DATA_START), t.indexOf(DATA_END))
    expect(new Set(texts.map(data)).size).toBe(1)
    texts.forEach((t, i) => expect(t.slice(t.lastIndexOf('\n') + 1)).toBe(providerInstruction(AI_PROVIDERS[i].id, today)))
  })

  it('yönerge metinleri istenen metinle aynı, {tarih} doldurulmuş', () => {
    expect(providerInstruction('chatgpt', today)).toBe(
      'ChatGPT için yönerge: Bugünün tarihi 21 Aralık 2026 Pazartesi. Cevap vermeden önce web arama (Search) özelliğini aç. Her maç için güncel sakatlık, cezalı oyuncu, muhtemel kadro, rotasyon ve motivasyon (puan durumu, maçın önemi) bilgisini araştır. Eğitim verindeki eski sezon bilgilerini güncelmiş gibi kullanma. Bulduğun bilgiyi gerekçede kullan ve kaynağın adını gerekçenin sonuna parantez içinde yaz. Arama yapamıyorsan ya da bilgi bulamadıysan bunu "bilinmiyor" diye belirt.',
    )
    expect(providerInstruction('claude', today)).toBe(
      'Claude için yönerge: Bugünün tarihi 21 Aralık 2026 Pazartesi. Web arama ya da araştırma aracın varsa kullan; her maç için güncel sakatlık, cezalı oyuncu, muhtemel kadro, rotasyon ve motivasyon (puan durumu, maçın önemi) bilgisini araştır. Eğitim verindeki eski sezon bilgilerini güncelmiş gibi kullanma; araç yoksa güncel kadro bilgisi uydurma, "bilinmiyor" yaz. Bulduğun bilgiyi gerekçede kullan ve kaynağın adını gerekçenin sonuna parantez içinde yaz. Cevabın yalnızca #numara ile başlayan satırlardan oluşsun; giriş, açıklama, kapanış cümlesi, başlık veya kalın yazı ekleme.',
    )
    expect(providerInstruction('gemini', today)).toBe(
      'Gemini için yönerge: Bugünün tarihi 21 Aralık 2026 Pazartesi. Google Arama\'yı kullan; her maç için güncel sakatlık, cezalı oyuncu, muhtemel kadro, rotasyon ve motivasyon (puan durumu, maçın önemi) bilgisini araştır. Eğitim verindeki eski sezon bilgilerini güncelmiş gibi kullanma. Yalnızca gerçekten bulduğun kaynağın adını gerekçenin sonuna parantez içinde yaz; kaynak ya da bağlantı uydurma, bulamadıysan "bilinmiyor" yaz. Cevabın yalnızca #numara ile başlayan satırlardan oluşsun; giriş, açıklama, tablo, başlık, madde işareti veya kalın yazı ekleme.',
    )
  })

  it('cevap biçimi değişmedi', () => {
    for (const text of texts) {
      expect(text).toContain('- Her maç için tek satır yaz: #numara | KATEGORİ: KARAR ; KATEGORİ: KARAR | gerekçe | risk | SKOR: ev-deplasman')
      expect(text).toContain('Güçlü, Orta, Zayıf veya Eleme')
    }
  })
})

describe('csv-v3: üç yapay zekânın örnek cevapları okunur', () => {
  // #1: 2.5 ÜST + İY 0.5 ÜST, #2: İY 0.5 ÜST, #3: 2.5 ÜST + KG VAR
  const asked = askedMap([['over25', 'ht05'], ['ht05'], ['over25', 'btts']])
  const numbers = numberMap(['a', 'b', 'c'])
  const expected = [
    { number: 1, decisions: { over25: 'strong', ht05: 'medium' } },
    { number: 2, decisions: { ht05: 'weak' } },
    { number: 3, decisions: { over25: 'medium', btts: 'reject' } },
  ]
  const check = (text: string) => {
    const r = parseAiResponseDetailed(text, numbers, asked)
    expect(r.errors).toEqual([])
    expect(r.missing).toEqual([])
    expect(r.verdicts.map(({ number, decisions, unanswered, warnings }) => ({ number, decisions, unanswered, warnings }))).toEqual(
      expected.map((e) => ({ ...e, unanswered: [], warnings: [] })),
    )
    return r
  }

  it('ChatGPT: başında giriş cümlesi, sonunda kapanış ve atıf işaretleri', () => {
    const r = check(
      [
        'İşte 20 Aralık maçları için değerlendirmem:',
        '',
        '#1 | 2.5 ÜST: Güçlü ; İLK YARI 0.5 ÜST: Orta | İki takım da çok gol atıyor (BBC Sport)【4†source】 | Rotasyon | SKOR: 2-1',
        '#2 | İLK YARI 0.5 ÜST: Zayıf | Yavaş başlayan iki takım (ESPN) [1] | Küçük örneklem | SKOR: 1-0',
        '#3 | 2.5 ÜST: Orta ; KG VAR: Eleme | Deplasman savunması sağlam (bilinmiyor) | Kadro belirsiz | SKOR: 2-0',
        '',
        'Not: Bu değerlendirmeler garanti değildir; 2025-26 sezonu verilerine dayanır.',
      ].join('\n'),
    )
    expect(r.verdicts[0].reason).toBe('İki takım da çok gol atıyor (BBC Sport)')
    expect(r.ignored).toBe(2)
  })

  it('Claude: **kalın** işaretli satırlar, CRLF satır sonu', () => {
    const r = check(
      [
        '**#1** | **2.5 ÜST**: Güçlü ; **İLK YARI 0.5 ÜST**: Orta | Gerekçe bir (Kicker). | Rotasyon | SKOR: 3-1',
        '**#2 | İLK YARI 0.5 ÜST: Zayıf** | Gerekçe iki (bilinmiyor). | Motivasyon | **SKOR: 0-0**',
        '#3 | **2.5 ÜST: Orta** ; **KG VAR: Eleme** | Gerekçe üç. | Sakatlık',
      ].join('\r\n'),
    )
    expect(r.verdicts.map((v) => v.score)).toEqual([{ home: 3, away: 1 }, { home: 0, away: 0 }, undefined])
  })

  it('Gemini: başlık, madde işareti, alıntı, kategori çevresinde fazladan boşluk, bölünmez boşluk, \\r satır sonu', () => {
    const r = check(
      [
        '## Maç Değerlendirmeleri',
        'Aşağıda istenen biçimde cevaplar var.',
        '* #1 |  2.5   ÜST :  Güçlü  ;  İLK  YARI 0.5 ÜST:Orta. | Gerekçe bir (Google). | Risk bir',
        '> #2 | İLK YARI 0.5 ÜST\u00A0: Zayıf | Gerekçe iki. | Risk iki',
        '- #3 ｜ 2.5 ÜST: Orta ; KG VAR : Eleme ｜ Gerekçe üç. ｜ Risk üç',
        'Kaynaklar | Google Arama',
        '',
        '*Bu tahminler bilgi amaçlıdır.*',
      ].join('\r'),
    )
    expect(r.ignored).toBe(4)
  })

  it('numarayla başlamayan ama karar satırına benzeyen dört alanlı satır yine hata olarak gösterilir (kayıp maç gözden kaçmasın)', () => {
    const r = parseAiResponseDetailed('Arsenal - Chelsea | 2.5 ÜST: Orta | Gerekçe | Risk', numbers, asked)
    expect(r.errors.map((e) => e.cause)).toEqual(['noNumber'])
  })
})
