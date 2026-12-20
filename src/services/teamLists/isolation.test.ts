import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// YALITIM: takım listeleri yalnızca admin kartındaki bilgi notu ve dondurmadaki ölçüm kaydıdır. Analiz,
// istatistik, yapay zekâ prompt'ları, Story/Instagram görselleri, paylaşım metinleri, CSV, öne çıkanlar,
// seri, lig tablosu, üye paketi ve üye sitesi takım listesi modüllerini, deposunu ya da bileşenini
// kullanamaz; kullanmaya başlarsa bu test kırılır.
// İstisna (csv-v3, 21 Aralık 2026): AI ANALİZİ prompt'u kartta gösterilen "2.5 ÜST/ALT" ve "Kalesini kapattığı maç"
// değerlerini bilgi satırı olarak yazar. Yalnızca okuma; listeler kararı, yüzdeyi, sırayı ve paketi etkilemez.

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) && !name.includes('.test.') ? [path] : []
  })

const ISOLATED_DIRS = [
  'src/services/analysis',
  'src/services/stats',
  'src/services/ai',
  'src/services/story',
  'src/services/image',
  'src/services/csv',
  'src/services/results',
  'src/services/rawCompare',
  'src/services/referans',
  'src/services/highlights',
  'src/services/streak',
  'src/services/daily',
  'src/services/league',
  'src/services/member',
  'src/services/memberAdmin',
  'src/services/notes',
  'src/member',
  'src/components/stats',
  'src/components/ai',
  'src/components/member',
]
const ISOLATED_FILES = ['src/pages/StatsPage.tsx', 'src/pages/AiPage.tsx', 'src/components/StoryButton.tsx', 'src/components/StoryPanel.tsx', 'src/components/StoryTextsPanel.tsx', 'src/components/CaptionBox.tsx', 'src/components/RawComparePanel.tsx']
const TEAM_LIST_USE = /teamLists\/|teamListsRepo|teamListAliases|\bTeamList\b|TeamNotes|db\.teamLists/
/** Yalnızca dondurma: skor kaydında notların ham kaydını yazar (tip ve kayıt fonksiyonu) */
const WRITERS = ['src/services/results/freeze.ts', 'src/services/results/resultService.ts']
/** Yalnızca AI ANALİZİ prompt'unun takım verisi satırları (okuma) */
const AI_PROMPT_READERS = ['src/pages/AiPage.tsx', 'src/services/ai/collect.ts', 'src/services/ai/prompt.ts']

describe('takım listeleri: hesaplara, dışa çıkan metinlere ve üyeye girmez', () => {
  const targets = [...ISOLATED_DIRS.flatMap(files), ...ISOLATED_FILES]

  it('denetlenen dosyalar gerçekten var', () => {
    expect(targets.length).toBeGreaterThan(150)
    for (const file of [...ISOLATED_FILES, ...WRITERS]) expect(statSync(file).isFile(), file).toBe(true)
  })

  it('takım listesini kullanan yalnızca dondurma kayıt noktaları ve AI prompt satırları', () => {
    expect(targets.filter((file) => TEAM_LIST_USE.test(readFileSync(file, 'utf8'))).sort()).toEqual([...AI_PROMPT_READERS, ...WRITERS].sort())
  })

  it('dondurma tarafı yalnızca dondurma fonksiyonunu ve tipini alır (kart bileşeni, depo yazımı yok)', () => {
    expect(readFileSync('src/services/results/freeze.ts', 'utf8')).toMatch(/import type \{ FrozenTeamListsFields \} from '\.\.\/teamLists\/types'/)
    const service = readFileSync('src/services/results/resultService.ts', 'utf8')
    expect(service).toContain("from '../teamLists/freeze'")
    expect(service).not.toMatch(/teamListsRepo\.(save|saveAliases|removeAlias)/)
  })
})
