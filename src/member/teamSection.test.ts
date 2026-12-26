import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ABSENCES_DISCLAIMER, ABSENCES_LABEL } from '../services/teamData/extras'
import { DAY, memberInput } from '../services/member/__fixtures__/rawData'
import { withoutTeam } from '../services/member/__fixtures__/oldStats'
import { MEMBER_ABSENT_LABEL, MEMBER_ABSENT_NOTE, memberAbsentText, memberH2hText, memberOverUnderParts, memberOverUnderText, MEMBER_TEAM_DISCLAIMER, memberShortName } from '../services/member/labels'
import { buildMemberPayload, type MemberPayload } from '../services/member/payload'
import MemberAnalysis from './MemberAnalysis'
import { MEMBER_TEAM_SIZES } from './MemberTeamSection'

// Üye kartının takım bölümü (paket sürümü 17): başlıkta iki takım satırı ve logo sütunu, karşılaştırma tablosu, H2H,
// kadroda olmayanlar ve son satır (verinin günü paketde var ama gösterilmez). Eski paketlerde (takım bölümü yok) kart eskisi gibi çizilir (view.test.ts).

const payload = buildMemberPayload(memberInput())
const copy = (): MemberPayload => JSON.parse(JSON.stringify(payload)) as MemberPayload
const textOf = (markup: string): string => markup.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const cards = (p: MemberPayload = payload): string[] =>
  renderToStaticMarkup(createElement(MemberAnalysis, { payload: p, today: DAY, initialDay: 0, initialCategory: 'over25' }))
    .split('data-testid="member-card"')
    .slice(1)
    .map((card) => card.slice(0, card.indexOf('</article>')))
const kuzeyCard = (p: MemberPayload = payload): string => cards(p).find((c) => c.includes('Kuzey Yıldızı'))!
const kuzey = (p: MemberPayload) => p.days[0].matches.find((m) => m.home === 'Kuzey Yıldızı')!
const rowsOf = (card: string): string[] => [...card.matchAll(/data-testid="member-team-row" data-row="([a-zA-Z0-9]+)"/g)].map((m) => m[1])

describe('üye kartı: takım bölümü (sürüm 17)', () => {
  it('başlık iki satır: her takımda 24 px sabit logo sütunu + 10 px boşluk + ad; logo referrer göndermez, alt metni boş', () => {
    const card = kuzeyCard()
    expect(card.match(/data-testid="member-team-line"/g)).toHaveLength(2)
    expect(card.match(/data-testid="member-logo-slot"/g)).toHaveLength(2)
    const imgs = [...card.matchAll(/<img [^>]*data-testid="member-logo"[^>]*>/g)].map((m) => m[0])
    expect(imgs).toHaveLength(2)
    for (const img of imgs) {
      expect(img).toMatch(/referrerPolicy="no-referrer"/i)
      expect(img).toContain('alt=""')
      expect(img).toMatch(/width="24" height="24"/)
      expect(img).toContain('object-fit:contain')
    }
    expect(MEMBER_TEAM_SIZES).toMatchObject({ logo: 24, logoGap: 10, lineGap: 6, name: 16 })
    // Logo ad bölünse de ilk satıra hizalı (flex-start); ad 16 px, orta kalınlık
    expect(card.match(/style="display:flex;align-items:flex-start;gap:10px" data-testid="member-team-line"/g)).toHaveLength(2)
    expect(card).toContain('font-size:16px')
    expect(card).toContain('font-weight:500')
    // Ekran okuyucu için tek satır adı "Ev – Dep" kalır
    expect(textOf(card)).toContain('Kuzey Yıldızı – Güney Spor')
  })

  it('tablo satırları sırasıyla ve kısa etiketlerle; değerler paketten', () => {
    const card = kuzeyCard()
    expect(rowsOf(card)).toEqual(['rank', 'form', 'goals', 'cs', 'over25', 'cleanSheet', 'first30For', 'first30Against', 'scorers', 'assists'])
    const text = textOf(card)
    expect(text).toContain('Sıra 1. 4.')
    expect(text).toContain('Gol (A–Y) Sezon golü (attığı–yediği) 18–6 10–9')
    expect(text).toContain('Gol yemedi Gol yemediği maç %50 %29')
    expect(text).toContain('2.5 ÜST/ALT 2.5 ÜST / ALT biten maç ÜST %67 (6/9) · ALT 3 ÜST %33 (3/9) · ALT 6')
    expect(text).toContain('Kale kapattı Kalesini kapattığı maç 4/9 (%44) 1/9 (%11)')
    expect(text).toContain('İlk 30 dk attığı Sezon golünün ilk 30 dakikada attığı payı %33 (4/12 gol) %30 (3/10 gol)')
    expect(text).toContain('İlk 30 dk yediği Sezon golünün ilk 30 dakikada yediği payı %22 (2/9 gol) %36 (5/14 gol)')
    // Golcü: görünen kısa ad ("O. Bir"), ekran okuyucuya tam ad ve maç sayısı
    expect(text).toContain('En çok gol atanlar Oyuncu Bir 7 gol (9 maç) O. Bir 7 gol')
    expect(text).toContain('Deplasman Golcüsü 5 gol (9 maç) D. Golcüsü 5 gol')
    // Sürüm 18: golcülerin hemen altında en çok asist yapanlar (admin kartıyla aynı etiket ve metin; 3+ sözcükte son sözcük)
    expect(text).toContain('En çok asist En çok asist yapanlar Oyuncu İki 5 asist O. İki 5 asist Asistçi Dört Uzun Soyadlı 3 asist A. Soyadlı 3 asist Deplasman Pasörü 2 asist D. Pasörü 2 asist')
    // Etiket sütunu sabit genişlik, takım sütunları eşit (sabit tablo düzeni), yazı 12 px, satır en az 32 px
    expect(card).toContain('table-layout:fixed')
    expect(card).toContain(`<col style="width:${MEMBER_TEAM_SIZES.label}px"/>`)
    expect(MEMBER_TEAM_SIZES.label).toBeGreaterThanOrEqual(88)
    expect(MEMBER_TEAM_SIZES.label).toBeLessThanOrEqual(96)
    expect(MEMBER_TEAM_SIZES.row).toBeGreaterThanOrEqual(32)
    expect(card).toContain('font-size:12px')
  })

  it('2.5 ÜST/ALT metni: yüzde ÜST yanında, paketteki değer aynen (yeniden hesaplanmaz); iki parça birleşince tek metin', () => {
    expect(memberOverUnderText({ hits: 12, played: 15, percent: 80 })).toBe('ÜST %80 (12/15) · ALT 3')
    expect(memberOverUnderText({ hits: 0, played: 7, percent: 0 })).toBe('ÜST %0 (0/7) · ALT 7')
    expect(memberOverUnderText({ hits: 11, played: 11, percent: 100 })).toBe('ÜST %100 (11/11) · ALT 0')
    expect(memberOverUnderText({ hits: 2, played: 3, percent: 66 })).toBe('ÜST %66 (2/3) · ALT 1')
    expect(memberOverUnderParts({ hits: 12, played: 15, percent: 80 })).toEqual(['ÜST %80 (12/15)', '· ALT 3'])
  })

  it('H2H tek satır; kadroda olmayanlar kısa adla, "(son maçı GG.AA)" ile ve altında uyarı; son satır yalnızca "bilgi notu"', () => {
    const text = textOf(kuzeyCard())
    expect(text).toContain('Aralarındaki maçlar: Son 5 maç, 2021–2025 · Kuzey Yıldızı 2 G · 1 B · Güney Spor 2 G')
    expect(text).toContain(`${MEMBER_ABSENT_LABEL}: Kuzey Yıldızı: O. Üç (son maçı 14.09) · Güney Spor: T. Oyuncu ${MEMBER_ABSENT_NOTE}`)
    // Verinin günü satırı yok: kartta "API", "kaynak" ve verinin tarihi geçmez (paketteki asOf gösterilmez)
    expect(kuzey(payload).team!.asOf).toBe('2026-10-05')
    // ("Geçmiş veri" rozeti ve "(veriye göre)" etiketi bu satırla ilgisizdir; karttaki diğer metinler değişmedi)
    expect(text).not.toMatch(/\bAPI\b|kaynak|Kaynak|Veri:|05\.10\.2026|maç öncesi/)
    expect(kuzeyCard()).not.toContain('member-team-source')
    expect(kuzeyCard().split('data-testid="member-team-footer"')[1]).toMatch(/^[^>]*><p data-testid="member-team-disclaimer">bilgi notu, tahmin değildir<\/p><\/div>/)
    expect(text.endsWith(MEMBER_TEAM_DISCLAIMER)).toBe(true)
    // Metinler admin kartıyla aynı
    expect(MEMBER_ABSENT_LABEL).toBe(ABSENCES_LABEL)
    expect(MEMBER_ABSENT_NOTE).toBe(ABSENCES_DISCLAIMER)
    expect(memberAbsentText({ name: 'A', last: '2026-12-02' })).toBe('A (son maçı 02.12)')
    expect(memberH2hText({ n: 4, homeWins: 1, draws: 1, awayWins: 2, from: 2024, to: 2024 }, 'A', 'B')).toBe('Son 4 maç, 2024 · A 1 G · 1 B · B 2 G')
  })

  it('değeri olmayan satır ve bölüm yok; tek taraf eksikse "—"', () => {
    const p = copy()
    const team = kuzey(p).team!
    delete team.home!.over25
    delete team.home!.first30For
    delete team.away!.first30For
    delete team.h2h
    delete team.home!.absent
    delete team.away!.absent
    const card = kuzeyCard(p)
    expect(rowsOf(card)).not.toContain('first30For')
    expect(rowsOf(card)).toContain('over25')
    expect(textOf(card)).toContain('2.5 ÜST/ALT 2.5 ÜST / ALT biten maç — ÜST %33 (3/9) · ALT 6')
    expect(card).not.toContain('member-h2h')
    expect(card).not.toContain('member-absent')
    expect(textOf(card)).not.toContain(MEMBER_ABSENT_NOTE)
  })

  it('takım verisi olmayan maç: yalnızca tablodan gelen satırlar; logo sütunu boş', () => {
    const others = cards().filter((c) => !c.includes('Kuzey Yıldızı'))
    expect(others.length).toBeGreaterThan(0)
    for (const card of others) {
      for (const row of rowsOf(card)) expect(['rank', 'form', 'goals', 'cs']).toContain(row)
      expect(card).not.toContain('member-team-source')
      expect(card).not.toContain('member-h2h')
      expect(card).not.toContain('data-testid="member-logo"')
      expect(card.match(/data-testid="member-logo-slot"/g)).toHaveLength(2)
    }
    // Hiçbir satırı olmayan maçta bölüm hiç çizilmez
    const p = copy()
    const m = kuzey(p)
    m.team = {}
    m.homeStanding = null
    m.awayStanding = null
    delete m.homeForm
    delete m.awayForm
    expect(kuzeyCard(p)).not.toContain('member-team-section')
  })

  it('logo şalteri kapalı (logo alanı yok): img yok, sütun aynı genişlikte boş kalır', () => {
    const off = buildMemberPayload(memberInput({ teamLogos: false }))
    expect(JSON.stringify(off)).not.toContain('"logo"')
    const card = kuzeyCard(off)
    expect(card).not.toContain('data-testid="member-logo"')
    expect(card.match(/style="width:24px;height:24px;flex-shrink:0;display:inline-flex" data-testid="member-logo-slot"/g)).toHaveLength(2)
  })

  it('eski paket (sürüm 16, takım bölümü yok): tek satırlık başlık ve eski blok', () => {
    const v16 = copy()
    withoutTeam(v16)
    ;(v16 as { v: number }).v = 16
    const card = kuzeyCard(v16)
    expect(card).not.toContain('member-team-section')
    expect(card).not.toContain('member-team-line')
    expect(card).toContain('data-testid="member-teams"')
  })

  it('bahis, satın alma ya da dış bağlantı yok; yasak sözcük yok', () => {
    const section = kuzeyCard().split('data-testid="member-team-section"')[1]
    expect(section).not.toMatch(/<a\s|href=/)
    expect(textOf(section).toLocaleLowerCase('tr')).not.toMatch(/üye ol|fiyat|satın|abone|instagram|telegram|twitter|whatsapp|bahis|kupon|iddaa|banko|garanti|tavsiye|oran|piyasa|kaynak|csv|footystats|ortalama|bağlantı|https?:/)
  })

  it('uye.html referrer göndermez; kart listesi tek sütun, en çok 560 px, dar ekranda yan boşluk 12 px', () => {
    expect(readFileSync('uye.html', 'utf8')).toContain('<meta name="referrer" content="no-referrer" />')
    const css = readFileSync('src/member/memberCards.css', 'utf8')
    expect(css).toMatch(/max-width: 560px/)
    expect(css).toMatch(/@media \(max-width: 480px\)[\s\S]*margin-left: -4px/)
    expect(readFileSync('src/member/MemberShell.tsx', 'utf8')).toContain('<main className="mx-auto max-w-6xl px-4 py-6">')
  })
})

describe('üye kartı: golcü adı "İlk harf. Soyad"', () => {
  it.each([
    ['Cole Palmer', 'C. Palmer'],
    ['Morgan Rogers', 'M. Rogers'],
    ['Nicolas Jackson', 'N. Jackson'],
    ['Alysson Edward', 'A. Edward'],
    ['Mohamed Salah', 'M. Salah'],
    ['Ernest Muçi', 'E. Muçi'],
    ['İbrahim Yılmaz', 'İ. Yılmaz'],
    ['ibrahim Yılmaz', 'İ. Yılmaz'],
    ['Çağlar Söyüncü', 'Ç. Söyüncü'],
    ['Fabinho', 'Fabinho'],
    ['Virgil van Dijk', 'V. van Dijk'],
    ['Kevin De Bruyne', 'K. De Bruyne'],
    ['Trent Alexander-Arnold', 'T. Alexander-Arnold'],
    ['Jean-Philippe Mateta', 'J. Mateta'],
    ['Joao Pedro Neves', 'J. Neves'],
    ['Alysson Edward Franco da Rocha Sanches', 'A. Sanches'],
    ['Rigoberto Manuel Rivas Vindel', 'R. Vindel'],
    ['Pablo García Fernández', 'P. Fernández'],
    ['Rafael van der Vaart', 'R. van der Vaart'],
    ['Isco', 'Isco'],
    ['Ángel Di María', 'Á. Di María'],
    ['van Dijk', 'van Dijk'],
    ['  Cole   Palmer ', 'C. Palmer'],
  ])('%s → %s', (name, short) => {
    expect(memberShortName(name)).toBe(short)
  })

  it('paketteki ad tam kalır; kartta bütün oyuncu adları kısa ad (kadroda olmayanlar dahil), "…" ile kesilmez', () => {
    expect(kuzey(payload).team!.home!.scorers![0].name).toBe('Oyuncu Bir')
    expect(kuzey(payload).team!.home!.assists![1]).toEqual({ name: 'Asistçi Dört Uzun Soyadlı', assists: 3 })
    const card = kuzeyCard()
    const text = textOf(card)
    expect(text).toContain('Kuzey Yıldızı: O. Üç (son maçı 14.09)')
    expect(text).toContain('Güney Spor: T. Oyuncu')
    expect(text).not.toContain('Oyuncu Üç (son')
    // Kadroda olmayanlar satırı da kesilmez (satır sınırı ve "…" yok)
    const absentText = card.slice(card.indexOf('data-testid="member-absent-text"') - 120, card.indexOf('data-testid="member-absent-text"'))
    expect(absentText).not.toContain('line-clamp')
    expect(absentText).not.toContain('ellipsis')
    // Oyuncu adı hücreleri kesilmez: golcü ve asist satırlarında ellipsis yok, ad sığmazsa alt satıra iner
    for (const id of ['member-scorer', 'member-assist']) {
      const cells = card.split(`data-testid="${id}"`).slice(1).map((c) => c.slice(0, c.indexOf('</span></span>')))
      expect(cells.length).toBeGreaterThan(0)
      for (const c of cells) {
        expect(c).not.toContain('text-overflow:ellipsis')
        expect(c).toContain('overflow-wrap:anywhere')
      }
    }
  })
})
