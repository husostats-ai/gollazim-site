import { describe, expect, it } from 'vitest'
import { recordingContext } from './recordingContext'
import { DISCLAIMER } from '../../config/disclaimer'
import { AGE_NOTE, layoutFooter, type FooterStyle } from './storyFooter'

// Story görsellerinde uyarı satırı tek sabit metindir (DISCLAIMER); 18+ metnin içindedir.

describe('tek uyarı metni', () => {
  it('istenen metindir ve 18+ içerir', () => {
    expect(DISCLAIMER).toBe('Bu bir istatistik taramasıdır; bahis tavsiyesi değildir ve sonuç garantisi vermez. 18+')
    expect(DISCLAIMER.endsWith(AGE_NOTE)).toBe(true)
  })
})

describe('layoutFooter', () => {
  const style: FooterStyle = { left: 60, right: 1020, linkSizes: [30], linkLineHeight: 42, disclaimerSizes: [24, 22] }
  const textLines = (note?: string) =>
    layoutFooter(recordingContext().ctx, { telegram: '', instagram: '' }, { ...style, note })
      .flatMap((item) => (item.kind === 'text' ? item.lines : []))
      .join(' ')

  it('bağlantılar boşken de uyarı satırı tek uyarı metniyle çizilir', () => {
    expect(textLines()).toBe(DISCLAIMER)
  })
  it('not varken ayırıcı çizgi ve altında uyarı metni vardır', () => {
    const items = layoutFooter(recordingContext().ctx, { telegram: '', instagram: '' }, { ...style, note: 'Not' })
    expect(items.map((i) => i.kind)).toEqual(['text', 'rule', 'text'])
    expect(textLines('Not')).toBe(`Not ${DISCLAIMER}`)
  })
})
