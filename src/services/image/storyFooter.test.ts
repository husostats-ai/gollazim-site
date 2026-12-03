import { describe, expect, it } from 'vitest'
import { recordingContext } from './recordingContext'
import { AGE_NOTE, layoutFooter, withAgeNote, type FooterStyle } from './storyFooter'

// Story görsellerinde 18+ sabittir; düzenlenebilir uyarı metni yalnızca ek uyarıdır.

describe('withAgeNote', () => {
  it('boş ya da yalnızca boşluk olan metin: yalnızca 18+', () => {
    expect(withAgeNote('')).toBe(AGE_NOTE)
    expect(withAgeNote('   ')).toBe(AGE_NOTE)
  })
  it('ek uyarının ardından 18+ gelir', () => {
    expect(withAgeNote(' Bahis tavsiyesi değildir. ')).toBe('Bahis tavsiyesi değildir. 18+')
  })
  it('metinde 18+ zaten varsa eklenmez', () => {
    expect(withAgeNote('Bahis tavsiyesi değildir. 18+')).toBe('Bahis tavsiyesi değildir. 18+')
    expect(withAgeNote('18+ içindir')).toBe('18+ içindir')
  })
  it('118+ gibi başka bir sayı 18+ sayılmaz', () => {
    expect(withAgeNote('118+ maç')).toBe('118+ maç 18+')
  })
})

describe('layoutFooter', () => {
  const style: FooterStyle = { left: 60, right: 1020, linkSizes: [30], linkLineHeight: 42, disclaimerSizes: [24, 22] }
  const textLines = (disclaimer: string, note?: string) =>
    layoutFooter(recordingContext().ctx, { telegram: '', instagram: '', disclaimer }, { ...style, note })
      .flatMap((item) => (item.kind === 'text' ? item.lines : []))
      .join(' ')

  it('bütün metinler boşken de uyarı satırı 18+ olarak çizilir', () => {
    expect(textLines('')).toBe(AGE_NOTE)
  })
  it('not varken ayırıcı çizgi ve altında 18+ vardır', () => {
    const items = layoutFooter(recordingContext().ctx, { telegram: '', instagram: '', disclaimer: '' }, { ...style, note: 'Not' })
    expect(items.map((i) => i.kind)).toEqual(['text', 'rule', 'text'])
    expect(textLines('', 'Not')).toBe(`Not ${AGE_NOTE}`)
  })
})
