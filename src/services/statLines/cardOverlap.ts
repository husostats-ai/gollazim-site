import type { MemberTeam } from '../member/payload'
import type { StatLineKind } from './statLines'

// Bir satırın söylediği bilgi ÜYE KARTINDA zaten yazıyor mu? Yalnızca maç başına satır sınırı uygulanırken hangi
// satırların kalacağını seçmek için kullanılır (statLines.ts, matchStatLines). Satır üretmez, silmez, metin değiştirmez.
//   same:    aynı sayı ya da aynı bilgi kartta var (lig ortalaması hariç)
//   partial: kartta aynı konu var ama başka kapsamda (ör. tüm maçlar) ya da pay yazmadan
//   none:    kartta yok

export type CardOverlap = 'none' | 'partial' | 'same'
/** Seçim sırası: önce kartta hiç yazmayan, sonra kısmen yazan, en sonda aynen yazan */
export const CARD_OVERLAP_ORDER: Readonly<Record<CardOverlap, number>> = { none: 0, partial: 1, same: 2 }

type Side = 'home' | 'away'

/** Maçın üye kartında yazan değerler (listede olmayan maçta da, kartı olsaydı yazacak olanlar) */
export interface CardFacts {
  /** Kartın takım bölümü (teamData/memberTeam: memberTeamOf) */
  team: MemberTeam
  /** Doğrulanmış form satırı: "Son 5 maç" kutuları (last) ve "Gol yemedi" yüzdesi (cs); satır yoksa null */
  form: Record<Side, { last: string | null; cs: number | null } | null>
}

/** Satırın dayandığı değer: karta bakmak için gereken kadarı */
export interface LineFact {
  kind: StatLineKind
  /** H2H satırlarında null */
  side: Side | null
  /**
   * first30 / firstHalf: scored | conceded; sideRate: over25 | btts;
   * h2h: result (hepsini biri kazandı / hepsi berabere) | goals (2.5 ÜST ve iki takımın golü kalıpları)
   */
  topic?: 'scored' | 'conceded' | 'over25' | 'btts' | 'result' | 'goals'
  /** Parantezdeki pay ve payda; yalnızca first30 (gol / toplam) ve scorer (oyuncunun golü / takım golü) */
  part?: number
  whole?: number
  /** last5: satırın dayandığı form ("WDLWW") */
  form?: string
}

export function cardOverlapOf(fact: LineFact, card: CardFacts): CardOverlap {
  const own = fact.side ? card.team[fact.side] : undefined
  const form = fact.side ? card.form[fact.side] : null
  switch (fact.kind) {
    // Kart: "İlk 30 dk attığı" (first30For) / "İlk 30 dk yediği" (first30Against); aynı gol ve toplam yazıyorsa aynen
    case 'first30': {
      const share = fact.topic === 'scored' ? own?.first30For : own?.first30Against
      return share && share.goals === fact.part && share.total === fact.whole ? 'same' : 'none'
    }
    // Kart: "2.5 ÜST/ALT" (over25) tüm maçlar içindir, ev / dış ayrımı yok: kısmen. KG VAR kartta hiç yazmaz.
    case 'sideRate':
      return fact.topic === 'over25' && own?.over25 ? 'partial' : 'none'
    // Kart: "Kale kapattı" (cleanSheet) ve form satırının "Gol yemedi" yüzdesi (cs); ikisi de tüm maçlar: kısmen
    case 'cleanSheet':
      return own?.cleanSheet || (form && form.cs !== null) ? 'partial' : 'none'
    // Kartta ilk yarıda gol atma / yeme ve 15 dakikalık dilim alanı yok
    case 'firstHalf':
    case 'minutes15':
      return 'none'
    // Kart: "En çok gol atanlar" (scorers) oyuncunun golünü yazar, takım golündeki payını yazmaz: kısmen
    case 'scorer':
      return own?.scorers?.[0]?.goals === fact.part && fact.part !== undefined ? 'partial' : 'none'
    // Kart: "Son 5 maç" kutuları (form.last) aynı beş sonucu gösterir: aynen
    case 'last5':
      return form !== null && form.last !== null && form.last === fact.form ? 'same' : 'none'
    // Kart: H2H satırı (team.h2h) galibiyet ve beraberlik sayılarını yazar: aynen. 2.5 ÜST / gol kalıpları yazmaz.
    case 'h2h':
      return fact.topic === 'result' && card.team.h2h ? 'same' : 'none'
  }
}
